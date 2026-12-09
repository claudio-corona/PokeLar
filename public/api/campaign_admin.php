<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_context.php';

// CAM-E services. No legacy router registration; only after coordinated
// cutover. No client-supplied role, no narrative data in platform responses.
function pokelar_cam_admin_tx(PDO $pdo,callable $fn): mixed {
    if($pdo->inTransaction())throw new LogicException('Admin service owns transaction');
    $pdo->beginTransaction();
    try{$result=$fn();$pdo->commit();return $result;}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
function pokelar_cam_admin_root(PDO $pdo,string $id): array {
    if(!pokelar_cam_valid_id($id))pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT id,campaign_name,status,lifecycle_revision FROM campaign_config WHERE id=? FOR UPDATE');
    $q->execute([$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r) pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    return $r;
}
function pokelar_cam_admin_accounts(PDO $pdo,array $ids): array {
    $clean=[];
    foreach($ids as $id){$v=pokelar_cam_uint($id);if($v===null||$v==='0')pokelar_cam_deny(422,'ACCOUNT_ID_INVALID');$clean[]=$v;}
    $clean=array_values(array_unique($clean));usort($clean,fn($a,$b)=>strlen($a)<=>strlen($b)?:strcmp($a,$b));
    $q=$pdo->prepare('SELECT id,status,platform_role,google_sub,auth_revision FROM app_users WHERE id=? FOR UPDATE');$out=[];
    foreach($clean as $id){$q->execute([$id]);$r=$q->fetch(PDO::FETCH_ASSOC);if(!$r)pokelar_cam_deny(404,'ACCOUNT_NOT_AVAILABLE');$out[$id]=$r;}
    return $out;
}
function pokelar_cam_admin_member(PDO $pdo,string $id,string $uid,?string $revision): ?array {
    $q=$pdo->prepare('SELECT campaign_role,status,trainer_id,revision FROM campaign_memberships WHERE campaign_id=? AND user_id=? FOR UPDATE');
    $q->execute([$id,$uid]);$r=$q->fetch(PDO::FETCH_ASSOC)?:null;
    if(($r===null&&$revision!==null)||($r!==null&&($revision===null||pokelar_cam_uint($r['revision'])!==$revision)))pokelar_cam_deny(409,'MEMBERSHIP_STALE');
    return $r;
}
function pokelar_cam_admin_audit(PDO $pdo,string $actor,?string $campaign,string $action,string $entity,string $id,array $details):void {
    $q=$pdo->prepare('INSERT INTO operation_logs(actor_user_id,action,entity_type,entity_id,details_json,campaign_id,scope_kind) VALUES(?,?,?,?,?,?,?)');
    $q->execute([$actor,$action,$entity,$id,json_encode($details,JSON_THROW_ON_ERROR),$campaign,$campaign===null?'global':'campaign']);
}
function pokelar_cam_platform_campaigns(PDO $pdo,array $claims):array {
    pokelar_cam_platform($pdo,$claims);
    return $pdo->query("SELECT c.id,c.campaign_name,c.status,c.lifecycle_revision,
        (SELECT COUNT(*) FROM campaign_memberships m WHERE m.campaign_id=c.id AND m.status='active') AS active_memberships,
        (SELECT COUNT(*) FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id
         WHERE m.campaign_id=c.id AND m.campaign_role='master' AND m.status='active' AND m.trainer_id IS NULL
           AND u.status='active' AND u.google_sub IS NOT NULL AND u.google_sub<>'') AS active_masters
        FROM campaign_config c ORDER BY c.campaign_name,c.id")->fetchAll(PDO::FETCH_ASSOC);
}
function pokelar_cam_set_master(PDO $pdo,array $claims,string $id,string $uid,?string $expected,bool $grant,bool $replaceTrainer=false):void {
    pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$uid,$expected,$grant,$replaceTrainer){
        $root=pokelar_cam_admin_root($pdo,$id);
        $accounts=pokelar_cam_admin_accounts($pdo,[$claims['uid']??null,$uid]);
        $actor=pokelar_cam_platform($pdo,$claims,true);
        if($root['status']==='deleting')pokelar_cam_deny(409,'CAMPAIGN_DELETING');
        $member=pokelar_cam_admin_member($pdo,$id,$uid,$expected);
        if($grant){
            $target=$accounts[$uid];
            if($target['status']!=='active'||!is_string($target['google_sub'])||$target['google_sub']==='')pokelar_cam_deny(422,'ACCOUNT_NOT_VERIFIED');
            if($member&&$member['campaign_role']==='trainer'&&!$replaceTrainer)pokelar_cam_deny(409,'ROLE_REPLACEMENT_REQUIRED');
            if($member){
                $pdo->prepare("UPDATE campaign_memberships SET campaign_role='master',status='active',trainer_id=NULL,revision=revision+1 WHERE campaign_id=? AND user_id=?")->execute([$id,$uid]);
            }else{
                $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,invited_by_user_id) VALUES(?,?,'master','active',?)")->execute([$id,$uid,$actor['id']]);
            }
        }else{
            if(!$member||$member['campaign_role']!=='master'||$member['status']!=='active')pokelar_cam_deny(404,'MASTER_NOT_AVAILABLE');
            $pdo->prepare("UPDATE campaign_memberships SET status='revoked',revision=revision+1 WHERE campaign_id=? AND user_id=?")->execute([$id,$uid]);
            if(!pokelar_cam_has_master($pdo,$id))pokelar_cam_deny(409,'LAST_MASTER');
        }
        // Platform audit only metadata, never campaign contents.
        pokelar_cam_admin_audit($pdo,$actor['id'],null,$grant?'cam.master.grant':'cam.master.revoke','campaign',$id,['userId'=>$uid]);
    });
}
function pokelar_cam_set_player(PDO $pdo,array $claims,string $id,string $contextRevision,string $uid,?string $expected,?string $trainerId,string $status):void {
    if(!in_array($status,['pending','active','revoked'],true))pokelar_cam_deny(422,'MEMBERSHIP_STATUS_INVALID');
    pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$contextRevision,$uid,$expected,$trainerId,$status){
        pokelar_cam_admin_root($pdo,$id);
        $accounts=pokelar_cam_admin_accounts($pdo,[$claims['uid']??null,$uid]);
        $actor=pokelar_cam_context($pdo,$claims,$id,$contextRevision,'master_write',true);
        $member=pokelar_cam_admin_member($pdo,$id,$uid,$expected);
        if($member&&$member['campaign_role']!=='trainer')pokelar_cam_deny(403,'MASTER_MANAGED_BY_PLATFORM');
        if($status==='revoked'&&$member===null)pokelar_cam_deny(404,'MEMBERSHIP_NOT_AVAILABLE');
        if($status==='active'){
            $target=$accounts[$uid];
            if($target['status']!=='active'||!is_string($target['google_sub'])||$target['google_sub']==='')pokelar_cam_deny(422,'ACCOUNT_NOT_VERIFIED');
            if($trainerId===null)pokelar_cam_deny(422,'PG_REQUIRED');
        }
        if($status==='revoked')$trainerId=$member['trainer_id']===null?null:(string)$member['trainer_id'];
        if($trainerId!==null&&$status!=='revoked'){
            $t=pokelar_cam_trainer_metadata($pdo,$trainerId,true);
            if(!$t||$t['campaign_id']!==$id||$t['trainer_type']!=='PG'||(int)$t['is_archived']!==0)pokelar_cam_deny(422,'PG_NOT_AVAILABLE');
        }
        if($member){
            $pdo->prepare("UPDATE campaign_memberships SET status=?,trainer_id=?,revision=revision+1 WHERE campaign_id=? AND user_id=?")->execute([$status,$trainerId,$id,$uid]);
        }else{
            $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id,invited_by_user_id) VALUES(?,?,'trainer',?,?,?)")->execute([$id,$uid,$status,$trainerId,$actor['userId']]);
        }
        pokelar_cam_admin_audit($pdo,$actor['userId'],$id,'cam.player.'.$status,'membership',$uid,['trainerId'=>$trainerId]);
    });
}
function pokelar_cam_set_account(PDO $pdo,array $claims,string $uid,string $expected,string $status,string $platformRole):void {
    if(!in_array($status,['active','disabled','revoked'],true)||!in_array($platformRole,['standard','admin'],true))pokelar_cam_deny(422,'ACCOUNT_STATE_INVALID');
    pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$uid,$expected,$status,$platformRole){
        // Until campaign creation is enabled, all global security mutations
        // serialize on the ordered root set, before account locks.
        $pdo->query('SELECT id FROM campaign_config ORDER BY id FOR UPDATE')->fetchAll();
        $accounts=pokelar_cam_admin_accounts($pdo,[$claims['uid']??null,$uid]);
        $actor=pokelar_cam_platform($pdo,$claims,true);$target=$accounts[$uid];
        if(pokelar_cam_uint($target['auth_revision'])!==$expected)pokelar_cam_deny(409,'ACCOUNT_STALE');
        if($status==='active'&&(!is_string($target['google_sub'])||$target['google_sub']===''))pokelar_cam_deny(422,'ACCOUNT_NOT_VERIFIED');
        $pdo->prepare('UPDATE app_users SET status=?,platform_role=?,auth_revision=auth_revision+1 WHERE id=?')->execute([$status,$platformRole,$uid]);
        if(!(int)$pdo->query("SELECT COUNT(*) FROM app_users WHERE platform_role='admin' AND status='active' AND google_sub IS NOT NULL AND google_sub<>''")->fetchColumn())pokelar_cam_deny(409,'LAST_ADMIN');
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.account.security','account',$uid,['status'=>$status,'platformRole'=>$platformRole]);
    });
}
function pokelar_cam_campaign_lifecycle(PDO $pdo,array $claims,string $id,string $expected,string $status):void {
    if(!in_array($status,['archived','active'],true))pokelar_cam_deny(422,'LIFECYCLE_INVALID');
    pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$expected,$status){
        $root=pokelar_cam_admin_root($pdo,$id);$actor=pokelar_cam_platform($pdo,$claims,true);
        if($root['status']==='deleting'||pokelar_cam_uint($root['lifecycle_revision'])!==$expected)pokelar_cam_deny(409,'LIFECYCLE_STALE');
        if($root['status']===$status)return;
        if($status==='archived'){
            $q=$pdo->prepare("SELECT 1 FROM battle_encounters WHERE campaign_id=? AND status IN ('active','paused') LIMIT 1");$q->execute([$id]);
            if($q->fetchColumn()!==false)pokelar_cam_deny(409,'BATTLE_IN_PROGRESS');
            $q=$pdo->prepare("SELECT 1 FROM synergy_operations s JOIN trainers t ON t.id=s.trainer_id WHERE t.campaign_id=? AND s.status IN ('pending','authorized','rolled') LIMIT 1");$q->execute([$id]);
            if($q->fetchColumn()!==false)pokelar_cam_deny(409,'SYNERGY_IN_PROGRESS');
        }elseif(!pokelar_cam_has_master($pdo,$id))pokelar_cam_deny(409,'CAMPAIGN_NO_MASTER');
        $pdo->prepare('UPDATE campaign_config SET status=?,lifecycle_revision=lifecycle_revision+1 WHERE id=?')->execute([$status,$id]);
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.lifecycle.'.$status,'campaign',$id,[]);
    });
}
// Creation, irreversible deletion and model copying remain unavailable
// until their complete scope/dependency and operational gates are satisfied.
function pokelar_cam_platform_mutation_gate(PDO $pdo,array $claims,string $operation):never {
    pokelar_cam_platform($pdo,$claims);
    if(!in_array($operation,['create','purge','copy_model'],true))pokelar_cam_deny(422,'PLATFORM_OPERATION_INVALID');
    pokelar_cam_deny(409,'CAMPAIGN_ACTIVATION_GATE');
}

 
// CAM-E2 HTTP adapter. Each mutation reuses the service-owned transaction.
// Pre-authorization avoids exposing resource existence to non-Admins before
// the locked authorization check in the writer.
function pokelar_cam_admin_http_id(mixed $v):string{
    $id=pokelar_cam_uint($v);if($id===null||$id==='0')pokelar_cam_deny(422,'ACCOUNT_ID_INVALID');
    return $id;
}
function pokelar_cam_admin_http_revision(array $body,string $key,bool $nullable=false):?string{
    if(!array_key_exists($key,$body))pokelar_cam_deny(422,'REVISION_REQUIRED');
    if($nullable&&$body[$key]===null)return null;
    $rev=pokelar_cam_uint($body[$key]);if($rev===null) pokelar_cam_deny(422,'REVISION_INVALID');
    return $rev;
}
function pokelar_cam_admin_http_fields(array $body,array $allowed):void{
    if(array_diff(array_keys($body),$allowed))pokelar_cam_deny(422,'UNSUPPORTED_ADMIN_FIELD');
}
function pokelar_cam_admin_http_string(array $body,string $key):string{
    if(!is_string($body[$key]??null))pokelar_cam_deny(422,'ADMIN_FIELD_INVALID');
    return $body[$key];
}
function pokelar_cam_platform_user_projection(array $r):array{
    return ['userId'=>(string)$r['id'],'email'=>$r['email'],'displayName'=>$r['display_name'],
        'status'=>$r['status'],'platformRole'=>$r['platform_role'],'authRevision'=>(string)$r['auth_revision'],
        'verified'=>is_string($r['google_sub'])&&$r['google_sub']!==''];
}
function pokelar_cam_platform_http(PDO $pdo,array $claims,string $method,string $route,array $body):?array{
    $m=[];
    if($method==='POST'&&$route==='/platform/users')return pokelar_cam_invite_account($pdo,$claims,$body);
    if($method==='GET'&&$route==='/platform/status'){
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims){
            pokelar_cam_platform($pdo,$claims,true);
            $counts=[];
            foreach(['campaign_config','app_users','campaign_memberships'] as $table)
                $counts[$table]=(int)$pdo->query('SELECT COUNT(*) FROM '.$table)->fetchColumn();
            $quarantine=[];
            foreach(['items','media_assets','operation_logs'] as $table)
                $quarantine[$table]=(int)$pdo->query("SELECT COUNT(*) FROM ".$table." WHERE scope_kind='quarantine'")->fetchColumn();
            $logs=$pdo->query("SELECT action,entity_type,entity_id,created_at FROM operation_logs WHERE scope_kind='global' AND campaign_id IS NULL AND action LIKE 'cam.%' ORDER BY id DESC LIMIT 50")->fetchAll(PDO::FETCH_ASSOC);
            return ['ok'=>true,'mode'=>'private_preview','counts'=>$counts,'quarantine'=>$quarantine,'audit'=>$logs,'purgeEnabled'=>false,'productionReady'=>false];
        });
    }
    if($method==='GET'&&($route==='/platform/users'||preg_match('~^/platform/users/([1-9][0-9]*)$~D',$route,$m))){
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$route,$m){
            pokelar_cam_platform($pdo,$claims,true);
            $sql='SELECT id,email,display_name,status,platform_role,auth_revision,google_sub FROM app_users';
            if($route==='/platform/users'){
                $search=$_GET['q']??'';$after=pokelar_cam_uint($_GET['after']??'0');
                if(!is_string($search)||strlen($search)>191||$after===null)pokelar_cam_deny(422,'ACCOUNT_SEARCH_INVALID');
                $search=trim($search);
                $q=$pdo->prepare($sql.' WHERE id>? AND (?=\'\' OR LOCATE(?,email)>0 OR LOCATE(?,COALESCE(display_name,\'\'))>0) ORDER BY id LIMIT 201');
                $q->execute([$after,$search,$search,$search]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
                $more=count($rows)>200;if($more)array_pop($rows);
                return ['ok'=>true,'users'=>array_map('pokelar_cam_platform_user_projection',$rows),
                    'nextAfter'=>$more?(string)$rows[count($rows)-1]['id']:null];
            }
            $q=$pdo->prepare($sql.' WHERE id=?');$q->execute([pokelar_cam_admin_http_id($m[1])]);$r=$q->fetch(PDO::FETCH_ASSOC);
            if(!$r)pokelar_cam_deny(404,'ACCOUNT_NOT_AVAILABLE');
            return ['ok'=>true,'user'=>pokelar_cam_platform_user_projection($r)];
        });
    }
    if($method==='GET'&&preg_match('~^/platform/campaigns/(master|[a-f0-9]{32})/masters$~D',$route,$m)){
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$m){
            pokelar_cam_platform($pdo,$claims);
            pokelar_cam_admin_root($pdo,$m[1]);pokelar_cam_platform($pdo,$claims,true);
            $q=$pdo->prepare("SELECT m.user_id,m.campaign_role,m.status,m.revision,u.email,u.display_name
                FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id WHERE m.campaign_id=? ORDER BY m.user_id");
            $q->execute([$m[1]]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
            // Platform membership metadata never includes the linked PG or notes.
            return ['ok'=>true,'members'=>array_map(static fn($r)=>['userId'=>(string)$r['user_id'],'role'=>$r['campaign_role'],
                'status'=>$r['status'],'revision'=>(string)$r['revision'],'email'=>$r['email'],'displayName'=>$r['display_name']],$rows)];
        });
    }
    if($method==='PATCH'&&preg_match('~^/platform/campaigns/(master|[a-f0-9]{32})/status$~D',$route,$m)){
        pokelar_cam_platform($pdo,$claims);
        pokelar_cam_admin_http_fields($body,['status','expectedLifecycleRevision']);
        pokelar_cam_campaign_lifecycle($pdo,$claims,$m[1],pokelar_cam_admin_http_revision($body,'expectedLifecycleRevision'),pokelar_cam_admin_http_string($body,'status'));
        return ['ok'=>true];
    }
    if(in_array($method,['PUT','DELETE'],true)&&preg_match('~^/platform/campaigns/(master|[a-f0-9]{32})/masters/([1-9][0-9]*)$~D',$route,$m)){
        pokelar_cam_platform($pdo,$claims);
        pokelar_cam_admin_http_fields($body,$method==='PUT'?['expectedMembershipRevision','replaceTrainer']:['expectedMembershipRevision']);
        if(array_key_exists('replaceTrainer',$body)&&!is_bool($body['replaceTrainer']))pokelar_cam_deny(422,'ROLE_REPLACEMENT_INVALID');
        pokelar_cam_set_master($pdo,$claims,$m[1],pokelar_cam_admin_http_id($m[2]),
            pokelar_cam_admin_http_revision($body,'expectedMembershipRevision',$method==='PUT'),$method==='PUT',$body['replaceTrainer']??false);
        return ['ok'=>true];
    }
    if($method==='PATCH'&&preg_match('~^/platform/users/([1-9][0-9]*)$~D',$route,$m)){
        pokelar_cam_platform($pdo,$claims);
        pokelar_cam_admin_http_fields($body,['status','platformRole','expectedAuthRevision']);
        pokelar_cam_set_account($pdo,$claims,pokelar_cam_admin_http_id($m[1]),
            pokelar_cam_admin_http_revision($body,'expectedAuthRevision'),pokelar_cam_admin_http_string($body,'status'),pokelar_cam_admin_http_string($body,'platformRole'));
        return ['ok'=>true];
    }
    return null;
}
function pokelar_cam_local_users(PDO $pdo,array $ctx):array{
    $q=$pdo->prepare("SELECT m.user_id,m.campaign_role,m.status,m.revision,t.id AS trainer_id,u.email,u.display_name
        FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id
        LEFT JOIN trainers t ON t.id=m.trainer_id AND t.campaign_id=m.campaign_id
        WHERE m.campaign_id=? ORDER BY m.user_id");
    $q->execute([$ctx['campaignId']]);
    return ['ok'=>true,'users'=>array_map(static fn($r)=>['userId'=>(string)$r['user_id'],'role'=>$r['campaign_role'],
        'status'=>$r['status'],'revision'=>(string)$r['revision'],'email'=>$r['email'],'displayName'=>$r['display_name'],
        'trainerId'=>$r['trainer_id']===null?null:(string)$r['trainer_id']],$q->fetchAll(PDO::FETCH_ASSOC))];
}


// CAM-E6: global official item definitions, independent of campaign access.
// Keep the existing item validator/writer; no second item catalog.
function pokelar_cam_official_item_projection(array $r):array{
    return ['dbId'=>(int)$r['id'],'id'=>$r['slug'],'name'=>$r['name'],'category'=>$r['category'],
        'description'=>$r['description'],'effect'=>$r['effect'],'cost'=>$r['cost'],'imageUrl'=>null,'isCustom'=>false,
        'isHealingItem'=>(bool)$r['is_healing_item'],'isConsumable'=>(bool)$r['is_consumable'],'isStackable'=>(bool)$r['is_stackable'],
        'defaultMaxUses'=>$r['default_max_uses']!==null?(int)$r['default_max_uses']:null,
        'healingUnits'=>$r['healing_units']!==null?(int)$r['healing_units']:null,'specialProperties'=>$r['special_properties'],
        'useProfile'=>isset($r['use_profile_json'])?json_decode($r['use_profile_json'],true,512,JSON_THROW_ON_ERROR):null,
        'effectDefinitions'=>isset($r['effect_definitions_json'])?json_decode($r['effect_definitions_json'],true,512,JSON_THROW_ON_ERROR):null,
        'modelRevision'=>pokelar_cam_item_model_revision($r)];
}
function pokelar_cam_official_items_http(PDO $pdo,array $claims,string $method,string $route,array $body):?array{
    $m=[];if($route!=='/platform/catalog/items'&&!preg_match('~^/platform/catalog/items/([1-9][0-9]*)$~D',$route,$m))return null;
    $id=isset($m[1])?pokelar_cam_uint($m[1]):null;
    pokelar_cam_platform($pdo,$claims);
    if(isset($m[1])&&($id===null||$id==='0'))pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
    if($method==='GET'){
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id){
            pokelar_cam_platform($pdo,$claims,true);
            $sql="SELECT * FROM items WHERE scope_kind='official' AND scope_namespace='G' AND campaign_id IS NULL AND is_custom=0";
            if($id!==null){
                $q=$pdo->prepare($sql.' AND id=?');$q->execute([$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
                if(!$r)pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
                return ['ok'=>true,'item'=>pokelar_cam_official_item_projection($r)];
            }
            $rows=$pdo->query($sql.' ORDER BY name,id')->fetchAll(PDO::FETCH_ASSOC);
            return ['ok'=>true,'items'=>array_map('pokelar_cam_official_item_projection',$rows)];
        });
    }
    if(($method==='POST'&&$id===null)||($method==='PATCH'&&$id!==null)){
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$body){
            // Global definitions can affect any campaign; serialize with
            // campaign writers in the established root -> account order.
            $pdo->query('SELECT id FROM campaign_config ORDER BY id FOR UPDATE')->fetchAll();
            $actor=pokelar_cam_platform($pdo,$claims,true);
            if(array_key_exists('dbId',$body)||($id===null&&array_key_exists('expectedModelRevision',$body)))pokelar_cam_deny(422,'ITEM_ID_INVALID');
            if($id!==null)$body['dbId']=$id;
            [, $result]=pokelar_cam_item_model($pdo,$actor,['id'=>$actor['id'],'role'=>'admin'],'POST','/platform/catalog/items',$body,true);
            return $result;
        });
    }
    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
}


