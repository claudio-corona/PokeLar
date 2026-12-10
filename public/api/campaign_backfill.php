<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_schema.php';

// Offline staging only. No HTTP entrypoint. Quiesce legacy writers and verify
// backup/restore before calling. The marker is NOT a runtime activation flag.
function pokelar_cam_preserve_updates(PDO $pdo,string $table): string {
    $q=$pdo->prepare("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND LOWER(EXTRA) LIKE '%on update%'");
    $q->execute([$table]);$out='';
    foreach($q->fetchAll(PDO::FETCH_COLUMN) as $column) {
        $id=pokelar_cam_ident($column);$out.=",$id=$id";
    }
    return $out;
}
function pokelar_cam_legacy_root_lock(PDO $pdo): void {
    $ids=$pdo->query('SELECT id FROM campaign_config ORDER BY id FOR UPDATE')->fetchAll(PDO::FETCH_COLUMN);
    if($ids!==['master'])throw new RuntimeException('CAM-C requires exactly the legacy campaign root');
}
function pokelar_cam_platform_lock(PDO $pdo): array {
    $pdo->exec('INSERT IGNORE INTO campaign_platform_state(id) VALUES(1)');
    $r=$pdo->query('SELECT * FROM campaign_platform_state WHERE id=1 FOR UPDATE')->fetch(PDO::FETCH_ASSOC);
    if(!$r)throw new RuntimeException('Missing CAM platform marker');
    return $r;
}
function pokelar_cam_legacy_membership(array $user,?array $trainer): array {
    $role=$user['role'];$status=$user['status'];
    if(!in_array($role,['master','trainer'],true)||!in_array($status,['active','pending','disabled','revoked'],true))throw new RuntimeException('Unknown legacy role/status');
    $trainerId=null;
    if($role==='trainer'){
        if($user['trainer_id']!==null) {
            if(!$trainer || (string)$trainer['id']!==(string)$user['trainer_id'] || $trainer['campaign_id']!=='master')throw new RuntimeException('Unresolved legacy trainer reference');
            if($status==='active' && ($trainer['trainer_type']!=='PG'||(int)$trainer['is_archived']!==0))throw new RuntimeException('Active legacy account assigned to archived or non-PG trainer');
            $trainerId=$user['trainer_id'];
        }elseif($status==='active'){
            // No playable PG was assigned. Preserve account.status; membership
            // pending cannot grant game access until explicitly assigned.
            $status='pending';
        }
    }
    return ['campaign_role'=>$role,'status'=>$status,'trainer_id'=>$trainerId];
}
/** Assign legacy operational records to the single existing campaign.
 * Catalog rows and all of their original flags are deliberately untouched.
 * Only canonical catalog icon records are global; media ACLs still validate
 * storage aliases and cross-domain references before serving bytes.
 */
