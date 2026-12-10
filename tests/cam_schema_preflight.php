<?php
declare(strict_types=1);
// CAM-A: schema metadata only. Runs against the existing disposable upgrade
// fixture, never application configuration, credentials or production rows.
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??'')) exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_r00_upgrade;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if ((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1 || $pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_r00_upgrade') exit(2);
$classes=[
    'identity'=>['campaign_config'],
    'private_account_campaign'=>['master_private_workspace'],
    'global'=>['app_users','pokemon_species','pokemon_natures','moves','move_property_notes','abilities','module_definitions','items'],
    'mixed'=>['operation_logs','media_assets'],
    'direct'=>['trainers','warehouse_items','mensa_items','trainer_pokemon','master_module_responses','master_dex_target','archive_folders','archive_documents','locations','warehouse_movements','mensa_transactions','com_messages','dice_roll_logs','dex_scan_logs','battle_encounters','campaign_item_effects','synergy_settings','synergy_responses','battle_shadow_wounds','battle_stabilizations'],
    'derived'=>['trainer_skills','trainer_pokemon_moves','trainer_pokemon_abilities','trainer_inventory','trainer_pokedex','trainer_modules','archive_folder_assignments','archive_document_assignments','location_loot','pokemon_training_history','battle_memberships','battle_events','item_use_receipts','synergy_operations','synergy_request_replays'],
];
$expected=[];
foreach($classes as $class=>$names) foreach($names as $name) {
    if(isset($expected[$name])) throw new LogicException('Duplicate scope classification');
    $expected[$name]=$class;
}
$optional=['battle_shadow_wounds','battle_stabilizations'];
$actual=$pdo->query("SELECT TABLE_NAME AS table_name,ENGINE AS engine,TABLE_COLLATION AS collation
    FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME")->fetchAll();
$names=array_column($actual,'table_name');
$missing=array_values(array_diff(array_keys($expected),$names,$optional));
$unknown=array_values(array_diff($names,array_keys($expected)));
$absentOptional=array_values(array_diff($optional,$names));
$columns=$pdo->query("SELECT TABLE_NAME AS table_name,COLUMN_NAME AS column_name,COLUMN_TYPE AS column_type,
    IS_NULLABLE AS nullable,COLLATION_NAME AS collation,EXTRA AS extra
    FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() ORDER BY TABLE_NAME,ORDINAL_POSITION")->fetchAll();
$keys=$pdo->query("SELECT TABLE_NAME AS table_name,INDEX_NAME AS index_name,COLUMN_NAME AS column_name,
    SEQ_IN_INDEX AS sequence_no,SUB_PART AS prefix_length
    FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0
    ORDER BY TABLE_NAME,INDEX_NAME,SEQ_IN_INDEX")->fetchAll();
$fks=$pdo->query("SELECT k.TABLE_NAME AS table_name,k.CONSTRAINT_NAME AS constraint_name,k.COLUMN_NAME AS column_name,
    k.REFERENCED_TABLE_NAME AS parent_table,k.REFERENCED_COLUMN_NAME AS parent_column,
    r.DELETE_RULE AS delete_rule,r.UPDATE_RULE AS update_rule
    FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE k JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS r
    ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.TABLE_NAME=k.TABLE_NAME AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME
    WHERE k.TABLE_SCHEMA=DATABASE() AND k.REFERENCED_TABLE_NAME IS NOT NULL
    ORDER BY k.TABLE_NAME,k.CONSTRAINT_NAME,k.ORDINAL_POSITION")->fetchAll();
$summary=['expected_definitions'=>count($expected),'fixture_tables'=>count($names),
    'missing_required'=>$missing,'unknown_tables'=>$unknown,'absent_optional'=>$absentOptional,
    'scope_counts'=>array_count_values($expected),'columns'=>count($columns),'fk_columns'=>count($fks)];
echo 'CAM-A_SCHEMA_SUMMARY '.json_encode($summary,JSON_THROW_ON_ERROR).PHP_EOL;
foreach($actual as $table){
    $name=$table['table_name'];
    $table['scope_candidate']=$expected[$name]??'unclassified';
    $table['columns']=array_values(array_filter($columns,fn($r)=>$r['table_name']===$name));
    $table['unique_indexes']=array_values(array_filter($keys,fn($r)=>$r['table_name']===$name));
    $table['foreign_keys']=array_values(array_filter($fks,fn($r)=>$r['table_name']===$name));
    echo 'CAM-A_TABLE '.json_encode($table,JSON_THROW_ON_ERROR).PHP_EOL;
}
// A census is a report, not a new acceptance suite. Unexpected definitions
// must be reconciled before CAM-B; no DDL or data reads are performed.
