<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/archive.php';
require_once __DIR__.'/../campaign_entities.php';
require_once __DIR__.'/../entity_operations.php';
require_once __DIR__.'/DiscoveryRules.php';
require_once __DIR__.'/SceneProjection.php';
require_once __DIR__.'/MapRedaction.php';
require_once __DIR__.'/ActionInput.php';
require_once __DIR__.'/../campaign_locations.php';

/** One CAM root transaction for all scene state. No direct player writes here. */
final class Runtime {
    private string $scope;
    private ?int $applyingRequest=null;
    private const ACL=['location'=>['locations','location_id','is_secret'],'area'=>['location_map_areas','area_id','default_visible'],'map'=>['location_maps','map_id','default_visible'],'poi'=>['location_pois','poi_id','default_visible'],'link'=>['location_links','link_id','default_visible'],'position'=>['location_positions','position_id','default_visibility']];
    public function __construct(private \PDO $pdo,private array $ctx){
        if(!$pdo->inTransaction()||!is_string($ctx['campaignId']??null))throw new \LogicException('CAM transaction required');
        $this->scope=$ctx['campaignId'];
        if(!\pokelar_table_exists($pdo,'location_runtime')||!$this->one('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE',[$this->scope]))throw new ApiProblem(409,'RUNTIME_NOT_READY');
    }
    private function rows(string $sql,array $args=[]):array{$q=$this->pdo->prepare($sql);$q->execute($args);return $q->fetchAll(\PDO::FETCH_ASSOC);}
    private function one(string $sql,array $args=[]):?array{return $this->rows($sql,$args)[0]??null;}
    private function exec(string $sql,array $args=[]):int{$q=$this->pdo->prepare($sql);$q->execute($args);return $q->rowCount();}
    private function row(string $table,int $id):array{
        $r=$this->one("SELECT * FROM $table WHERE campaign_id=? AND id=?",[$this->scope,$id]);if(!$r)throw new ApiProblem(404,'NOT_FOUND');return $r;
    }
    private function all(string $table):array{return $this->rows("SELECT * FROM $table WHERE campaign_id=? ORDER BY id",[$this->scope]);}
    private function indexed(string $table):array{return array_column($this->all($table),null,'id');}
    private function pg(int $id):array{$r=$this->row('trainers',$id);if($r['trainer_type']!=='PG'||$r['is_archived'])throw new ApiProblem(404,'NOT_FOUND');return $r;}
    private function acl(string $kind,int $id,int $viewer):array{
        [, $col]=self::ACL[$kind];return $this->one("SELECT * FROM location_visibility WHERE campaign_id=? AND viewer_trainer_id=? AND $col=?",[$this->scope,$viewer,$id])??[];
    }
    private function flag(string $kind,array $r,int $viewer):bool{
        $a=$this->acl($kind,(int)$r['id'],$viewer);
        if($kind==='location'||$kind==='area'){
            if((bool)($a['discovery_blocked_override']??$r['discovery_blocked']))return false;
            if($kind==='location'&&!(bool)$r['is_published'])return false;
        }
        return isset($a['visibility'])?$a['visibility']==='identified':($kind==='location'?!$r['is_secret']:(bool)$r['default_visible']);
    }
    private function compatible(int $loc,int $owner,array $locations):bool{
        $parents=[];foreach($locations as $id=>$r)$parents[(int)$id]=$r['parent_id']===null?null:(int)$r['parent_id'];
        return LocationArchiveRepository::compatible($loc,$owner,$parents);
    }
    private function checkedPosition(array $p):array{
        if(array_diff(array_keys($p),['locationId','mapId','x','y']))throw new \InvalidArgumentException('INVALID_POSITION');
        $p=LocationRules::position($p);
        if($p['locationId']===null)return $p;
        $locations=$this->indexed('locations');
        if(!isset($locations[$p['locationId']]))throw new ApiProblem(404,'NOT_FOUND');
        if($p['mapId']!==null){
            $m=$this->row('location_maps',$p['mapId']);
            if(!$this->compatible($p['locationId'],(int)$m['location_id'],$locations))throw new ApiProblem(409,'INVALID_MAP_CONTEXT');
            if($p['x']!==null){
                $areas=$this->rows('SELECT * FROM location_map_areas WHERE campaign_id=? AND map_id=?',[$this->scope,$p['mapId']]);
                $hits=[];foreach($areas as $a)if(Geometry::contains(json_decode($a['polygon_json'],true,512,JSON_THROW_ON_ERROR),['x'=>$p['x'],'y'=>$p['y']]))$hits[]=(int)$a['location_id'];
                // Master selects the physical room explicitly; overlapping
                // child rooms are not resolved by inventing a path.
                if($hits&&!in_array($p['locationId'],$hits,true))throw new ApiProblem(409,'SELECT_PHYSICAL_ROOM');
                if(!$hits&&$p['locationId']!==(int)$m['location_id'])throw new ApiProblem(409,'POINT_OUTSIDE_ROOM');
            }
        }
        return $p;
    }
    private function position(array $r):array{return ['locationId'=>$r['location_id']===null?null:(int)$r['location_id'],'mapId'=>$r['map_id']===null?null:(int)$r['map_id'],'x'=>$r['x']===null?null:(float)$r['x'],'y'=>$r['y']===null?null:(float)$r['y']];}
    private function subject(string $kind,int $id):array{
        if($kind==='trainer'){$r=$this->row('trainers',$id);if($r['is_archived'])throw new ApiProblem(409,'ARCHIVED_SUBJECT');return $r;}
        if($kind!=='pokemon')throw new \InvalidArgumentException('INVALID_SUBJECT');
        $r=$this->row('trainer_pokemon',$id);if($r['is_reserve'])throw new ApiProblem(409,'RESERVE_POKEMON');
        if($r['trainer_id']!==null)$this->subject('trainer',(int)$r['trainer_id']);return $r;
    }
    private function existing(string $kind,int $id):?array{
        $column=$kind==='trainer'?'trainer_id':'pokemon_id';return $this->one("SELECT * FROM location_positions WHERE campaign_id=? AND $column=?",[$this->scope,$id]);
    }
    private function battleGuard(string $kind,int $id,?int $owner=null):void{
        foreach($this->rows("SELECT status,state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('active','paused','ended')",[$this->scope]) as $b){
            $state=json_decode($b['state_json'],true,512,JSON_THROW_ON_ERROR);
            if($b['status']==='ended'&&($state['sceneEnded']??true)!==false)continue;
            if(!is_array($state['participants']??null))throw new ApiProblem(409,'BATTLE_STATE_UNAVAILABLE');
            foreach($state['participants'] as $m){
                if(!is_array($m)||!isset($m['kind'],$m['sourceId']))throw new ApiProblem(409,'BATTLE_STATE_UNAVAILABLE');
                if(($m['kind']===$kind&&(int)$m['sourceId']===$id)||($kind==='trainer'&&(int)($m['trainerId']??0)===$id)||($owner!==null&&(int)($m['trainerId']??0)===$owner))throw new ApiProblem(409,'SUBJECT_IN_BATTLE');
            }
        }
    }
    private function uuid():string{$b=random_bytes(16);$b[6]=chr((ord($b[6])&15)|64);$b[8]=chr((ord($b[8])&63)|128);$h=bin2hex($b);return substr($h,0,8).'-'.substr($h,8,4).'-'.substr($h,12,4).'-'.substr($h,16,4).'-'.substr($h,20);}
    private function put(string $kind,int $id,array $p,?string $mode):void{
        $old=$this->existing($kind,$id);
        $args=[$p['locationId'],$p['mapId'],$p['x'],$p['y'],$mode];
        if($old){
            if($this->position($old)===$p&&$old['pokemon_mode']===$mode)return;
            $this->exec('UPDATE location_positions SET location_id=?,map_id=?,x=?,y=?,pokemon_mode=?,revision=revision+1 WHERE campaign_id=? AND id=?',[...$args,$this->scope,$old['id']]);
            // Owner movement also invalidates pending orders to a Pokémon left behind.
            $this->exec("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND status='pending' AND (subject_position_id=?".($kind==='trainer'?" OR requester_trainer_id=?":"").")".($this->applyingRequest!==null?" AND id<>?":""),[$this->scope,$old['id'],...($kind==='trainer'?[$id]:[]),...($this->applyingRequest!==null?[$this->applyingRequest]:[])]);
        }else{
            $col=$kind==='trainer'?'trainer_id':'pokemon_id';
            $this->exec("INSERT INTO location_positions(campaign_id,public_key,$col,location_id,map_id,x,y,pokemon_mode) VALUES(?,?,?,?,?,?,?,?)",[$this->scope,$this->uuid(),$id,...$args]);
        }
    }
    private function discover(int $viewer,array $p,?array $before):void{
        if($p['locationId']===null||($before&&$this->position($before)===$p))return;
        $l=$this->row('locations',$p['locationId']);
        $targets=[['location',$l]];
        if($p['mapId']!==null)foreach($this->rows('SELECT * FROM location_map_areas WHERE campaign_id=? AND map_id=? AND location_id=?',[$this->scope,$p['mapId'],$p['locationId']]) as $a){
            if($p['x']!==null&&Geometry::contains(json_decode($a['polygon_json'],true,512,JSON_THROW_ON_ERROR),['x'=>$p['x'],'y'=>$p['y']]))$targets[]=['area',$a];
        }
        $a=$this->acl('location',(int)$l['id'],$viewer);
        if(!DiscoveryRules::onEntry(true,true,(bool)$l['is_published'],(bool)$l['discovery_blocked'],isset($a['discovery_blocked_override'])?(bool)$a['discovery_blocked_override']:null))return;
        foreach($targets as [$kind,$r]){
            [, $col]=self::ACL[$kind];$a=$this->acl($kind,(int)$r['id'],$viewer);
            if(!DiscoveryRules::onEntry(true,true,true,(bool)$r['discovery_blocked'],isset($a['discovery_blocked_override'])?(bool)$a['discovery_blocked_override']:null))continue;
            $this->exec("INSERT INTO location_visibility(campaign_id,viewer_trainer_id,$col,visibility) VALUES(?,?,?,'identified') ON DUPLICATE KEY UPDATE visibility='identified'",[$this->scope,$viewer,$r['id']]);
        }
    }
    private function place(array $body):void{
        $kind=$body['kind']??null;$ids=$body['ids']??null;
        if(!in_array($kind,['trainer','pokemon'],true)||!is_array($ids)||!array_is_list($ids)||!$ids||count($ids)>100||count(array_unique($ids,SORT_REGULAR))!==count($ids)||!is_array($body['position']??null))throw new \InvalidArgumentException('INVALID_PLACEMENT');
        $p=$this->checkedPosition($body['position']);$mode=$body['pokemonMode']??null;
        if($kind==='trainer'&&$mode!==null||$kind==='pokemon'&&!in_array($mode,['ball','follow','stay'],true)||$kind==='pokemon'&&(($mode==='ball')!==($p['locationId']===null)))throw new \InvalidArgumentException('INVALID_MODE');
        $plan=[];
        foreach($ids as $id){
            ArchiveInput::id($id);$r=$this->subject($kind,$id);$owner=$kind==='pokemon'&&$r['trainer_id']!==null?(int)$r['trainer_id']:null;
            $this->battleGuard($kind,$id,$owner);
            if($mode==='follow'){
                $o=$owner===null?null:$this->existing('trainer',$owner);
                if(!$o||$this->position($o)!==$p)throw new ApiProblem(409,'FOLLOW_REQUIRES_OWNER_POSITION');
            }
            $plan[]=[$kind,$id,$p,$mode,$r];
            if($kind==='trainer'){
                $followers=$this->rows("SELECT p.* FROM trainer_pokemon p JOIN location_positions lp ON lp.pokemon_id=p.id AND lp.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.trainer_id=? AND lp.pokemon_mode='follow'",[$this->scope,$id]);
                if($p['locationId']===null&&$followers)throw new ApiProblem(409,'RESOLVE_FOLLOWERS_FIRST');
                foreach($followers as $f){$this->subject('pokemon',(int)$f['id']);$this->battleGuard('pokemon',(int)$f['id'],$id);$plan[]=['pokemon',(int)$f['id'],$p,'follow',$f];}
            }
        }
        foreach($plan as [$k,$id,$pos,$m,$r]){$old=$this->existing($k,$id);if($k==='trainer'&&$r['trainer_type']==='PG')$this->rememberMap($id,$old,$pos);$this->put($k,$id,$pos,$m);if($k==='trainer'&&$r['trainer_type']==='PG')$this->discover($id,$pos,$old);}
    }
    private function visibility(array $body):void{
        $kind=$body['kind']??'';[$table,$col,$default]=self::ACL[$kind]??throw new \InvalidArgumentException('INVALID_TARGET');
        $id=ArchiveInput::id($body['id']??null);$viewer=ArchiveInput::id($body['viewerId']??null,true);$v=$body['visibility']??null;$this->row($table,$id);if($viewer!==null)$this->pg($viewer);
        $presence=$kind==='position';$discovery=in_array($kind,['location','area'],true);
        if(!in_array($v,$presence?['hidden','unknown','identified']:['hidden','identified'],true))throw new \InvalidArgumentException('INVALID_VISIBILITY');
        $anonymous=$body['anonymousKind']??null;
        if($anonymous!==null&&(!$presence||$v!=='unknown'||!in_array($anonymous,['person','pokemon','presence'],true)))throw new \InvalidArgumentException('INVALID_KIND');
        $block=(int)($v==='hidden');
        if($viewer===null){
            $value=$presence?$v:($kind==='location'?$block:1-$block);
            $this->exec("UPDATE $table SET $default=?".($discovery?',discovery_blocked=?':'').($presence&&$anonymous!==null?',anonymous_kind=?':'').' WHERE campaign_id=? AND id=?',[$value,...($discovery?[$block]:[]),...($presence&&$anonymous!==null?[$anonymous]:[]),$this->scope,$id]);
            $this->exec("UPDATE location_visibility SET visibility=NULL,anonymous_kind_override=NULL,discovery_blocked_override=NULL WHERE campaign_id=? AND $col=?",[$this->scope,$id]);
            if($presence&&$v==='identified')$this->exec("INSERT INTO location_visibility(campaign_id,viewer_trainer_id,position_id,identity_known) SELECT campaign_id,id,?,1 FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0 ON DUPLICATE KEY UPDATE identity_known=1",[$id,$this->scope]);
        }else{
            $this->exec("INSERT INTO location_visibility(campaign_id,viewer_trainer_id,$col,visibility,identity_known,discovery_blocked_override,anonymous_kind_override) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE visibility=VALUES(visibility),identity_known=GREATEST(identity_known,VALUES(identity_known)),discovery_blocked_override=VALUES(discovery_blocked_override),anonymous_kind_override=VALUES(anonymous_kind_override)",[$this->scope,$viewer,$id,$v,(int)($presence&&$v==='identified'),$discovery?$block:null,$anonymous]);
        }
    }
    public function change(array $body):array{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false))throw new ApiProblem(403,'MASTER_WRITE_REQUIRED');
        $current=$this->one('SELECT * FROM location_runtime WHERE campaign_id=?',[$this->scope]);
        if(!is_int($body['expectedRevision']??null)||$body['expectedRevision']!==(int)$current['revision'])throw new ApiProblem(409,'STALE_SCENE');
        $type=$body['type']??null;
        $allowed=match($type){'place'=>['kind','ids','position','pokemonMode'],'visibility'=>['kind','id','viewerId','visibility','anonymousKind'],'mask'=>['id','viewerId','masked'],'movement'=>['viewerId','mode'],default=>throw new \InvalidArgumentException('INVALID_COMMAND')};
        if(array_diff(array_keys($body),['type','expectedRevision',...$allowed]))throw new \InvalidArgumentException('INVALID_INPUT');
        if($type==='place')$this->place($body);
        elseif($type==='visibility')$this->visibility($body);
        elseif($type==='mask'){
            $id=ArchiveInput::id($body['id']??null);$viewer=ArchiveInput::id($body['viewerId']??null);$this->row('location_positions',$id);$this->pg($viewer);
            if(!is_bool($body['masked']??null))throw new \InvalidArgumentException('INVALID_MASK');
            $this->exec('INSERT INTO location_visibility(campaign_id,viewer_trainer_id,position_id,identity_masked) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE identity_masked=VALUES(identity_masked)',[$this->scope,$viewer,$id,(int)$body['masked']]);
        }else{
            $viewer=ArchiveInput::id($body['viewerId']??null,true);$mode=$body['mode']??null;
            if($viewer===null){
                if($mode===null)throw new \InvalidArgumentException('INVALID_MODE');LocationRules::effectiveMode($mode,null);
                $this->exec('UPDATE location_runtime SET default_movement_mode=? WHERE campaign_id=?',[$mode,$this->scope]);
                $this->exec("UPDATE location_positions p JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id SET p.movement_mode_override=NULL WHERE p.campaign_id=? AND t.trainer_type='PG'",[$this->scope]);
            }else{
                $this->pg($viewer);if(!$this->existing('trainer',$viewer))throw new ApiProblem(409,'NOT_PLACED');
                LocationRules::effectiveMode($current['default_movement_mode'],$mode);
                $this->exec('UPDATE location_positions SET movement_mode_override=? WHERE campaign_id=? AND trainer_id=?',[$mode,$this->scope,$viewer]);
            }
            if(($mode??$current['default_movement_mode'])==='locked')$this->exec("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND status='pending' AND action_type IN ('move','transfer','pokemon_command')".($viewer===null?'':' AND requester_trainer_id=?'),[$this->scope,...($viewer===null?[]:[$viewer])]);
        }
        $this->exec('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?',[$this->scope]);
        return ['ok'=>true,'revision'=>(int)$current['revision']+1];
    }
    // Only canonical trainer avatars and public PokeAPI sprites are map artwork.
    // Custom/private Pokemon media remains outside this projection.
    private function avatarId(array $trainer):?int{
        $url=$trainer['image_url']??null;
        if(!is_string($url)||!preg_match('~^/api/media/asset/([1-9][0-9]*)$~D',$url,$m))return null;
        $id=filter_var($m[1],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        return $id===false?null:$id;
    }
    private function pokemonAvatar(array $p):?string{
        $species=empty($p['species_id'])?null:$this->one('SELECT * FROM pokemon_species WHERE id=?',[(int)$p['species_id']]);
        foreach([$p['sprite_url']??null,$species['sprite_url']??null] as $url)
            if(is_string($url)&&preg_match('~^https://raw\\.githubusercontent\\.com/PokeAPI/sprites/master/sprites/pokemon/(?:other/(?:official-artwork|home)/)?(?:shiny/)?[1-9][0-9]*\\.png$~D',$url))return $url;
        if(!empty($species['is_custom']))return null;
        $id=(string)($species['pokeapi_pokemon_id']??'');
        if(!preg_match('/^[1-9][0-9]{0,5}$/D',$id)){
            $id=ltrim((string)($species['dex_number']??$p['dex_number']??''),'0');
            if(!ctype_digit($id)||(int)$id<1||(int)$id>1025)return null;
        }
        return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/'.$id.'.png';
    }
    private function masterTrainers():array{
        $rows=$this->rows('SELECT id,name,trainer_type,image_url FROM trainers WHERE campaign_id=? AND is_archived=0 ORDER BY name,id',[$this->scope]);
        return array_map(function($r){$asset=$this->avatarId($r);unset($r['image_url']);if($asset!==null)$r['avatarUrl']='/api/media/asset/'.$asset;return $r;},$rows);
    }
    private function masterPokemon():array{
        $rows=$this->rows('SELECT p.* FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.is_reserve=0 AND (p.trainer_id IS NULL OR t.is_archived=0) ORDER BY p.name,p.id',[$this->scope]);
        return array_map(fn($p)=>['id'=>$p['id'],'name'=>$p['name'],'trainer_id'=>$p['trainer_id'],'avatarUrl'=>$this->pokemonAvatar($p)],$rows);
    }
    public function master():array{
        if(($this->ctx['role']??null)!=='master')throw new ApiProblem(403,'MASTER_REQUIRED');
        $r=$this->one('SELECT * FROM location_runtime WHERE campaign_id=?',[$this->scope]);
        $pois=$this->all('location_pois');
        $entities=[];
        $stations=\pokelar_table_exists($this->pdo,'cf_stations')?array_column($this->rows('SELECT entity_id,specialization FROM cf_stations WHERE campaign_id=? AND enabled=1',[$this->scope]),'specialization','entity_id'):[];
        if(\pokelar_entities_ready($this->pdo)){
            foreach($this->rows('SELECT id,poi_id,category,revision,state_json FROM entity_instances WHERE campaign_id=? AND poi_id IS NOT NULL',[$this->scope]) as $entity){
                $entity['state']=\pokelar_entity_state($entity['category'],json_decode($entity['state_json'],true,512,JSON_THROW_ON_ERROR));unset($entity['state_json']);
                $entity['specialization']=$stations[(int)$entity['id']]??null;$entities[]=$entity;
            }
        }
        return ['ok'=>true,'revision'=>(int)$r['revision'],'mode'=>$r['default_movement_mode'],'locations'=>$this->all('locations'),'maps'=>$this->all('location_maps'),'areas'=>$this->all('location_map_areas'),'pois'=>$pois,'entities'=>$entities,'loot'=>$this->rows('SELECT ll.* FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? ORDER BY ll.id',[$this->scope]),'links'=>$this->all('location_links'),'positions'=>$this->all('location_positions'),'visibility'=>$this->all('location_visibility'),'trainers'=>$this->masterTrainers(),'requests'=>$this->rows("SELECT r.id,r.requester_trainer_id,r.subject_position_id,r.action_type,r.command,r.target_location_id,r.target_map_id,r.target_x,r.target_y,r.link_id,r.loot_id,r.status,ll.item_name AS loot_name,ll.quantity AS loot_quantity FROM location_action_requests r LEFT JOIN location_loot ll ON ll.id=r.loot_id AND ll.location_id=r.target_location_id WHERE r.campaign_id=? AND r.status='pending' ORDER BY r.id",[$this->scope]),'pokemon'=>$this->masterPokemon()];
    }
    /** Current context only. Never return an original asset URL or private rows. */
    private function linkAccessAllowed(array $link,int $viewer):bool{
        $minimum=(int)($link['min_access_level']??0);
        return $minimum===0||($minimum>=1&&$minimum<=3&&\pokelar_device_powered($this->pdo,$viewer,$this->scope)
            &&(\pokelar_device_access_level($this->pdo,$viewer,$this->scope)??0)>=$minimum);
    }
    public function sharedProjection(int $viewer,array $broadcast):array{
        return $this->project($viewer,$broadcast);
    }
    public function validateBroadcast(int $locationId,int $mapId):void{
        $location=$this->row('locations',$locationId);
        $map=$this->row('location_maps',$mapId);
        if($map['asset_id']===null||$map['width_px']===null||$map['height_px']===null||
            !$this->compatible((int)$location['id'],(int)$map['location_id'],$this->indexed('locations')))
            throw new ApiProblem(409,'INVALID_MAP_CONTEXT');
    }
    // Resolve only the public key in the authenticated player's physical scene.
    // The shared observer projection must never authorize a scan.
    public function dexSubject(string $key):int{
        $viewer=$this->player();
        $scene=$this->projection($viewer)['dto'];
        if(empty($scene['current'])||!empty($scene['suspended']))throw new ApiProblem(409,'SCENE_NOT_AVAILABLE');
        $visible=false;
        foreach($scene['presences'] as $p){
            if($p['publicKey']===$key&&$p['visibility']==='identified'&&($p['subjectKind']??null)==='pokemon'){$visible=true;break;}
        }
        if(!$visible)throw new ApiProblem(404,'NOT_FOUND');
        $position=$this->one('SELECT pokemon_id FROM location_positions WHERE campaign_id=? AND public_key=?',[$this->scope,$key]);
        $id=(int)($position['pokemon_id']??0);
        if(!$id)throw new ApiProblem(404,'NOT_FOUND');
        $this->battleGuard('pokemon',$id);
        return $id;
    }
    public function projection(int $viewer):array{
        return $this->project($viewer,null);
    }
    private function project(int $viewer,?array $broadcast):array{
        $viewerRow=$this->pg($viewer);$own=$this->existing('trainer',$viewer);
        $runtime=$this->one('SELECT default_movement_mode FROM location_runtime WHERE campaign_id=?',[$this->scope]);
        $out=['ok'=>true,'current'=>null,'movementMode'=>LocationRules::effectiveMode($runtime['default_movement_mode'],$own['movement_mode_override']??null),'location'=>null,'map'=>null,'presences'=>[],'pois'=>[],'links'=>[],'squad'=>[],'requests'=>[],'loot'=>[]];
        $plan=null;
        if($broadcast!==null){
            $out['movementMode']='locked';
            $l=$this->row('locations',(int)$broadcast['locationId']);
            $mapId=(int)$broadcast['mapId'];
            $m=$this->row('location_maps',$mapId);
            if(!$this->compatible((int)$l['id'],(int)$m['location_id'],$this->indexed('locations')))
                throw new ApiProblem(404,'MAP_NOT_AVAILABLE');
            if($own&&$own['location_id']!==null){
                $physical=$this->row('locations',(int)$own['location_id']);
                if($this->flag('location',$physical,$viewer))$out['physicalLocation']=$physical['public_name']?:$physical['name'];
            }
            $out['location']=['id'=>(int)$l['id'],'name'=>$l['public_name']?:$l['name'],'description'=>$l['description']];
            $plan=$this->mapPlan($viewer,$m,(int)$l['id']);
            if($plan)$out['map']=['id'=>$mapId,'name'=>$m['name'],'width'=>$plan['width'],'height'=>$plan['height'],'obscured'=>!$this->meaningfulMap($plan)];
        }else{
            // Module affordances belong to the physical view only. Every write rechecks power and equipment.
            $out['dexLevel']=0;$out['dexMed']=false;
            try{
                \pokelar_device_require_power($this->pdo,$viewer,$this->scope);
                $out['dexLevel']=min(3,max(0,\pokelar_equipped_module_level($this->pdo,$viewer,'DEX',$this->scope)));
                if($out['dexLevel']>0)$out['dexMed']=\pokelar_equipped_module_level($this->pdo,$viewer,'MED',$this->scope)>0;
            }catch(\DomainException $e){}
            $out['requests']=array_map(static fn($r)=>['id'=>(int)$r['id'],'type'=>$r['action_type'],'status'=>$r['status']],$this->rows('SELECT id,action_type,status FROM location_action_requests WHERE campaign_id=? AND requester_trainer_id=? ORDER BY id DESC LIMIT 100',[$this->scope,$viewer]));
            foreach($this->rows('SELECT p.id,p.name,p.species_name,p.species_id,p.dex_number,p.sprite_url,lp.pokemon_mode,lp.revision,lp.public_key FROM trainer_pokemon p LEFT JOIN location_positions lp ON lp.pokemon_id=p.id AND lp.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.trainer_id=? AND p.is_reserve=0 ORDER BY p.id',[$this->scope,$viewer]) as $p)$out['squad'][]=['pokemonId'=>(int)$p['id'],'name'=>$p['name'],'species'=>$p['species_name'],'avatarUrl'=>$this->pokemonAvatar($p),'publicKey'=>$p['public_key'],'mode'=>$p['pokemon_mode'],'positionRevision'=>$p['revision']===null?null:(int)$p['revision']];
            try{$this->battleGuard('trainer',$viewer);}catch(ApiProblem $e){if($e->problem!=='SUBJECT_IN_BATTLE')throw $e;$out['movementMode']='locked';$out['suspended']=true;}
            if(!$own||$own['location_id']===null)return ['dto'=>$out,'plan'=>null];
            $l=$this->row('locations',(int)$own['location_id']);
            if(!$this->flag('location',$l,$viewer))return ['dto'=>$out,'plan'=>null];
            $out['current']=$this->position($own)+['positionRevision'=>(int)$own['revision']];
            $out['location']=['id'=>(int)$l['id'],'name'=>$l['public_name']?:$l['name'],'description'=>$l['description']];
            $mapId=$own['map_id']===null?null:(int)$own['map_id'];
            if($mapId!==null){
                $m=$this->row('location_maps',$mapId);
                if($this->compatible((int)$l['id'],(int)$m['location_id'],$this->indexed('locations')))$plan=$this->mapPlan($viewer,$m);
                if($plan)$out['map']=['id'=>$mapId,'name'=>$m['name'],'width'=>$plan['width'],'height'=>$plan['height'],'obscured'=>!$this->meaningfulMap($plan)];
            }
        }
        // A transfer can place the PG in a room without map coordinates.
        // Display its authorized local plan without inventing a position.
        if($mapId===null){
            foreach($this->rows('SELECT * FROM location_maps WHERE campaign_id=? AND location_id=? ORDER BY sort_order,id',[$this->scope,$l['id']]) as $candidate){
                $candidatePlan=$this->mapPlan($viewer,$candidate);if($candidatePlan===null)continue;
                $plan=$candidatePlan;$out['map']=['id'=>(int)$candidate['id'],'name'=>$candidate['name'],'width'=>$plan['width'],'height'=>$plan['height'],'obscured'=>!$this->meaningfulMap($plan)];break;
            }
        }
        if($broadcast===null&&$plan===null){$out['current']['mapId']=null;$out['current']['x']=null;$out['current']['y']=null;}
        // No remote live markers, even on a known shared floor. Hidden
        // polygons win at marker level as well as pixel level.
        $allowedPoint=static function(?array $p)use($plan):bool{
            if(!$p||$p['x']===null||!$plan)return false;$visible=$plan['coverage']==='full';
            foreach($plan['areas'] as $a)if(Geometry::contains($a['polygon'],['x'=>$p['x'],'y'=>$p['y']])){if(!$a['visible'])return false;$visible=true;}return $visible;
        };
        if(($out['current']['x']??null)!==null&&!$allowedPoint($out['current'])){$out['current']['x']=null;$out['current']['y']=null;}
        if(($out['current']['x']??null)!==null&&$this->avatarId($viewerRow)!==null)$out['selfAvatarUrl']='/api/locations/me/avatar/self';
        foreach($this->rows('SELECT * FROM location_positions WHERE campaign_id=? AND location_id=? AND (map_id <=> ?) ORDER BY id',[$this->scope,$l['id'],$mapId]) as $p){
            if(($broadcast===null&&(int)$p['trainer_id']===$viewer)||$p['pokemon_mode']==='ball')continue;
            $pos=$this->position($p);
            if($broadcast!==null&&!$allowedPoint($pos))continue;
            if($pos['x']!==null&&!$allowedPoint($pos))continue;
            $a=$this->acl('position',(int)$p['id'],$viewer);
            $visibility=LocationRules::visibility($p['default_visibility'],$a['visibility']??null,(bool)($a['identity_known']??false),(bool)($a['identity_masked']??false),true);
            if($visibility==='hidden')continue;
            $name=null;$avatar=null;$subjectKind=null;
            if($visibility==='identified'){
                $trainer=$p['trainer_id']!==null;
                $subject=$this->row($trainer?'trainers':'trainer_pokemon',(int)($p['trainer_id']??$p['pokemon_id']));
                $name=$subject['name'];
                $subjectKind=$trainer?($subject['trainer_type']==='PG'?'pg':'png'):'pokemon';
                if($pos['x']!==null)$avatar=$trainer?($this->avatarId($subject)!==null?($broadcast===null?'/api/locations/me/avatar/':'/api/locations/silph-live/avatar/').$p['public_key']:null):$this->pokemonAvatar($subject);
            }
            $marker=LocationRules::marker($pos+['publicKey'=>$p['public_key'],'mode'=>$p['pokemon_mode']],$visibility,$a['anonymous_kind_override']??$p['anonymous_kind'],$name,$avatar);
            if($marker){if($subjectKind!==null)$marker['subjectKind']=$subjectKind;$out['presences'][]=$marker;}
        }
        foreach($this->rows('SELECT * FROM location_pois WHERE campaign_id=? AND location_id=? AND (map_id IS NULL OR map_id <=> ?)',[$this->scope,$l['id'],$mapId]) as $p)if($this->flag('poi',$p,$viewer)){
            $x=$p['x']===null?null:(float)$p['x'];$y=$p['y']===null?null:(float)$p['y'];if($x!==null&&!$allowedPoint(['x'=>$x,'y'=>$y]))continue;
            $entity=\pokelar_entity_for_poi($this->pdo,$this->scope,(int)$p['id']);
            $summary=$entity?\pokelar_entity_public_state($entity):null;
            $ctx=['campaignId'=>$this->scope,'trainerId'=>$viewer];
            if($summary&&$broadcast===null){
                $actions=\pokelar_entity_visible_actions($this->pdo,$ctx,$entity);
                $summary['interactions']=$actions;
                if($entity['category']==='container'){
                    $state=\pokelar_entity_state('container',json_decode($entity['state_json'],true,512,JSON_THROW_ON_ERROR));
                    $summary['containerAccessible']=$state['access']==='free'&&$state['integrity']!=='destroyed';
                }
                if($entity['category']==='machine')$summary['machineAvailability']=\pokelar_entity_machine_availability($this->pdo,$ctx,$entity,$actions);
            }
            if($broadcast!==null&&($plan===null||($x===null&&!$this->meaningfulMap($plan))))continue;
            $out['pois'][]=['id'=>(int)$p['id'],'name'=>$p['name'],'description'=>$p['description'],'stateLabel'=>$summary?$summary['stateLabel']:$p['state_label'],'x'=>$x,'y'=>$y,'actions'=>[],...($summary?['entity'=>$summary]:[])];
        }
        if($broadcast!==null)return ['dto'=>$out,'plan'=>$plan];
        $visiblePoi=array_column($out['pois'],null,'id');
        foreach($this->rows('SELECT * FROM location_links WHERE campaign_id=? AND (from_location_id=? OR (is_bidirectional=1 AND to_location_id=?))',[$this->scope,$l['id'],$l['id']]) as $p)if($this->flag('link',$p,$viewer)){
            $side=(int)$p['from_location_id']===(int)$l['id']?'from':'to';
            if($p[$side.'_map_id']!==null&&(int)$p[$side.'_map_id']!==$mapId)continue;
            $x=$p[$side.'_x']===null?null:(float)$p[$side.'_x'];$y=$p[$side.'_y']===null?null:(float)$p[$side.'_y'];if($x!==null&&!$allowedPoint(['x'=>$x,'y'=>$y]))continue;
            $controller=(int)($p['controller_poi_id']??0);
            $door=($visiblePoi[$controller]['entity']['category']??null)==='door';
            $out['links'][]=['id'=>(int)$p['id'],...($door?['doorPoiId'=>$controller]:[]),'name'=>$p['name'],'accessState'=>$this->linkAccessAllowed($p,$viewer)?\pokelar_entity_link_access($this->pdo,$this->scope,$p):'blocked','minAccessLevel'=>(int)($p['min_access_level']??0),'accessDenied'=>!$this->linkAccessAllowed($p,$viewer),'x'=>$x,'y'=>$y];
        }
        // Loot without POI retains legacy room-level visibility; associated loot
        // is visible only with its authorized POI, never via an item ID alone.
        foreach($this->rows('SELECT id,item_id,item_name,quantity,poi_id FROM location_loot WHERE location_id=? AND is_collected=0 AND quantity>0 ORDER BY id',[$l['id']]) as $loot){
            $poi=$loot['poi_id']===null?null:($visiblePoi[(int)$loot['poi_id']]??null);
            if($loot['poi_id']!==null&&$poi===null)continue;
            $container=($poi['entity']['category']??null)==='container';
            // The same authorized projection is re-evaluated at request and approval.
            // Never disclose item names, quantities or IDs for locked containers.
            if($container&&!($poi['entity']['containerAccessible']??false))continue;
            if($loot['item_id']!==null&&!\pokelar_cam_item_access($this->pdo,$this->ctx,$loot['item_id'],false,true))continue;
            $out['loot'][]=['id'=>(int)$loot['id'],'name'=>$loot['item_name'],'quantity'=>(int)$loot['quantity'],'poiId'=>$loot['poi_id']===null?null:(int)$loot['poi_id'],...($container?['inContainer'=>true]:[])];
        }
        return ['dto'=>$out,'plan'=>$plan];
    }
    /** Resolve an avatar only from the CURRENT authorized projection. Never
     * accept trainer/asset IDs from a player's request, including stale markers. */
    public function portraitAsset(int $viewer,string $key,?array $broadcast=null):?array{
        $dto=$this->project($viewer,$broadcast)['dto'];
        if($key==='self'){
            if(!isset($dto['selfAvatarUrl']))return null;
            $trainer=$this->pg($viewer);
        }else{
            $allowed=false;
            foreach($dto['presences'] as $marker)
                if($marker['publicKey']===$key&&$marker['visibility']==='identified'&&$marker['x']!==null&&
                    ($marker['avatarUrl']??null)===($broadcast===null?'/api/locations/me/avatar/':'/api/locations/silph-live/avatar/').$key){$allowed=true;break;}
            if(!$allowed)return null;
            $position=$this->one('SELECT trainer_id FROM location_positions WHERE campaign_id=? AND public_key=?',[$this->scope,$key]);
            if(empty($position['trainer_id']))return null;
            $trainer=$this->row('trainers',(int)$position['trainer_id']);
        }
        $asset=$this->avatarId($trainer);
        return $asset===null||!empty($trainer['is_archived'])?null:['assetId'=>$asset,'trainerId'=>(int)$trainer['id']];
    }
    // D13: prepare existing sheets from physical presences; do not create an
    // independent encounter engine or infer teams/visibility from exploration.
    public function prepareBattle(array $body,array $actor):array{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false))throw new ApiProblem(403,'MASTER_REQUIRED');
        if(array_diff(array_keys($body),['expectedRevision','name','participants'])||!is_int($body['expectedRevision']??null)||!is_string($body['name']??null)||!is_array($body['participants']??null)||!array_is_list($body['participants'])||count($body['participants'])<2||count($body['participants'])>80)throw new \InvalidArgumentException('INVALID_LINEUP');
        if((int)$this->one('SELECT revision FROM location_runtime WHERE campaign_id=?',[$this->scope])['revision']!==$body['expectedRevision'])throw new ApiProblem(409,'STALE_SCENE');
        $plan=[];$seen=[];$room=null;
        foreach($body['participants'] as $entry){
            if(!is_array($entry)||array_diff(array_keys($entry),['positionId','team'])||!is_string($entry['team']??null)||trim($entry['team'])===''||mb_strlen($entry['team'])>40)throw new \InvalidArgumentException('INVALID_LINEUP');
            $pid=ArchiveInput::id($entry['positionId']??null);if(isset($seen[$pid]))throw new \InvalidArgumentException('DUPLICATE_SUBJECT');$seen[$pid]=true;
            $p=$this->row('location_positions',$pid);
            if($p['location_id']===null||$p['pokemon_mode']==='ball')throw new ApiProblem(409,'NOT_PRESENT');
            $room??=(int)$p['location_id'];if($room!==(int)$p['location_id'])throw new ApiProblem(409,'DIFFERENT_ROOMS');
            $kind=$p['trainer_id']!==null?'trainer':'pokemon';$id=(int)($p['trainer_id']??$p['pokemon_id']);$s=$this->subject($kind,$id);
            $owner=$kind==='pokemon'&&$s['trainer_id']!==null?(int)$s['trainer_id']:null;
            $this->battleGuard($kind,$id,$owner);
            // Reject participants already assigned to an open draft, too.
            foreach($this->rows("SELECT state_json FROM battle_encounters WHERE campaign_id=? AND status='draft'",[$this->scope]) as $b)
                foreach(json_decode($b['state_json'],true,512,JSON_THROW_ON_ERROR)['participants']??[] as $m)
                    if(($m['kind']??null)===$kind&&(int)($m['sourceId']??0)===$id)throw new ApiProblem(409,'SUBJECT_IN_DRAFT');
            $plan[]=['kind'=>$kind,'sourceId'=>$id,'team'=>trim($entry['team']),'visible'=>false];
        }
        [, $created]=\pokelar_cam_battle_service($this->pdo,$this->ctx,$actor,'POST','/battle',['name'=>$body['name']]);
        $battle=(int)$created['id'];
        foreach($plan as $entry)\pokelar_cam_battle_service($this->pdo,$this->ctx,$actor,'POST','/battle/'.$battle,['action'=>'add','requestId'=>bin2hex(random_bytes(16))]+$entry);
        // Origin is a server-owned draft constraint, not a second map or
        // a player-editable battle setting. Store under the same CAM lock.
        $row=\pokelar_cam_battle_row($this->pdo,$this->scope,$battle);
        $state=\pokelar_cam_battle_draft($this->pdo,$row,$this->scope);
        $state['locationOriginId']=$room;
        // COM-25: snapshot the authorised room and canonical campaign clock.
        // Private Master suggestion, not a field effect or automatic revelation.
        $location=$this->row('locations',$room);
        $env=($location['battle_environments_json']??null)===null?null:ArchiveInput::battleEnvironments(json_decode($location['battle_environments_json'],true,512,JSON_THROW_ON_ERROR));
        $clock=\pokelar_campaign_lock($this->pdo,$this->scope);
        $state['locationContext']=['naturalEnvironments'=>$env,'campaignHour'=>isset($clock['campaign_hour'])?(int)$clock['campaign_hour']:null];
        $this->exec('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE campaign_id=? AND id=?',[json_encode($state,JSON_THROW_ON_ERROR),$this->scope,$battle]);
        $this->bump();return ['ok'=>true,'battleId'=>$battle,'status'=>'draft','locationContext'=>$state['locationContext']];
    }
    // A single mask policy for current and previously visited maps. A known
    // map is not permission to read hidden rooms or live presences remotely.
    private function mapPlan(int $viewer,array $m,?int $sharedLocation=null):?array{
        $mapVisible=$sharedLocation===null?$this->flag('map',$m,$viewer):
            ($this->acl('map',(int)$m['id'],$viewer)['visibility']??'identified')==='identified';
        if(!$mapVisible||$m['asset_id']===null||$m['width_px']===null||$m['height_px']===null)return null;
        $locations=$this->indexed('locations');$owner=$locations[$m['location_id']]??null;
        if(!$owner)return null;
        $coverage=$m['initial_visibility']==='full'&&($sharedLocation===(int)$owner['id']||$this->flag('location',$owner,$viewer))?'full':'partial';
        $areas=[];$mapped=[];
        foreach($this->rows('SELECT * FROM location_map_areas WHERE campaign_id=? AND map_id=? ORDER BY id',[$this->scope,$m['id']]) as $a){
            $room=$locations[$a['location_id']]??null;
            if(!$room||!$this->compatible((int)$room['id'],(int)$m['location_id'],$locations))throw new ApiProblem(409,'INVALID_MAP_CONTEXT');
            $visible=$this->flag('location',$room,$viewer)&&$this->flag('area',$a,$viewer);
            $areas[]=['polygon'=>Geometry::polygon(json_decode($a['polygon_json'],true,512,JSON_THROW_ON_ERROR)),'visible'=>$visible];$mapped[(int)$a['location_id']]=true;
        }
        // Unmapped child records have no pixels on this plan. They must not
        // blank an explicitly full map; mapped hidden polygons remain masked.
        return ['assetId'=>(int)$m['asset_id'],'width'=>(int)$m['width_px'],'height'=>(int)$m['height_px'],'coverage'=>$coverage,'areas'=>$areas];
    }
    private function meaningfulMap(?array $plan):bool{
        return $plan!==null&&($plan['coverage']==='full'||in_array(true,array_column($plan['areas'],'visible'),true));
    }
    private function rememberMap(int $viewer,?array $before,array $after):void{
        if(!$before||$before['map_id']===null||$before['location_id']===null||(int)$before['map_id']===$after['mapId'])return;
        if(!$this->flag('location',$this->row('locations',(int)$before['location_id']),$viewer))return;
        $map=$this->row('location_maps',(int)$before['map_id']);
        if(!$this->meaningfulMap($this->mapPlan($viewer,$map)))return;
        $this->exec("INSERT INTO location_visibility(campaign_id,viewer_trainer_id,map_id,map_visited) VALUES(?,?,?,1) ON DUPLICATE KEY UPDATE map_visited=1",[$this->scope,$viewer,$map['id']]);
    }
    public function mapHistory(?int $mapId=null):array{
        $viewer=$this->player();$enabled=\pokelar_equipped_module_level($this->pdo,$viewer,'MAP',$this->scope)>0;
        if(!$enabled){if($mapId!==null)throw new ApiProblem(404,'MAP_NOT_AVAILABLE');return ['equipped'=>false,'maps'=>[]];}
        $current=$this->existing('trainer',$viewer);
        // User-approved revision: MAP exposes all pixels of the physically
        // current authorized plan, never the live scene or hidden records.
        $maps=[];
        if($current&&$current['map_id']!==null&&$current['location_id']!==null){
            $m=$this->row('location_maps',(int)$current['map_id']);
            $room=$this->row('locations',(int)$current['location_id']);
            if($this->flag('location',$room,$viewer)&&$this->compatible((int)$room['id'],(int)$m['location_id'],$this->indexed('locations'))&&($plan=$this->mapPlan($viewer,$m))!==null){
                $plan['coverage']='full';$plan['areas']=[];
                $dto=['id'=>(int)$m['id'],'name'=>$m['name'],'width'=>$plan['width'],'height'=>$plan['height'],'current'=>true];
                if($mapId===(int)$m['id'])return ['map'=>$dto,'plan'=>$plan];
                $maps[]=$dto;
            }
        }
        foreach($this->rows("SELECT m.* FROM location_maps m JOIN location_visibility v ON v.map_id=m.id AND v.campaign_id=m.campaign_id WHERE m.campaign_id=? AND v.viewer_trainer_id=? AND v.map_visited=1 ORDER BY m.sort_order,m.id",[$this->scope,$viewer]) as $m){
            if($current&&$current['map_id']!==null&&(int)$m['id']===(int)$current['map_id'])continue;
            if($mapId!==null&&(int)$m['id']!==$mapId)continue;
            $plan=$this->mapPlan($viewer,$m);
            if(!$this->meaningfulMap($plan))continue;
            $dto=['id'=>(int)$m['id'],'name'=>$m['name'],'width'=>$plan['width'],'height'=>$plan['height'],'current'=>false];
            if($mapId!==null)return ['map'=>$dto,'plan'=>$plan];
            $maps[]=$dto;
        }
        if($mapId!==null)throw new ApiProblem(404,'MAP_NOT_AVAILABLE');
        return ['equipped'=>true,'maps'=>$maps];
    }
    /** Canonical capture already persisted by the battle service. */
    public function captured(int $pokemon,int $owner):void{
        $this->battleExit('pokemon',$pokemon,'captured',$owner);
    }
    /**
     * D15 internal adapter, never a player or Master HTTP command. Caller must
     * supply a resolved canonical outcome inside the CAM write transaction.
     * Do not infer exits from active/inArena, HP, or an ended battle.
     * Scoped Pokemon execution is still gated; only manual capture calls
     * this in live runtime until the engine hooks are converted.
     */
    public function battleExit(string $kind,int $id,string $outcome,?int $owner=null):void{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false))throw new ApiProblem(403,'MASTER_REQUIRED');
        if(!in_array($kind,['trainer','pokemon'],true)||!in_array($outcome,['captured','recalled','fled','ko','remains'],true))
            throw new \InvalidArgumentException('INVALID_BATTLE_OUTCOME');
        if($kind==='pokemon'){
            $r=$this->row('trainer_pokemon',$id);
            $actual=$r['trainer_id']===null?null:(int)$r['trainer_id'];
            if($owner!==$actual||in_array($outcome,['captured','recalled'],true)&&$owner===null)
                throw new ApiProblem(409,'BATTLE_OWNER_MISMATCH');
        }else{
            $r=$this->row('trainers',$id);
            if($owner!==null||in_array($outcome,['captured','recalled'],true)||$r['is_archived'])
                throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
        }
        // D15: KO and still on the field are not movement events.
        if(in_array($outcome,['ko','remains'],true))return;
        $old=$this->existing($kind,$id);
        $empty=LocationRules::position([]);
        if(in_array($outcome,['captured','recalled'],true)){
            if($old&&$this->position($old)===$empty&&$old['pokemon_mode']==='ball')return;
            $this->put('pokemon',$id,$empty,'ball');$this->bump();return;
        }
        // D15 explicitly covers fleeing Pokemon and NPCs, not an automatic
        // destination for a fleeing PG. Retain the identity and visibility row.
        if($kind==='trainer'){
            if($r['trainer_type']!=='PNG')throw new ApiProblem(409,'BATTLE_EXIT_REQUIRES_MASTER_POSITION');
            if($this->one("SELECT lp.id FROM location_positions lp JOIN trainer_pokemon p ON p.id=lp.pokemon_id AND p.campaign_id=lp.campaign_id WHERE lp.campaign_id=? AND p.trainer_id=? AND lp.pokemon_mode='follow' LIMIT 1",[$this->scope,$id]))
                throw new ApiProblem(409,'RESOLVE_FOLLOWERS_FIRST');
        }
        if(!$old||$this->position($old)===$empty&&$old['pokemon_mode']===null)return;
        if($old['pokemon_mode']==='ball')throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
        $this->put($kind,$id,$empty,null);$this->bump();
    }
    /**
     * Consume fresh engine output only, never HTTP fields or historical journal
     * entries. Resolve participant keys against the locked canonical roster.
     * The caller owns the transaction and rolls it back on any failure.
     */
    public function applyResolvedBattleExits(array $state,array $entry):void{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false))throw new ApiProblem(403,'MASTER_REQUIRED');
        $events=$entry['details']['locationExits']??[];
        if($events===[])return;
        if(($entry['kind']??null)!=='resolve'||($entry['decision']??null)!=='confirm'||!is_array($events)||!array_is_list($events)||count($events)>80)
            throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
        $plan=[];
        foreach($events as $event){
            if(!is_array($event)||array_diff(array_keys($event),['key','outcome','ownerId'])||!is_string($event['key']??null)||
                !in_array($event['outcome']??null,['captured','recalled','fled'],true))
                throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            $m=$state['participants'][$event['key']]??null;
            if(!is_array($m)||!in_array($m['kind']??null,['trainer','pokemon'],true)||!is_int($m['sourceId']??null)||$m['sourceId']<1)
                throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            $kind=$m['kind'];$id=$m['sourceId'];$outcome=$event['outcome'];$owner=null;
            if($kind==='pokemon'){
                if(($m['pokemonId']??null)!==$id)throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
                $owner=$outcome==='captured'?($event['ownerId']??null):($m['trainerId']??null);
                if($owner!==null&&(!is_int($owner)||$owner<1)||$outcome==='captured'&&$owner===null||
                    $outcome!=='captured'&&array_key_exists('ownerId',$event))
                    throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            }else{
                if($outcome!=='fled'||array_key_exists('ownerId',$event)||($m['trainerId']??null)!==$id)
                    throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
                $trainer=$this->row('trainers',$id);
                // D15 does not prescribe a physical destination for a fleeing PG.
                if($trainer['trainer_type']==='PG')continue;
            }
            $subject=$kind.':'.$id;$command=[$kind,$id,$outcome,$owner];
            if(isset($plan[$subject])&&$plan[$subject]!==$command)throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            $plan[$subject]=$command;
        }
        foreach($plan as $command)$this->battleExit(...$command);
    }
    /**
     * C10/C11/F20: only an explicit resolved deployment may release a known
     * ball. A previously placed Pokemon stays where it is; an unconfigured
     * subject is not automatically placed. No discovery or visibility grant.
     */
    public function applyResolvedBattleEntries(array $state,array $entry):void{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false))throw new ApiProblem(403,'MASTER_REQUIRED');
        $events=$entry['details']['locationEntries']??[];
        if($events===[])return;
        if(($entry['kind']??null)!=='resolve'||($entry['decision']??null)!=='confirm'||!is_array($events)||!array_is_list($events)||count($events)>80)
            throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
        $room=$state['locationOriginId']??null;
        if($room!==null&&(!is_int($room)||$room<1))throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
        $plan=[];
        foreach($events as $event){
            if(!is_array($event)||array_keys($event)!==['key']||!is_string($event['key']))throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            $m=$state['participants'][$event['key']]??null;
            if(!is_array($m)||($m['kind']??null)!=='pokemon'||!is_int($m['sourceId']??null)||$m['sourceId']<1||
                ($m['pokemonId']??null)!==$m['sourceId']||!is_int($m['trainerId']??null)||$m['trainerId']<1||($m['active']??null)!==true)
                throw new ApiProblem(409,'INVALID_BATTLE_OUTCOME');
            $id=$m['sourceId'];$owner=$m['trainerId'];$r=$this->subject('pokemon',$id);
            if((int)$r['trainer_id']!==$owner)throw new ApiProblem(409,'BATTLE_OWNER_MISMATCH');
            $trainer=$this->existing('trainer',$owner);$old=$this->existing('pokemon',$id);
            if(!$trainer||$trainer['location_id']===null){
                if($room!==null||($old&&$old['location_id']!==null))throw new ApiProblem(409,'BATTLE_POSITION_REQUIRED');
                continue;
            }
            $p=$this->position($trainer);
            if($room!==null&&$p['locationId']!==$room)throw new ApiProblem(409,'BATTLE_POSITION_REQUIRED');
            if(!$old||$old['pokemon_mode']===null){
                if($room!==null)throw new ApiProblem(409,'BATTLE_POSITION_REQUIRED');
                continue;
            }
            if($old['pokemon_mode']!=='ball'){
                if((int)$old['location_id']!==$p['locationId'])throw new ApiProblem(409,'BATTLE_REMOTE_POKEMON');
                continue;
            }
            $plan[$id]=$this->checkedPosition($p);
        }
        foreach($plan as $id=>$p){$this->put('pokemon',$id,$p,'follow');$this->bump();}
    }
    /**
     * L7 presence contract for R04/R04-D (E16/E17/H2).
     * Internal, read-only, called inside the verified CAM transaction.
     * This is a prerequisite, NOT an entity action or permission to operate
     * a terminal, distribution service, device or linked door.
     * No distance, discovery, stock, item or battle writes are performed.
     */
    public function interactionPresence(int $poiId,?int $pokemonId=null):array{
        $viewer=$this->player();
        $owner=$this->existing('trainer',$viewer);
        $poi=$this->one('SELECT id,location_id,default_visible FROM location_pois WHERE campaign_id=? AND id=?',[$this->scope,$poiId]);
        if(!$owner||$owner['location_id']===null||!$poi||(int)$owner['location_id']!==(int)$poi['location_id'])
            throw new ApiProblem(403,'ACTION_DENIED');
        $this->battleGuard('trainer',$viewer);
        // Same authorisation as the actual scene, including map selection
        // and hidden polygons. A guessed visible-flag POI is not sufficient.
        $scene=$this->projection($viewer)['dto'];
        if(!$scene['current']||!in_array($poiId,array_column($scene['pois'],'id'),true))
            throw new ApiProblem(403,'ACTION_DENIED');
        $subject=$owner;$kind='trainer';$id=$viewer;
        if($pokemonId!==null){
            $pokemon=$this->one('SELECT id FROM trainer_pokemon WHERE campaign_id=? AND id=? AND trainer_id=? AND is_reserve=0',[$this->scope,$pokemonId,$viewer]);
            $position=$pokemon?$this->existing('pokemon',$pokemonId):null;
            if(!$position||$position['location_id']===null||(int)$position['location_id']!==(int)$poi['location_id']||
                !in_array($position['pokemon_mode'],['follow','stay'],true))
                throw new ApiProblem(403,'ACTION_DENIED');
            $this->battleGuard('pokemon',$pokemonId,$viewer);
            $subject=$position;$kind='pokemon';$id=$pokemonId;
        }
        // Device and Distribution callers use the PG (pokemonId=null).
        // A Pokemon can be the physical subject only; it cannot grant remote
        // terminal access or visibility. Domain permissions remain separate.
        return ['locationId'=>(int)$poi['location_id'],'poiId'=>(int)$poi['id'],
            'trainerId'=>$viewer,'subjectKind'=>$kind,'subjectId'=>$id,
            'positionId'=>(int)$subject['id'],'positionRevision'=>(int)$subject['revision']];
    }
    private function player():int{
        if(($this->ctx['role']??null)!=='trainer'||!isset($this->ctx['trainerId']))throw new ApiProblem(403,'TRAINER_REQUIRED');
        $viewer=(int)$this->ctx['trainerId'];$this->pg($viewer);return $viewer;
    }
    private function bump():void{$this->exec('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?',[$this->scope]);}
    private function requestRow(int $id):array{return $this->row('location_action_requests',$id);}
    private function receipt(array $r):array{return ['ok'=>true,'status'=>$r['status'],'requestId'=>(int)$r['id']];}
    private function availablePoint(array $plan,array $p):bool{
        $visible=$plan['coverage']==='full';
        foreach($plan['areas'] as $a)if(Geometry::contains($a['polygon'],$p)){if(!$a['visible'])return false;$visible=true;}return $visible;
    }
    private function targetPoint(int $viewer,array $owner,array $target):array{
        $scene=$this->projection($viewer);
        $map=$scene['dto']['map'];$plan=$scene['plan'];
        if(!$map||!$plan||$map['id']!==$target['mapId']||!$this->availablePoint($plan,['x'=>$target['x'],'y'=>$target['y']]))throw new ApiProblem(403,'ACTION_DENIED');
        // Until link/path integration is certified, clicks cannot cross physical
        // room boundaries. A different room requires a link or Master placement.
        return $this->checkedPosition(['locationId'=>(int)$owner['location_id'],...$target]);
    }
    /** Server-derived plan. No client-supplied actor, approval, room or item scope. */
    private function evaluate(int $viewer,array $p,bool $approved):array{
        $this->pg($viewer);$owner=$this->existing('trainer',$viewer);
        if(!$owner||$owner['location_id']===null)throw new ApiProblem(403,'ACTION_DENIED');
        $this->battleGuard('trainer',$viewer);
        $scene=$this->projection($viewer)['dto'];$type=$p['type'];
        if(!$scene['current'])throw new ApiProblem(403,'ACTION_DENIED');
        $mode=$scene['movementMode'];$subject=$owner;$kind='trainer';$id=$viewer;$pm=null;$dest=null;$requires=false;$loot=null;
        if($type!=='collect_loot'&&$mode==='locked')throw new ApiProblem(403,'ACTION_DENIED');
        if($type==='move'){
            $dest=$this->targetPoint($viewer,$owner,$p['target']);
        }elseif($type==='transfer'){
            if(!in_array($p['linkId'],array_column($scene['links'],'id'),true))throw new ApiProblem(403,'ACTION_DENIED');
            $link=$this->row('location_links',$p['linkId']);
            $side=(int)$link['from_location_id']===(int)$owner['location_id']?'from':'to';$other=$side==='from'?'to':'from';
            if(!$this->linkAccessAllowed($link,$viewer))throw new ApiProblem(403,'ACCESS_LEVEL_REQUIRED');
            if(\pokelar_entity_link_access($this->pdo,$this->scope,$link)!=='available'||$side==='to'&&!$link['is_bidirectional'])throw new ApiProblem(409,'LINK_BLOCKED');
            if($link[$side.'_map_id']!==null&&(int)$link[$side.'_map_id']!==(int)$owner['map_id'])throw new ApiProblem(403,'ACTION_DENIED');
            $dest=$this->checkedPosition(['locationId'=>(int)$link[$other.'_location_id'],'mapId'=>$link[$other.'_map_id']===null?null:(int)$link[$other.'_map_id'],'x'=>$link[$other.'_x']===null?null:(float)$link[$other.'_x'],'y'=>$link[$other.'_y']===null?null:(float)$link[$other.'_y']]);
            $room=$this->row('locations',$dest['locationId']);
            // Master may authorize an unknown but published destination. A
            // draft or live discovery veto is not automatically undone.
            if(!$room['is_published'])throw new ApiProblem(403,'ACTION_DENIED');
            $requires=(bool)$link['requires_master_approval']||trim((string)$link['requirements_note'])!==''||!$this->flag('location',$room,$viewer);
            if($dest['mapId']!==null&&!$this->flag('map',$this->row('location_maps',$dest['mapId']),$viewer))$requires=true;
        }elseif($type==='pokemon_command'){
            $kind='pokemon';$id=$p['pokemonId'];
            $pokemon=$this->one('SELECT id,trainer_id FROM trainer_pokemon WHERE id=? AND campaign_id=? AND trainer_id=? AND is_reserve=0',[$id,$this->scope,$viewer]);
            if(!$pokemon)throw new ApiProblem(403,'ACTION_DENIED');
            $this->battleGuard($kind,$id,$viewer);
            $subject=$this->existing($kind,$id);if(!$subject)throw new ApiProblem(403,'ACTION_DENIED');
            $target=$p['command']==='goto'?$this->targetPoint($viewer,$owner,$p['target']):null;
            $plan=LocationRules::pokemonPlan($p['command'],$subject['pokemon_mode'],$this->position($subject),$this->position($owner),$target,true,false,$approved?'free':$mode,$approved);
            if($plan['disposition']==='denied')throw new ApiProblem(403,'ACTION_DENIED');
            $requires=$plan['disposition']==='pending';
            // Obtain the canonical effect for the pending receipt without
            // applying it. Approval will evaluate again, including remote state.
            if($requires)$plan=LocationRules::pokemonPlan($p['command'],$subject['pokemon_mode'],$this->position($subject),$this->position($owner),$target,true,false,'free',true);
            if($plan['disposition']!=='apply')throw new ApiProblem(403,'ACTION_DENIED');
            $pm=$plan['mode'];$dest=$plan['position'];
        }elseif($type==='collect_loot'){
            if(!in_array($p['lootId'],array_column($scene['loot'],'id'),true))throw new ApiProblem(403,'ACTION_DENIED');
            $loot=$this->one('SELECT ll.* FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE ll.id=? AND l.campaign_id=? FOR UPDATE',[$p['lootId'],$this->scope]);
            if(!$loot||$loot['is_collected']||(int)$loot['quantity']<1)throw new ApiProblem(409,'LOOT_NOT_AVAILABLE');
            if($loot['item_id']!==null&&!\pokelar_cam_item_access($this->pdo,$this->ctx,$loot['item_id'],false,true))throw new ApiProblem(409,'LOOT_NOT_AVAILABLE');
            $dest=['locationId'=>(int)$loot['location_id'],'mapId'=>null,'x'=>null,'y'=>null];$requires=true;
        }
        if((int)$subject['revision']!==$p['expectedPositionRevision'])throw new ApiProblem(409,'STALE_POSITION');
        return ['subject'=>(int)$subject['id'],'kind'=>$kind,'id'=>$id,'mode'=>$pm,'dest'=>$dest,'loot'=>$loot,'pending'=>!$approved&&($requires||$mode==='request')];
    }
    private function applyPlan(array $plan,int $viewer,int $request):void{
        $this->applyingRequest=$request;
        try{
            if($plan['loot']!==null){
                if(($this->ctx['role']??null)!=='master')throw new ApiProblem(403,'MASTER_REQUIRED');
                \pokelar_cam_location_grant($this->pdo,$this->ctx,['id'=>$this->ctx['userId'],'role'=>'master'],$viewer,(int)$plan['loot']['id']);
                // Other requests for the same object cannot be approved later.
                $this->exec("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND loot_id=? AND status='pending' AND id<>?",[$this->scope,$plan['loot']['id'],$request]);
            }else{
                $this->place(['kind'=>$plan['kind'],'ids'=>[$plan['id']],'position'=>$plan['dest'],'pokemonMode'=>$plan['mode']]);
            }
        }finally{$this->applyingRequest=null;}
    }
    private function finish(int $id,string $status,?int $master):array{
        if($this->exec("UPDATE location_action_requests SET status=?,resolved_by_user_id=?,resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND id=? AND status='pending'",[$status,$master,$this->scope,$id])!==1)throw new ApiProblem(409,'REQUEST_CONFLICT');
        $this->bump();return $this->receipt($this->requestRow($id));
    }
    private function requestIdentity(int $viewer,?string $origin=null):array{
        $origin??=(string)($this->ctx['userId']??'');if($origin==='')throw new ApiProblem(403,'ACTION_DENIED');
        $rows=$this->rows("SELECT u.id,u.auth_revision,m.revision,c.lifecycle_revision FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id JOIN campaign_config c ON c.id=m.campaign_id WHERE m.campaign_id=? AND m.trainer_id=? AND m.campaign_role='trainer' AND m.status='active' AND u.status='active' AND c.status='active' AND u.id=?",[$this->scope,$viewer,$origin]);
        if(count($rows)!==1)throw new ApiProblem(403,'ACTION_DENIED');$r=$rows[0];
        $id=(string)$r['id'];$revision=$r['auth_revision'].':'.$r['revision'].':'.$r['lifecycle_revision'];
        if($this->ctx['role']==='trainer'&&((string)($this->ctx['userId']??'')!==$id||isset($this->ctx['revision'])&&!hash_equals($this->ctx['revision'],$revision)))throw new ApiProblem(403,'ACTION_DENIED');
        return ['userId'=>$id,'revision'=>$revision];
    }
    public function submit(array $body):array{
        $viewer=$this->player();if(!($this->ctx['write']??false))throw new ApiProblem(403,'WRITE_REQUIRED');
        $in=ActionInput::parse($body);$p=$in['payload'];
        $old=$this->one('SELECT * FROM location_action_requests WHERE campaign_id=? AND requester_trainer_id=? AND request_key=?',[$this->scope,$viewer,$in['requestKey']]);
        if($old){$who=$this->requestIdentity($viewer);if((string)$old['requester_user_id']!==$who['userId']||!hash_equals((string)$old['requester_context_revision'],$who['revision'])||!hash_equals($old['payload_hash'],$in['payloadHash']))throw new ApiProblem(409,'REQUEST_CONFLICT');return $this->receipt($old);}
        $e=$this->evaluate($viewer,$p,false);$d=$e['dest'];$t=$p['target']??[];
        // For transfer, store the resolved destination. For move/goto store
        // original normalized point. On approval any changed transfer is stale.
        $identity=$this->requestIdentity($viewer);
        $this->exec('INSERT INTO location_action_requests(campaign_id,request_key,payload_hash,requester_trainer_id,subject_position_id,action_type,command,target_location_id,target_map_id,target_x,target_y,link_id,loot_id,expected_position_revision,requester_user_id,requester_context_revision) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',[$this->scope,$in['requestKey'],$in['payloadHash'],$viewer,$e['subject'],$p['type'],$p['command']??null,$d['locationId'],$t['mapId']??$d['mapId'],$t['x']??$d['x'],$t['y']??$d['y'],$p['linkId']??null,$p['lootId']??null,$p['expectedPositionRevision'],$identity['userId'],$identity['revision']]);
        $id=(int)$this->pdo->lastInsertId();
        if($e['pending']||$p['type']==='collect_loot'){$this->bump();return $this->receipt($this->requestRow($id));}
        $this->applyPlan($e,$viewer,$id);return $this->finish($id,'applied',null);
    }
    public function resolve(int $id,array $body):array{
        if(($this->ctx['role']??null)!=='master'||!($this->ctx['write']??false)||!isset($this->ctx['userId']))throw new ApiProblem(403,'MASTER_REQUIRED');
        if(array_diff(array_keys($body),['decision'])||!in_array($body['decision']??null,['approve','reject','cancel'],true))throw new \InvalidArgumentException('INVALID_DECISION');
        $r=$this->requestRow($id);if($r['status']!=='pending')return $this->receipt($r);
        $master=(int)$this->ctx['userId'];
        if($body['decision']!=='approve')return $this->finish($id,$body['decision']==='reject'?'rejected':'cancelled',$master);
        $viewer=(int)$r['requester_trainer_id'];
        try{$who=$this->requestIdentity($viewer,(string)$r['requester_user_id']);}catch(ApiProblem $e){return $this->finish($id,'cancelled',$master);}
        if((string)$r['requester_user_id']!==$who['userId']||!hash_equals((string)$r['requester_context_revision'],$who['revision']))return $this->finish($id,'cancelled',$master);
        $p=['type'=>$r['action_type'],'expectedPositionRevision'=>(int)$r['expected_position_revision']];
        if($p['type']==='transfer')$p['linkId']=(int)$r['link_id'];
        elseif($p['type']==='collect_loot')$p['lootId']=(int)$r['loot_id'];
        elseif($p['type']==='pokemon_command'){$p['command']=$r['command'];$p['pokemonId']=(int)$this->row('location_positions',(int)$r['subject_position_id'])['pokemon_id'];}
        if($p['type']==='move'||($p['command']??null)==='goto')$p['target']=['mapId'=>(int)$r['target_map_id'],'x'=>(float)$r['target_x'],'y'=>(float)$r['target_y']];
        $parsed=ActionInput::parse(['requestKey'=>$r['request_key']]+$p);
        if(!hash_equals($r['payload_hash'],$parsed['payloadHash']))throw new ApiProblem(409,'REQUEST_CONFLICT');
        try{$e=$this->evaluate($viewer,$parsed['payload'],true);}
        catch(ApiProblem|\InvalidArgumentException $x){return $this->finish($id,'cancelled',$master);}
        $dest=$e['dest'];$stored=LocationRules::position(['locationId'=>$r['target_location_id']===null?null:(int)$r['target_location_id'],'mapId'=>$r['target_map_id']===null?null:(int)$r['target_map_id'],'x'=>$r['target_x']===null?null:(float)$r['target_x'],'y'=>$r['target_y']===null?null:(float)$r['target_y']]);
        if($e['subject']!==(int)$r['subject_position_id']||$dest!==$stored)return $this->finish($id,'cancelled',$master);
        $this->applyPlan($e,$viewer,$id);return $this->finish($id,'applied',$master);
    }
}
