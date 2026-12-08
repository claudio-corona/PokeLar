<?php
declare(strict_types=1);

// CAM-B: explicit offline additive migration. Never called by HTTP bootstrap.
// Scope remains nullable until CAM-C/D have reconciled ownership and all writers.
// No account promotion, legacy role changes, seed, clock changes or data backfill.
function pokelar_cam_direct_tables(): array {
    return ['trainers','trainer_pokemon','warehouse_items','mensa_items',
        'master_module_responses','master_dex_target','archive_folders','archive_documents',
        'locations','warehouse_movements','mensa_transactions','com_messages','dice_roll_logs',
        'dex_scan_logs','battle_encounters','campaign_item_effects','synergy_settings','synergy_responses',
        'battle_shadow_wounds','battle_stabilizations'];
}
function pokelar_cam_mixed_tables(): array { return ['items','operation_logs','media_assets']; }
function pokelar_cam_optional_tables(): array { return ['battle_shadow_wounds','battle_stabilizations']; }
function pokelar_cam_ident(string $name): string {
    if (!preg_match('/^[a-z][a-z0-9_]*$/D',$name)) throw new LogicException('Invalid schema identifier');
    return '`'.$name.'`';
}
function pokelar_cam_schema_col(PDO $pdo,string $table,string $column): ?array {
    $q=$pdo->prepare('SELECT COLUMN_TYPE,IS_NULLABLE,COLLATION_NAME,COLUMN_DEFAULT FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=?');
    $q->execute([$table,$column]);
    return $q->fetch(PDO::FETCH_ASSOC) ?: null;
}
function pokelar_cam_col_type(string $type): string {
    return preg_replace('/\b(bigint|tinyint|int)\(\d+\)/','$1',strtolower($type));
}
function pokelar_cam_assert_col(PDO $pdo,string $table,string $column,string $type,bool $nullable,?string $collation=null): void {
    $c=pokelar_cam_schema_col($pdo,$table,$column);
    if (!$c || pokelar_cam_col_type($c['COLUMN_TYPE'])!==$type ||
        $c['IS_NULLABLE']!==($nullable?'YES':'NO') || $c['COLLATION_NAME']!==$collation) {
        throw new RuntimeException("CAM schema mismatch: $table.$column");
    }
}
function pokelar_cam_schema_table(PDO $pdo,string $table): ?string {
    $q=$pdo->prepare("SELECT ENGINE FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND TABLE_TYPE='BASE TABLE'");
    $q->execute([$table]);
    return $q->fetchColumn() ?: null;
}
function pokelar_cam_schema_index(PDO $pdo,string $table,string $name,array $columns,bool $unique,array &$applied): void {
    $q=$pdo->prepare('SELECT COLUMN_NAME,NON_UNIQUE,SUB_PART FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? ORDER BY SEQ_IN_INDEX');
    $q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' ADD '.($unique?'UNIQUE ':'').'INDEX '.pokelar_cam_ident($name).' ('.implode(',',array_map('pokelar_cam_ident',$columns)).')');
        $applied[]="$table.$name";$q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    }
    if (array_column($rows,'COLUMN_NAME')!==$columns || array_filter($rows,fn($r)=>(int)$r['NON_UNIQUE']!==($unique?0:1)||$r['SUB_PART']!==null)) {
        throw new RuntimeException("CAM index mismatch: $table.$name");
    }
}
function pokelar_cam_schema_fk(PDO $pdo,string $table,string $name,array $columns,string $parent,array $parentCols,array &$applied): void {
    $q=$pdo->prepare("SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.DELETE_RULE,r.UPDATE_RULE FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.CONSTRAINT_NAME=? ORDER BY k.ORDINAL_POSITION");
    $q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) {
        $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' ADD CONSTRAINT '.pokelar_cam_ident($name).' FOREIGN KEY ('.implode(',',array_map('pokelar_cam_ident',$columns)).') REFERENCES '.pokelar_cam_ident($parent).' ('.implode(',',array_map('pokelar_cam_ident',$parentCols)).') ON DELETE RESTRICT ON UPDATE RESTRICT');
        $applied[]="$table.$name";$q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    }
    if (array_column($rows,'COLUMN_NAME')!==$columns || array_column($rows,'REFERENCED_COLUMN_NAME')!==$parentCols ||
        array_filter($rows,fn($r)=>$r['REFERENCED_TABLE_NAME']!==$parent || !in_array($r['DELETE_RULE'],['RESTRICT','NO ACTION'],true) || !in_array($r['UPDATE_RULE'],['RESTRICT','NO ACTION'],true))) {
        throw new RuntimeException("CAM foreign key mismatch: $table.$name");
    }
}
function pokelar_cam_schema_add(PDO $pdo,string $table,string $column,string $ddl,string $type,bool $nullable,?string $collation,array &$applied): void {
    if (!pokelar_cam_schema_col($pdo,$table,$column)) {
        $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' ADD COLUMN '.pokelar_cam_ident($column).' '.$ddl);
        $applied[]="$table.$column";
    }
    pokelar_cam_assert_col($pdo,$table,$column,$type,$nullable,$collation);
}
function pokelar_cam_schema_install(PDO $pdo): array {
    if (PHP_SAPI!=='cli' || $pdo->inTransaction()) throw new LogicException('Explicit offline CAM DDL only; no transaction');
    $applied=[];$coll='utf8mb4_unicode_ci';
    $scope="VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NULL DEFAULT NULL";
    $tables=array_merge(['campaign_config','app_users'],pokelar_cam_direct_tables(),pokelar_cam_mixed_tables());
    $present=[];
    foreach ($tables as $table) {
        $engine=pokelar_cam_schema_table($pdo,$table);
        if ($engine===null && in_array($table,pokelar_cam_optional_tables(),true)) continue;
        if (strtolower((string)$engine)!=='innodb') throw new RuntimeException("CAM prerequisite missing or non-InnoDB: $table");
        $present[]=$table;
    }
    pokelar_cam_assert_col($pdo,'campaign_config','id','varchar(32)',false,$coll);
    pokelar_cam_assert_col($pdo,'app_users','id','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'trainers','id','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'trainer_pokemon','trainer_id','bigint unsigned',true);
    if (!pokelar_cam_schema_col($pdo,'campaign_config','campaign_hour') || !pokelar_cam_schema_col($pdo,'campaign_config','campaign_time_revision')) {
        throw new RuntimeException('Apply existing feature migrations before CAM-B');
    }
    pokelar_cam_schema_add($pdo,'campaign_config','status',"ENUM('active','archived','deleting') CHARACTER SET utf8mb4 COLLATE $coll NOT NULL DEFAULT 'active'","enum('active','archived','deleting')",false,$coll,$applied);
    pokelar_cam_schema_add($pdo,'campaign_config','lifecycle_revision','BIGINT UNSIGNED NOT NULL DEFAULT 0','bigint unsigned',false,null,$applied);
    pokelar_cam_schema_add($pdo,'app_users','platform_role',"ENUM('standard','admin') CHARACTER SET utf8mb4 COLLATE $coll NOT NULL DEFAULT 'standard'","enum('standard','admin')",false,$coll,$applied);
    pokelar_cam_schema_add($pdo,'app_users','auth_revision','BIGINT UNSIGNED NOT NULL DEFAULT 0','bigint unsigned',false,null,$applied);
    foreach (array_intersect($present,array_merge(pokelar_cam_direct_tables(),pokelar_cam_mixed_tables())) as $table) {
        pokelar_cam_schema_add($pdo,$table,'campaign_id',$scope,'varchar(32)',true,$coll,$applied);
        pokelar_cam_schema_index($pdo,$table,'idx_cam_scope',['campaign_id'],false,$applied);
        pokelar_cam_schema_fk($pdo,$table,'fk_cam_'.$table,['campaign_id'],'campaign_config',['id'],$applied);
    }
    foreach (pokelar_cam_mixed_tables() as $table) {
        $kind=$table==='items'?'official':'global';
        $type="enum('$kind','campaign','quarantine')";
        pokelar_cam_schema_add($pdo,$table,'scope_kind',"ENUM('$kind','campaign','quarantine') CHARACTER SET utf8mb4 COLLATE $coll NULL DEFAULT NULL",$type,true,$coll,$applied);
    }
    // Receipts inherit scope from the trainer. Historical rows are not assigned a guessed actor.
    if(strtolower((string)pokelar_cam_schema_table($pdo,'item_use_receipts'))!=='innodb')
        throw new RuntimeException('CAM receipt prerequisite missing');
    pokelar_cam_schema_add($pdo,'item_use_receipts','cam_actor_user_id','BIGINT UNSIGNED NULL DEFAULT NULL','bigint unsigned',true,null,$applied);
    // Preserve legacy global slug/code/singleton keys until coordinated cutover.
    // Nullable namespace is deliberately not authoritative yet; CAM-C classifies,
    // CAM-D closes nullability/uniqueness before enabling alternate campaigns.
    pokelar_cam_schema_add($pdo,'items','scope_namespace',"VARCHAR(34) CHARACTER SET utf8mb4 COLLATE $coll NULL DEFAULT NULL",'varchar(34)',true,$coll,$applied);
    pokelar_cam_schema_index($pdo,'trainers','uq_cam_trainer_id',['campaign_id','id'],true,$applied);
    pokelar_cam_schema_index($pdo,'trainer_pokemon','uq_cam_pokemon_id',['campaign_id','id'],true,$applied);
    if (!pokelar_cam_schema_table($pdo,'campaign_memberships')) {
        $pdo->exec("CREATE TABLE campaign_memberships (
            campaign_id VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NOT NULL,
            user_id BIGINT UNSIGNED NOT NULL,
            campaign_role ENUM('master','trainer') NOT NULL,
            status ENUM('pending','active','revoked','disabled') NOT NULL DEFAULT 'pending',
            trainer_id BIGINT UNSIGNED NULL,
            revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
            invited_by_user_id BIGINT UNSIGNED NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY(campaign_id,user_id),
            KEY idx_cam_member_user(user_id,status,campaign_id),
            KEY idx_cam_member_trainer(campaign_id,trainer_id),
            KEY idx_cam_member_inviter(invited_by_user_id),
            CONSTRAINT fk_cam_member_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
            CONSTRAINT fk_cam_member_user FOREIGN KEY(user_id) REFERENCES app_users(id) ON DELETE RESTRICT,
            CONSTRAINT fk_cam_member_trainer FOREIGN KEY(campaign_id,trainer_id) REFERENCES trainers(campaign_id,id) ON DELETE RESTRICT,
            CONSTRAINT fk_cam_member_inviter FOREIGN KEY(invited_by_user_id) REFERENCES app_users(id) ON DELETE RESTRICT
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=$coll");
        $applied[]='campaign_memberships';
    }
    pokelar_cam_assert_col($pdo,'campaign_memberships','campaign_id','varchar(32)',false,$coll);
    pokelar_cam_assert_col($pdo,'campaign_memberships','user_id','bigint unsigned',false);
    pokelar_cam_assert_col($pdo,'campaign_memberships','trainer_id','bigint unsigned',true);
    pokelar_cam_assert_col($pdo,'campaign_memberships','campaign_role',"enum('master','trainer')",false,$coll);
    pokelar_cam_assert_col($pdo,'campaign_memberships','status',"enum('pending','active','revoked','disabled')",false,$coll);
    pokelar_cam_assert_col($pdo,'campaign_memberships','revision','bigint unsigned',false);
    // Primary key verification (no attempt to recreate a missing PK as an index).
    $pk=$pdo->query("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='campaign_memberships' AND INDEX_NAME='PRIMARY' ORDER BY SEQ_IN_INDEX")->fetchAll(PDO::FETCH_COLUMN);
    if ($pk!==['campaign_id','user_id']) throw new RuntimeException('CAM membership primary key mismatch');
    pokelar_cam_schema_fk($pdo,'campaign_memberships','fk_cam_member_campaign',['campaign_id'],'campaign_config',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'campaign_memberships','fk_cam_member_user',['user_id'],'app_users',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'campaign_memberships','fk_cam_member_trainer',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'campaign_memberships','fk_cam_member_inviter',['invited_by_user_id'],'app_users',['id'],$applied);
    if (!pokelar_cam_schema_table($pdo,'campaign_platform_state')) {
        $pdo->exec("CREATE TABLE campaign_platform_state (
            id TINYINT UNSIGNED NOT NULL PRIMARY KEY,
            admin_bootstrapped_at DATETIME(6) NULL,
            legacy_backfilled_at DATETIME(6) NULL,
            CONSTRAINT chk_cam_platform_singleton CHECK (id=1)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=$coll");
        $applied[]='campaign_platform_state';
    }
    pokelar_cam_assert_col($pdo,'campaign_platform_state','id','tinyint unsigned',false);
    pokelar_cam_assert_col($pdo,'campaign_platform_state','admin_bootstrapped_at','datetime(6)',true);
    pokelar_cam_assert_col($pdo,'campaign_platform_state','legacy_backfilled_at','datetime(6)',true);
    // Definitions are software types. Master settings live in a local overlay.
    if(!pokelar_cam_schema_table($pdo,'campaign_module_settings')){
        $pdo->exec("CREATE TABLE campaign_module_settings (
            campaign_id VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NOT NULL,
            module_id VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NOT NULL,
            config_json LONGTEXT NULL,is_enabled TINYINT(1) NULL,
            display_name VARCHAR(160) NULL,description TEXT NULL,
            PRIMARY KEY(campaign_id,module_id),
            CONSTRAINT fk_cam_module_root FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
            CONSTRAINT fk_cam_module_type FOREIGN KEY(module_id) REFERENCES module_definitions(module_id) ON DELETE RESTRICT
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=$coll");
        $applied[]='campaign_module_settings';
    }
    pokelar_cam_assert_col($pdo,'campaign_module_settings','campaign_id','varchar(32)',false,$coll);
    pokelar_cam_assert_col($pdo,'campaign_module_settings','module_id','varchar(32)',false,$coll);
    pokelar_cam_schema_fk($pdo,'campaign_module_settings','fk_cam_module_root',['campaign_id'],'campaign_config',['id'],$applied);
    pokelar_cam_schema_fk($pdo,'campaign_module_settings','fk_cam_module_type',['module_id'],'module_definitions',['module_id'],$applied);
    return $applied;
}
