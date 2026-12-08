<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_context.php';

// Access-token exchange uses only Google's fixed HTTPS endpoints. The
// transport argument is injectable for CLI tests, never from HTTP input.
function pokelar_cam_google_profile(array $cfg,string $token,?callable $transport=null):array{
    if($token===''||strlen($token)>8192)pokelar_cam_deny(400,'MISSING_TOKEN');
    $get=$transport??'pokelar_http_get_json';
    $info=$get('https://oauth2.googleapis.com/tokeninfo?access_token='.rawurlencode($token),null);
    if(($info['status']??0)!==200||!is_array($info['data']??null))pokelar_cam_deny(401,'INVALID_GOOGLE_TOKEN');
    $i=$info['data'];
    $allowed=array_values(array_filter(array_map('trim',explode(',',(string)($cfg['GOOGLE_OAUTH_CLIENT_ID']??'')))));
    $aud=$i['aud']??$i['azp']??null;
    if(!is_string($aud)||$aud===''||!in_array($aud,$allowed,true)||
        (isset($i['azp'])&&(!is_string($i['azp'])||$i['azp']!==$aud)))pokelar_cam_deny(401,'INVALID_CLIENT_ID');
    $sub=$i['sub']??null;
    if(!is_string($sub)||$sub===''||strlen($sub)>128)pokelar_cam_deny(401,'UNVERIFIED_IDENTITY');
    $expires=filter_var($i['expires_in']??null,FILTER_VALIDATE_INT);
    $exp=filter_var($i['exp']??null,FILTER_VALIDATE_INT);
    if(($expires===false&&$exp===false)||($expires!==false&&$expires<=0)||($exp!==false&&$exp<=time()))
        pokelar_cam_deny(401,'INVALID_GOOGLE_TOKEN');
    $response=$get('https://www.googleapis.com/oauth2/v3/userinfo',$token);
    if(($response['status']??0)!==200||!is_array($response['data']??null))pokelar_cam_deny(401,'INVALID_GOOGLE_TOKEN');
    $p=$response['data'];$ps=$p['sub']??null;
    $email=is_string($p['email']??null)?strtolower(trim($p['email'])):'';
    if(!is_string($ps)||!hash_equals($sub,$ps)||!filter_var($email,FILTER_VALIDATE_EMAIL)||strlen($email)>191||
        !in_array($p['email_verified']??null,[true,'true'],true))pokelar_cam_deny(401,'UNVERIFIED_IDENTITY');
    if(isset($i['email'])&&(!is_string($i['email'])||strtolower(trim($i['email']))!==$email))pokelar_cam_deny(401,'UNVERIFIED_IDENTITY');
    if(isset($i['email_verified'])&&!in_array($i['email_verified'],[true,'true'],true))pokelar_cam_deny(401,'UNVERIFIED_IDENTITY');
    $name=is_string($p['name']??null)?trim($p['name']):'';
    $avatar=is_string($p['picture']??null)?$p['picture']:'';
    return ['sub'=>$sub,'email'=>$email,'displayName'=>mb_substr($name!==''?$name:$email,0,190),'avatar'=>mb_substr($avatar,0,500)];
}
function pokelar_cam_account_metadata(PDO $pdo,array $claims):array{
    $a=pokelar_cam_identity($pdo,$claims);
    $q=$pdo->prepare('SELECT email,display_name FROM app_users WHERE id=?');$q->execute([$a['id']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)pokelar_cam_deny(401,'SESSION_INVALID');
    return ['id'=>$a['id'],'email'=>$r['email'],'displayName'=>$r['display_name']?:$r['email']];
}
function pokelar_cam_auth_payload(PDO $pdo,array $claims):array{
    return ['sessionKind'=>'campaign','account'=>pokelar_cam_account_metadata($pdo,$claims)]+pokelar_cam_session($pdo,$claims);
}
function pokelar_cam_exchange_google(PDO $pdo,array $cfg,string $token,?callable $transport=null):array{
    $p=pokelar_cam_google_profile($cfg,$token,$transport);
    $pdo->beginTransaction();
    try{
        // A matching email alone is never authority to replace a subject.
        // Only a new, explicitly pre-invited standard account can bind once,
        // after the verified Google profile has matched the invited address.
        $q=$pdo->prepare('SELECT id,email,google_sub,status,platform_role,auth_revision FROM app_users WHERE email=? OR google_sub=? ORDER BY id FOR UPDATE');
        $q->execute([$p['email'],$p['sub']]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
        if(count($rows)!==1)pokelar_cam_deny(403,'ACCOUNT_NOT_AVAILABLE');
        $a=$rows[0];
        if(strtolower(trim($a['email']))!==$p['email'])pokelar_cam_deny(403,'ACCOUNT_NOT_AVAILABLE');
        if($a['google_sub']===null&&$a['status']==='pending'&&$a['platform_role']==='standard'){
            $invite=$pdo->prepare("SELECT 1 FROM operation_logs WHERE scope_kind='global' AND campaign_id IS NULL AND action='cam.account.invite' AND entity_type='account' AND entity_id=? LIMIT 1");
            $invite->execute([(string)$a['id']]);
            if($invite->fetchColumn()!==false){
                // Verification alone grants no campaign membership or platform role.
                $pdo->prepare("UPDATE app_users SET google_sub=?,status='active',auth_revision=auth_revision+1 WHERE id=? AND google_sub IS NULL AND status='pending' AND platform_role='standard'")->execute([$p['sub'],$a['id']]);
                $q=$pdo->prepare('SELECT id,email,google_sub,status,platform_role,auth_revision FROM app_users WHERE id=? FOR UPDATE');
                $q->execute([$a['id']]);$a=$q->fetch(PDO::FETCH_ASSOC);
                $pdo->prepare("INSERT INTO operation_logs(actor_user_id,action,entity_type,entity_id,details_json,campaign_id,scope_kind) VALUES(?,'cam.account.verify','account',?,'{}',NULL,'global')")->execute([$a['id'],(string)$a['id']]);
            }
        }
        if(!is_string($a['google_sub'])||!hash_equals($a['google_sub'],$p['sub']))pokelar_cam_deny(403,'ACCOUNT_NOT_AVAILABLE');
        if($a['status']!=='active')pokelar_cam_deny(403,match($a['status']){'pending'=>'ACCOUNT_PENDING','disabled'=>'ACCOUNT_DISABLED','revoked'=>'ACCOUNT_REVOKED',default=>'ACCOUNT_INACTIVE'});
        $claims=['uid'=>(string)$a['id'],'email'=>$p['email'],'googleSub'=>$p['sub'],'authRevision'=>(string)$a['auth_revision']];
        pokelar_cam_identity($pdo,$claims);
        $pdo->prepare('UPDATE app_users SET display_name=?,last_login_at=NOW() WHERE id=?')->execute([$p['displayName'],$a['id']]);
        $pdo->commit();
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
    $payload=pokelar_cam_auth_payload($pdo,$claims);
    // Session role is derived afresh from DB; never embed an authoritative role.
    return ['ok'=>true,'sessionToken'=>pokelar_sign_session($cfg,$claims,3600)]+$payload;
}
