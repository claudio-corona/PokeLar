<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_scope_schema.php';

function pokelar_locations_tables(): array {
    return ['location_maps','location_map_areas','location_pois','location_links','location_positions','location_visibility','location_runtime','location_action_requests'];
}
function pokelar_locations_assert_cam(PDO $pdo):void{
    if(!pokelar_cam_schema_table($pdo,'campaign_platform_state')||!$pdo->query('SELECT legacy_backfilled_at FROM campaign_platform_state WHERE id=1')->fetchColumn())
        throw new RuntimeException('R03 requires completed CAM backfill.');
    foreach(['locations','trainers','trainer_pokemon','archive_documents'] as $t){
        pokelar_cam_assert_col($pdo,$t,'id','bigint unsigned',false);
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    }
    pokelar_cam_assert_col($pdo,'media_assets','campaign_id','varchar(32)',true,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,'campaign_config','id','varchar(32)',false,'utf8mb4_unicode_ci');
    $bad=array_filter(pokelar_cam_scope_review($pdo),static fn($n)=>$n!==0);
    if($bad)throw new RuntimeException('R03: reconcile CAM scope before migration: '.implode(',',array_keys($bad)));
}
function pokelar_locations_foundation_sql():string{
    $sql=file_get_contents(__DIR__.'/../../database/migrations/locations/01_foundation.sql');
    if($sql===false)throw new RuntimeException('R03 foundation SQL missing');
    return $sql;
}
// Offline additive DDL. Each statement commits implicitly in MariaDB; do not
// pretend it can be rolled back. Existing incompatible schemas fail closed.
function pokelar_locations_install(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('R03 explicit offline approval required.');
    pokelar_locations_assert_cam($pdo);
    $applied=[];$coll='utf8mb4_unicode_ci';
    foreach(['locations','trainers','trainer_pokemon','archive_documents','media_assets'] as $table)
        pokelar_cam_schema_index($pdo,$table,'uq_r03_scope_id',['campaign_id','id'],true,$applied);
    pokelar_cam_schema_index($pdo,'location_loot','uq_r03_loot_location_id',['location_id','id'],true,$applied);
    foreach([
        'parent_id'=>['BIGINT UNSIGNED NULL','bigint unsigned',true,null],
        'public_name'=>['VARCHAR(160) NULL','varchar(160)',true,$coll],
        'category'=>['VARCHAR(80) NULL','varchar(80)',true,$coll],
        'battle_environments_json'=>['TEXT NULL','text',true,$coll],
        'master_notes'=>['TEXT NULL','text',true,$coll],
        'cover_asset_id'=>['BIGINT UNSIGNED NULL','bigint unsigned',true,null],
        'discovery_blocked'=>['TINYINT(1) NOT NULL DEFAULT 0','tinyint',false,null],
    ] as $col=>[$def,$type,$nullable,$c])pokelar_cam_schema_add($pdo,'locations',$col,$def,$type,$nullable,$c,$applied);
    pokelar_cam_schema_index($pdo,'locations','idx_r03_parent_order',['campaign_id','parent_id','sort_order','id'],false,$applied);
    pokelar_cam_schema_fk($pdo,'locations','fk_r03_parent',['campaign_id','parent_id'],'locations',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'locations','fk_r03_cover',['campaign_id','cover_asset_id'],'media_assets',['campaign_id','id'],$applied);
    $sql=preg_replace('/^--[^\n]*\n/m','',pokelar_locations_foundation_sql());
    foreach(explode(';',$sql) as $statement){
        $statement=trim($statement);if($statement==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (location_\w+) \(/D',$statement,$m)||!in_array($m[1],pokelar_locations_tables(),true))throw new LogicException('Unexpected R03 DDL');
        $name=$m[1];
        // Verify existing definition against a temporary reference schema in
        // the same connection? No: compare explicit metadata before readiness.
        if(!pokelar_cam_schema_table($pdo,$name)){$pdo->exec($statement);$applied[]=$name;}
    }
    pokelar_cam_schema_add($pdo,'location_links','min_access_level','TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (min_access_level BETWEEN 0 AND 3)','tinyint unsigned',false,null,$applied);
    pokelar_cam_schema_add($pdo,'location_loot','poi_id','BIGINT UNSIGNED NULL','bigint unsigned',true,null,$applied);
    pokelar_cam_schema_index($pdo,'location_loot','idx_r03_loot_poi',['location_id','poi_id'],false,$applied);
    pokelar_cam_schema_fk($pdo,'location_loot','fk_r03_loot_poi',['location_id','poi_id'],'location_pois',['location_id','id'],$applied);
    pokelar_cam_schema_add($pdo,'location_visibility','map_visited','TINYINT(1) NOT NULL DEFAULT 0','tinyint',false,null,$applied);
    pokelar_cam_schema_add($pdo,'location_action_requests','requester_user_id','BIGINT UNSIGNED NULL','bigint unsigned',true,null,$applied);
    pokelar_cam_schema_add($pdo,'location_action_requests','requester_context_revision','VARCHAR(80) NULL','varchar(80)',true,$coll,$applied);
    // Old pending rows lack the originating authenticated context. Cancel
    // without assigning a new identity; historical terminal rows stay intact.
    $pdo->exec("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE status='pending' AND (requester_user_id IS NULL OR requester_context_revision IS NULL)");
    pokelar_locations_assert_foundation($pdo);
    return $applied;
}
function pokelar_locations_assert_foundation(PDO $pdo):void{
    pokelar_cam_assert_col($pdo,'locations','battle_environments_json','text',true,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,'location_visibility','map_visited','tinyint',false);
    pokelar_cam_assert_col($pdo,'location_action_requests','requester_user_id','bigint unsigned',true);
    pokelar_cam_assert_col($pdo,'location_action_requests','requester_context_revision','varchar(80)',true,'utf8mb4_unicode_ci');
    $sql=pokelar_locations_foundation_sql();
    foreach(pokelar_locations_tables() as $t){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$t))!=='innodb')throw new RuntimeException('R03 missing table '.$t);
        pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        if($t!=='location_runtime')pokelar_cam_assert_col($pdo,$t,'id','bigint unsigned',false);
        // Verify named FK definitions, not just their presence. Composite scope
        // FKs reject cross-campaign references even if application code errs.
        if(!preg_match('/CREATE TABLE IF NOT EXISTS '.preg_quote($t,'/').' \(([\s\S]*?)\) ENGINE=/',$sql,$match))throw new LogicException('Missing R03 table definition');
        preg_match_all('/CONSTRAINT (\w+) FOREIGN KEY \(([^)]+)\) REFERENCES (\w+)\(([^)]+)\) ON DELETE (RESTRICT|CASCADE|SET NULL)/',$match[1],$fks,PREG_SET_ORDER);
        foreach($fks as [,$name,$cols,$parent,$pcols,$delete]){
            $q=$pdo->prepare("SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.DELETE_RULE FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.CONSTRAINT_NAME=? ORDER BY k.ORDINAL_POSITION");
            $q->execute([$t,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
            if(array_column($rows,'COLUMN_NAME')!==explode(',',$cols)||array_column($rows,'REFERENCED_COLUMN_NAME')!==explode(',',$pcols)||array_filter($rows,fn($r)=>$r['REFERENCED_TABLE_NAME']!==$parent||!in_array($r['DELETE_RULE'],$delete==='RESTRICT'?['RESTRICT','NO ACTION']:[$delete],true)))
                throw new RuntimeException('R03 incompatible FK '.$name);
        }
        preg_match_all('/CONSTRAINT (\w+) CHECK\s*\(/',$match[1],$checks);
        $q=$pdo->prepare("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'");
        $q->execute([$t]);
        if(array_diff($checks[1],$q->fetchAll(PDO::FETCH_COLUMN)))throw new RuntimeException('R03 missing CHECK '.$t);
        if($t!=='location_runtime'){
            $q=$pdo->prepare("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? AND NON_UNIQUE=0 ORDER BY SEQ_IN_INDEX");
            $q->execute([$t,'uq_'.$t.'_scope']);
            if($q->fetchAll(PDO::FETCH_COLUMN)!==['campaign_id','id'])throw new RuntimeException('R03 missing scoped key '.$t);
        }
    }
}
// No positions, no runtime changes to existing rows, no external image fetch.
// Call after DDL, in an exclusive maintenance window. No automatic bootstrap.
function pokelar_locations_backfill(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('R03 explicit offline approval required.');
    pokelar_locations_assert_cam($pdo);pokelar_locations_assert_foundation($pdo);
    $pdo->beginTransaction();
    try{
        $maps=$pdo->exec("INSERT INTO location_maps(campaign_id,location_id,name,legacy_image_url,legacy_origin_location_id,default_visible,initial_visibility,sort_order)
            SELECT l.campaign_id,l.id,'Mappa principale',l.map_image_url,l.id,0,'hidden',0 FROM locations l
            WHERE l.map_image_url IS NOT NULL AND TRIM(l.map_image_url)<>'' AND NOT EXISTS(SELECT 1 FROM location_maps m WHERE m.campaign_id=l.campaign_id AND m.legacy_origin_location_id=l.id)");
        $runtime=$pdo->exec("INSERT INTO location_runtime(campaign_id,default_movement_mode,revision) SELECT c.id,'locked',0 FROM campaign_config c WHERE NOT EXISTS(SELECT 1 FROM location_runtime r WHERE r.campaign_id=c.id)");
        $pdo->commit();return ['maps'=>$maps,'runtime'=>$runtime];
    }catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}
