<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_context.php';
require_once __DIR__.'/campaign_schema.php';

// CAM-D3. The only public integration at this stage is a conservative legacy
// safety gate. Scoped preview is private CLI-server HTTP, never a deployment
// switch. Do not mount individual handlers under the legacy auth resolver.
function pokelar_cam_legacy_safe(PDO $pdo):bool {
    if(pokelar_cam_schema_table($pdo,'campaign_config') &&
       $pdo->query("SELECT 1 FROM campaign_config WHERE BINARY id<>'master' LIMIT 1")->fetchColumn()!==false)return false;
    if(pokelar_cam_schema_table($pdo,'campaign_platform_state')){
        // Once backfill is committed, legacy writes must remain stopped.
        if(!pokelar_cam_schema_col($pdo,'campaign_platform_state','legacy_backfilled_at'))return false;
        if($pdo->query('SELECT 1 FROM campaign_platform_state WHERE legacy_backfilled_at IS NOT NULL OR admin_bootstrapped_at IS NOT NULL LIMIT 1')->fetchColumn()!==false)return false;
    }
    return true;
}
function pokelar_cam_preview_guard(PDO $pdo,array $cfg):void{
    if(PHP_SAPI!=='cli-server'||!in_array($_SERVER['REMOTE_ADDR']??'',['127.0.0.1','::1'],true)||
        $cfg['DB_HOST']!=='localhost'||strlen($cfg['SESSION_SECRET']??'')<32||
        (int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)
        throw new RuntimeException('Private CAM preview only');
    foreach(['app_users'=>['platform_role','auth_revision'],'campaign_config'=>['status','lifecycle_revision'],
        'campaign_memberships'=>['revision','campaign_id','user_id'],'trainers'=>['campaign_id'],
        'locations'=>['campaign_id'],'media_assets'=>['campaign_id','scope_kind'],'com_messages'=>['campaign_id'],
        'items'=>['campaign_id','scope_kind','scope_namespace']] as $table=>$cols){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$table))!=='innodb')throw new RuntimeException('CAM preview schema unavailable');
        foreach($cols as $col)if(!pokelar_cam_schema_col($pdo,$table,$col))throw new RuntimeException('CAM preview schema unavailable');
    }
}
function pokelar_cam_http_claims(array $cfg):array{
    $token=pokelar_get_bearer_token();
    $claims=$token?pokelar_verify_session($cfg,$token):null;
    if(!is_array($claims))pokelar_cam_deny(401,'SESSION_INVALID');
    return $claims;
}
function pokelar_cam_http_read(PDO $pdo,array $claims,string $capability,callable $fn):mixed{
    $pdo->beginTransaction();
    try{
        $ctx=pokelar_cam_context($pdo,$claims,$_SERVER['HTTP_X_POKELAR_CAMPAIGN']??null,
            $_SERVER['HTTP_X_POKELAR_CONTEXT_REVISION']??null,$capability,true);
        $result=$fn($ctx);
        $pdo->commit();
        return $result;
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
function pokelar_cam_http_media(PDO $pdo,array $ctx,int $id):?array{
    // Only the location-image path is converted in D3. Other media kinds
    // and ARCHIVE remain unavailable rather than inheriting legacy public ACL.
    $q=$pdo->prepare("SELECT id,asset_type,mime_type,original_filename,storage_path FROM media_assets
        WHERE id=? AND campaign_id=? AND scope_kind='campaign' AND asset_type='location_image'");
    $q->execute([$id,$ctx['campaignId']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!str_starts_with($r['storage_path'],'locations/'))return null;
    $q=$pdo->prepare('SELECT id,asset_type,campaign_id,scope_kind FROM media_assets WHERE BINARY storage_path=?');
    $q->execute([$r['storage_path']]);$aliases=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($aliases as $a)if($a['campaign_id']!==$ctx['campaignId']||$a['scope_kind']!=='campaign'||$a['asset_type']==='archive_doc')return null;
    $ids=array_map('intval',array_column($aliases,'id'));
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');
    $q->execute([$r['storage_path']]);if($q->fetchColumn()!==false)return null;
    $refs=[];
    foreach($pdo->query('SELECT campaign_id,is_published,is_secret,map_image_url,camera_image_url FROM locations WHERE map_image_url IS NOT NULL OR camera_image_url IS NOT NULL')->fetchAll(PDO::FETCH_ASSOC) as $l){
        if(!pokelar_location_reference_matches_asset($l['map_image_url'],$ids,$r['storage_path'])&&
           !pokelar_location_reference_matches_asset($l['camera_image_url'],$ids,$r['storage_path']))continue;
        if($l['campaign_id']!==$ctx['campaignId'])return null;
        $refs[]=$l;
    }
    if(!pokelar_location_media_allowed($ctx['role'],$refs))return null;
    return $r;
}
function pokelar_cam_http_peers(PDO $pdo,array $ctx):array{
    $q=$pdo->prepare('SELECT id,trnr_code,name,trainer_type,rank_label FROM trainers WHERE campaign_id=? AND is_archived=0 ORDER BY trainer_type,name,id');
    $q->execute([$ctx['campaignId']]);
    return array_map(static fn($r)=>['id'=>(int)$r['id'],'trnrCode'=>$r['trnr_code'],'name'=>$r['name'],
        'trainerType'=>$r['trainer_type'],'rank'=>$r['rank_label']?:null,'imageUrl'=>null],$q->fetchAll(PDO::FETCH_ASSOC));
}
function pokelar_cam_http_locations(PDO $pdo,array $ctx):array{
    $master=$ctx['role']==='master';
    $cols='id,slug,name,region_label,description,map_image_url,camera_image_url,is_published,is_secret,sort_order,'.($master?'radar_notes':'NULL AS radar_notes');
    $q=$pdo->prepare("SELECT $cols FROM locations WHERE campaign_id=?".($master?'':' AND is_published=1 AND is_secret=0').' ORDER BY sort_order,id DESC');
    $q->execute([$ctx['campaignId']]);$locs=$q->fetchAll(PDO::FETCH_ASSOC);
    $loot=$pdo->prepare('SELECT ll.id,ll.item_id,ll.item_name,ll.quantity,ll.rarity,'.($master?'ll.notes':'NULL AS notes').',ll.is_collected FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? AND ll.location_id=? ORDER BY ll.id');
    $assets=[];
    foreach($locs as &$l){
        foreach(['map_image_url','camera_image_url'] as $field){
            $id=pokelar_location_reference_id($l[$field]);
            if($id!==null&&!array_key_exists($id,$assets))$assets[$id]=pokelar_cam_http_media($pdo,$ctx,$id)!==null;
            if($id===null||!$assets[$id])$l[$field]=null;
        }
        $loot->execute([$ctx['campaignId'],$l['id']]);$l['loot']=$loot->fetchAll(PDO::FETCH_ASSOC);
        foreach($l['loot'] as &$row){
            // A corrupted or unclassified catalog link must not expose a
            // foreign ID or its descriptive snapshot; ownerless loot stays local.
            if($row['item_id']!==null&&!pokelar_cam_item_access($pdo,$ctx,$row['item_id'])){
                $row['item_id']=null;$row['item_name']='';$row['notes']=null;
            }
        }unset($row);
    }unset($l);
    return $locs;
}
function pokelar_cam_http_com(PDO $pdo,array $ctx,bool $master):array{
    $channel=is_string($_GET['channel']??null)?trim($_GET['channel']):'';
    $id=$ctx['trainerId'];$scope=$ctx['campaignId'];
    $q=$pdo->prepare("SELECT m.id,m.channel,m.sender_trainer_id,m.recipient_trainer_id,m.recipient_is_base,m.sender_name,m.message,m.recipient_has_read,m.created_at,r.name AS recipient_name
        FROM com_messages m
        LEFT JOIN trainers r ON r.id=m.recipient_trainer_id AND r.campaign_id=m.campaign_id
        LEFT JOIN trainers s ON s.id=m.sender_trainer_id AND s.campaign_id=m.campaign_id
        WHERE m.campaign_id=? AND (m.recipient_trainer_id IS NULL OR r.id IS NOT NULL)
        AND (m.sender_trainer_id IS NULL OR s.id IS NOT NULL)
        AND (?='' OR m.channel=?) AND (?=1 OR m.recipient_trainer_id=? OR
        (m.sender_trainer_id=? AND (m.recipient_trainer_id IS NOT NULL OR m.recipient_is_base=1)))
        ORDER BY CASE WHEN m.recipient_trainer_id=? AND m.recipient_has_read=0 THEN 1 ELSE 0 END DESC,m.id DESC LIMIT 120");
    $q->execute([$scope,$channel,$channel,(int)$master,$id,$id,$master?null:$id]);
    $rows=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($rows as &$row)if($master||(string)$row['recipient_trainer_id']!==$id)unset($row['recipient_has_read']);
    unset($row);usort($rows,static fn($a,$b)=>$a['id']<=>$b['id']);
    return $rows;
}
function pokelar_cam_preview_dispatch(PDO $pdo,array $cfg,string $method,string $route):never{
    header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
    if($method!=='GET')pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $claims=pokelar_cam_http_claims($cfg);
    if($route==='/auth/me'){
        // No trainer bundle from the unconverted legacy reader.
        $session=pokelar_cam_session($pdo,$claims);
        if(isset($_SERVER['HTTP_X_POKELAR_CAMPAIGN'])||isset($_SERVER['HTTP_X_POKELAR_CONTEXT_REVISION']))
            $session['context']=pokelar_cam_http_read($pdo,$claims,'read',static fn($ctx)=>$ctx);
        pokelar_json(200,['ok'=>true]+$session);
    }
    if($route==='/trainers/peers')pokelar_json(200,['ok'=>true,'peers'=>pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>pokelar_cam_http_peers($pdo,$ctx))]);
    if($route==='/locations/published')pokelar_json(200,['ok'=>true,'locations'=>pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>pokelar_cam_http_locations($pdo,$ctx))]);
    if(in_array($route,['/admin/com/messages','/com/messages'],true)){
        $master=$route==='/admin/com/messages';
        pokelar_json(200,['ok'=>true,'messages'=>pokelar_cam_http_read($pdo,$claims,$master?'master_read':'read',function($ctx)use($pdo,$master){
            if(!$master&&$ctx['role']!=='trainer')pokelar_cam_deny(403,'TRAINER_REQUIRED');
            return pokelar_cam_http_com($pdo,$ctx,$master);
        })]);
    }
    if(preg_match('~^/media/asset/([1-9][0-9]*)$~D',$route,$m)){
        $id=filter_var($m[1],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        if($id===false)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
        $file=pokelar_cam_http_read($pdo,$claims,'read',function($ctx)use($pdo,$cfg,$id){
            $r=pokelar_cam_http_media($pdo,$ctx,$id);
            if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $p=pokelar_resolve_safe_upload_path($cfg,$r['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
            if(!$p||!$base||substr($p,strlen($base)+1)!==$r['storage_path'])pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $size=filesize($p);if($size===false||$size>5*1024*1024)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $bytes=file_get_contents($p,false,null,0,5*1024*1024+1);
            if($bytes===false||strlen($bytes)!==$size)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            return ['row'=>$r,'bytes'=>$bytes];
        });
        header('Content-Type: '.$file['row']['mime_type']);header('Content-Length: '.strlen($file['bytes']));
        header('Content-Disposition: inline; filename="'.rawurlencode($file['row']['original_filename']).'"');
        echo $file['bytes'];exit;
    }
    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
}
