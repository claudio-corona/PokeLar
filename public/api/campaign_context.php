<?php
declare(strict_types=1);

// CAM-D primitives. Deliberately not wired to the legacy router until all
// query/writer/cache consumers have been scoped and verified. Do not mix this
// resolver with pokelar_require_auth's legacy allowlist promotion.
final class PokelarCamDenied extends RuntimeException {
    public function __construct(public readonly int $httpStatus,public readonly string $reason){
        parent::__construct('Accesso o contesto campagna non disponibile.');
    }
}
function pokelar_cam_deny(int $status,string $reason): never {throw new PokelarCamDenied($status,$reason);}
function pokelar_cam_uint(mixed $v): ?string {
    if(is_int($v))$v=(string)$v;
    return is_string($v)&&preg_match('/^(0|[1-9][0-9]{0,19})$/D',$v)&&
        (strlen($v)<20||strcmp($v,'18446744073709551615')<=0)?$v:null;
}
function pokelar_cam_valid_id(mixed $id): bool{
    return is_string($id)&&($id==='master'||preg_match('/^[a-f0-9]{32}$/D',$id)===1);
}
function pokelar_cam_lock_suffix(PDO $pdo,bool $lock): string {
    if($lock&&!$pdo->inTransaction())throw new LogicException('CAM lock outside transaction');
    return $lock?' FOR UPDATE':'';
}
/** Claims must have been cryptographically verified by the existing verifier.
 * New token contract: uid, email, googleSub, authRevision. Never trust role claims.
 * Legacy tokens without revisions are rejected after coordinated cutover. */
