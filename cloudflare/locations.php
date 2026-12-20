<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
$lootProfile=pokelar_col_exists($db,'items','use_profile_json')?'use_profile_json':'NULL AS use_profile_json';
foreach($db->query("SELECT id,name,category,effect AS catalog_effect,is_stackable,is_consumable,default_max_uses,healing_units,$lootProfile FROM items ORDER BY id") as $item){
    $profile=pokelar_item_use_profile($item);
    row('scene_loot_catalog',[$item['id'],$item['name'],$item['category'],json_encode([
        'isStackable'=>(bool)$item['is_stackable'],'consumable'=>(bool)$item['is_consumable'],
        'maxUses'=>isset($item['default_max_uses'])?(int)$item['default_max_uses']:
            (isset($item['healing_units'])?(int)$item['healing_units']:null),
        'useProfile'=>$profile,'medicine'=>pokelar_item_dose_medicine($profile)??pokelar_item_medicine($item['name']),
        'useAction'=>pokelar_item_action((string)$item['category'])??'Usa',
    ],JSON_THROW_ON_ERROR)]);
}
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    $players=[];
    foreach(pokelar_cam_http_locations($db,['campaignId'=>$scope,'role'=>'trainer']) as $row){
        // Location images require the live projection and a separate authorization check.
        $row['map_image_url']=$row['camera_image_url']=null;
        $players[$row['id']]=$row;
    }
    $coverAssets=[];
    $coverColumn=pokelar_col_exists($db,'locations','cover_asset_id')?'cover_asset_id':'NULL AS cover_asset_id';
    foreach(pokelar_cam_http_locations($db,['campaignId'=>$scope,'role'=>'master'],true) as $row){
        $row['map_image_url']=$row['camera_image_url']=null;
        $scene=$db->prepare("SELECT public_name,discovery_blocked,parent_id,$coverColumn FROM locations WHERE campaign_id=? AND id=?");
        if(pokelar_col_exists($db,'locations','discovery_blocked')){
            $scene->execute([$scope,$row['id']]);
            $row+=$scene->fetch()?:[];
            if(isset($row['cover_asset_id']))$coverAssets[(int)$row['cover_asset_id']]=true;
        }
        row('location_directory',[$scope,$row['id'],$row['sort_order'],
            json_encode($row,JSON_THROW_ON_ERROR),
            isset($players[$row['id']])?json_encode($players[$row['id']],JSON_THROW_ON_ERROR):null]);
    }
    if(!pokelar_table_exists($db,'location_runtime'))continue;
    $ready=$db->prepare('SELECT 1 FROM location_runtime WHERE campaign_id=?');
    $ready->execute([$scope]);
    if(!$ready->fetchColumn())continue;
    $positions=$db->prepare("SELECT p.trainer_id,p.location_id,p.revision,p.movement_mode_override
        FROM location_positions p JOIN trainers t ON t.campaign_id=p.campaign_id AND t.id=p.trainer_id
        WHERE p.campaign_id=? AND t.trainer_type='PG' AND t.is_archived=0");
    $positions->execute([$scope]);
    foreach($positions as $p)row('scene_positions',[$scope,$p['trainer_id'],$p['location_id'],$p['revision'],$p['movement_mode_override']]);
    $access=$db->prepare("SELECT a.viewer_trainer_id,a.location_id,
         l.is_published=1 AND coalesce(a.discovery_blocked_override,l.discovery_blocked)=0
         AND coalesce(a.visibility,IF(l.is_secret=0,'identified','hidden'))='identified' allowed
         FROM location_visibility a JOIN locations l ON l.campaign_id=a.campaign_id AND l.id=a.location_id
         JOIN trainers t ON t.campaign_id=a.campaign_id AND t.id=a.viewer_trainer_id
         WHERE a.campaign_id=? AND t.trainer_type='PG' AND t.is_archived=0");
    $access->execute([$scope]);
    foreach($access as $entry)row('scene_location_acl',[$scope,$entry['viewer_trainer_id'],$entry['location_id'],$entry['allowed']]);
    $sceneBattles=$db->prepare("SELECT id,status,state_json FROM battle_encounters
        WHERE campaign_id=? AND status IN ('active','paused','ended')");
    $sceneBattles->execute([$scope]);
    foreach($sceneBattles as $battle){
        $battleState=json_decode($battle['state_json'],true,512,JSON_THROW_ON_ERROR);
        if($battle['status']==='ended'&&($battleState['sceneEnded']??true)!==false)continue;
        if(!is_array($battleState['participants']??null))throw new RuntimeException('Stato del combattimento non disponibile.');
        $locked=[];
        foreach($battleState['participants'] as $participant){
            $kind=$participant['kind']??null;$id=(int)($participant['sourceId']??0);
            if(!in_array($kind,['trainer','pokemon'],true)||$id<1)throw new RuntimeException('Partecipante non valido.');
            $locked[$kind][$id]=true;
            if(!empty($participant['trainerId']))$locked['trainer'][(int)$participant['trainerId']]=true;
        }
        foreach($locked as $kind=>$subjects)foreach(array_keys($subjects) as $id)
            row('scene_battle_subjects',[$scope,$battle['id'],$kind,$id]);
    }
    $ctx=['campaignId'=>$scope,'role'=>'master'];
    $maps=$db->prepare('SELECT id,location_id,name,asset_id,width_px,height_px,default_visible,initial_visibility,sort_order
        FROM location_maps WHERE campaign_id=? ORDER BY sort_order,id');
    $maps->execute([$scope]);
    $assets=$coverAssets;$byAsset=[];
    foreach($maps as $map){
        row('scene_maps',[$scope,$map['id'],$map['location_id'],$map['asset_id'],json_encode($map,JSON_THROW_ON_ERROR)]);
        if($map['asset_id']!==null){
            $assets[(int)$map['asset_id']]=true;
            $byAsset[(int)$map['asset_id']][]=$map;
        }
    }
    if(!$noFiles){
        $archiveAlias=$db->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');
        foreach(array_keys($assets) as $id){
            $asset=pokelar_cam_http_media($db,$ctx,$id);
            if(!$asset||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp'],true))continue;
            $archiveAlias->execute([$asset['storage_path']]);
            if($archiveAlias->fetchColumn()!==false)continue;
            $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);
            $base=realpath($cfg['UPLOADS_DIR']);
            if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])continue;
            $size=filesize($path);
            if(!$size||$size>5*1024*1024)continue;
            $bytes=file_get_contents($path,false,null,0,5*1024*1024+1);
            if($bytes===false||strlen($bytes)!==$size)continue;
            row('scene_map_assets',[$scope,$id,blob($bytes),$asset['mime_type']]);
            if(!extension_loaded('gd'))continue;
            require_once $api.'locations_engine/MapRedaction.php';
            foreach($byAsset[$id]??[] as $map){
                if(!$map['width_px']||!$map['height_px'])continue;
                $png=\Pokelar\Locations\MapPngRenderer::render($bytes,(int)$map['width_px'],(int)$map['height_px'],'full',[]);
                row('scene_player_maps',[$scope,$map['id'],blob($png),'image/png']);
            }
        }
    }
    $master=[];
    $runtime=$db->prepare('SELECT revision,default_movement_mode FROM location_runtime WHERE campaign_id=?');
    $runtime->execute([$scope]);
    $state=$runtime->fetch();
    $master['revision']=(int)$state['revision'];
    $master['mode']=$state['default_movement_mode'];
    foreach([
        'areas'=>['location_map_areas','id,map_id,location_id,polygon_json,default_visible,discovery_blocked'],
        'positions'=>['location_positions','id,public_key,trainer_id,pokemon_id,location_id,map_id,x,y,pokemon_mode,default_visibility,anonymous_kind,movement_mode_override,revision'],
        'pois'=>['location_pois','id,location_id,map_id,x,y,name,poi_type,icon_key,description,master_notes,state_label,default_visible'],
        'links'=>['location_links','*'],
        'visibility'=>['location_visibility','*'],
    ] as $key=>[$table,$cols]){
        $q=$db->prepare("SELECT $cols FROM $table WHERE campaign_id=? ORDER BY id");
        $q->execute([$scope]);$master[$key]=$q->fetchAll(PDO::FETCH_ASSOC);
    }
    $trainers=$db->prepare('SELECT id,name,trainer_type FROM trainers WHERE campaign_id=? AND is_archived=0 ORDER BY name,id');
    $trainers->execute([$scope]);$master['trainers']=$trainers->fetchAll(PDO::FETCH_ASSOC);
    if(!$noFiles){
        $portraits=$db->prepare('SELECT id,image_url FROM trainers WHERE campaign_id=? AND is_archived=0 AND image_url IS NOT NULL');
        $portraits->execute([$scope]);
        foreach($portraits as $portrait){
            if(!preg_match('~^/api/media/asset/([1-9][0-9]*)$~D',$portrait['image_url'],$match))continue;
            $asset=pokelar_cam_personal_media($db,['campaignId'=>$scope,'role'=>'trainer','trainerId'=>(string)$portrait['id']],(int)$match[1]);
            if(!$asset||$asset['asset_type']!=='trainer_avatar'||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))continue;
            $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);
            $base=realpath($cfg['UPLOADS_DIR']);
            if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])continue;
            $size=filesize($path);
            if(!$size||$size>5242880)continue;
            $bytes=file_get_contents($path,false,null,0,5242881);
            if($bytes===false||strlen($bytes)!==$size)continue;
            row('scene_portraits',[$scope,$portrait['id'],blob($bytes),$asset['mime_type']]);
        }
    }
    foreach($master['trainers'] as $trainer){
        if($trainer['trainer_type']!=='PG')continue;
        $status=pokelar_fetch_trainer_bundle($db,(int)$trainer['id'],false,false,$scope)['trainerStatus']??null;
        if(!$status)continue;
        $profile=array_intersect_key($status,array_flip(['stats','socialStats','skills','skillList','rank']));
        row('scene_trainer_roll_profiles',[$scope,$trainer['id'],json_encode($profile,JSON_THROW_ON_ERROR)]);
    }
    $pokemon=$db->prepare('SELECT p.id,p.trainer_id,p.name FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.is_reserve=0 AND (p.trainer_id IS NULL OR t.is_archived=0) ORDER BY p.name,p.id');
    $pokemon->execute([$scope]);$master['pokemon']=$pokemon->fetchAll(PDO::FETCH_ASSOC);
    row('scene_master_state',[$scope,json_encode($master,JSON_THROW_ON_ERROR)]);
    if(pokelar_table_exists($db,'location_loot')){
        $loot=$db->prepare('SELECT ll.id,l.campaign_id,ll.location_id,ll.poi_id,ll.item_id,ll.item_name,
            ll.quantity,ll.notes,ll.is_collected,ll.collected_by_trainer_id
          FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? AND ll.quantity>0');
        $loot->execute([$scope]);
        foreach($loot as $item)row('scene_loot',$item);
    }
    require_once dirname(__DIR__).'/public/api/campaign_entities.php';
    $archive=pokelar_entity_master($db,['role'=>'master','campaignId'=>$scope]);
    foreach($archive['models'] as $model){
        $model['initialState']=pokelar_entity_state($model['category'],$model['initialState']);
        row('scene_entity_models',[$scope,$model['id'],json_encode($model,JSON_THROW_ON_ERROR)]);
    }
    $machineComponents=[];
    if($archive['ready']&&pokelar_table_exists($db,'entity_machine_installed')){
        $components=$db->prepare('SELECT entity_id,slot_id,item_id,item_json FROM entity_machine_installed WHERE campaign_id=?');
        $components->execute([$scope]);
        foreach($components as $component){
            $item=json_decode($component['item_json'],true,512,JSON_THROW_ON_ERROR);
            $itemId=(int)$component['item_id'];
            if((int)($item['item_id']??0)!==$itemId||!pokelar_cam_item_access($db,['campaignId'=>$scope],$itemId))continue;
            $machineComponents[$component['entity_id']][$component['slot_id']]=[
                'itemId'=>$itemId,'name'=>$item['item_name'],'section'=>$item['section'],
                'category'=>$item['category']??'Strumento','description'=>$item['description']??'',
                'imageUrl'=>pokelar_cam_local_item_media_url($db,$scope,$item['image_url']??null),
                'isFromItemCatalog'=>true,'isStackable'=>true,
            ];
        }
    }
    foreach($archive['instances'] as $entity){
        $entity['initialState']=pokelar_entity_state($entity['category'],$entity['initialState']);
        $entity['state']=pokelar_entity_state($entity['category'],$entity['state']);
        if(isset($machineComponents[$entity['id']]))$entity['installedComponents']=(object)$machineComponents[$entity['id']];
        row('scene_entity_instances',[$scope,$entity['id'],json_encode($entity,JSON_THROW_ON_ERROR)]);
    }
    require __DIR__.'/distribution.php';
    if(!$noFiles){
        $media=$db->prepare("SELECT id FROM media_assets WHERE campaign_id=? AND asset_type='machinery_image'");
        $media->execute([$scope]);
        foreach($media->fetchAll(PDO::FETCH_COLUMN) as $id){
            $asset=pokelar_machine_media($db,['role'=>'master','campaignId'=>$scope],(int)$id);
            if(!$asset||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))continue;
            $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);
            if(!$path||$path!==realpath($cfg['UPLOADS_DIR']).'/'.$asset['storage_path']||filesize($path)>5242880)
                throw new RuntimeException("Sfondo macchinario $id non disponibile.");
            $bytes=file_get_contents($path);
            if($bytes===false)throw new RuntimeException("Sfondo macchinario $id non leggibile.");
            row('scene_machinery_media',[$scope,$id,blob($bytes),$asset['mime_type']]);
        }
    }
    if($archive['ready']&&pokelar_table_exists($db,'entity_terminal_profiles')){
        $profiles=$db->prepare("SELECT p.entity_id,p.revision,p.config_json,p.secret_hash
            FROM entity_terminal_profiles p JOIN entity_instances e ON e.campaign_id=p.campaign_id AND e.id=p.entity_id
            WHERE p.campaign_id=? AND e.category='terminal'");
        $profiles->execute([$scope]);
        foreach($profiles as $profile)
            row('scene_terminal_profiles',[$scope,$profile['entity_id'],$profile['revision'],$profile['config_json'],$profile['secret_hash']]);
    }

}