// CAM-E8: create an empty campaign in the private preview only. The HTTP
// preview guard remains mandatory; no production activation is implied.
// An explicit Master appointment is optional, never inherited from Admin.
function pokelar_cam_create_campaign(PDO $pdo,array $claims,array $body):array{
    pokelar_cam_platform($pdo,$claims);
    pokelar_cam_admin_http_fields($body,['name','masterUserId','requestKey']);
    $name=trim(pokelar_cam_admin_http_string($body,'name'));
    $key=pokelar_cam_admin_http_string($body,'requestKey');
    if($name===''||mb_strlen($name,'UTF-8')>120||preg_match('/[\x00-\x1f\x7f]/',$name)||
        !preg_match('/^[A-Za-z0-9_-]{16,128}$/D',$key))pokelar_cam_deny(422,'CAMPAIGN_CREATE_INVALID');
    $master=isset($body['masterUserId'])?pokelar_cam_admin_http_id($body['masterUserId']):null;
    $receipt=hash('sha256',$key);
    $fingerprint=hash('sha256',json_encode([$name,$master],JSON_THROW_ON_ERROR));
    return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$name,$master,$receipt,$fingerprint){
        // Serialize root creation with global security and catalog mutations.
        // Lock existing roots in the same order, then accounts in ID order.
        $pdo->query('SELECT id FROM campaign_config ORDER BY id FOR UPDATE')->fetchAll();
        $accounts=pokelar_cam_admin_accounts($pdo,[$claims['uid'],...($master!==null?[$master]:[])]);
        $actor=pokelar_cam_platform($pdo,$claims,true);
        $q=$pdo->prepare("SELECT details_json FROM operation_logs WHERE actor_user_id=? AND scope_kind='global'
            AND campaign_id IS NULL AND action='cam.campaign.create.receipt' AND entity_id=? LIMIT 2 FOR UPDATE");
        $q->execute([$actor['id'],$receipt]);$rows=$q->fetchAll(PDO::FETCH_COLUMN);
        if(count($rows)>1)pokelar_cam_deny(409,'CREATE_RECEIPT_AMBIGUOUS');
        if($rows){
            $r=json_decode($rows[0],true,512,JSON_THROW_ON_ERROR);
            if(!is_string($r['fingerprint']??null)||!hash_equals($r['fingerprint'],$fingerprint))
                pokelar_cam_deny(409,'CREATE_REQUEST_CONFLICT');
            $root=pokelar_cam_admin_root($pdo,$r['campaignId']);
            return ['ok'=>true,'campaignId'=>$root['id'],'replayed'=>true];
        }
        if($master!==null){
            $target=$accounts[$master];
            if($target['status']!=='active'||!is_string($target['google_sub'])||$target['google_sub']==='')
                pokelar_cam_deny(422,'ACCOUNT_NOT_VERIFIED');
        }
        $id=bin2hex(random_bytes(16));
        // No SELECT from another campaign. No narrative settings, legacy
        // links, map, trainer, stock, module responses, clock or documents.
        $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,status,lifecycle_revision,campaign_hour,campaign_time_revision)
            VALUES(?,?,'db_only','active',0,NULL,0)")->execute([$id,$name]);
        // R03 remains offline-initialized. Once enabled on this installation,
        // new roots receive an empty locked runtime, never copied positions.
        if(pokelar_cam_schema_table($pdo,'location_runtime')&&$pdo->query('SELECT 1 FROM location_runtime LIMIT 1')->fetchColumn()!==false){
            $pdo->prepare("INSERT INTO location_runtime(campaign_id,default_movement_mode,revision) VALUES(?,'locked',0)")->execute([$id]);
        }
        if($master!==null){
            $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,invited_by_user_id)
                VALUES(?,?,'master','active',?)")->execute([$id,$master,$actor['id']]);
        }
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.campaign.create','campaign',$id,['masterUserId'=>$master]);
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.campaign.create.receipt','campaign_create',$receipt,
            ['fingerprint'=>$fingerprint,'campaignId'=>$id]);
        return ['ok'=>true,'campaignId'=>$id,'replayed'=>false];
    });
}


