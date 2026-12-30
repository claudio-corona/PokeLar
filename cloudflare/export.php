<?php
// Offline source adapter ONLY. Never part of the Worker or the public directory.
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit;
umask(0077);
$api=dirname(__DIR__).'/public/api/';
foreach(['bootstrap','schema_migrator','schema_readiness','media_routes','db_ops','admin_routes','progression',
    'type_effectiveness','battle_routes','com_routes','synergy_routes','campaign_http','master_private_workspace',
    'campaign_device','campaign_camera','entity_machinery'] as $name)require_once $api.$name.'.php';
$cfg=pokelar_load_config();
$db=pokelar_get_pdo($cfg);
$db->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
$db->beginTransaction();
$dir=$argv[1]??'';
$defer=in_array('--defer-media',$argv,true);
$noFiles=$defer||in_array('--check-without-files',$argv,true);
$audioOnly=in_array('--audio-only',$argv,true);
$hasAudio=pokelar_table_exists($db,'campaign_audio_parts');
if(!str_starts_with($dir,'/')||file_exists($dir)||!mkdir($dir,0700)||!mkdir("$dir/objects",0700))
    throw new RuntimeException('Indica una nuova directory assoluta privata.');
$out=fopen("$dir/rows.partial",'xb');
$exportedArchiveDocuments=[];
function row(string $table,array $values):void{
    global $out;
    $line=json_encode([$table,array_values($values)],JSON_THROW_ON_ERROR)."\n";
    if(fwrite($out,$line)!==strlen($line))throw new RuntimeException('Esportazione incompleta.');
}
function blob(string $bytes):string{
    global $dir;
    $key=hash('sha256',$bytes);
    if(!is_file("$dir/objects/$key")&&file_put_contents("$dir/objects/$key",$bytes)!==strlen($bytes))
        throw new RuntimeException('File incompleto.');
    return 'pokelar/v1/'.$key;
}
function grantFile(array $ctx,string $path,array|string $data,string $mime='application/json'):void{
    $key=blob(is_array($data)?json_encode($data,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE):$data);
    row('resources',[$ctx['campaignId'],$ctx['userId'],$ctx['revision'],$path,$key,$mime]);
}
if(!$audioOnly){
foreach($db->query("SELECT id,dex_number,name,catalog_name,form_name,catalog_form_key='',gen FROM pokemon_species") as $species)row('species',$species);
foreach($db->query("SELECT id,campaign_name,status,lifecycle_revision FROM campaign_config WHERE status IN ('active','archived')") as $c){
    $c['lifecycle_revision']=(string)$c['lifecycle_revision'];
    row('campaigns',$c);
    $scope=$c['id'];
    foreach(pokelar_cam_http_peers($db,['campaignId'=>$scope]) as $t)
        row('trainers',[$scope,$t['id'],$t['name'],$t['trainerType'],$t['trnrCode'],$t['rank'],(int)pokelar_device_powered($db,$t['id'],$scope)]);
}
foreach($db->query("SELECT t.campaign_id,d.trainer_id,d.species_id,d.seen,d.caught,d.notes FROM trainer_pokedex d JOIN trainers t
    ON t.id=d.trainer_id AND t.is_archived=0 JOIN pokemon_species p ON p.id=d.species_id") as $entry)row('pokedex',$entry);
foreach($db->query("SELECT d.id,d.campaign_id,d.trainer_id,d.user_email,d.module_id,d.action_name,d.dice_count,d.results_json,d.successes,d.outcome,d.created_at
    FROM dice_roll_logs d JOIN campaign_config c ON c.id=d.campaign_id WHERE d.trainer_id IS NULL OR EXISTS(
    SELECT 1 FROM trainers t WHERE t.id=d.trainer_id AND t.campaign_id=d.campaign_id)") as $log)row('dice_rolls',$log);
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $list=pokelar_archive_list($db,0,true,$scope);
    row('nero',[$scope,$list['rocketFolder']]);
    foreach($list['folderSettings'] as $folder)
        row('folders',[$scope,$folder['label'],json_encode($folder['assignedTrainerIds'],JSON_THROW_ON_ERROR)]);
    foreach($list['documents'] as $doc){
        if($doc['title']==='NOTE'&&$doc['ownerTrainerId']&&!$doc['fileUrl'])continue;
        $id=$doc['id'];
        $q=$db->prepare("SELECT a.trainer_id,a.can_copy FROM archive_document_assignments a JOIN trainers t ON t.id=a.trainer_id AND t.campaign_id=? WHERE a.document_id=?");
        $q->execute([$scope,$id]);$access=[];
        foreach($q->fetchAll() as $a)$access[(int)$a['trainer_id']]=(bool)$a['can_copy'];
        $ref=null;
        if($doc['fileUrl']){
            $q=$db->prepare("SELECT storage_path FROM archive_documents WHERE campaign_id=? AND id=?");
            $q->execute([$scope,$id]);
            $ref=hash('sha256',$scope.'|'.$id.'|'.$q->fetchColumn());
            if(!$noFiles){
                $file=pokelar_archive_file($db,$cfg,['campaignId'=>$scope,'trainerId'=>null],$id,true);
                row('archive_files',[$scope,$ref,blob($file['bytes']),$file['mime']]);
            }
        }
        unset($doc['fileUrl'],$doc['assignedTrainerIds'],$doc['canShare']);
        row('documents',[$id,$scope,json_encode($doc,JSON_THROW_ON_ERROR),json_encode((object)$access,JSON_THROW_ON_ERROR),$ref,0]);
        $exportedArchiveDocuments[$scope][(string)$id]=true;
    }
}
foreach($db->query("SELECT id,campaign_id,channel,sender_trainer_id,recipient_trainer_id,recipient_is_base,sender_name,message,recipient_has_read,created_at
    FROM com_messages m WHERE EXISTS(SELECT 1 FROM campaign_config c WHERE c.id=m.campaign_id AND c.status IN ('active','archived'))
    AND (sender_trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=m.sender_trainer_id AND t.campaign_id=m.campaign_id))
    AND (recipient_trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=m.recipient_trainer_id AND t.campaign_id=m.campaign_id))") as $msg)row('messages',$msg);
foreach($db->query("SELECT campaign_id,id,parent_id,name FROM locations") as $place)row('audio_places',$place);
foreach($db->query("SELECT t.campaign_id,t.id,MIN(p.location_id),'{}' FROM trainers t LEFT JOIN location_positions p ON
    t.campaign_id=p.campaign_id AND t.id=p.trainer_id AND p.pokemon_id IS NULL WHERE t.trainer_type='PG' AND t.is_archived=0
    GROUP BY t.campaign_id,t.id") as $position)row('audio_positions',$position);
foreach($db->query("SELECT campaign_id,id,name,status,COALESCE(JSON_VALUE(state_json,'$.audioStarted'),UNIX_TIMESTAMP(updated_at)*1000),
    JSON_VALUE(state_json,'$.audioEnded'),JSON_VALUE(state_json,'$.audioEnding') FROM battle_encounters") as $battle)row('audio_encounters',$battle);
foreach($db->query("SELECT DISTINCT b.campaign_id,b.id,m.trainer_id FROM battle_encounters b JOIN battle_memberships m
    ON m.battle_id=b.id JOIN trainers t ON t.id=m.trainer_id AND b.campaign_id=t.campaign_id") as $person)row('audio_participants',$person);
}
if($audioOnly&&(!$hasAudio||!pokelar_table_exists($db,'campaign_audio')))throw new RuntimeException('Sorgente audio incompleta.');
$audioManifest=[];
if(pokelar_table_exists($db,'campaign_audio')){
    foreach($db->query('SELECT campaign_id,revision,config FROM campaign_audio ORDER BY campaign_id') as $audio){
        if(!$audioOnly)row('soundboards',$audio);
        if(!$hasAudio){
            fwrite(STDERR,"Tracce escluse. Conservata la configurazione audio.\n");
            continue;
        }
        $decoded=json_decode($audio['config'],true,32,JSON_THROW_ON_ERROR);
        if(!is_array($decoded))throw new RuntimeException('Configurazione audio non valida.');
        $tracks=$decoded['tracks']??[];
        if(!is_array($tracks))throw new RuntimeException('Elenco tracce audio non valido.');
        $manifestTracks=[];
        $seenTracks=[];
        foreach($tracks as $id=>$track){
            $id=(string)$id;
            $expectedParts=$track['parts']??null;
            if(!preg_match('/^[a-f0-9]{32}$/D',$id)||!is_int($expectedParts)||$expectedParts<1||$expectedParts>128)
                throw new RuntimeException('Metadati traccia audio non validi.');
            $q=$db->prepare('SELECT part,mime,payload FROM campaign_audio_parts WHERE campaign_id=? AND track=? ORDER BY part');
            $q->execute([$audio['campaign_id'],$id]);
            $bytes='';$count=0;$mime=null;
            while($part=$q->fetch()){
                if((int)$part['part']!==$count++||($mime!==null&&$mime!==$part['mime']))throw new RuntimeException('Sequenza audio non valida');
                $mime=$part['mime'];$bytes.=$part['payload'];
            }
            if(!$bytes||$count!==$expectedParts||!in_array($mime,['audio/wav','audio/mpeg','audio/ogg'],true))
                throw new RuntimeException('Audio incompleto');
            $head=substr($bytes,0,128);
            $detected=match(true){
                str_starts_with($head,'RIFF')&&substr($head,8,4)==='WAVE'=>'audio/wav',
                str_starts_with($head,'OggS')&&(str_contains($head,'vorbis')||str_contains($head,'OpusHead'))=>'audio/ogg',
                str_starts_with($head,'ID3')||(bool)preg_match('/^\xff[\xe0-\xff]/',$head)=>'audio/mpeg',
                default=>null,
            };
            if($detected!==$mime)throw new RuntimeException('Firma file audio non valida');
            $key=blob($bytes);
            row('audio_files',[$audio['campaign_id'],$id,$key,$mime]);
            $seenTracks[$id]=true;
            $manifestTracks[]=['id'=>$id,'parts'=>$count,'bytes'=>strlen($bytes),'mime'=>$mime,'objectKey'=>$key,'sha256'=>substr($key,-64)];
        }
        $orphanQ=$db->prepare('SELECT DISTINCT track FROM campaign_audio_parts WHERE campaign_id=? ORDER BY track');
        $orphanQ->execute([$audio['campaign_id']]);
        $orphans=[];
        while(($partTrack=$orphanQ->fetchColumn())!==false){
            $partTrack=(string)$partTrack;
            if(!isset($seenTracks[$partTrack]))$orphans[]=$partTrack;
        }
        if($audioOnly){
            $countSql=[
                'audio_places'=>'SELECT COUNT(*) FROM locations WHERE campaign_id=?',
                'audio_positions'=>"SELECT COUNT(*) FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0",
                'audio_encounters'=>'SELECT COUNT(*) FROM battle_encounters WHERE campaign_id=?',
                'audio_participants'=>'SELECT COUNT(*) FROM (SELECT DISTINCT b.id,m.trainer_id FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id JOIN trainers t ON t.id=m.trainer_id AND b.campaign_id=t.campaign_id WHERE b.campaign_id=?) x',
            ];
            $contextCounts=[];
            foreach($countSql as $table=>$sql){
                $cq=$db->prepare($sql);
                $cq->execute([$audio['campaign_id']]);
                $contextCounts[$table]=(int)$cq->fetchColumn();
            }
            $audioManifest[]=[
                'campaign'=>$audio['campaign_id'],
                'revision'=>(int)$audio['revision'],
                'configSha256'=>hash('sha256',$audio['config']),
                'declaredTracks'=>count($tracks),
                'tracks'=>$manifestTracks,
                'orphanTracks'=>$orphans,
                'contextCounts'=>$contextCounts,
            ];
        }
    }
}
if(!$audioOnly){
$notes=[];
$rosters=[];
foreach($db->query("SELECT * FROM app_users WHERE status='active' AND google_sub IS NOT NULL AND google_sub<>''") as $a){
    row('accounts',[(string)$a['id'],strtolower(trim($a['email'])),$a['google_sub'],$a['display_name']?:$a['email'],$a['platform_role'],(string)$a['auth_revision'],1]);
    $claims=['uid'=>(string)$a['id'],'googleSub'=>$a['google_sub'],'email'=>$a['email'],'authRevision'=>(string)$a['auth_revision']];
    foreach(pokelar_cam_session($db,$claims)['campaigns'] as $m){
        $scope=$m['campaignId'];
        $ctx=pokelar_cam_context($db,$claims,$scope,$m['revision'],'read',false);
        $master=$ctx['role']==='master';
        $tid=(int)$ctx['trainerId'];
        row('members',[$scope,$ctx['userId'],$ctx['role'],$ctx['trainerId'],explode(':',$ctx['revision'])[1]]);
        grantFile($ctx,'/progression/rules',[
            'ok'=>true,'defenseMode'=>pokelar_defense_mode($db,$scope),
            'combatRules'=>(pokelar_combat_settings($db,$scope)['combatRules']??[])+POKELAR_COMBAT_DEFAULTS,
            'technicalMoves'=>$master?(pokelar_combat_settings($db,$scope)['technicalMoves']??[]):[],
            'ranks'=>POKELAR_RANKS,'trainerAgeBonuses'=>POKELAR_TRAINER_AGE_BONUSES,'trainerAttributeLimits'=>pokelar_trainer_editor_limits()]);
        $targets=$master?array_column(pokelar_cam_http_peers($db,$ctx),'id'):[$tid];
        foreach($targets as $target){
            $sheet=pokelar_fetch_trainer_bundle($db,$target,$master,true,$scope);
            if(!$sheet)throw new RuntimeException('Scheda non disponibile');
            if(isset($rosters[$target]))continue;
            $rosters[$target]=true;
            $modules=pokelar_cam_module_service($db,array_replace($ctx,['trainerId'=>$target]),[],'GET','/trainers/me/modules',[])['modules'];
            $state=['trainer'=>array_intersect_key($sheet['trainerStatus'],array_flip(['hpCurrent','hpMax','willCurrent','willMax','publicNotes','porygonInsideIds'])),
                'modules'=>$modules,'pokemon'=>[]];
            $q=$db->prepare('SELECT * FROM trainer_pokemon WHERE id=? AND campaign_id=? AND trainer_id=?');
            foreach($sheet['members'] as $member){
                $pid=$member['dbId'];
                $q->execute([$pid,$scope,$target]);
                $pokemon=$q->fetch();
                $state['pokemon'][]=['mega'=>pokelar_mega_active($db,$target,$pid,$scope),
                    'transferBlock'=>pokelar_evolution_battle_block($db,$pokemon),
                    'healingBlock'=>pokelar_campaign_heal_block($db,$pid,$scope),
                    'porygon'=>in_array($member['id'],pokelar_porygon_allowed($db,$target,$scope),true),
                    'values'=>array_intersect_key($member,array_flip(['dbId','hpCurrent','hpMax','willCurrent','willMax','hpPercent','statusCondition','hungerPercent','notes','slotNumber','isReserve','potionStabilized']))];
            }
            row('roster',[$scope,$target,0,json_encode($state,JSON_THROW_ON_ERROR)]);
        }
        $paths=$master?[]:['/trainers/me/device'];
        if($master||pokelar_device_powered($db,$tid,$scope)){
            $boot=pokelar_cam_module_service($db,$ctx,[],'GET','/master/bootstrap',[]);
            grantFile($ctx,'/master/bootstrap',$boot);
            foreach(array_unique(array_merge(['DEX'],array_column($boot['moduleDefinitions'],'moduleId'),array_keys($boot['moduleResponses']))) as $id){
                $data=$id==='DEX'?['dexTarget'=>$boot['dexTarget'],'lastUpdated'=>$boot['dexTarget']['lastUpdated']??'']:($boot['moduleResponses'][$id]??['tiers'=>[],'lastUpdated'=>'']);
                grantFile($ctx,'/master/modules/'.$id,['ok'=>true,'moduleId'=>$id]+$data);
            }
        }
        foreach($paths as $path)grantFile($ctx,$path,pokelar_cam_module_service($db,$ctx,[],'GET',$path,[]));
        if(!$master&&!isset($notes[$tid])){
            $q=$db->prepare("SELECT id,content_text FROM archive_documents WHERE campaign_id=? AND owner_trainer_id=? AND title='NOTE' AND storage_path IS NULL ORDER BY id LIMIT 1");
            $q->execute([$scope,$tid]);
            if($note=$q->fetch()){
                $text=(string)$note['content_text'];
                row('notes',[$note['id'],$scope,(string)$tid,$text,hash('sha256',$text)]);
            }
            $notes[$tid]=true;
        }
        if($noFiles)continue;
        $q=$db->prepare("SELECT id FROM media_assets WHERE (campaign_id=? AND asset_type IN ('trainer_avatar','screensaver')) OR (campaign_id IS NULL AND asset_type='item_icon')");
        $q->execute([$scope]);
        foreach($q->fetchAll(PDO::FETCH_COLUMN) as $id){
            if(!$master){
                $asset=$db->prepare("SELECT storage_path FROM media_assets WHERE id=?");
                $asset->execute([$id]);
                $storage=$asset->fetchColumn();
                $aliases=$db->prepare('SELECT id FROM media_assets WHERE BINARY storage_path=?');
                $aliases->execute([$storage]);
                if(pokelar_r03_reserved_location_asset($db,$aliases->fetchAll(PDO::FETCH_COLUMN),$storage))continue;
            }
            $r=pokelar_cam_personal_media($db,$ctx,(int)$id)??pokelar_cam_local_item_media($db,$ctx,(int)$id);
            if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))continue;
            $p=pokelar_resolve_safe_upload_path($cfg,$r['storage_path']);
            if(!$p||$p!==realpath($cfg['UPLOADS_DIR']).'/'.$r['storage_path']||filesize($p)>5242880)throw new RuntimeException("Media $id non disponibile.");
            $bytes=file_get_contents($p);
            if($bytes===false)throw new RuntimeException("Media $id non leggibile.");
            grantFile($ctx,"/media/asset/$id",$bytes,$r['mime_type']);
        }
    }
}
}
if(!$audioOnly){
    require __DIR__.'/stock.php';
    require __DIR__.'/battle-catalogue.php';
    require __DIR__.'/species-moves.php';
    require __DIR__.'/battle-condition-state.php';
    require __DIR__.'/team.php';
    require __DIR__.'/admin-pokemon.php';
    require __DIR__.'/trainer-sheets.php';
    require __DIR__.'/devices.php';
    require __DIR__.'/dex.php';
    require __DIR__.'/battery.php';
    require __DIR__.'/locations.php';
    require __DIR__.'/activities.php';
    require __DIR__.'/activities-history.php';
    require __DIR__.'/crafting.php';
    require __DIR__.'/camera-synergies.php';
    require __DIR__.'/history.php';
    // Source-side totals within the same read-only snapshot. Keep this file
    // private: it contains source identifiers and excluded effects for manual review.
    $manifest=[];
    foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived') ORDER BY id") as $campaign){
        $scope=(string)$campaign['id'];
        $counts=[];
        foreach(['trainers','trainer_pokemon','locations','archive_documents','campaign_memberships',
                 'battle_encounters','media_assets','warehouse_items','mensa_items','campaign_item_effects',
                 'com_messages','operation_logs'] as $table){
            if(!pokelar_col_exists($db,$table,'campaign_id'))continue;
            $count=$db->prepare("SELECT COUNT(*) FROM $table WHERE campaign_id=?");
            $count->execute([$scope]);
            $counts[$table]=(int)$count->fetchColumn();
        }
        $active=$db->prepare("SELECT COUNT(*) FROM trainers WHERE campaign_id=? AND is_archived=0");
        $active->execute([$scope]);
        $owners=$db->prepare("SELECT id,trainer_id FROM trainer_pokemon WHERE campaign_id=? ORDER BY id");
        $owners->execute([$scope]);
        // Retain excluded live rows privately for review. Never reactivate an
        // effect that the campaign's own visibility/ownership query excluded.
        $visible=array_fill_keys(array_column(pokelar_cam_clock_read($db,['campaignId'=>$scope])['effects'],'id'),true);
        $pending=$db->prepare("SELECT e.*,CASE WHEN t.id IS NULL THEN 'trainer_missing'
            WHEN e.pokemon_id IS NOT NULL AND p.id IS NULL THEN 'pokemon_missing'
            WHEN p.trainer_id IS NOT NULL AND o.id IS NULL THEN 'owner_missing' END AS exclusion_reason
            FROM campaign_item_effects e
            LEFT JOIN trainers t ON t.id=e.trainer_id AND t.campaign_id=e.campaign_id
            LEFT JOIN trainer_pokemon p ON p.id=e.pokemon_id AND p.campaign_id=e.campaign_id
            LEFT JOIN trainers o ON o.id=p.trainer_id AND o.campaign_id=p.campaign_id
            WHERE e.campaign_id=? AND e.state IN ('active','pending')");
        $pending->execute([$scope]);
        $excluded=[];
        while($effect=$pending->fetch(PDO::FETCH_ASSOC)){
            if(isset($visible[$effect['id']]))continue;
            $reason=$effect['exclusion_reason'];
            if(!$reason)throw new RuntimeException('Motivo di esclusione sconosciuto.');
            unset($effect['exclusion_reason']);
            row('legacy_excluded_effects',[$scope,$effect['id'],$reason,json_encode($effect,JSON_THROW_ON_ERROR)]);
            $excluded[]=$effect['id'];
        }
        $media=$db->prepare('SELECT id,storage_path,size_bytes FROM media_assets WHERE campaign_id=?');
        $media->execute([$scope]);
        $references=[];
        while($file=$media->fetch(PDO::FETCH_ASSOC)){
            $path=$noFiles?null:pokelar_resolve_safe_upload_path($cfg,$file['storage_path']);
            $digest=null;
            if($path&&$path===realpath($cfg['UPLOADS_DIR']).'/'.$file['storage_path']&&is_file($path)
                &&filesize($path)===(int)$file['size_bytes'])$digest=hash_file('sha256',$path);
            $references[]=['id'=>$file['id'],'digest'=>$digest];
        }
        $manifest[]=['campaign'=>$scope,'activeTrainers'=>(int)$active->fetchColumn(),
            'owners'=>$owners->fetchAll(PDO::FETCH_NUM),'historical'=>$counts,'excludedEffects'=>$excluded,'media'=>$references];
    }
    touch("$dir/excluded-effects");
    $json=json_encode($manifest,JSON_THROW_ON_ERROR);
    if(file_put_contents("$dir/source-counts.json",$json)!==strlen($json))throw new RuntimeException('Conteggi incompleti.');
}
$db->rollBack();
if($defer)touch("$dir/deferred");
if($audioOnly){
    $audioJson=json_encode(['version'=>1,'campaigns'=>$audioManifest],JSON_THROW_ON_ERROR);
    if(file_put_contents("$dir/audio-manifest.json",$audioJson)!==strlen($audioJson))throw new RuntimeException('Manifest audio incompleto.');
    touch("$dir/audio-only");
}
if($noFiles&&!$defer)touch("$dir/incomplete");
if(!fclose($out)||!rename("$dir/rows.partial","$dir/rows.jsonl"))throw new RuntimeException('Esportazione incompleta.');
