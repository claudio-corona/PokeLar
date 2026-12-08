<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_schema.php';

// CAM-D2: inspect integrity without returning record content. Not a complete
// cross-link audit: polymorphic JSON, storage and receipt require domain tests.
function pokelar_cam_scope_review(PDO $pdo): array {
    $out=[];
    foreach(pokelar_cam_direct_tables() as $t){
        if(!pokelar_cam_schema_table($pdo,$t)){
            if(in_array($t,pokelar_cam_optional_tables(),true))continue;
            throw new RuntimeException("Missing required CAM table $t");
        }
        $id=pokelar_cam_ident($t);
        $out["unscoped_$t"]=(int)$pdo->query("SELECT COUNT(*) FROM $id WHERE campaign_id IS NULL")->fetchColumn();
    }
    foreach(pokelar_cam_mixed_tables() as $t){
        $id=pokelar_cam_ident($t);$global=$t==='items'?'official':'global';
        $extra=$t==='items'?" OR scope_namespace IS NULL OR NOT(scope_namespace <=> CASE scope_kind WHEN 'official' THEN 'G' WHEN 'campaign' THEN CONCAT('C:',campaign_id) WHEN 'quarantine' THEN CONCAT('Q:',id) END) OR (scope_kind='official' AND is_custom<>0)":'';
        $out["mixed_$t"]=(int)$pdo->query("SELECT COUNT(*) FROM $id WHERE scope_kind IS NULL OR (scope_kind='campaign' AND campaign_id IS NULL) OR (scope_kind IN ('$global','quarantine') AND campaign_id IS NOT NULL)$extra")->fetchColumn();
    }
    $folderScope=pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')?' AND f.campaign_id=a.campaign_id':'';
    $checks=[
        'pokemon_owner'=>"SELECT COUNT(*) FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id WHERE NOT(p.campaign_id <=> t.campaign_id)",
        'pokemon_held_inventory'=>"SELECT COUNT(*) FROM trainer_pokemon p LEFT JOIN trainer_inventory i ON i.id=p.held_inventory_id WHERE p.held_inventory_id IS NOT NULL AND (i.id IS NULL OR NOT(i.trainer_id <=> p.trainer_id))",
        'archive_owner'=>"SELECT COUNT(*) FROM archive_documents d JOIN trainers t ON t.id=d.owner_trainer_id WHERE NOT(d.campaign_id <=> t.campaign_id)",
        'archive_copy'=>"SELECT COUNT(*) FROM archive_documents d JOIN archive_documents s ON s.id=d.copied_from_doc_id WHERE NOT(d.campaign_id <=> s.campaign_id)",
        'archive_folder'=>"SELECT COUNT(*) FROM archive_documents d WHERE d.folder_label IS NOT NULL AND TRIM(d.folder_label)<>'' AND NOT EXISTS(SELECT 1 FROM archive_folders f WHERE f.label=d.folder_label AND f.campaign_id=d.campaign_id)",
        'archive_folder_assignment'=>"SELECT COUNT(*) FROM archive_folder_assignments a JOIN trainers t ON t.id=a.trainer_id WHERE NOT EXISTS(SELECT 1 FROM archive_folders f WHERE f.label=a.folder_label AND f.campaign_id=t.campaign_id$folderScope)",
        'archive_document_assignment'=>"SELECT COUNT(*) FROM archive_document_assignments a JOIN archive_documents d ON d.id=a.document_id JOIN trainers t ON t.id=a.trainer_id WHERE NOT(d.campaign_id <=> t.campaign_id)",
        'battle_membership'=>"SELECT COUNT(*) FROM battle_memberships m JOIN battle_encounters b ON b.id=m.battle_id JOIN trainers t ON t.id=m.trainer_id WHERE NOT(b.campaign_id <=> t.campaign_id)",
        'loot_collector'=>"SELECT COUNT(*) FROM location_loot l JOIN locations p ON p.id=l.location_id JOIN trainers t ON t.id=l.collected_by_trainer_id WHERE NOT(p.campaign_id <=> t.campaign_id)",
        'module_response'=>"SELECT COUNT(*) FROM master_module_responses r JOIN trainers t ON t.id=r.trainer_id WHERE NOT(r.campaign_id <=> t.campaign_id)",
        'synergy_response'=>"SELECT COUNT(*) FROM synergy_responses r JOIN trainers t ON t.id=r.trainer_id WHERE NOT(r.campaign_id <=> t.campaign_id)",
        'synergy_archive'=>"SELECT COUNT(*) FROM synergy_operations s JOIN trainers t ON t.id=s.trainer_id JOIN archive_documents d ON d.id=s.archive_document_id WHERE NOT(t.campaign_id <=> d.campaign_id)",
        'synergy_replay'=>"SELECT COUNT(*) FROM synergy_request_replays r JOIN synergy_operations s ON s.id=r.operation_id WHERE r.trainer_id<>s.trainer_id",
        'dex_target'=>"SELECT COUNT(*) FROM master_dex_target d JOIN trainer_pokemon p ON p.id=d.trainer_pokemon_id WHERE NOT(d.campaign_id <=> p.campaign_id)",
        'dex_singleton'=>"SELECT COUNT(*) FROM (SELECT campaign_id FROM master_dex_target GROUP BY campaign_id HAVING COUNT(*)>1) d",
        'effect_trainer'=>"SELECT COUNT(*) FROM campaign_item_effects e JOIN trainers t ON t.id=e.trainer_id WHERE NOT(e.campaign_id <=> t.campaign_id)",
        'effect_pokemon'=>"SELECT COUNT(*) FROM campaign_item_effects e JOIN trainer_pokemon p ON p.id=e.pokemon_id WHERE NOT(e.campaign_id <=> p.campaign_id)",
        'com_sender'=>"SELECT COUNT(*) FROM com_messages m JOIN trainers t ON t.id=m.sender_trainer_id WHERE NOT(m.campaign_id <=> t.campaign_id)",
        'com_recipient'=>"SELECT COUNT(*) FROM com_messages m JOIN trainers t ON t.id=m.recipient_trainer_id WHERE NOT(m.campaign_id <=> t.campaign_id)",
    ];
    // Existing FK-less historical references may have been deleted legitimately.
    // Only present historical parents with a different scope are cross-links.
    $links=[
        'inventory_item'=>['trainer_inventory i JOIN trainers t ON t.id=i.trainer_id','i.item_id','t.campaign_id'],
        'warehouse_item'=>['warehouse_items w','w.item_id','w.campaign_id'],
        'mensa_item'=>['mensa_items m','m.item_id','m.campaign_id'],
        'loot_item'=>['location_loot l JOIN locations p ON p.id=l.location_id','l.item_id','p.campaign_id'],
        'pokemon_held_item'=>['trainer_pokemon p','p.held_item_id','p.campaign_id'],
    ];
    // Legacy startup migrator can add pokeball_item_id; it was absent in CAM-A fixture.
    if(pokelar_cam_schema_col($pdo,'trainer_pokemon','pokeball_item_id'))$links['pokemon_ball_item']=['trainer_pokemon p','p.pokeball_item_id','p.campaign_id'];
    foreach($links as $name=>[$from,$item,$scope]){
        $checks[$name]="SELECT COUNT(*) FROM $from LEFT JOIN items ci ON ci.id=$item WHERE $item IS NOT NULL AND (ci.id IS NULL OR NOT COALESCE((ci.scope_kind='official' AND ci.campaign_id IS NULL AND ci.scope_namespace='G') OR (ci.scope_kind='campaign' AND ci.campaign_id=$scope AND ci.scope_namespace=CONCAT('C:',$scope)),0))";
    }
    if(pokelar_cam_schema_table($pdo,'battle_shadow_wounds'))$checks['shadow_wound']="SELECT COUNT(*) FROM battle_shadow_wounds w JOIN trainer_pokemon p ON p.id=w.pokemon_id WHERE NOT(w.campaign_id <=> p.campaign_id)";
    if(pokelar_cam_schema_table($pdo,'battle_stabilizations')){
        foreach(['subject','stabilized'] as $side){
            $checks["stabilization_${side}_trainer"]="SELECT COUNT(*) FROM battle_stabilizations s JOIN trainers t ON s.${side}_kind='trainer' AND t.id=s.${side}_id WHERE NOT(s.campaign_id <=> t.campaign_id)";
            $checks["stabilization_${side}_pokemon"]="SELECT COUNT(*) FROM battle_stabilizations s JOIN trainer_pokemon p ON s.${side}_kind='pokemon' AND p.id=s.${side}_id WHERE NOT(s.campaign_id <=> p.campaign_id)";
        }
    }
    foreach($checks as $name=>$sql)$out[$name]=(int)$pdo->query($sql)->fetchColumn();
    return $out;
}
function pokelar_cam_scope_pk(PDO $pdo,string $table,array $wanted,array $old,array &$applied):void{
    $q=$pdo->prepare("SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME='PRIMARY' ORDER BY SEQ_IN_INDEX");
    $q->execute([$table]);$actual=$q->fetchAll(PDO::FETCH_COLUMN);
    if($actual===$wanted)return;
    if($actual!==$old)throw new RuntimeException("Unexpected legacy primary key: $table");
    $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' DROP PRIMARY KEY, ADD PRIMARY KEY('.implode(',',array_map('pokelar_cam_ident',$wanted)).')');
    $applied[]="$table.PRIMARY";
}
function pokelar_cam_drop_legacy_index(PDO $pdo,string $table,string $name,array $expected,array &$applied):void{
    $q=$pdo->prepare('SELECT COLUMN_NAME,NON_UNIQUE,SUB_PART FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? ORDER BY SEQ_IN_INDEX');
    $q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if(!$rows)return;
    if(array_column($rows,'COLUMN_NAME')!==$expected||array_filter($rows,fn($r)=>(int)$r['NON_UNIQUE']!==0||$r['SUB_PART']!==null))throw new RuntimeException("Unexpected legacy unique key: $table.$name");
    $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' DROP INDEX '.pokelar_cam_ident($name));
    $applied[]="drop:$table.$name";
}
function pokelar_cam_scope_notnull(PDO $pdo,string $table,string $col,string $ddl,string $type,?string $coll,array &$applied):void{
    $old=pokelar_cam_schema_col($pdo,$table,$col);
    if(!$old)throw new RuntimeException("Missing scoped column: $table.$col");
    if($old['IS_NULLABLE']==='YES'){
        $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' MODIFY COLUMN '.pokelar_cam_ident($col).' '.$ddl);
        $applied[]="$table.$col:NOT NULL";
    }
    pokelar_cam_assert_col($pdo,$table,$col,$type,false,$coll);
}
function pokelar_cam_drop_fk(PDO $pdo,string $table,string $name,array &$applied):void{
    $q=$pdo->prepare("SELECT 1 FROM INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=?");
    $q->execute([$table,$name]);
    if($q->fetchColumn()!==false){$pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' DROP FOREIGN KEY '.pokelar_cam_ident($name));$applied[]="drop:$table.$name";}
}
function pokelar_cam_cascade_fk(PDO $pdo,string $table,string $name,array $cols,string $parent,array $parentCols,array &$applied):void{
    $q=$pdo->prepare("SELECT k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME,r.DELETE_RULE,r.UPDATE_RULE FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME=? AND k.CONSTRAINT_NAME=? ORDER BY k.ORDINAL_POSITION");
    $q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if(!$rows){
        $pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' ADD CONSTRAINT '.pokelar_cam_ident($name).' FOREIGN KEY('.implode(',',array_map('pokelar_cam_ident',$cols)).') REFERENCES '.pokelar_cam_ident($parent).'('.implode(',',array_map('pokelar_cam_ident',$parentCols)).') ON DELETE CASCADE ON UPDATE RESTRICT');
        $applied[]="$table.$name";$q->execute([$table,$name]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    }
    if(array_column($rows,'COLUMN_NAME')!==$cols||array_column($rows,'REFERENCED_COLUMN_NAME')!==$parentCols||
        array_filter($rows,fn($r)=>$r['REFERENCED_TABLE_NAME']!==$parent||$r['DELETE_RULE']!=='CASCADE'||!in_array($r['UPDATE_RULE'],['RESTRICT','NO ACTION'],true)))throw new RuntimeException("CAM cascade constraint mismatch: $table.$name");
}
function pokelar_cam_check_constraint(PDO $pdo,string $table,string $name,string $expr,array &$applied):void{
    $q=$pdo->prepare("SELECT CONSTRAINT_TYPE FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME=?");
    $q->execute([$table,$name]);$type=$q->fetchColumn();
    if($type===false){$pdo->exec('ALTER TABLE '.pokelar_cam_ident($table).' ADD CONSTRAINT '.pokelar_cam_ident($name).' CHECK('.$expr.')');$applied[]="$table.$name";}
    elseif($type!=='CHECK')throw new RuntimeException('Unexpected CAM constraint type');
}
/** Only call after all runtime writers/migrations have been converted, and
 * with backup/restore verified, quiescence and explicit cutover approval.
 * Tests call it on synthetic fixtures. DDL has implicit commits. */