// CAM-E9: read-only impact inspection. A full purge requires the approved
// DB/storage manifest, durable journal and backup/restore gates. This is
// deliberately not a one-time deletion authorization or a delete operation.
function pokelar_cam_deletion_impact(PDO $pdo,array $claims,string $id):array{
    pokelar_cam_platform($pdo,$claims);
    return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id){
        $root=pokelar_cam_admin_root($pdo,$id);
        pokelar_cam_platform($pdo,$claims,true);
        $counts=[];
        $tables=['trainers','trainer_pokemon','locations','archive_documents','warehouse_items','mensa_items',
            'battle_encounters','campaign_memberships','campaign_module_settings','com_messages','master_module_responses',
            'master_dex_target','dice_roll_logs','dex_scan_logs','campaign_item_effects','synergy_settings','synergy_responses'];
        foreach($tables as $table){
            $q=$pdo->prepare('SELECT COUNT(*) FROM '.pokelar_cam_ident($table).' WHERE campaign_id=?');
            $q->execute([$id]);$counts[$table]=(int)$q->fetchColumn();
        }
        foreach(['items','media_assets','operation_logs'] as $table){
            $q=$pdo->prepare('SELECT COUNT(*) FROM '.pokelar_cam_ident($table)." WHERE campaign_id=? AND scope_kind='campaign'");
            $q->execute([$id]);$counts[$table]=(int)$q->fetchColumn();
        }
        $blockers=['PURGE_DB_STORAGE_GATE'];
        if($root['status']!=='archived')$blockers[]='CAMPAIGN_NOT_ARCHIVED';
        $q=$pdo->prepare("SELECT 1 FROM battle_encounters WHERE campaign_id=? AND status IN ('active','paused') LIMIT 1");
        $q->execute([$id]);if($q->fetchColumn()!==false)$blockers[]='BATTLE_IN_PROGRESS';
        $q=$pdo->prepare("SELECT 1 FROM synergy_operations s JOIN trainers t ON t.id=s.trainer_id WHERE t.campaign_id=? AND s.status IN ('pending','authorized','rolled') LIMIT 1");
        $q->execute([$id]);if($q->fetchColumn()!==false)$blockers[]='SYNERGY_IN_PROGRESS';
        return ['ok'=>true,'campaignId'=>$id,'name'=>$root['campaign_name'],'status'=>$root['status'],
            'lifecycleRevision'=>(string)$root['lifecycle_revision'],'counts'=>$counts,'completeManifest'=>false,
            'deleteAllowed'=>false,'blockers'=>$blockers];
    });
}


