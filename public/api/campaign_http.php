<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_context.php';
require_once __DIR__.'/campaign_schema.php';
require_once __DIR__.'/campaign_auth.php';
require_once __DIR__.'/campaign_inventory.php';
require_once __DIR__.'/campaign_pokemon.php';
require_once __DIR__.'/campaign_archive.php';
require_once __DIR__.'/campaign_modules.php';
require_once __DIR__.'/campaign_entities.php';
require_once __DIR__.'/entity_operations.php';
require_once __DIR__.'/campaign_battle.php';
require_once __DIR__.'/campaign_admin.php';
require_once __DIR__.'/campaign_locations.php';
require_once __DIR__.'/locations_engine/archive_http.php';
require_once __DIR__.'/locations_engine/live_http.php';
require_once __DIR__.'/campaign_master.php';
// Cross-campaign model copying removed from the current product scope.

// Deployment-independent prerequisites. The same application runs locally
// and on Cloudways; no alternate API mode or legacy fallback.
function pokelar_cam_schema_guard(PDO $pdo,array $cfg):void{
    if(strlen($cfg['SESSION_SECRET']??'')<32)
        throw new RuntimeException('SESSION_SECRET must contain at least 32 characters');
    $required=['app_users'=>['platform_role','auth_revision'],'campaign_config'=>['status','lifecycle_revision'],
        'campaign_memberships'=>['revision','campaign_id','user_id'],'trainers'=>['campaign_id'],
        'locations'=>['campaign_id'],'media_assets'=>['campaign_id'],'com_messages'=>['campaign_id'],
        'items'=>['id','is_custom'],'operation_logs'=>['campaign_id'],
        'trainer_pokemon'=>['campaign_id'],'battle_encounters'=>['campaign_id'],'campaign_item_effects'=>['campaign_id'],
        'item_use_receipts'=>['cam_actor_user_id'],'campaign_module_settings'=>['campaign_id','module_id'],
        'master_module_responses'=>['campaign_id'],'master_dex_target'=>['campaign_id'],'dex_scan_logs'=>['campaign_id'],
        'dice_roll_logs'=>['campaign_id'],'synergy_settings'=>['campaign_id'],'synergy_responses'=>['campaign_id']];
    // Check the same schema invariants on each request, in two bounded reads.
    $names=array_keys($required);
    $marks=implode(',',array_fill(0,count($names),'?'));
    $tables=$pdo->prepare("SELECT TABLE_NAME, ENGINE FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' AND TABLE_NAME IN ($marks)");
    $tables->execute($names);
    $engines=$tables->fetchAll(PDO::FETCH_KEY_PAIR);
    $columns=$pdo->prepare("SELECT TABLE_NAME, COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ($marks)");
    $columns->execute($names);
    $found=[];
    while($row=$columns->fetch(PDO::FETCH_NUM))$found[$row[0]][strtolower($row[1])]=true;
    foreach(['items','operation_logs','media_assets'] as $table){
        if(isset($found[$table]['scope_kind'])||isset($found[$table]['scope_namespace'])
            ||($table==='items'&&isset($found[$table]['campaign_id'])))
            throw new RuntimeException('Universal catalog schema required');
    }
    foreach($required as $table=>$cols){
        if(strtolower((string)($engines[$table]??''))!=='innodb')throw new RuntimeException('Pokelar 3.0 schema unavailable');
        foreach($cols as $col)if(!isset($found[$table][$col]))throw new RuntimeException('Pokelar 3.0 schema unavailable');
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
        WHERE id=? AND campaign_id=? AND asset_type='location_image'");
    $q->execute([$id,$ctx['campaignId']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!str_starts_with($r['storage_path'],'locations/'))return null;
    $q=$pdo->prepare('SELECT id,asset_type,campaign_id FROM media_assets WHERE BINARY storage_path=?');
    $q->execute([$r['storage_path']]);$aliases=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($aliases as $a)if($a['campaign_id']!==$ctx['campaignId']||!in_array($a['asset_type'],['location_image','general'],true))return null;
    $ids=array_map('intval',array_column($aliases,'id'));
    if($ctx['role']!=='master'){
        if(pokelar_r03_reserved_location_asset($pdo,$ids,$r['storage_path']))return null;
        if(pokelar_table_exists($pdo,'location_runtime')){
            $ready=$pdo->prepare('SELECT 1 FROM location_runtime WHERE campaign_id=?');$ready->execute([$ctx['campaignId']]);
            // Legacy CAMERA/RADAR cannot bypass the pending L3/L7 policy.
            if($ready->fetchColumn()!==false)return null;
        }
    }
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
function pokelar_cam_http_locations(PDO $pdo,array $ctx,bool $admin=false):array{
    $master=$ctx['role']==='master';
    // R03 ACL is authoritative after its offline initialization. No legacy
    // MAP/RADAR/CAMERA metadata or loot bypass while player cutover is closed.
    if(!$master&&pokelar_table_exists($pdo,'location_runtime')){
        $ready=$pdo->prepare('SELECT 1 FROM location_runtime WHERE campaign_id=?');$ready->execute([$ctx['campaignId']]);
        if($ready->fetchColumn()!==false)return [];
    }
    $cols='id,slug,name,region_label,description,map_image_url,camera_image_url,is_published,is_secret,sort_order,'.($master?'radar_notes':'NULL AS radar_notes').($admin?',updated_at':'');
    $q=$pdo->prepare("SELECT $cols FROM locations WHERE campaign_id=?".($master?'':' AND is_published=1 AND is_secret=0').' ORDER BY sort_order,id DESC');
    $q->execute([$ctx['campaignId']]);$locs=$q->fetchAll(PDO::FETCH_ASSOC);
    $loot=$pdo->prepare('SELECT ll.id,ll.item_id,ll.item_name,ll.quantity,ll.rarity,'.($master?'ll.notes':'NULL AS notes').',ll.is_collected'.
        ($admin?',ll.location_id,t.id AS collected_by_trainer_id,t.name AS collected_by_name,CASE WHEN ll.collected_by_trainer_id IS NULL OR t.id IS NOT NULL THEN ll.collected_at ELSE NULL END AS collected_at':'').
        ' FROM location_loot ll JOIN locations l ON l.id=ll.location_id'.
        ($admin?' LEFT JOIN trainers t ON t.id=ll.collected_by_trainer_id AND t.campaign_id=l.campaign_id':'').
        ' WHERE l.campaign_id=? AND ll.location_id=? ORDER BY ll.id');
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
function pokelar_cam_clock_audit(PDO $pdo,array $ctx,string $action,string $entity,string $id,array $details):void{
    $pdo->prepare("INSERT INTO operation_logs(actor_user_id,actor_role,action,entity_type,entity_id,details_json,campaign_id)
        VALUES(?, 'master',?,?,?,?,?)")->execute([$ctx['userId'],$action,$entity,$id,json_encode($details,JSON_THROW_ON_ERROR),$ctx['campaignId']]);
}
function pokelar_cam_clock_read(PDO $pdo,array $ctx):array{
    $q=$pdo->prepare('SELECT * FROM campaign_config WHERE id=?');$q->execute([$ctx['campaignId']]);$root=$q->fetch();
    $q=$pdo->prepare("SELECT e.*,COALESCE(p.name,t.name) AS target_name FROM campaign_item_effects e
        JOIN trainers t ON t.id=e.trainer_id AND t.campaign_id=e.campaign_id
        LEFT JOIN trainer_pokemon p ON p.id=e.pokemon_id AND p.campaign_id=e.campaign_id
        WHERE e.campaign_id=? AND e.state IN ('pending','active') AND (e.pokemon_id IS NULL OR (p.id IS NOT NULL AND
        (p.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers o WHERE o.id=p.trainer_id AND o.campaign_id=p.campaign_id)))) ORDER BY e.activate_hour,e.id");
    $q->execute([$ctx['campaignId']]);$effects=$q->fetchAll(PDO::FETCH_ASSOC);$devices=null;
    if(pokelar_device_ready($pdo)){$d=$pdo->prepare("SELECT id,name,battery_percent FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0 ORDER BY name,id");$d->execute([$ctx['campaignId']]);$devices=$d->fetchAll(PDO::FETCH_ASSOC);}
    return ['campaign'=>$root,'effects'=>$effects,'devices'=>$devices];
}
function pokelar_cam_dispatch(PDO $pdo,array $cfg,string $method,string $route):never{
    header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
    if($method==='POST'&&$route==='/auth/google'){
        $body=pokelar_read_json_body();
        $token=is_string($body['accessToken']??null)?trim($body['accessToken']):'';
        pokelar_json(200,pokelar_cam_exchange_google($pdo,$cfg,$token));
    }
    $claims=pokelar_cam_http_claims($cfg);
    if(($method==='GET'&&preg_match('~^/audio/(state|file/[a-f0-9]{32})$~D',$route,$audio))||
        ($method==='POST'&&preg_match('~^/audio/(save|chunk)$~D',$route,$audio))){
        require_once __DIR__.'/campaign_audio.php';
        $body=$method==='POST'?pokelar_read_json_body():[];
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='POST'?'master_write':'read',
                fn($ctx)=>audio_request($pdo,$ctx,$audio[1],$body));
        }catch(DomainException $e){pokelar_json(409===$e->getCode()?409:422,['ok'=>false,'error'=>$e->getMessage()]);}
        if(isset($result['bytes'])){
            header('Content-Type: '.$result['mime']);
            header('Cache-Control: private, no-store');
            header('X-Content-Type-Options: nosniff');
            echo $result['bytes'];exit;
        }
        pokelar_json(200,['ok'=>true]+$result);
    }
    // CAM-E1: platform metadata is independent of campaign membership.
    // No narrative projection, no legacy fallback, no activation of writes.
    if($method==='POST'&&$route==='/platform/campaigns'){
        pokelar_json(200,pokelar_cam_create_campaign($pdo,$claims,pokelar_read_json_body()));
    }
    if($method==='GET'&&$route==='/platform/campaigns'){
        $rows=pokelar_cam_admin_tx($pdo,function()use($pdo,$claims){
            pokelar_cam_platform($pdo,$claims,true);
            return pokelar_cam_platform_campaigns($pdo,$claims);
        });
        $campaigns=array_map(static fn($r)=>['campaignId'=>$r['id'],'name'=>$r['campaign_name'],
            'status'=>$r['status'],'lifecycleRevision'=>(string)$r['lifecycle_revision'],
            'activeMasters'=>(int)$r['active_masters'],'activeMemberships'=>(int)$r['active_memberships']],$rows);
        pokelar_json(200,['ok'=>true,'campaigns'=>$campaigns]);
    }
    if($method==='GET'&&preg_match('~^/platform/campaigns/(master|[a-f0-9]{32})/deletion-impact$~D',$route,$m)){
        pokelar_json(200,pokelar_cam_deletion_impact($pdo,$claims,$m[1]));
    }
    if(str_starts_with($route,'/platform/')){
        $body=(in_array($method,['PATCH','PUT','DELETE'],true)||($method==='POST'&&in_array($route,['/platform/catalog/items','/platform/users'],true)))?pokelar_read_json_body():[];
        try{$result=pokelar_cam_official_items_http($pdo,$claims,$method,$route,$body)??pokelar_cam_rule_catalog($pdo,$claims,$method,$route,$body)??pokelar_cam_platform_http($pdo,$claims,$method,$route,$body);}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,422],true)?$e->getCode():422,['ok'=>false,'error'=>$e->getMessage()]);}
        if($result!==null)pokelar_json(200,$result);
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    if($method==='GET'&&$route==='/admin/requests'){
        require_once __DIR__.'/campaign_master_requests.php';
        pokelar_json(200,pokelar_cam_http_read($pdo,$claims,'master_read',fn($ctx)=>pokelar_master_requests($pdo,$ctx)));
    }
    if($method==='GET'&&$route==='/admin/users'){
        pokelar_json(200,pokelar_cam_http_read($pdo,$claims,'master_read',fn($ctx)=>pokelar_cam_local_users($pdo,$ctx)));
    }
    if(($method==='POST'&&$route==='/admin/users')||($method==='PATCH'&&preg_match('~^/admin/users/([1-9][0-9]*)$~D',$route,$m))){
        $body=pokelar_read_json_body();
        $ctx=pokelar_cam_http_read($pdo,$claims,'master_write',static fn($ctx)=>$ctx);
        pokelar_cam_admin_http_fields($body,$method==='POST'?['userId','email','expectedMembershipRevision','trainerId','status']:['expectedMembershipRevision','trainerId','status']);
        // An explicit email invitation never lists accounts outside the local
        // membership. Existing identities only; new-account onboarding is gated.
        if($method==='POST'&&array_key_exists('email',$body)){
            if(array_key_exists('userId',$body)||!is_string($body['email'])||strlen($body['email'])>191||
                !filter_var(trim($body['email']),FILTER_VALIDATE_EMAIL)||($body['status']??null)!=='pending'||
                ($body['trainerId']??null)!==null||!array_key_exists('expectedMembershipRevision',$body)||$body['expectedMembershipRevision']!==null)
                pokelar_cam_deny(422,'INVITATION_INVALID');
            $uid=pokelar_cam_http_read($pdo,$claims,'master_write',function($ctx)use($pdo,$body){
                $q=$pdo->prepare("SELECT id FROM app_users WHERE email=? AND status='active' AND google_sub IS NOT NULL AND google_sub<>''");
                $q->execute([strtolower(trim($body['email']))]);$id=$q->fetchColumn();
                if($id===false)pokelar_cam_deny(404,'ACCOUNT_NOT_AVAILABLE');
                return pokelar_cam_admin_http_id($id);
            });
        }else $uid=pokelar_cam_admin_http_id($method==='POST'?($body['userId']??null):$m[1]);
        $trainer=isset($body['trainerId'])?pokelar_cam_admin_http_id($body['trainerId']):null;
        pokelar_cam_set_player($pdo,$claims,$ctx['campaignId'],$ctx['revision'],$uid,
            pokelar_cam_admin_http_revision($body,'expectedMembershipRevision',$method==='POST'),$trainer,pokelar_cam_admin_http_string($body,'status'));
        pokelar_json(200,['ok'=>true]);
    }
    if($method==='DELETE'&&$route==='/player/avatar'){
        pokelar_cam_http_read($pdo,$claims,'trainer_write',function($ctx)use($pdo,$claims){
            $pdo->prepare('UPDATE trainers SET image_url=NULL WHERE id=? AND campaign_id=?')->execute([$ctx['trainerId'],$ctx['campaignId']]);
            pokelar_log_operation($pdo,['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],'remove_avatar','trainers',$ctx['trainerId'],[],true,$ctx['campaignId']);
        });
        pokelar_json(200,['ok'=>true]);
    }
    if($method==='POST'&&in_array($route,['/admin/upload','/player/avatar-upload','/player/screensaver-upload'],true)){
        $personal=$route!=='/admin/upload';
        $forced=$personal?($route==='/player/avatar-upload'?'trainer_avatar':'screensaver'):'';
        $writtenPath=null;
        try{
            $asset=pokelar_cam_http_read($pdo,$claims,$personal?'trainer_write':'master_write',function($ctx)use($pdo,$cfg,$claims,$personal,$forced,&$writtenPath){
                $asset=pokelar_handle_media_upload($pdo,$cfg,['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],
                    $forced,$ctx['campaignId'],$writtenPath);
                if($personal){
                    $field=$forced==='trainer_avatar'?'image_url':'screensaver_url';
                    $pdo->prepare("UPDATE trainers SET $field=? WHERE id=? AND campaign_id=?")->execute([$asset['url'],$ctx['trainerId'],$ctx['campaignId']]);
                }
                return $asset;
            });
        }catch(Throwable $e){
            // A failed transaction must not leave new bytes reachable. Keep
            // any ambiguous committed record intact; orphan cleanup is offline.
            if($writtenPath!==null){
                $relative=basename(dirname($writtenPath)).'/'.basename($writtenPath);
                try{$q=$pdo->prepare('SELECT 1 FROM media_assets WHERE BINARY storage_path=? LIMIT 1');$q->execute([$relative]);
                    if($q->fetchColumn()===false&&is_file($writtenPath))unlink($writtenPath);
                }catch(Throwable $ignored){error_log('Scoped upload cleanup requires offline review');}
            }
            if($e instanceof DomainException)pokelar_json(in_array($e->getCode(),[400,422,500],true)?$e->getCode():422,['ok'=>false,'error'=>$e->getMessage()]);
            throw $e;
        }
        // Never send the physical storage path to a scoped client.
        unset($asset['storagePath']);
        if($asset['assetType']==='archive_doc')$asset['url']=null;
        pokelar_json(200,['ok'=>true,'asset'=>$asset]+($forced==='screensaver'?['screensaverUrl'=>$asset['url']]:[]));
    }
    if($cap=pokelar_cam_master_match($method,$route)){
        $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_cam_master_service($pdo,$ctx,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,422],true)?$e->getCode():422,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    // R03 archive is available only in the existing authenticated private
    // CAM preview. No player endpoint or live deployment gate is enabled.
    $historyMatch=[];
    if($method==='GET'&&($route==='/locations/map-history'||preg_match('~^/locations/map-history/([1-9][0-9]{0,15})(?:/image/([a-f0-9]{64}))?$~D',$route,$historyMatch))){
        try{$result=pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>pokelar_location_history_read($pdo,$cfg,$ctx,new \Pokelar\Locations\Runtime($pdo,$ctx),isset($historyMatch[1])?(int)$historyMatch[1]:null,$historyMatch[2]??null));}
        catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Planimetria non disponibile.']);}
        if(is_string($result)){header('Content-Type: image/png');header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($result));echo $result;exit;}
        pokelar_json(200,$result);
    }
    if(($route==='/admin/location-live/broadcast'&&in_array($method,['GET','POST'],true))||
        ($method==='GET'&&preg_match('~^/locations/silph-live(?:/(status|image/([a-f0-9]{64})|avatar/([a-f0-9-]{36})))?$~D',$route,$broadcastMatch))){
        require_once __DIR__.'/locations_engine/broadcast_http.php';
        $master=$route==='/admin/location-live/broadcast';
        $body=$method==='POST'?pokelar_read_json_body():[];
        $broadcastMatch=$broadcastMatch??[];
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$master?($method==='POST'?'master_write':'master_read'):'read',
                function($ctx)use($pdo,$cfg,$master,$method,$body,$broadcastMatch){
                    if($method==='POST')return pokelar_silph_live_write($pdo,$ctx,$body);
                    if($master||($broadcastMatch[1]??null)==='status')return pokelar_silph_live_status($pdo,$ctx['campaignId']);
                    return pokelar_silph_live_read($pdo,$cfg,$ctx,($broadcastMatch[2]??'')?:null,$broadcastMatch[3]??null);
                });
        }catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'SILPH LIVE · '.$e->problem]);}
        catch(InvalidArgumentException $e){pokelar_json(422,['ok'=>false,'error'=>'Comando SILPH LIVE non valido.']);}
        header('Cache-Control: private, no-store');
        if(is_string($result)||isset($result['bytes'])){
            header('Content-Type: '.(is_string($result)?'image/png':$result['mime']));
            header('X-Content-Type-Options: nosniff');echo is_string($result)?$result:$result['bytes'];exit;
        }
        pokelar_json(200,$result);
    }
    $portraitMatch=[];
    if($method==='GET'&&preg_match('~^/(?:locations/me|admin/location-preview/([1-9][0-9]{0,15}))/avatar/(self|[a-f0-9-]{36})$~D',$route,$portraitMatch)){
        $preview=$portraitMatch[1]!=='';
        try{
            $file=pokelar_cam_http_read($pdo,$claims,$preview?'master_read':'read',function($ctx)use($pdo,$cfg,$preview,$portraitMatch){
                if(!$preview&&($ctx['role']!=='trainer'||!isset($ctx['trainerId'])))throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
                return pokelar_location_portrait($pdo,$cfg,$ctx,new \Pokelar\Locations\Runtime($pdo,$ctx),$preview?(int)$portraitMatch[1]:(int)$ctx['trainerId'],$portraitMatch[2]);
            });
        }catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Immagine non disponibile.']);}
        header('Content-Type: '.$file['mime']);header('X-Content-Type-Options: nosniff');header('Cache-Control: private, no-store');header('Content-Length: '.strlen($file['bytes']));echo $file['bytes'];exit;
    }
    $liveMatch=[];
    $playerImage=[];$resolveMatch=[];
    if(($route==='/locations/me'&&$method==='GET')||($route==='/locations/actions'&&$method==='POST')||($method==='GET'&&preg_match('~^/locations/me/image/([a-f0-9]{64})$~D',$route,$playerImage))||($method==='PATCH'&&preg_match('~^/admin/location-live/requests/([1-9][0-9]{0,15})$~D',$route,$resolveMatch))){
        $body=$method==='GET'?[]:pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='PATCH'?'master_write':($method==='POST'?'trainer_write':'read'),function($ctx)use($pdo,$cfg,$method,$route,$body,$playerImage,$resolveMatch){
                $live=new \Pokelar\Locations\Runtime($pdo,$ctx);
                if($method==='PATCH')return $live->resolve((int)$resolveMatch[1],$body);
                if($method==='POST')return $live->submit($body);
                return pokelar_location_player_read($pdo,$cfg,$ctx,$live,$playerImage[1]??null);
            });
        }catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Azione Luoghi non disponibile: '.$e->problem]);}
        catch(InvalidArgumentException $e){pokelar_json(422,['ok'=>false,'code'=>'INVALID_INPUT','error'=>'Comando Luoghi non valido.']);}
        catch(DomainException $e){pokelar_json(409,['ok'=>false,'code'=>'ACTION_CONFLICT','error'=>'Azione Luoghi non disponibile.']);}
        if(is_string($result)){header('Content-Type: image/png');header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($result));echo $result;exit;}
        pokelar_json(200,$result);
    }
    if($method==='POST'&&$route==='/admin/location-live/prepare-battle'){
        $body=pokelar_read_json_body();
        try{$result=pokelar_cam_http_read($pdo,$claims,'master_write',fn($ctx)=>(new \Pokelar\Locations\Runtime($pdo,$ctx))->prepareBattle($body,['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>'master','trainer_id'=>null]));}
        catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Preparazione lotta non disponibile: '.$e->problem]);}
        catch(InvalidArgumentException|DomainException $e){pokelar_json(409,['ok'=>false,'error'=>'Schieramento non valido.']);}
        pokelar_json(201,$result);
    }
    if(($route==='/admin/location-live'&&in_array($method,['GET','POST'],true))||($method==='GET'&&preg_match('~^/admin/location-preview/([1-9][0-9]{0,15})(/image)?$~D',$route,$liveMatch))){
        $body=$method==='POST'?pokelar_read_json_body():[];
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='POST'?'master_write':'master_read',function($ctx)use($pdo,$cfg,$method,$route,$body,$liveMatch){
                $live=new \Pokelar\Locations\Runtime($pdo,$ctx);
                if($route==='/admin/location-live')return $method==='GET'?$live->master():$live->change($body);
                return pokelar_location_preview($pdo,$cfg,$ctx,$live,(int)$liveMatch[1],isset($liveMatch[2])&&$liveMatch[2]==='/image');
            });
        }catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Luoghi: '.$e->problem]);}
        catch(InvalidArgumentException $e){pokelar_json(422,['ok'=>false,'error'=>'Comando Luoghi non valido.']);}
        catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23'))pokelar_json(409,['ok'=>false,'error'=>'Conflitto Luoghi.']);throw $e;}
        if(is_string($result)){header('Content-Type: image/png');header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($result));echo $result;exit;}
        pokelar_json(200,$result);
    }
    if(preg_match('~^/(admin/)?entities/([1-9][0-9]*)/terminal$~D',$route,$m)&&in_array($method,['GET','POST'],true)){
        $master=$m[1]!=='';$id=(int)$m[2];$write=$method==='POST';$body=$write?pokelar_read_json_body():[];
        try{$result=pokelar_cam_http_read($pdo,$claims,$master?($write?'master_write':'master_read'):($write?'trainer_write':'read'),fn($ctx)=>$master?pokelar_terminal_master($pdo,$ctx,$id,$body,$write):pokelar_terminal_player($pdo,$ctx,$id,$body,$write));}
        catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'error'=>'Terminale non disponibile.']);}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='GET'&&preg_match('~^/media/terminal/([1-9][0-9]*)/([1-9][0-9]*)$~D',$route,$m)){
        try{$file=pokelar_cam_http_read($pdo,$claims,'read',function($ctx)use($pdo,$cfg,$m){
            $e=pokelar_entity_row($pdo,$ctx['campaignId'],'entity_instances',(int)$m[1]);$p=pokelar_terminal_profile($pdo,$ctx['campaignId'],(int)$m[1]);
            if(!$p)throw new DomainException('Documento non disponibile.',404);
            $r=pokelar_terminal_doc($pdo,$ctx,$e,$p,(int)$m[2]);return pokelar_archive_authorized_file($pdo,$cfg,$r['doc'],$ctx['campaignId']);
        });}catch(\Pokelar\Locations\ApiProblem|DomainException $e){pokelar_json(404,['ok'=>false,'error'=>'Documento non disponibile.']);}
        header('Content-Type: '.$file['mime']);header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($file['bytes']));
        header('Content-Disposition: inline; filename="'.rawurlencode($file['filename']).'"');echo $file['bytes'];exit;
    }
    if(in_array($route,['/distribution','/admin/distribution'],true)&&$method==='POST'){
        require_once __DIR__.'/distribution_store.php';$body=pokelar_read_json_body();$master=$route==='/admin/distribution';
        try{$result=pokelar_cam_http_read($pdo,$claims,$master?(in_array($body['action']??null,['inspect','preflight'],true)?'master_read':'master_write'):(in_array($body['action']??null,['catalog','owned','receipt'],true)?'read':'trainer_write'),function($ctx)use($pdo,$body,$master){
            if(($ctx['role']==='master')!==$master)throw new DomainException('Operazione non disponibile.',403);
            return $master?pokelar_distribution_configure($pdo,$ctx,$body):pokelar_distribution_service($pdo,$ctx,$body);
        });}catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23'))pokelar_json(409,['ok'=>false,'error'=>'Conflitto configurazione.']);throw $e;}
        pokelar_json(200,$result);
    }
    if(in_array($route,['/entities/operations','/admin/entities/operations'],true)&&in_array($method,['GET','POST'],true)){
        $master=str_starts_with($route,'/admin/');$body=$method==='POST'?pokelar_read_json_body():[];
        $cap=$master?($method==='GET'?'master_read':'master_write'):($method==='GET'?'read':'trainer_write');
        try{$result=pokelar_cam_http_read($pdo,$claims,$cap,function($ctx)use($pdo,$body,$method,$master){
            if(($ctx['role']==='master')!==$master)throw new DomainException('Operazione non disponibile.',403);
            return pokelar_entity_operation($pdo,$ctx,$body,$method==='POST');
        });}
        catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'error'=>'Interazione non disponibile.']);}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($route==='/admin/entities'&&in_array($method,['GET','POST'],true)){
        $body=$method==='POST'?pokelar_read_json_body():[];
        try{$result=pokelar_cam_http_read($pdo,$claims,$method==='GET'?'master_read':'master_write',fn($ctx)=>pokelar_entity_master($pdo,$ctx,$body,$method==='POST'));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23'))pokelar_json(409,['ok'=>false,'error'=>'Entità referenziata o conflitto.']);throw $e;}
        pokelar_json(200,$result);
    }
    if($route==='/admin/location-editor'&&in_array($method,['GET','POST'],true)){
        $body=$method==='POST'?pokelar_read_json_body():[];
        header('Cache-Control: private, no-store');header('Vary: Authorization');
        try{$result=pokelar_cam_http_read($pdo,$claims,$method==='GET'?'master_read':'master_write',fn($ctx)=>pokelar_location_archive_http($pdo,$cfg,$ctx,$method,$body));}
        catch(\Pokelar\Locations\ApiProblem $e){pokelar_json($e->http,['ok'=>false,'code'=>$e->problem,'error'=>'Operazione archivio non disponibile: '.$e->getMessage()]);}
        catch(InvalidArgumentException $e){pokelar_json(422,['ok'=>false,'code'=>'INVALID_INPUT','error'=>'Dati luogo o geometria non validi.']);}
        catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23'))pokelar_json(409,['ok'=>false,'code'=>'REFERENCED_RESOURCE','error'=>'Risorsa referenziata o conflitto.']);throw $e;}
        pokelar_json(200,$result);
    }
    if($cap=pokelar_cam_location_match($method,$route)){
        $body=in_array($method,['POST','PUT','PATCH'],true)?pokelar_read_json_body():[];
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_cam_location_service($pdo,$ctx,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,422],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    if($cap=pokelar_cam_battle_match($method,$route)){
        // Campaign context authenticates the current actor. Combat uses the
        // complete existing engine and universal catalog, shared across campaigns.
        $withLive=$method==='GET' && $route==='/battle/me' && ($_GET['live']??'')==='1';
        $ctx=pokelar_cam_http_read($pdo,$claims,$cap,function($ctx)use($pdo,$withLive){
            if($withLive && $ctx['role']==='trainer'){
                // Same authorization and read transaction as /locations/silph-live/status.
                require_once __DIR__.'/locations_engine/broadcast_http.php';
                try{$ctx['live']=pokelar_silph_live_status($pdo,$ctx['campaignId']);}
                catch(PDOException $e){$ctx['live']=null;} // Let the browser retry LIVE independently.
            }
            return $ctx;
        });
        if($withLive && $ctx['role']==='trainer'){
            $snapshot=pokelar_player_battle_snapshot($pdo,$ctx['campaignId'],(int)$ctx['trainerId']);
            pokelar_json(200,$snapshot+['live'=>$ctx['live']]);
        }
        $actor=['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']];
        if(preg_match('~^/battle/([1-9][0-9]*)/dex$~D',$route,$match)){
            $body=pokelar_read_json_body();
            $pdo->beginTransaction();
            try{
                $result=pokelar_battle_dex_service($pdo,$actor,(int)$match[1],$body);
                $pdo->commit();
            }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
            pokelar_json(200,$result);
        }
        pokelar_handle_battle($pdo,$cfg,$method,$route,$actor,$ctx['campaignId']);
        pokelar_json(404,['error'=>'Combattimento non disponibile.']);
    }
    if(($master=pokelar_synergy_match($route))!==null){
        $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
        $cap=$master?($method==='GET'?'master_read':'master_write'):($method==='GET'?'read':'trainer_write');
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_synergy_service($pdo,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$master,$method,$route,$body,$ctx['campaignId']));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,422],true)?$e->getCode():422,['error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    if($route==='/camera/current'&&in_array($method,['GET','POST'],true)){
        $write=$method==='POST';$body=$write?pokelar_read_json_body():[];
        try{$r=pokelar_cam_http_read($pdo,$claims,$write?'trainer_write':'read',fn($ctx)=>pokelar_camera_service($pdo,$cfg,$ctx,$body,$write));}
        catch(\Pokelar\Locations\ApiProblem|DomainException $e){pokelar_json(409,['ok'=>false,'error'=>'Immagine CAMERA non disponibile.']);}
        pokelar_json(200,$r);
    }
    if($method==='GET'&&preg_match('~^/media/cover/([1-9][0-9]*)/([1-9][0-9]*)$~D',$route,$m)){
        try{$file=pokelar_cam_http_read($pdo,$claims,'read',function($ctx)use($pdo,$cfg,$m){
            $q=$pdo->prepare('SELECT cover_asset_id FROM locations WHERE campaign_id=? AND id=?');$q->execute([$ctx['campaignId'],$m[1]]);$assetId=$q->fetchColumn();
            if(!$assetId||(string)$assetId!==$m[2])throw new DomainException('Copertina non disponibile.',404);
            if($ctx['role']!=='master'){
                // Same limited authorization as the Foraging catalog, not map discovery.
                $scene=(new \Pokelar\Locations\Runtime($pdo,$ctx))->projection((int)$ctx['trainerId'])['dto'];
                $q=$pdo->prepare('SELECT activities_json FROM cf_location_resources WHERE campaign_id=? AND location_id=? AND enabled=1');$q->execute([$ctx['campaignId'],$m[1]]);$activities=$q->fetchColumn();
                $foraging=$activities&&count(json_decode($activities,true,512,JSON_THROW_ON_ERROR))>0;
                if(!empty($scene['suspended'])||(!$foraging&&(int)($scene['location']['id']??0)!==(int)$m[1]))throw new DomainException('Copertina non disponibile.',404);
            }
            $q=$pdo->prepare("SELECT * FROM media_assets WHERE id=? AND campaign_id=? AND asset_type='location_image'");$q->execute([$assetId,$ctx['campaignId']]);$asset=$q->fetch(PDO::FETCH_ASSOC);
            if(!$asset||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp'],true))throw new DomainException('Copertina non disponibile.',404);
            return pokelar_camera_bytes($cfg,$asset);
        });}catch(\Pokelar\Locations\ApiProblem|DomainException $e){pokelar_json(404,['ok'=>false,'error'=>'Copertina non disponibile.']);}
        header('Cache-Control: private, no-store');header('Content-Type: '.$file['mime']);header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($file['bytes']));echo $file['bytes'];exit;
    }
    if($method==='GET'&&preg_match('~^/media/camera/([1-9][0-9]*)$~D',$route,$m)){
        try{$file=pokelar_cam_http_read($pdo,$claims,'read',function($ctx)use($pdo,$cfg,$m){$src=pokelar_camera_source($pdo,$ctx);if(!$src||(int)$src['asset']['id']!==(int)$m[1])throw new DomainException('Immagine non disponibile.',404);return pokelar_camera_bytes($cfg,$src['asset']);});}
        catch(\Pokelar\Locations\ApiProblem|DomainException $e){pokelar_json(404,['ok'=>false,'error'=>'Immagine non disponibile.']);}
        header('Content-Type: '.$file['mime']);header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($file['bytes']));header('Content-Disposition: inline; filename="'.rawurlencode($file['filename']).'"');echo $file['bytes'];exit;
    }
    if($method==='POST'&&$route==='/activities/skill/roll'){
        require_once __DIR__.'/activity_will.php';
        $body=pokelar_read_json_body();
        try{$result=pokelar_cam_http_read($pdo,$claims,'trainer_write',fn($ctx)=>pokelar_activity_skill_roll($pdo,$ctx,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($cap=pokelar_cam_module_match($method,$route)){
        $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
        try{$r=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_cam_module_service($pdo,$ctx,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($route==='/dice/logs'&&$method==='POST'?201:200,$r);
    }
    if($route==='/archive/notes'&&in_array($method,['GET','PUT'],true)){
        $body=$method==='PUT'?pokelar_read_json_body():[];
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='PUT'?'trainer_write':'read',
                fn($ctx)=>pokelar_archive_notes($pdo,$ctx,$body,$method==='PUT'));
        }catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($archive=pokelar_archive_match($method,$route)){
        $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
        $cap=$archive['master']?($method==='GET'?'master_read':'master_write'):($method==='GET'?'read':'trainer_write');
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_archive_service($pdo,$cfg,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$method,$archive,$body,$ctx['campaignId']));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    if($method==='GET'&&preg_match('~^/media/(admin/)?archive/([1-9][0-9]*)$~D',$route,$m)){
        $master=$m[1]!=='';
        $file=pokelar_cam_http_read($pdo,$claims,$master?'master_read':'read',fn($ctx)=>pokelar_archive_file($pdo,$cfg,$ctx,(int)$m[2],$master));
        header('Content-Type: '.$file['mime']);header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($file['bytes']));
        header('Content-Disposition: inline; filename="'.rawurlencode($file['filename']).'"');echo $file['bytes'];exit;
    }
    if(pokelar_admin_roster_match($method,$route)&&!preg_match('~^/admin/trainers/[1-9][0-9]*/modules$~D',$route)){
        $deleteTrainer=$method==='DELETE' && preg_match('~^/admin/trainers/[1-9][0-9]*$~D',$route);
        $body=($deleteTrainer || in_array($method,['POST','PUT','PATCH'],true))?pokelar_read_json_body():[];
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,$method==='GET'?'master_read':'master_write',function($ctx)use($pdo,$claims,$method,$route,$body){
            [$status,$payload]=pokelar_admin_roster_service($pdo,['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],$method,$route,$body,$ctx['campaignId']);
            if($status>=400)throw new DomainException($payload['error']??'Operazione non completata.',$status);
            return [$status,$payload];
        });}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    if($method==='GET'&&($route==='/trainers/me'||preg_match('~^/admin/trainers/([1-9][0-9]*)$~D',$route,$m))){
        $master=$route!=='/trainers/me';$target=$master?(int)$m[1]:null;
        $result=pokelar_cam_http_read($pdo,$claims,$master?'master_read':'read',function($ctx)use($pdo,$master,$target){
            $id=$master?$target:(int)$ctx['trainerId'];
            if(!$id&&!$master)return null;
            $bundle=pokelar_fetch_trainer_bundle($pdo,$id,$master,true,$ctx['campaignId']);
            if(!$bundle)pokelar_cam_deny(404,'TRAINER_NOT_AVAILABLE');
            return $bundle;
        });
        pokelar_json(200,['ok'=>true,'trainer'=>$result]);
    }
    if($method==='POST'&&preg_match('~^/(trainers/me|admin/trainers/([1-9][0-9]*))/inventory/([1-9][0-9]*)/pocket$~D',$route,$m)){
        $master=$m[1]!=='trainers/me';$body=pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$master?'master_write':'trainer_write',function($ctx)use($pdo,$master,$m,$body){
                $tid=$master?(int)$m[2]:(int)$ctx['trainerId'];
                if(!pokelar_cam_root_exists($pdo,$ctx,'trainers',$tid,true))pokelar_cam_deny(404,'TRAINER_NOT_AVAILABLE');
                return pokelar_inventory_pocket($pdo,['id'=>$ctx['userId'],'role'=>$ctx['role']],$tid,(int)$m[3],$body,$ctx['campaignId']);
            });
        }catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='POST'&&$route==='/items/use'){
        $body=pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,'trainer_write',function($ctx)use($pdo,$body){
                $tid=(int)$ctx['trainerId'];$scope=$ctx['campaignId'];
                $changes=pokelar_use_item($pdo,['id'=>$ctx['userId'],'role'=>$ctx['role'],'trainer_id'=>$tid],$body,$scope);
                return ['ok'=>true,'changes'=>$changes,'items'=>pokelar_fetch_trainer_inventory($pdo,$tid,$scope)];
            });
        }catch(DomainException $e){pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='POST'&&$route==='/trainers/me/inventory/adjust'){
        $body=pokelar_read_json_body();
        try{[$status,$r]=pokelar_cam_http_read($pdo,$claims,'trainer_write',fn($ctx)=>pokelar_inventory_adjust_scoped($pdo,
            ['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role']],(int)$ctx['trainerId'],$body,$ctx['campaignId']));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$r);
    }
    if($method==='POST'&&$route==='/trainers/me/sync'){
        $body=pokelar_read_json_body();
        if(array_diff(array_keys($body),['borsaItems','expectedTrainerId','expectedInventoryToken','installedSlots','trainerStatus','porygonInsideIds'])||!array_intersect(array_keys($body),['borsaItems','installedSlots','trainerStatus','porygonInsideIds']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        try{
            $result=pokelar_cam_http_read($pdo,$claims,'trainer_write',function($ctx)use($pdo,$body){
                $tid=(int)$ctx['trainerId'];$scope=$ctx['campaignId'];
                if(isset($body['expectedTrainerId'])&&(!is_int($body['expectedTrainerId'])||$body['expectedTrainerId']!==$tid))throw new DomainException('Allenatore non valido.',409);
                pokelar_lock_trainer_inventory($pdo,$tid,$scope);
                if(array_key_exists('borsaItems',$body)){
                    if(!is_array($body['borsaItems'])||($body['expectedTrainerId']??null)!==$tid)throw new DomainException('Allenatore o snapshot non valido.',409);
                    $q=$pdo->prepare('SELECT id FROM trainer_inventory WHERE trainer_id=? ORDER BY id FOR UPDATE');$q->execute([$tid]);$q->fetchAll();
                    pokelar_require_inventory_snapshot($tid,pokelar_fetch_trainer_inventory($pdo,$tid,$scope),$body['expectedInventoryToken']??null);
                    pokelar_sync_trainer_inventory($pdo,$tid,$body['borsaItems'],$scope);
                    pokelar_log_operation($pdo,['id'=>$ctx['userId'],'role'=>$ctx['role']],'reorder_inventory','trainers',(string)$tid,[],true,$scope);
                }
                if(array_key_exists('installedSlots',$body)){
                    if(!is_array($body['installedSlots']))throw new DomainException('Slot non validi.',409);
                    pokelar_module_slots($pdo,$tid,$body['installedSlots'],$scope);
                    pokelar_log_operation($pdo,['id'=>$ctx['userId'],'role'=>$ctx['role']],'equip_modules','trainers',(string)$tid,[],true,$scope);
                }
                $vitals=[];
                if(array_key_exists('trainerStatus',$body)){
                    if(!is_array($body['trainerStatus'])||array_diff(array_keys($body['trainerStatus']),['hpCurrent','willCurrent','hpMax','willMax']))throw new DomainException('Parametri vitali non validi.',400);
                    $vitals=$body['trainerStatus'];
                }
                if(array_key_exists('porygonInsideIds',$body))$vitals['porygonInsideIds']=$body['porygonInsideIds'];
                if($vitals){
                    pokelar_trainer_vitals_service($pdo,$tid,$vitals,$scope);
                    pokelar_log_operation($pdo,['id'=>$ctx['userId'],'role'=>$ctx['role']],'sync_trainer_vitals','trainers',(string)$tid,['fields'=>array_keys($vitals)],true,$scope);
                }
                return ['ok'=>true,'trainerId'=>$tid];
            });
        }catch(DomainException $e){pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='POST'&&preg_match('~^/trainers/me/inventory/([1-9][0-9]*)/transfer$~D',$route,$m)){
        $body=pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,'trainer_write',fn($ctx)=>pokelar_inventory_transfer($pdo,
                ['id'=>$ctx['userId'],'role'=>$ctx['role']],(int)$ctx['trainerId'],(int)$m[1],$body,$ctx['campaignId']));
        }catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='PUT'&&$route==='/progression/rules'){
        $body=pokelar_read_json_body();
        try{$result=pokelar_cam_http_read($pdo,$claims,'master_write',fn($ctx)=>
            pokelar_save_combat_settings($pdo,$ctx['campaignId'],$body,$claims['email']));}
        catch(DomainException $e){pokelar_json(400,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='GET'&&$route==='/progression/rules'){
        $result=pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>['ok'=>true,'defenseMode'=>pokelar_defense_mode($pdo,$ctx['campaignId']),
            'combatRules'=>(pokelar_combat_settings($pdo,$ctx['campaignId'])['combatRules']??[])+POKELAR_COMBAT_DEFAULTS,
            'technicalMoves'=>$ctx['role']==='master'?(pokelar_combat_settings($pdo,$ctx['campaignId'])['technicalMoves']??[]):[],
            'ranks'=>POKELAR_RANKS,'trainerAgeBonuses'=>POKELAR_TRAINER_AGE_BONUSES,'trainerAttributeLimits'=>pokelar_trainer_editor_limits()]);
        pokelar_json(200,$result);
    }
    if(in_array($method,['GET','POST'],true)&&preg_match('~^/progression/(?:(pokemon|trainer)/([1-9][0-9]*)|(me))$~D',$route,$m)){
        $body=$method==='POST'?pokelar_read_json_body():[];
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='POST'?'write':'read',function($ctx)use($pdo,$method,$m,$body,$claims){
                return pokelar_progression_service($pdo,['id'=>$ctx['userId'],'email'=>$claims['email'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$method,$m,$body,$ctx['campaignId']);
            });
        }catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if(pokelar_is_pokemon_route($method,$route)){
        $body=$method==='GET'?[]:pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,$method==='GET'?'read':'trainer_write',fn($ctx)=>pokelar_pokemon_routes($pdo,
                ['id'=>$ctx['userId'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$method,$route,$body,$ctx['campaignId']));
        }catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,404,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($match=pokelar_com_route($method,$route)){
        $write=$method!=='GET';
        $cap=$match['master']?($write?'master_write':'master_read'):($write?'trainer_write':'read');
        $body=$method==='POST'?pokelar_read_json_body():[];
        try{
            [$status,$payload]=pokelar_cam_http_read($pdo,$claims,$cap,fn($ctx)=>pokelar_com_service($pdo,
                ['id'=>$ctx['userId'],'role'=>$ctx['role'],'trainer_id'=>$ctx['trainerId']],$match,$body,$ctx['campaignId']));
        }catch(DomainException $e){pokelar_json($e->getCode()===403?403:400,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json($status,$payload);
    }
    require_once __DIR__.'/campaign_activity_repair_api.php';
    if(($repairCap=pokelar_as_repair_route($method,$route))!==null){
        $body=$method==='GET'?[]:pokelar_read_json_body();
        header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
        try{$result=pokelar_cam_http_read($pdo,$claims,$repairCap,fn($ctx)=>pokelar_as_repair_api($pdo,$ctx,$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,503],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    require_once __DIR__.'/campaign_activity_training_api.php';
    if(($trainingCap=pokelar_as_training_route($method,$route))!==null){
        $body=$method==='POST'?pokelar_read_json_body():[];
        header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
        try{$result=pokelar_cam_http_read($pdo,$claims,$trainingCap,fn($ctx)=>pokelar_as_training_api($pdo,$ctx,$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,503],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    require_once __DIR__.'/campaign_cf_api.php';
    if(($cfCap=pokelar_cf_api_match($method,$route))!==null){
        $body=in_array($method,['POST','PUT'],true)?pokelar_read_json_body():[];
        header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
        try{$result=pokelar_cam_http_read($pdo,$claims,$cfCap,fn($ctx)=>pokelar_cf_api($pdo,$ctx,$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,503],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    require_once __DIR__.'/campaign_activity_records_api.php';
    if(($asRecords=pokelar_as_records_match($method,$route))!==null){
        header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
        try{$result=pokelar_cam_http_read($pdo,$claims,$asRecords['master']?'master_read':'read',fn($ctx)=>pokelar_as_records_api($pdo,$ctx,$method,$route));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,503],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    require_once __DIR__.'/campaign_activity_budget_api.php';
    if(($asCap=pokelar_as_budget_route($method,$route))!==null){
        $body=$method==='PUT'?pokelar_read_json_body():[];
        header('Cache-Control: private, no-store');header('Vary: Authorization, X-Pokelar-Campaign, X-Pokelar-Context-Revision');
        try{$result=pokelar_cam_http_read($pdo,$claims,$asCap,fn($ctx)=>pokelar_as_budget_api($pdo,$ctx,$method,$route,$body));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,404,409,503],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='POST'&&$route==='/admin/campaign/cleanup'){
        require_once __DIR__.'/campaign_cleanup.php';$body=pokelar_read_json_body();
        pokelar_json(200,pokelar_cam_http_read($pdo,$claims,'master_write',fn($ctx)=>pokelar_campaign_cleanup($pdo,$ctx,$body)));
    }
    if($method==='GET'&&$route==='/admin/campaign'){
        pokelar_json(200,['ok'=>true]+pokelar_cam_http_read($pdo,$claims,'master_read',fn($ctx)=>pokelar_cam_clock_read($pdo,$ctx)));
    }
    if($method==='PUT'&&in_array($route,['/admin/campaign/battery-rate','/admin/campaign/battery-adjust'],true)){
        $body=pokelar_read_json_body();
        try{$result=pokelar_cam_http_read($pdo,$claims,'master_write',fn($ctx)=>pokelar_device_master($pdo,$ctx,$body,$route==='/admin/campaign/battery-rate'));}
        catch(DomainException $e){pokelar_json(in_array($e->getCode(),[400,403,409],true)?$e->getCode():409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,$result);
    }
    if($method==='PUT'&&in_array($route,['/admin/campaign/time','/admin/campaign/feed','/admin/campaign/center'],true)){
        $body=pokelar_read_json_body();
        try{
            $result=pokelar_cam_http_read($pdo,$claims,'master_write',function($ctx)use($pdo,$body,$route){
                $result=pokelar_campaign_change($pdo,$body,$route==='/admin/campaign/feed',$ctx['campaignId'],$route==='/admin/campaign/center');
                pokelar_cam_clock_audit($pdo,$ctx,$route==='/admin/campaign/center'?'pokemon_center':'campaign_time','campaign_config',$ctx['campaignId'],$result);
                return $result;
            });
        }catch(DomainException $e){pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,['ok'=>true]+$result);
    }
    if($method==='PUT'&&$route==='/admin/campaign/effects/cancel'){
        $body=pokelar_read_json_body();
        try{
            pokelar_cam_http_read($pdo,$claims,'master_write',function($ctx)use($pdo,$body){
                $result=pokelar_campaign_cancel_effects($pdo,$body,$ctx['campaignId']);
                pokelar_cam_clock_audit($pdo,$ctx,'cancel_effects','campaign_item_effects',(string)$result['ids'][0],$result);
            });
        }catch(DomainException $e){pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,['ok'=>true]);
    }
    if($method==='PUT'&&preg_match('~^/admin/campaign/rest/([1-9][0-9]*)$~D',$route,$m)){
        $id=filter_var($m[1],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        if($id===false)pokelar_cam_deny(404,'EFFECT_NOT_AVAILABLE');
        try{
            $result=pokelar_cam_http_read($pdo,$claims,'master_write',function($ctx)use($pdo,$id){
                $q=$pdo->prepare('SELECT id FROM campaign_item_effects WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$id,$ctx['campaignId']]);
                if(!$q->fetchColumn())pokelar_cam_deny(404,'EFFECT_NOT_AVAILABLE');
                $result=pokelar_item_confirm_rest($pdo,$id,$ctx['campaignId']);
                pokelar_cam_clock_audit($pdo,$ctx,'confirm_rest','campaign_item_effects',(string)$id,$result);return $result;
            });
        }catch(DomainException $e){pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);}
        pokelar_json(200,['ok'=>true,'changes'=>$result]);
    }
    if($method!=='GET')pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    if($route==='/auth/me'){
        // No trainer bundle from the unconverted legacy reader.
        $session=pokelar_cam_auth_payload($pdo,$claims);
        if(isset($_SERVER['HTTP_X_POKELAR_CAMPAIGN'])||isset($_SERVER['HTTP_X_POKELAR_CONTEXT_REVISION']))
            $session['context']=pokelar_cam_http_read($pdo,$claims,'read',static fn($ctx)=>$ctx);
        pokelar_json(200,['ok'=>true]+$session);
    }
    if($route==='/trainers/peers')pokelar_json(200,['ok'=>true,'peers'=>pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>pokelar_cam_http_peers($pdo,$ctx))]);
    if($route==='/locations/published')pokelar_json(200,['ok'=>true,'locations'=>pokelar_cam_http_read($pdo,$claims,'read',fn($ctx)=>pokelar_cam_http_locations($pdo,$ctx))]);
    if(preg_match('~^/media/asset/([1-9][0-9]*)$~D',$route,$m)){
        $id=filter_var($m[1],FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        if($id===false)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
        $file=pokelar_cam_http_read($pdo,$claims,'read',function($ctx)use($pdo,$cfg,$id){
            // Deny R03 originals even if a different media adapter or alias
            // would otherwise authorize this asset.
            if($ctx['role']!=='master'){
                $q=$pdo->prepare('SELECT storage_path FROM media_assets WHERE id=?');$q->execute([$id]);$storage=$q->fetchColumn();
                if(is_string($storage)){
                    $q=$pdo->prepare('SELECT id FROM media_assets WHERE BINARY storage_path=?');$q->execute([$storage]);
                    if(pokelar_r03_reserved_location_asset($pdo,$q->fetchAll(PDO::FETCH_COLUMN),$storage))pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
                }
            }
            $r=pokelar_cam_http_media($pdo,$ctx,$id)??pokelar_cam_personal_media($pdo,$ctx,$id)??pokelar_cam_local_item_media($pdo,$ctx,$id)??pokelar_machine_media($pdo,$ctx,$id);
            if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $p=pokelar_resolve_safe_upload_path($cfg,$r['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
            if(!$p||!$base||substr($p,strlen($base)+1)!==$r['storage_path'])pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $size=filesize($p);if($size===false||$size>5*1024*1024)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            $bytes=file_get_contents($p,false,null,0,5*1024*1024+1);
            if($bytes===false||strlen($bytes)!==$size)pokelar_cam_deny(404,'MEDIA_NOT_AVAILABLE');
            return ['row'=>$r,'bytes'=>$bytes];
        });
        header('Content-Type: '.$file['row']['mime_type']);header('X-Content-Type-Options: nosniff');header('Content-Length: '.strlen($file['bytes']));
        header('Content-Disposition: inline; filename="'.rawurlencode($file['row']['original_filename']).'"');
        echo $file['bytes'];exit;
    }
    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
}
