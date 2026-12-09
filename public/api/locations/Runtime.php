<?php
declare(strict_types=1);
namespace Pokelar\Locations;
require_once __DIR__.'/archive.php';
require_once __DIR__.'/DiscoveryRules.php';
require_once __DIR__.'/SceneProjection.php';
require_once __DIR__.'/MapRedaction.php';

/** One CAM root transaction for all scene state. No direct player writes here. */
final class Runtime {
    private string $scope;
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
        foreach($this->rows("SELECT state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('active','paused')",[$this->scope]) as $b){
            $state=json_decode($b['state_json'],true,512,JSON_THROW_ON_ERROR);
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
            $this->exec("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND subject_position_id=? AND status='pending'",[$this->scope,$old['id']]);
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
        foreach($plan as [$k,$id,$pos,$m,$r]){$old=$this->existing($k,$id);$this->put($k,$id,$pos,$m);if($k==='trainer'&&$r['trainer_type']==='PG')$this->discover($id,$pos,$old);}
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
    public function master():array{
        if(($this->ctx['role']??null)!=='master')throw new ApiProblem(403,'MASTER_REQUIRED');
        $r=$this->one('SELECT * FROM location_runtime WHERE campaign_id=?',[$this->scope]);
        return ['ok'=>true,'revision'=>(int)$r['revision'],'mode'=>$r['default_movement_mode'],'locations'=>$this->all('locations'),'maps'=>$this->all('location_maps'),'areas'=>$this->all('location_map_areas'),'pois'=>$this->all('location_pois'),'links'=>$this->all('location_links'),'positions'=>$this->all('location_positions'),'visibility'=>$this->all('location_visibility'),'trainers'=>$this->rows('SELECT id,name,trainer_type FROM trainers WHERE campaign_id=? AND is_archived=0 ORDER BY name,id',[$this->scope]),'pokemon'=>$this->rows('SELECT p.id,p.name,p.trainer_id FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.is_reserve=0 AND (p.trainer_id IS NULL OR t.is_archived=0) ORDER BY p.name,p.id',[$this->scope])];
    }
    /** Current context only. Never return an original asset URL or private rows. */
    public function projection(int $viewer):array{
        $this->pg($viewer);$own=$this->existing('trainer',$viewer);
        $runtime=$this->one('SELECT default_movement_mode FROM location_runtime WHERE campaign_id=?',[$this->scope]);
        $out=['ok'=>true,'current'=>null,'movementMode'=>LocationRules::effectiveMode($runtime['default_movement_mode'],$own['movement_mode_override']??null),'location'=>null,'map'=>null,'presences'=>[],'pois'=>[],'links'=>[],'squad'=>[],'requests'=>[]];
        foreach($this->rows('SELECT p.id,lp.pokemon_mode,lp.revision FROM trainer_pokemon p LEFT JOIN location_positions lp ON lp.pokemon_id=p.id AND lp.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.trainer_id=? AND p.is_reserve=0 ORDER BY p.id',[$this->scope,$viewer]) as $p)$out['squad'][]=['pokemonId'=>(int)$p['id'],'mode'=>$p['pokemon_mode'],'positionRevision'=>$p['revision']===null?null:(int)$p['revision']];
        if(!$own||$own['location_id']===null)return ['dto'=>$out,'plan'=>null];
        $l=$this->row('locations',(int)$own['location_id']);
        if(!$this->flag('location',$l,$viewer))return ['dto'=>$out,'plan'=>null];
        $out['current']=$this->position($own)+['positionRevision'=>(int)$own['revision']];
        $out['location']=['id'=>(int)$l['id'],'name'=>$l['public_name']?:$l['name'],'description'=>$l['description']];
        $plan=null;$mapId=$own['map_id']===null?null:(int)$own['map_id'];
        $locations=$this->indexed('locations');
        if($mapId!==null){
            $m=$this->row('location_maps',$mapId);
            if($this->flag('map',$m,$viewer)&&$m['asset_id']!==null&&$m['width_px']!==null&&$m['height_px']!==null&&$this->compatible((int)$l['id'],(int)$m['location_id'],$locations)){
                $coverage=$m['initial_visibility']==='full'?'full':'partial';
                $areas=[];$mapped=[];
                foreach($this->rows('SELECT * FROM location_map_areas WHERE campaign_id=? AND map_id=? ORDER BY id',[$this->scope,$mapId]) as $a){
                    $room=$locations[$a['location_id']]??null;
                    if(!$room||!$this->compatible((int)$room['id'],(int)$m['location_id'],$locations))throw new ApiProblem(409,'INVALID_MAP_CONTEXT');
                    $visible=$this->flag('location',$room,$viewer)&&$this->flag('area',$a,$viewer);
                    $polygon=Geometry::polygon(json_decode($a['polygon_json'],true,512,JSON_THROW_ON_ERROR));
                    $areas[]=['polygon'=>$polygon,'visible'=>(bool)$visible];$mapped[(int)$a['location_id']]=true;

                }
                // A hidden descendant without geometry cannot safely be masked
                // on a full image. Use only explicit visible polygons instead.
                foreach($locations as $rid=>$room)if($this->compatible((int)$rid,(int)$m['location_id'],$locations)&&!$this->flag('location',$room,$viewer)&&!isset($mapped[$rid]))$coverage='partial';
                $plan=['assetId'=>(int)$m['asset_id'],'width'=>(int)$m['width_px'],'height'=>(int)$m['height_px'],'coverage'=>$coverage,'areas'=>$areas];
                $out['map']=['id'=>$mapId,'name'=>$m['name'],'width'=>$plan['width'],'height'=>$plan['height']];
            }
        }
        if($plan===null){$out['current']['mapId']=null;$out['current']['x']=null;$out['current']['y']=null;}
        // No remote live markers, even on a known shared floor. Hidden
        // polygons win at marker level as well as pixel level.
        $allowedPoint=static function(?array $p)use($plan):bool{
            if(!$p||$p['x']===null||!$plan)return false;$visible=$plan['coverage']==='full';
            foreach($plan['areas'] as $a)if(Geometry::contains($a['polygon'],['x'=>$p['x'],'y'=>$p['y']])){if(!$a['visible'])return false;$visible=true;}return $visible;
        };
        if($out['current']['x']!==null&&!$allowedPoint($out['current'])){$out['current']['x']=null;$out['current']['y']=null;}
        foreach($this->rows('SELECT * FROM location_positions WHERE campaign_id=? AND location_id=? AND (map_id <=> ?) ORDER BY id',[$this->scope,$l['id'],$mapId]) as $p){
            if((int)$p['trainer_id']===$viewer||$p['pokemon_mode']==='ball')continue;
            $pos=$this->position($p);
            if($pos['x']!==null&&!$allowedPoint($pos))continue;
            $a=$this->acl('position',(int)$p['id'],$viewer);
            $visibility=LocationRules::visibility($p['default_visibility'],$a['visibility']??null,(bool)($a['identity_known']??false),(bool)($a['identity_masked']??false),true);
            if($visibility==='hidden')continue;
            $name=null;if($visibility==='identified'){
                $table=$p['trainer_id']!==null?'trainers':'trainer_pokemon';$sid=(int)($p['trainer_id']??$p['pokemon_id']);$name=$this->row($table,$sid)['name'];
            }
            $marker=LocationRules::marker($pos+['publicKey'=>$p['public_key'],'mode'=>$p['pokemon_mode']],$visibility,$a['anonymous_kind_override']??$p['anonymous_kind'],$name);
            if($marker)$out['presences'][]=$marker;
        }
        foreach($this->rows('SELECT * FROM location_pois WHERE campaign_id=? AND location_id=? AND (map_id IS NULL OR map_id <=> ?)',[$this->scope,$l['id'],$mapId]) as $p)if($this->flag('poi',$p,$viewer)){
            $x=$p['x']===null?null:(float)$p['x'];$y=$p['y']===null?null:(float)$p['y'];if($x!==null&&!$allowedPoint(['x'=>$x,'y'=>$y]))continue;
            $out['pois'][]=['id'=>(int)$p['id'],'name'=>$p['name'],'x'=>$x,'y'=>$y,'actions'=>[]];
        }
        foreach($this->rows('SELECT * FROM location_links WHERE campaign_id=? AND (from_location_id=? OR (is_bidirectional=1 AND to_location_id=?))',[$this->scope,$l['id'],$l['id']]) as $p)if($this->flag('link',$p,$viewer)){
            $side=(int)$p['from_location_id']===(int)$l['id']?'from':'to';
            if($p[$side.'_map_id']!==null&&(int)$p[$side.'_map_id']!==$mapId)continue;
            $x=$p[$side.'_x']===null?null:(float)$p[$side.'_x'];$y=$p[$side.'_y']===null?null:(float)$p[$side.'_y'];if($x!==null&&!$allowedPoint(['x'=>$x,'y'=>$y]))continue;
            $out['links'][]=['id'=>(int)$p['id'],'name'=>$p['name'],'accessState'=>$p['access_state'],'x'=>$x,'y'=>$y];
        }
        return ['dto'=>$out,'plan'=>$plan];
    }
}