// Explicit invitation creates only a standard, pending global identity.
// No legacy role assignment, subject, PG or campaign membership.
function pokelar_cam_invite_account(PDO $pdo,array $claims,array $body):array{
    pokelar_cam_platform($pdo,$claims);
    pokelar_cam_admin_http_fields($body,['email']);
    $email=strtolower(trim(pokelar_cam_admin_http_string($body,'email')));
    if(strlen($email)>191||!filter_var($email,FILTER_VALIDATE_EMAIL))pokelar_cam_deny(422,'INVITATION_INVALID');
    return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$email){
        $actor=pokelar_cam_platform($pdo,$claims,true);
        $q=$pdo->prepare('SELECT id FROM app_users WHERE email=? FOR UPDATE');$q->execute([$email]);
        if($q->fetchColumn()!==false)pokelar_cam_deny(409,'ACCOUNT_ALREADY_EXISTS');
        try{$pdo->prepare("INSERT INTO app_users(email,role,status,platform_role) VALUES(?,'trainer','pending','standard')")->execute([$email]);}
        catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)pokelar_cam_deny(409,'ACCOUNT_ALREADY_EXISTS');throw $e;}
        $id=(string)$pdo->lastInsertId();
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.account.invite','account',$id,[]);
        return ['ok'=>true,'userId'=>$id];
    });
}