function pokelar_cam_identity(PDO $pdo,array $claims,bool $lock=false): array {
    $id=pokelar_cam_uint($claims['uid']??null);
    $revision=pokelar_cam_uint($claims['authRevision']??null);
    $email=$claims['email']??null;$sub=$claims['googleSub']??null;
    if($id===null||$id==='0'||$revision===null||!is_string($email)||trim($email)===''||!is_string($sub)||$sub==='')pokelar_cam_deny(401,'SESSION_INVALID');
    $q=$pdo->prepare('SELECT id,email,google_sub,status,platform_role,auth_revision FROM app_users WHERE id=?'.pokelar_cam_lock_suffix($pdo,$lock));
    $q->execute([$id]);$a=$q->fetch(PDO::FETCH_ASSOC);
    if(!$a||strtolower(trim($a['email']))!==strtolower(trim($email))||!is_string($a['google_sub'])||!hash_equals($a['google_sub'],$sub))pokelar_cam_deny(401,'SESSION_INVALID');
    if($a['status']!=='active')pokelar_cam_deny(403,'ACCOUNT_INACTIVE');
    if(pokelar_cam_uint($a['auth_revision'])!==$revision)pokelar_cam_deny(409,'SESSION_STALE');
    if(!in_array($a['platform_role'],['admin','standard'],true))pokelar_cam_deny(403,'ACCOUNT_INACTIVE');
    return ['id'=>$id,'platformRole'=>$a['platform_role'],'authRevision'=>$revision];
}
function pokelar_cam_context_revision(array $a,array $m,array $root): string {
    $ar=pokelar_cam_uint($a['authRevision']??null);$mr=pokelar_cam_uint($m['revision']??null);$lr=pokelar_cam_uint($root['lifecycle_revision']??null);
    if($ar===null||$mr===null||$lr===null)throw new RuntimeException('Invalid CAM revision');
    return $ar.':'.$mr.':'.$lr;
}
function pokelar_cam_accessible(array $root,array $m,?array $trainer): bool {
    if($m['status']!=='active'||!in_array($root['status'],['active','archived'],true))return false;
    if($m['campaign_role']==='master')return $m['trainer_id']===null;
    return $root['status']==='active'&&$m['campaign_role']==='trainer'&&$trainer!==null&&
        (string)$trainer['id']===(string)$m['trainer_id']&&$trainer['campaign_id']===$root['id']&&
        $trainer['trainer_type']==='PG'&&(int)$trainer['is_archived']===0;
}
// A global security revocation can remove the last Master. In that case
// suspend player access until an authorized platform Admin appoints one.
function pokelar_cam_has_master(PDO $pdo,string $id): bool {
    $q=$pdo->prepare("SELECT 1 FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id WHERE m.campaign_id=? AND m.campaign_role='master' AND m.status='active' AND m.trainer_id IS NULL AND u.status='active' AND u.google_sub IS NOT NULL AND u.google_sub<>'' LIMIT 1");
    $q->execute([$id]);return $q->fetchColumn()!==false;
}
function pokelar_cam_trainer_metadata(PDO $pdo,mixed $id,bool $lock=false): ?array {
    if($id===null)return null;
    $q=$pdo->prepare('SELECT id,campaign_id,trainer_type,is_archived FROM trainers WHERE id=?'.pokelar_cam_lock_suffix($pdo,$lock));
    $q->execute([$id]);return $q->fetch(PDO::FETCH_ASSOC)?:null;
}
function pokelar_cam_session(PDO $pdo,array $claims): array {
    $a=pokelar_cam_identity($pdo,$claims);
    $q=$pdo->prepare('SELECT c.id,c.campaign_name,c.status AS campaign_status,c.lifecycle_revision,m.campaign_role,m.status,m.trainer_id,m.revision
        FROM campaign_memberships m JOIN campaign_config c ON c.id=m.campaign_id WHERE m.user_id=? AND m.status=\'active\' ORDER BY c.campaign_name,c.id');
    $q->execute([$a['id']]);$accessible=[];
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $m){
        $root=['id'=>$m['id'],'status'=>$m['campaign_status'],'lifecycle_revision'=>$m['lifecycle_revision']];
        $t=pokelar_cam_trainer_metadata($pdo,$m['trainer_id']);
        if(!pokelar_cam_accessible($root,$m,$t)||($m['campaign_role']==='trainer'&&!pokelar_cam_has_master($pdo,$root['id'])))continue;
        $accessible[]=['campaignId'=>$root['id'],'name'=>$m['campaign_name'],'status'=>$root['status'],'role'=>$m['campaign_role'],
            'trainerId'=>$m['trainer_id']!==null?(string)$m['trainer_id']:null,'revision'=>pokelar_cam_context_revision($a,$m,$root)];
    }
    return ['platformRole'=>$a['platformRole'],'campaigns'=>$accessible,'selectedCampaignId'=>count($accessible)===1?$accessible[0]['campaignId']:null];
}
function pokelar_cam_platform(PDO $pdo,array $claims,bool $lock=false): array {
    $a=pokelar_cam_identity($pdo,$claims,$lock);
    if($a['platformRole']!=='admin')pokelar_cam_deny(403,'PLATFORM_ADMIN_REQUIRED');
    return $a;
}
/** Explicit campaign header + exact context revision obtained from session.
 * For writes, call under the domain's transaction with $lock=true before
 * resource mutations, in root -> account -> membership -> trainer order.
 * Neither Admin nor a caller-supplied trainer ID grants a campaign role. */