function pokelar_cam_finalize_schema(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('Explicit offline CAM cutover approval required');
    $marker=$pdo->query('SELECT legacy_backfilled_at FROM campaign_platform_state WHERE id=1')->fetchColumn();
    if(!$marker)throw new RuntimeException('CAM-C marker absent');
    $review=pokelar_cam_scope_review($pdo);
    $fail=array_keys(array_filter($review,fn($v)=>$v!==0));
    if($fail)throw new RuntimeException('CAM scope review failed: '.implode(',',$fail));
    $applied=[];$coll='utf8mb4_unicode_ci';
    $scope="VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NOT NULL";
    foreach(pokelar_cam_direct_tables() as $t){
        if(!pokelar_cam_schema_table($pdo,$t))continue;
        pokelar_cam_scope_notnull($pdo,$t,'campaign_id',$scope,'varchar(32)',$coll,$applied);
    }
    // Local classification has already been explicitly reconciled by CAM-C.
    // Align compatibility flag to that verified scope, not the reverse.
    $pdo->exec("UPDATE items SET is_custom=1".(pokelar_cam_schema_col($pdo,'items','updated_at')?',updated_at=updated_at':'')." WHERE scope_kind='campaign' AND is_custom<>1");
    foreach(pokelar_cam_mixed_tables() as $t){
        $global=$t==='items'?'official':'global';
        $type="enum('$global','campaign','quarantine')";
        pokelar_cam_scope_notnull($pdo,$t,'scope_kind',"ENUM('$global','campaign','quarantine') CHARACTER SET utf8mb4 COLLATE $coll NOT NULL",$type,$coll,$applied);
        $expr="(scope_kind='campaign' AND campaign_id IS NOT NULL) OR (scope_kind IN ('$global','quarantine') AND campaign_id IS NULL)";
        pokelar_cam_check_constraint($pdo,$t,'chk_cam_'.$t.'_scope',$expr,$applied);
    }
    pokelar_cam_scope_notnull($pdo,'items','scope_namespace',"VARCHAR(34) CHARACTER SET utf8mb4 COLLATE $coll NOT NULL",'varchar(34)',$coll,$applied);
    pokelar_cam_check_constraint($pdo,'items','chk_cam_items_namespace',"(scope_kind='official' AND scope_namespace='G' AND is_custom=0) OR (scope_kind='campaign' AND scope_namespace=CONCAT('C:',campaign_id) AND is_custom=1) OR (scope_kind='quarantine' AND scope_namespace LIKE 'Q:%')",$applied);
    $keys=[
        'trainers'=>['uq_trainers_code','uq_cam_trainers_code',['trnr_code'],['campaign_id','trnr_code']],
        'locations'=>['uq_locations_slug','uq_cam_locations_slug',['slug'],['campaign_id','slug']],
        'warehouse_items'=>['uq_warehouse_slug','uq_cam_warehouse_slug',['slug'],['campaign_id','slug']],
        'mensa_items'=>['uq_mensa_slug','uq_cam_mensa_slug',['slug'],['campaign_id','slug']],
        'items'=>['uq_items_slug','uq_cam_items_slug',['slug'],['scope_namespace','slug']],
        'master_module_responses'=>['uq_module_scope_tier','uq_cam_module_scope_tier',['module_id','trainer_scope_id','successes'],['campaign_id','module_id','trainer_scope_id','successes']],
        'synergy_responses'=>['uq_synergy_response','uq_cam_synergy_response',['synergy_id','trainer_scope_id','successes'],['campaign_id','synergy_id','trainer_scope_id','successes']],
    ];
    // Preserve index supporting existing module definition FK before replacing unique.
    pokelar_cam_schema_index($pdo,'master_module_responses','idx_cam_module_def',['module_id'],false,$applied);
    foreach($keys as $t=>[$old,$new,$oldCols,$newCols]){
        pokelar_cam_schema_index($pdo,$t,$new,$newCols,true,$applied);
        pokelar_cam_drop_legacy_index($pdo,$t,$old,$oldCols,$applied);
    }
    pokelar_cam_scope_pk($pdo,'master_dex_target',['campaign_id','id'],['id'],$applied);
    pokelar_cam_schema_index($pdo,'master_dex_target','uq_cam_dex_singleton',['campaign_id'],true,$applied);
    pokelar_cam_scope_pk($pdo,'synergy_settings',['campaign_id','synergy_id'],['synergy_id'],$applied);
    // Folder label is local; child includes the scope solely as part of FK.
    if(!pokelar_cam_schema_col($pdo,'archive_folder_assignments','campaign_id')){
        pokelar_cam_schema_add($pdo,'archive_folder_assignments','campaign_id',"VARCHAR(32) CHARACTER SET utf8mb4 COLLATE $coll NULL DEFAULT NULL",'varchar(32)',true,$coll,$applied);
    }
    $pdo->exec('UPDATE archive_folder_assignments a JOIN trainers t ON t.id=a.trainer_id SET a.campaign_id=t.campaign_id WHERE a.campaign_id IS NULL');
    pokelar_cam_scope_notnull($pdo,'archive_folder_assignments','campaign_id',$scope,'varchar(32)',$coll,$applied);
    pokelar_cam_schema_index($pdo,'archive_folders','uq_cam_folder_label',['campaign_id','label'],true,$applied);
    pokelar_cam_cascade_fk($pdo,'archive_folder_assignments','fk_cam_folder_assignment_folder',['campaign_id','folder_label'],'archive_folders',['campaign_id','label'],$applied);
    pokelar_cam_cascade_fk($pdo,'archive_folder_assignments','fk_cam_folder_assignment_trainer',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    pokelar_cam_drop_fk($pdo,'archive_folder_assignments','fk_afa_folder',$applied);
    pokelar_cam_drop_fk($pdo,'archive_folder_assignments','fk_afa_trainer',$applied);
    pokelar_cam_scope_pk($pdo,'archive_folder_assignments',['campaign_id','folder_label','trainer_id'],['folder_label','trainer_id'],$applied);
    pokelar_cam_scope_pk($pdo,'archive_folders',['campaign_id','label'],['label'],$applied);
    // Nullable owner permitted; composite FK preserves old cascade on owner deletion.
    pokelar_cam_cascade_fk($pdo,'trainer_pokemon','fk_cam_pokemon_owner',['campaign_id','trainer_id'],'trainers',['campaign_id','id'],$applied);
    pokelar_cam_drop_fk($pdo,'trainer_pokemon','fk_trainer_pkmn_trainer',$applied);
    // Active historical effects use campaign-scoped time scans; existing idempotence remains.
    pokelar_cam_schema_index($pdo,'campaign_item_effects','idx_cam_effect_activation',['campaign_id','state','activate_hour','id'],false,$applied);
    pokelar_cam_schema_index($pdo,'campaign_item_effects','idx_cam_effect_expiration',['campaign_id','state','expire_hour','id'],false,$applied);
    return $applied;
}