// A narrow global metadata editor for the existing rule tables. Stable
// identifiers, mechanical JSON, media and renames of referenced natures
// are intentionally not changed by this editor.
function pokelar_cam_rule_catalog(PDO $pdo,array $claims,string $method,string $route,array $body):?array{
    $m=[];
    if(!preg_match('~^/platform/catalog/(species|natures|moves|abilities|move-properties)(?:/([1-9][0-9]*))?$~D',$route,$m))return null;
    pokelar_cam_platform($pdo,$claims);
    [$table,$label,$fields,$condition]=match($m[1]){
        'species'=>['pokemon_species','name',['category_it'=>160,'pokedex_description_it'=>60000,'pokedex_description_source'=>180,'notes'=>60000],'is_custom=0'],
        'natures'=>['pokemon_natures','name_it',['temperament'=>60000,'description'=>60000],'1=1'],
        'moves'=>['moves','name_it',['short_description'=>60000,'comments'=>60000],'1=1'],
        'abilities'=>['abilities','name_it',['description'=>60000,'trigger_text'=>255],'is_custom=0'],
        'move-properties'=>['move_property_notes','label',['description'=>60000,'notes'=>60000],'1=1'],
    };
    $id=isset($m[2])?pokelar_cam_admin_http_id($m[2]):null;
    $columns='id,'.$label.' AS name,'.implode(',',array_keys($fields));
    $project=static function($row)use($fields){return ['dbId'=>(int)$row['id'],'name'=>$row['name'],'fields'=>array_intersect_key($row,$fields),'modelRevision'=>pokelar_cam_item_model_revision($row)];};
    if($method==='GET')return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$table,$condition,$columns,$project){
        pokelar_cam_platform($pdo,$claims,true);
        $q=$pdo->prepare("SELECT $columns FROM $table WHERE $condition".($id!==null?' AND id=?':' ORDER BY name,id'));
        $q->execute($id!==null?[$id]:[]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
        if($id!==null){if(!$rows)pokelar_cam_deny(404,'CATALOG_NOT_AVAILABLE');return ['ok'=>true,'entry'=>$project($rows[0])];}
        return ['ok'=>true,'entries'=>array_map($project,$rows)];
    });
    if($method!=='PATCH'||$id===null)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    pokelar_cam_admin_http_fields($body,['fields','expectedModelRevision']);
    $changes=$body['fields']??null;$revision=$body['expectedModelRevision']??null;
    if(!is_array($changes)||!$changes||array_diff(array_keys($changes),array_keys($fields))||!is_string($revision))pokelar_cam_deny(422,'CATALOG_FIELDS_INVALID');
    foreach($changes as $k=>$v)if($v!==null&&(!is_string($v)||mb_strlen($v,'UTF-8')>$fields[$k]))pokelar_cam_deny(422,'CATALOG_FIELDS_INVALID');
    return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$id,$table,$condition,$columns,$project,$changes,$revision){
        $pdo->query('SELECT id FROM campaign_config ORDER BY id FOR UPDATE')->fetchAll();
        $actor=pokelar_cam_platform($pdo,$claims,true);
        $q=$pdo->prepare("SELECT $columns FROM $table WHERE $condition AND id=? FOR UPDATE");$q->execute([$id]);$row=$q->fetch(PDO::FETCH_ASSOC);
        if(!$row)pokelar_cam_deny(404,'CATALOG_NOT_AVAILABLE');
        if(!hash_equals($project($row)['modelRevision'],$revision))pokelar_cam_deny(409,'CATALOG_STALE');
        $set=implode(',',array_map(static fn($k)=>$k.'=?',array_keys($changes)));
        $pdo->prepare("UPDATE $table SET $set WHERE id=? AND $condition")->execute([...array_values($changes),$id]);
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.catalog.metadata',$table,$id,[]);
        return ['ok'=>true];
    });
}