function pokelar_cam_context(PDO $pdo,array $claims,mixed $campaignId,mixed $revision,string $capability,bool $lock=false): array {
    if(!in_array($capability,['read','write','master_read','master_write','trainer_write'],true))throw new LogicException('Unknown CAM capability');
    if(!pokelar_cam_valid_id($campaignId)||!is_string($revision))pokelar_cam_deny(409,'CONTEXT_REQUIRED');
    $suffix=pokelar_cam_lock_suffix($pdo,$lock);
    $q=$pdo->prepare('SELECT id,status,lifecycle_revision FROM campaign_config WHERE id=?'.$suffix);
    $q->execute([$campaignId]);$root=$q->fetch(PDO::FETCH_ASSOC);
    $a=pokelar_cam_identity($pdo,$claims,$lock);
    if(!$root) pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT campaign_role,status,trainer_id,revision FROM campaign_memberships WHERE campaign_id=? AND user_id=?'.$suffix);
    $q->execute([$campaignId,$a['id']]);$m=$q->fetch(PDO::FETCH_ASSOC);
    if(!$m) pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    $t=pokelar_cam_trainer_metadata($pdo,$m['trainer_id'],$lock);
    if(!pokelar_cam_accessible($root,$m,$t))pokelar_cam_deny(404,'CAMPAIGN_NOT_AVAILABLE');
    if($m['campaign_role']==='trainer'&&!pokelar_cam_has_master($pdo,$root['id']))pokelar_cam_deny(409,'CAMPAIGN_NO_MASTER');
    $actual=pokelar_cam_context_revision($a,$m,$root);
    if(!hash_equals($actual,$revision))pokelar_cam_deny(409,'CONTEXT_STALE');
    $write=in_array($capability,['write','master_write','trainer_write'],true);
    if($write&&(!$lock||!$pdo->inTransaction()))throw new LogicException('CAM write requires transactional context revalidation');
    if($write&&$root['status']!=='active')pokelar_cam_deny(403,'CAMPAIGN_READ_ONLY');
    if(str_starts_with($capability,'master_')&&$m['campaign_role']!=='master')pokelar_cam_deny(403,'MASTER_REQUIRED');
    if($capability==='trainer_write'&&$m['campaign_role']!=='trainer')pokelar_cam_deny(403,'TRAINER_REQUIRED');
    return ['campaignId'=>$root['id'],'campaignStatus'=>$root['status'],'role'=>$m['campaign_role'],'userId'=>$a['id'],
        'trainerId'=>$m['trainer_id']!==null?(string)$m['trainer_id']:null,'platformRole'=>$a['platformRole'],'revision'=>$actual,'write'=>$write];
}
/** Scope only; callers still enforce object-level visibility and domain rules.
 * Fixed allowlist and parameterized IDs, not arbitrary SQL or table names. */
function pokelar_cam_root_exists(PDO $pdo,array $ctx,string $table,mixed $id,bool $lock=false): bool {
    if(!in_array($table,['trainers','trainer_pokemon','locations','archive_documents','battle_encounters','warehouse_items','mensa_items'],true))throw new LogicException('Unsupported CAM root');
    $key=pokelar_cam_uint($id);
    if($key===null||$key==='0')return false;
    $q=$pdo->prepare('SELECT id FROM `'.$table.'` WHERE id=? AND campaign_id=?'.pokelar_cam_lock_suffix($pdo,$lock));
    $q->execute([$key,$ctx['campaignId']]);return $q->fetchColumn()!==false;
}
function pokelar_cam_item_access(PDO $pdo,array $ctx,mixed $id,bool $write=false,bool $lock=false): bool {
    $key=pokelar_cam_uint($id);if($key===null||$key==='0')return false;
    $q=$pdo->prepare('SELECT scope_kind,campaign_id,scope_namespace,is_custom FROM items WHERE id=?'.pokelar_cam_lock_suffix($pdo,$lock));
    $q->execute([$key]);$r=$q->fetch(PDO::FETCH_ASSOC);if(!$r)return false;
    if($r['scope_kind']==='official'&&$r['campaign_id']===null&&$r['scope_namespace']==='G'&&(int)$r['is_custom']===0)return !$write;
    return $r['scope_kind']==='campaign'&&$r['campaign_id']===$ctx['campaignId']&&$r['scope_namespace']==='C:'.$ctx['campaignId']&&(int)$r['is_custom']===1&&
        (!$write||($ctx['role']==='master'&&!empty($ctx['write'])&&$lock&&$pdo->inTransaction()));
}
function pokelar_cam_inventory_exists(PDO $pdo,array $ctx,mixed $inventoryId,?string $ownerId=null,bool $lock=false): bool {
    $key=pokelar_cam_uint($inventoryId);if($key===null||$key==='0')return false;
    $sql='SELECT i.id FROM trainer_inventory i JOIN trainers t ON t.id=i.trainer_id WHERE i.id=? AND t.campaign_id=?';
    $args=[$key,$ctx['campaignId']];
    if($ownerId!==null){$sql.=' AND t.id=?';$args[]=$ownerId;}
    $q=$pdo->prepare($sql.pokelar_cam_lock_suffix($pdo,$lock));$q->execute($args);return $q->fetchColumn()!==false;
}
