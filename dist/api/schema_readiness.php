<?php
declare(strict_types=1);

// R00 minimum feature contracts, not a complete schema/FK or migration certification.
// No DDL, table contents, secret data, or connection configuration is read here.
function pokelar_feature_schema_contracts(): array
{
    return [
        'inventorySnapshot'=>[
            'tables'=>[
                'trainers'=>['id'],
                'trainer_inventory'=>['id','trainer_id','item_id','section','slot_index','item_name','category','description','quantity','max_uses','used_count','units_json','image_url'],
                'items'=>['id','slug','name','category','effect','is_stackable','is_consumable','default_max_uses','healing_units'],
                'trainer_pokemon'=>['id','trainer_id','held_inventory_id','held_item_id','held_item_name'],
            ],
            'unique'=>['trainer_inventory'=>[['trainer_id','section','slot_index']]],
        ],
        'locationMedia'=>[
            'tables'=>[
                'locations'=>['id','slug','name','region_label','description','map_image_url','camera_image_url','is_published','is_secret','sort_order','radar_notes'],
                'location_loot'=>['id','location_id','item_id','item_name','quantity','rarity','notes','is_collected'],
                'media_assets'=>['id','asset_type','mime_type','original_filename','storage_path'],
            ],
        ],
        'rocketTerminal'=>[
            'tables'=>[
                'trainers'=>['id','is_archived'],
                'trainer_modules'=>['trainer_id','module_id','is_unlocked','equipped_slot'],
                'module_definitions'=>['module_id','is_enabled','config_json'],
                'archive_documents'=>['id','folder_label','title','category'],
                'archive_document_assignments'=>['document_id','trainer_id','can_copy'],
                'operation_logs'=>['id'],
            ],
            'unique'=>['trainer_modules'=>[['trainer_id','module_id']],'archive_document_assignments'=>[['document_id','trainer_id']]],
        ],
        'itemUse'=>[
            'tables'=>['items'=>['use_profile_json','effect_definitions_json'],'item_use_receipts'=>['request_id','result_json'],'trainer_inventory'=>['units_json'],'trainer_pokemon'=>['held_inventory_id']],
            'unique'=>['item_use_receipts'=>[['trainer_id','request_id']]],
        ],
        'campaignTime'=>[
            'tables'=>['campaign_config'=>['campaign_hour','campaign_time_revision'],'campaign_item_effects'=>['request_id','effect_index']],
            'unique'=>['campaign_item_effects'=>[['trainer_id','request_id','effect_index']]],
        ],
        'battle'=>[
            'tables'=>['battle_encounters'=>['revision','state_json'],'battle_events'=>['request_id','actor_user_id'],'trainer_pokemon'=>['battle_conditions_json']],
            'unique'=>['battle_events'=>[['battle_id','actor_user_id','request_id']]],
        ],
        'progression'=>[
            'tables'=>['trainer_pokemon'=>['progression_json'],'pokemon_training_history'=>['request_id','points_after']],
            'unique'=>['pokemon_training_history'=>[['pokemon_id','request_id']]],
        ],
        'synergies'=>[
            'tables'=>['synergy_operations'=>['request_key','open_key'],'synergy_request_replays'=>['request_key','operation_id']],
            'unique'=>['synergy_request_replays'=>[['trainer_id','request_key']]],
        ],
    ];
}

function pokelar_evaluate_feature_schema(array $contracts, array $columns, array $uniqueIndexes): array
{
    $tables = [];
    foreach ($columns as $row) {
        $table = (string)$row['table_name'];
        $tables[$table]['engine'] = strtolower((string)$row['engine']);
        $tables[$table]['columns'][(string)$row['column_name']] = true;
    }
    $keys = [];
    foreach ($uniqueIndexes as $row) {
        $table = (string)$row['table_name'];
        $name = (string)$row['index_name'];
        if ($row['sub_part'] !== null || $row['column_name'] === null) {
            $keys[$table][$name]['partial'] = true;
        }
        $keys[$table][$name]['columns'][(int)$row['seq_in_index']] = (string)$row['column_name'];
    }
    $out = [];
    foreach ($contracts as $feature=>$contract) {
        $ready = true;
        foreach ($contract['tables'] as $table=>$required) {
            if (($tables[$table]['engine'] ?? '') !== 'innodb') { $ready=false; break; }
            foreach ($required as $col) if (empty($tables[$table]['columns'][$col])) { $ready=false; break 2; }
        }
        if ($ready) foreach ($contract['unique'] ?? [] as $table=>$required) {
            foreach ($required as $wanted) {
                $found = false;
                foreach ($keys[$table] ?? [] as $key) {
                    if (!empty($key['partial'])) continue;
                    ksort($key['columns'],SORT_NUMERIC);
                    if (array_values($key['columns']) === $wanted) { $found=true; break; }
                }
                if (!$found) { $ready=false; break 2; }
            }
        }
        $out[$feature]=$ready;
    }
    return $out;
}

function pokelar_feature_readiness(PDO $pdo, ?string $feature = null): array
{
    $contracts = pokelar_feature_schema_contracts();
    if ($feature !== null) {
        if (!isset($contracts[$feature])) throw new LogicException('Unknown feature schema.');
        $contracts = [$feature=>$contracts[$feature]];
    }
    $names = [];
    foreach ($contracts as $contract) $names = array_merge($names,array_keys($contract['tables']));
    $names = array_values(array_unique($names));
    $marks = implode(',',array_fill(0,count($names),'?'));
    $cols = $pdo->prepare("SELECT c.TABLE_NAME AS table_name,c.COLUMN_NAME AS column_name,t.ENGINE AS engine
        FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.TABLES t
        ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME
        WHERE c.TABLE_SCHEMA=DATABASE() AND t.TABLE_TYPE='BASE TABLE' AND c.TABLE_NAME IN ($marks)");
    $cols->execute($names);
    $indexes = $pdo->prepare("SELECT TABLE_NAME AS table_name,INDEX_NAME AS index_name,COLUMN_NAME AS column_name,
        SEQ_IN_INDEX AS seq_in_index,SUB_PART AS sub_part FROM INFORMATION_SCHEMA.STATISTICS
        WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0 AND TABLE_NAME IN ($marks)");
    $indexes->execute($names);
    return pokelar_evaluate_feature_schema($contracts,$cols->fetchAll(PDO::FETCH_ASSOC),$indexes->fetchAll(PDO::FETCH_ASSOC));
}

// Only the new R00-dependent paths use this guard. Older features are reported,
// not globally disabled merely because a different optional migration is missing.
function pokelar_require_feature_schema(PDO $pdo,string $feature): void
{
    try {
        $ready = pokelar_feature_readiness($pdo,$feature)[$feature] ?? false;
    } catch (Throwable $e) {
        error_log('Pokelar feature schema check failed: '.get_class($e));
        $ready = false;
    }
    if (!$ready) pokelar_json(503,['ok'=>false,'error'=>'Funzionalità temporaneamente non disponibile. Schema da verificare.']);
}