function pokelar_cam_backfill_legacy(PDO $pdo,bool $dryRun=true): array {
    if(PHP_SAPI!=='cli'||$pdo->inTransaction())throw new LogicException('CAM-C offline transaction only');
    $pdo->beginTransaction();
    try{
        pokelar_cam_legacy_root_lock($pdo);
        $marker=pokelar_cam_platform_lock($pdo);
        $repeat=$marker['legacy_backfilled_at']!==null;
        $summary=['repeat'=>$repeat,'direct'=>[],'memberships'=>0,'pending_unassigned'=>0,'master_legacy_links'=>0,'media'=>0,'logs'=>0];
        foreach(pokelar_cam_direct_tables() as $table){
            if(!pokelar_cam_schema_table($pdo,$table)){
                if(in_array($table,pokelar_cam_optional_tables(),true))continue;
                throw new RuntimeException('Required CAM root missing');
            }
            $id=pokelar_cam_ident($table);
            $counts=$pdo->query("SELECT COUNT(*) AS total,COALESCE(SUM(campaign_id IS NULL),0) AS unscoped,COALESCE(SUM(campaign_id IS NOT NULL AND campaign_id<>'master'),0) AS other_scope FROM $id")->fetch(PDO::FETCH_ASSOC);
            if((int)$counts['other_scope']!==0||($repeat&&(int)$counts['unscoped']!==0))throw new RuntimeException('Unexpected root scope or legacy writer after staging');
            if(!$repeat)$pdo->exec("UPDATE $id SET campaign_id='master'".pokelar_cam_preserve_updates($pdo,$table)." WHERE campaign_id IS NULL");
            $summary['direct'][$table]=(int)$counts['total'];
        }
        // Preserve the single legacy campaign's module settings in a local
        // overlay without changing the original global definitions.
        if(!$repeat){
            if((int)$pdo->query('SELECT COUNT(*) FROM campaign_module_settings')->fetchColumn()!==0)throw new RuntimeException('Unexpected module settings before legacy staging');
            $pdo->exec("INSERT INTO campaign_module_settings(campaign_id,module_id,config_json,is_enabled,display_name,description)
                SELECT 'master',module_id,config_json,is_enabled,display_name,description FROM module_definitions");
        }
        // Ownership of historical Pokémon is not inferred from owner; the sole
        // legacy campaign includes ownerless specimens. The old ID is untouched.
        $users=$pdo->query('SELECT id,role,status,trainer_id FROM app_users ORDER BY id FOR UPDATE')->fetchAll(PDO::FETCH_ASSOC);
        $find=$pdo->prepare('SELECT id,campaign_id,trainer_type,is_archived FROM trainers WHERE id=? FOR UPDATE');
        $insert=$pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES('master',?,?,?,?)");
        $member=$pdo->prepare("SELECT campaign_role,status,trainer_id FROM campaign_memberships WHERE campaign_id='master' AND user_id=? FOR UPDATE");
        $memberCount=(int)$pdo->query('SELECT COUNT(*) FROM campaign_memberships')->fetchColumn();
        if((!$repeat&&$memberCount!==0)||($repeat&&$memberCount!==count($users)))throw new RuntimeException('Unexpected membership inventory');
        foreach($users as $u){
            $trainer=null;
            if($u['trainer_id']!==null){$find->execute([$u['trainer_id']]);$trainer=$find->fetch(PDO::FETCH_ASSOC)?:null;}
            $m=pokelar_cam_legacy_membership($u,$trainer);
            if($u['role']==='trainer'&&$u['status']==='active'&&$u['trainer_id']===null)$summary['pending_unassigned']++;
            if($u['role']==='master'&&$u['trainer_id']!==null)$summary['master_legacy_links']++;
            if(!$repeat)$insert->execute([$u['id'],$m['campaign_role'],$m['status'],$m['trainer_id']]);
            else {
                $member->execute([$u['id']]);$existing=$member->fetch(PDO::FETCH_ASSOC);
                if(!$existing||$existing['campaign_role']!==$m['campaign_role']||$existing['status']!==$m['status']||
                    ($existing['trainer_id']===null)!==($m['trainer_id']===null)||(string)$existing['trainer_id']!==(string)$m['trainer_id'])throw new RuntimeException('Legacy membership changed after staging');
            }
            $summary['memberships']++;
        }
        if(!$repeat){
            $summary['logs']=$pdo->exec("UPDATE operation_logs SET campaign_id='master'".pokelar_cam_preserve_updates($pdo,'operation_logs')." WHERE campaign_id IS NULL");
            $summary['media']=$pdo->exec("UPDATE media_assets SET campaign_id='master'".pokelar_cam_preserve_updates($pdo,'media_assets')." WHERE campaign_id IS NULL");
            $globalIcons=$pdo->query("SELECT m.id FROM media_assets m LEFT JOIN media_assets a ON BINARY a.storage_path=BINARY m.storage_path AND a.asset_type<>'item_icon'
                WHERE m.asset_type='item_icon' AND BINARY m.storage_path LIKE 'items/%' AND a.id IS NULL")->fetchAll(PDO::FETCH_COLUMN);
            $iconUpdate=$pdo->prepare("UPDATE media_assets SET campaign_id=NULL".pokelar_cam_preserve_updates($pdo,'media_assets')." WHERE id=?");
            foreach($globalIcons as $iconId)$iconUpdate->execute([$iconId]);
        }
        // Inventory/held and loot orphan checks are report-only until legacy
        // inconsistencies are explicitly reconciled. No data silently repaired.
        $summary['reference_review']=[
            'held_inventory'=>(int)$pdo->query('SELECT COUNT(*) FROM trainer_pokemon p LEFT JOIN trainer_inventory i ON i.id=p.held_inventory_id WHERE p.held_inventory_id IS NOT NULL AND (i.id IS NULL OR NOT(i.trainer_id <=> p.trainer_id))')->fetchColumn(),
            'loot_item'=>(int)$pdo->query('SELECT COUNT(*) FROM location_loot l LEFT JOIN items i ON i.id=l.item_id WHERE l.item_id IS NOT NULL AND i.id IS NULL')->fetchColumn(),
        ];
        if(!$repeat)$pdo->exec('UPDATE campaign_platform_state SET legacy_backfilled_at=UTC_TIMESTAMP(6) WHERE id=1 AND legacy_backfilled_at IS NULL');
        $summary['cutover_blocked']=true; // CAM-D/E/G and private review still required.
        if($dryRun)$pdo->rollBack();else $pdo->commit();
        return $summary;
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
/**
 * Only trusted offline operator may supply verified Google identity after
 * confirming it privately. No default, no creation/reactivation, no email log.
 * Durable marker prevents promotion on subsequent reruns, even after revocation.
 */
function pokelar_cam_bootstrap_admin(PDO $pdo,string $email,string $verifiedGoogleSub): bool {
    if(PHP_SAPI!=='cli'||$pdo->inTransaction())throw new LogicException('Offline admin bootstrap only');
    $email=strtolower(trim($email));$verifiedGoogleSub=trim($verifiedGoogleSub);
    if($email===''||$verifiedGoogleSub==='')throw new RuntimeException('Explicit verified Admin identity required');
    $pdo->beginTransaction();
    try{
        pokelar_cam_legacy_root_lock($pdo);
        $marker=pokelar_cam_platform_lock($pdo);
        if($marker['admin_bootstrapped_at']!==null){$pdo->commit();return false;}
        if($marker['legacy_backfilled_at']===null)throw new RuntimeException('Legacy backfill required before bootstrap');
        $admins=(int)$pdo->query("SELECT COUNT(*) FROM app_users WHERE platform_role='admin'")->fetchColumn();
        if($admins!==0)throw new RuntimeException('Unexpected platform admin before bootstrap');
        $q=$pdo->prepare('SELECT id,status,google_sub FROM app_users WHERE LOWER(TRIM(email))=? FOR UPDATE');
        $q->execute([$email]);$matches=$q->fetchAll(PDO::FETCH_ASSOC);
        if(count($matches)!==1||$matches[0]['status']!=='active'||!is_string($matches[0]['google_sub'])||!hash_equals($matches[0]['google_sub'],$verifiedGoogleSub))throw new RuntimeException('Designated verified Admin not eligible');
        $u=$pdo->prepare("UPDATE app_users SET platform_role='admin',auth_revision=auth_revision+1 WHERE id=? AND platform_role='standard' AND status='active'");
        $u->execute([$matches[0]['id']]);if($u->rowCount()!==1)throw new RuntimeException('Bootstrap update conflict');
        $pdo->exec('UPDATE campaign_platform_state SET admin_bootstrapped_at=UTC_TIMESTAMP(6) WHERE id=1 AND admin_bootstrapped_at IS NULL');
        $pdo->commit();return true;
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
