<?php
declare(strict_types=1);

require_once __DIR__ . '/item_effects.php';
require_once __DIR__ . '/campaign_device.php';
require_once __DIR__ . '/media_routes.php';
require_once __DIR__ . '/battle_move_profiles.php';

/**
 * Helper di lettura/scrittura relazionale per tutte le 21 tabelle MySQL/MariaDB di PokéLar.
 * Tutte le query usano esclusivamente prepared statements PDO.
 */

function pokelar_is_pokeball(array $item): bool
{
    return in_array(pokelar_slug((string)($item['category'] ?? '')),['pokeballs','poke-balls','poke-ball','pokeball','sfere-poke'],true) ||
        (pokelar_slug((string)($item['category'] ?? '')) === 'customized' &&
            preg_match('/(?:^|-)ball$/D',(string)($item['slug'] ?? '')) === 1);
}

function pokelar_pokeball_catalog_item(PDO $pdo, mixed $id,?string $scope=null): ?array
{
    if ($id === null) return null;
    if (!is_int($id) || $id <= 0) throw new DomainException('Seleziona una Poké Ball del catalogo.');
    $query = $pdo->prepare('SELECT id,name,slug,category,image_url FROM items i WHERE id=?'.($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):''));
    $query->execute([$id,...($scope!==null?[$scope]:[])]);
    $item = $query->fetch();
    if (!$item || !pokelar_is_pokeball($item)) throw new DomainException('Seleziona una Poké Ball del catalogo.');
    return $item;
}

function pokelar_pokeball_fields(PDO $pdo, array $pokemon): array
{
    $id = isset($pokemon['pokeball_item_id']) ? (int)$pokemon['pokeball_item_id'] : null;
    $item = null;
    if ($id !== null && isset($pokemon['campaign_id']) && !pokelar_cam_item_access($pdo,['campaignId'=>$pokemon['campaign_id']],$id)) $id=null;
    if ($id !== null) {
        $query = $pdo->prepare('SELECT name,image_url FROM items WHERE id=?');
        $query->execute([$id]);
        $item = $query->fetch();
    }
    return ['pokeballItemId'=>$id,'pokeballName'=>$item['name'] ?? null,'pokeballImageUrl'=>isset($pokemon['campaign_id'])?null:($item['image_url'] ?? null)];
}

function pokelar_json_encode_nullable(mixed $val): ?string
{
    if ($val === null) {
        return null;
    }
    $encoded = json_encode($val, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    return $encoded === false ? null : $encoded;
}

function pokelar_json_decode_array(?string $raw, array $default = []): array
{
    if ($raw === null || $raw === '') {
        return $default;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : $default;
}

function pokelar_resolve_species_id(PDO $pdo, ?string $dexNumber, ?string $name): ?int
{
    $dex = null;
    if ($dexNumber !== null && preg_match('/\d{1,4}/', $dexNumber, $m)) {
        $dex = '#' . str_pad((string) (int) $m[0], 3, '0', STR_PAD_LEFT);
    }
    if ($name !== null && trim($name) !== '') {
        $name = trim($name);
        $st = $pdo->prepare(
            'SELECT id FROM pokemon_species
             WHERE (name = ? OR catalog_name = ? OR form_name = ?) AND (? IS NULL OR dex_number = ?)
             ORDER BY id LIMIT 1'
        );
        $st->execute([$name, $name, $name, $dex, $dex]);
        $id = $st->fetchColumn();
        if ($id !== false) {
            return (int) $id;
        }
    }
    if ($dex !== null) {
        $st = $pdo->prepare("SELECT id FROM pokemon_species WHERE dex_number = ? AND catalog_form_key = '' LIMIT 1");
        $st->execute([$dex]);
        $id = $st->fetchColumn();
        if ($id !== false) {
            return (int) $id;
        }
    }
    return null;
}

function pokelar_requested_dex_species(PDO $pdo, array $body, ?string $name): ?int
{
    if (!isset($body['speciesId'])) {
        return pokelar_resolve_species_id($pdo, $body['dexNumber'] ?? null, $name);
    }
    $speciesId = filter_var($body['speciesId'], FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($speciesId === false) return null;
    $query = $pdo->prepare('SELECT id FROM pokemon_species WHERE id = ?');
    $query->execute([$speciesId]);
    $id = $query->fetchColumn();
    return $id === false ? null : (int) $id;
}

function pokelar_pokedex_entry(PDO $pdo, int $trainerId, int $speciesId): array
{
    $query = $pdo->prepare(
        'SELECT ps.id, ps.dex_number, COALESCE(ps.catalog_name, ps.name) AS name, ps.gen, tp.seen, tp.caught, tp.notes
         FROM trainer_pokedex tp JOIN pokemon_species ps ON ps.id = tp.species_id
         WHERE tp.trainer_id = ? AND tp.species_id = ?'
    );
    $query->execute([$trainerId, $speciesId]);
    $row = $query->fetch();
    return [
        'speciesId' => (int) $row['id'], 'dexNumber' => $row['dex_number'], 'name' => $row['name'], 'gen' => (int) $row['gen'],
        'seen' => (bool) $row['seen'], 'caught' => (bool) $row['caught'], 'notes' => $row['notes'],
    ];
}

function pokelar_rocket_folder(PDO $pdo, bool $lock = false,?string $scope=null): ?string
{
    $sql=$scope===null?"SELECT config_json FROM module_definitions WHERE module_id='ROCKET'":
        "SELECT config_json FROM campaign_module_settings WHERE module_id='ROCKET' AND campaign_id=?";
    $q=$pdo->prepare($sql.($lock?' LOCK IN SHARE MODE':''));$q->execute($scope!==null?[$scope]:[]);$raw=$q->fetchColumn();
    $folder = pokelar_json_decode_array($raw === false ? null : $raw)['scanFolder'] ?? null;
    return is_string($folder) && preg_match('/^PC-\S/iu', $folder) ? $folder : null;
}

function pokelar_species_payload(array $r): array
{
    return [
        'id' => (int) $r['id'],
        'dexNumber' => (string) $r['dex_number'],
        'name' => (string) $r['name'],
        'formName' => $r['form_name'] ?: null,
        'categoryIt' => $r['category_it'] ?? null,
        'pokedexDescriptionIt' => $r['pokedex_description_it'] ?? null,
        'pokedexDescriptionSource' => $r['pokedex_description_source'] ?? null,
        'cryAudioUrl' => $r['cry_url'] ?? null,
        'pokeapiPokemonId' => isset($r['pokeapi_pokemon_id']) ? (int) $r['pokeapi_pokemon_id'] : null,
        'catalogName' => $r['catalog_name'] ?? null,
        'heightM' => isset($r['height_m']) ? (float) $r['height_m'] : null,
        'weightKg' => isset($r['weight_kg']) ? (float) $r['weight_kg'] : null,
        'gen' => (int) $r['gen'],
        'types' => pokelar_json_decode_array($r['types_json'], []),
        'baseHp' => $r['base_hp'] !== null ? (int) $r['base_hp'] : null,
        'baseStats' => pokelar_json_decode_array($r['base_stats_json'], []),
        'typeMatchups' => pokelar_type_matchups(implode(' / ', pokelar_json_decode_array($r['types_json'], []))),
        'attrLimits' => pokelar_json_decode_array($r['attr_limits_json'] ?? null, []),
        'socialBase' => pokelar_json_decode_array($r['social_base_json'] ?? null, []),
        'abilities' => pokelar_json_decode_array($r['abilities_json'], []),
        'learnset' => pokelar_json_decode_array($r['learnset_json'], []),
        'evolution' => pokelar_json_decode_array($r['evolution_json'] ?? null, []),
        'spriteUrl' => $r['sprite_url'] ?: null,
        'isCustom' => (bool) ($r['is_custom'] ?? 0),
        'notes' => $r['notes'] ?: null,
    ];
}

function pokelar_equipped_module_level(PDO $pdo, ?int $trainerId, string $moduleId,?string $scope=null): int
{
    if (!$trainerId || strtoupper($moduleId)==='ACCESS'||!pokelar_device_powered($pdo,$trainerId,$scope)) return 0;
    $stmt = $pdo->prepare(
        "SELECT tm.level FROM trainer_modules tm
         JOIN trainers t ON t.id = tm.trainer_id AND t.is_archived = 0
         JOIN module_definitions md ON md.module_id=tm.module_id".
        ($scope!==null?' LEFT JOIN campaign_module_settings ms ON ms.module_id=md.module_id AND ms.campaign_id=t.campaign_id':'')."
         WHERE tm.trainer_id=? AND tm.module_id=? AND tm.is_unlocked=1 AND tm.equipped_slot BETWEEN 1 AND 3 AND ".
         ($scope!==null?'COALESCE(ms.is_enabled,md.is_enabled)=1 AND t.campaign_id=?':'md.is_enabled=1')
    );
    $stmt->execute([$trainerId,$moduleId,...($scope!==null?[$scope]:[])]);
    $level = $stmt->fetchColumn();
    return $level === false ? 0 : max(1, min(3, (int) $level));
}

function pokelar_trainer_module_config(array $rows): array
{
    $installable = [];
    $levels = [];
    $slots = ['', '', ''];
    $dexLevel = 1;
    $hasBlack = false;
    $blackLvl = 1;$accessLevel=null;
    foreach ($rows as $mr) {
        $mId = strtoupper((string) $mr['module_id']);
        $lvl = (int) $mr['level'];
        if (empty($mr['is_unlocked'])) {
            continue;
        }
        if($mId==='ACCESS'){if($mr['equipped_slot']===null&&$lvl>=1&&$lvl<=3)$accessLevel=$lvl;continue;}
        if ($mId === 'ROCKET' || $mId === 'NERO') {
            $hasBlack = true;
            $blackLvl = $lvl;
            $eqRocket = $mr['equipped_slot'] !== null ? (int) $mr['equipped_slot'] : 0;
            if ($eqRocket >= 1 && $eqRocket <= 3) {
                $slots[$eqRocket - 1] = 'NERO';
            }
            continue;
        }
        $installable[] = $mId;
        $levels[$mId] = $lvl;
        if ($mId === 'DEX') {
            $dexLevel = $lvl;
        }
        $eq = $mr['equipped_slot'] !== null ? (int) $mr['equipped_slot'] : 0;
        if ($eq >= 1 && $eq <= 3) {
            $slots[$eq - 1] = $mId;
        }
    }
    return [
        'installableModuleIds' => $installable,
        'moduleLevels' => $levels,
        'dexLevel' => $dexLevel,
        'installedSlots' => $slots,
        'hasBlackModule' => $hasBlack,
        'blackModuleLevel' => $blackLvl,
        ...($accessLevel===null?[]:['accessLevel'=>$accessLevel]),
    ];
}

function pokelar_can_access_rocket(PDO $pdo,int $trainerId,bool $lock = false,bool $requireEquipped = false,?string $scope=null): bool
{
    if ($trainerId <= 0) return false;
    if ($lock && !$pdo->inTransaction()) throw new LogicException('La verifica bloccante richiede una transazione.');
    // Discovery is based on possession; terminal operation additionally requires an enabled equipped module.
    if($scope!==null){
        $q=$pdo->prepare("SELECT 1 FROM trainer_modules tm JOIN trainers t ON t.id=tm.trainer_id AND t.is_archived=0
            JOIN module_definitions md ON md.module_id='ROCKET'
            JOIN module_definitions owned ON owned.module_id=tm.module_id
            LEFT JOIN campaign_module_settings ms ON ms.module_id=md.module_id AND ms.campaign_id=t.campaign_id
            LEFT JOIN campaign_module_settings os ON os.module_id=owned.module_id AND os.campaign_id=t.campaign_id
            WHERE tm.trainer_id=? AND t.campaign_id=? AND tm.module_id IN ('ROCKET','NERO') AND tm.is_unlocked=1
            AND COALESCE(ms.is_enabled,md.is_enabled)=1".($requireEquipped?' AND tm.equipped_slot BETWEEN 1 AND 3 AND COALESCE(os.is_enabled,owned.is_enabled)=1':'').' LIMIT 1'.($lock?' LOCK IN SHARE MODE':''));
        $q->execute([$trainerId,$scope]);return (bool)$q->fetchColumn();
    }
    $ownedDefinition = $requireEquipped ? ' JOIN module_definitions owned ON owned.module_id = tm.module_id AND owned.is_enabled = 1' : '';
    $slot = $requireEquipped ? ' AND tm.equipped_slot BETWEEN 1 AND 3' : '';
    $access = $pdo->prepare("SELECT 1 FROM trainer_modules tm JOIN trainers t ON t.id = tm.trainer_id
        JOIN module_definitions md ON md.module_id = 'ROCKET' AND md.is_enabled = 1" . $ownedDefinition . "
        WHERE tm.trainer_id = ? AND t.is_archived = 0 AND tm.module_id IN ('ROCKET', 'NERO') AND tm.is_unlocked = 1" . $slot . ' LIMIT 1' . ($lock ? ' LOCK IN SHARE MODE' : ''));
    $access->execute([$trainerId]);
    return (bool)$access->fetchColumn();
}

function pokelar_can_use_rocket(PDO $pdo,int $trainerId,bool $lock = false,?string $scope=null): bool
{
    return pokelar_device_powered($pdo,$trainerId,$scope)&&pokelar_can_access_rocket($pdo,$trainerId,$lock,true,$scope);
}

function pokelar_fetch_module_definitions(PDO $pdo, bool $includeSecrets = false,?string $scope=null): array
{
    if($scope!==null){
        $q=$pdo->prepare('SELECT md.*,COALESCE(ms.is_enabled,md.is_enabled) AS is_enabled,
            COALESCE(ms.display_name,md.display_name) AS display_name,ms.description AS description,ms.config_json AS config_json
            FROM module_definitions md LEFT JOIN campaign_module_settings ms ON ms.module_id=md.module_id AND ms.campaign_id=?
            ORDER BY md.sort_order,md.module_id');$q->execute([$scope]);$rows=$q->fetchAll();
    }else $rows=$pdo->query('SELECT * FROM module_definitions ORDER BY sort_order ASC, module_id ASC')->fetchAll();
    return array_map(static fn(array $r): array => [
        'moduleId' => (string) $r['module_id'],
        'displayName' => (string) $r['display_name'],
        'description' => (string) ($r['description'] ?? ''),
        'iconName' => $r['icon_name'] ?: null,
        'category' => $r['category'] ?: null,
        'behaviorType' => $r['behavior_type'] ?: null,
        'config' => $includeSecrets ? pokelar_json_decode_array($r['config_json'] ?? null, []) :
            array_diff_key(pokelar_json_decode_array($r['config_json'] ?? null, []), ['scanFolder' => true]),
        'isEnabled' => (bool) ($r['is_enabled'] ?? 1),
        'isSecret' => (bool) ($r['is_secret'] ?? 0),
        'sortOrder' => (int) ($r['sort_order'] ?? 0),
    ], $rows);
}

function pokelar_fetch_master_bootstrap(PDO $pdo, bool $includeSecrets = false, ?int $trainerId = null, bool $includeCatalog = true,?string $scope=null): array
{
    // 1. Campaign Config
    $cfgStmt = $pdo->prepare("SELECT * FROM campaign_config WHERE id=? LIMIT 1");
    $cfgStmt->execute([$scope??'master']);
    $cfgRow = $cfgStmt->fetch() ?: null;
    $campaignConfig = $cfgRow ? [
        'campaignName' => $cfgRow['campaign_name'],
        'dataMode' => $cfgRow['data_mode'],
        'migrationCompletedAt' => $cfgRow['migration_completed_at'],
        'settings' => $includeSecrets ? pokelar_json_decode_array($cfgRow['settings_json'] ?? null, []) : [],
        'updatedByEmail' => $includeSecrets ? $cfgRow['updated_by_email'] : null,
        'updatedAt' => $cfgRow['updated_at'],
    ] : null;

    // 2. Module Definitions
    $modDefs = pokelar_fetch_module_definitions($pdo,$includeSecrets,$scope);
    $reserved = ['ROCKET'=>true,'NERO'=>true];
    foreach ($modDefs as $definition) {
        if ($definition['isSecret']) $reserved[$definition['moduleId']] = true;
    }
    if (!$includeSecrets && pokelar_can_access_rocket($pdo,$trainerId ?? 0,false,false,$scope)) {
        unset($reserved['ROCKET'],$reserved['NERO']);
    }
    if (!$includeSecrets) {
        $modDefs = array_values(array_filter($modDefs,static fn(array $definition): bool => !isset($reserved[$definition['moduleId']])));
    }

    // 3. Module Responses (0..4+, con filtro is_secret e precedenza eventuale scope allenatore)
    $respSql = $includeSecrets
        ? 'SELECT * FROM master_module_responses ORDER BY module_id ASC, trainer_scope_id ASC, successes ASC'
        : 'SELECT * FROM master_module_responses WHERE COALESCE(is_secret, 0) = 0 AND COALESCE(is_active, 1) = 1 AND (trainer_scope_id = 0 OR trainer_scope_id = ?) ORDER BY module_id ASC, trainer_scope_id ASC, successes ASC';
    if($scope!==null){
        $rStmt=$pdo->prepare('SELECT r.* FROM master_module_responses r WHERE r.campaign_id=?
            AND ((r.trainer_id IS NULL AND r.trainer_scope_id=0) OR (r.trainer_id=r.trainer_scope_id AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=r.trainer_id AND t.campaign_id=r.campaign_id AND t.is_archived=0)))'.
            ($includeSecrets?'':' AND r.is_secret=0 AND r.is_active=1 AND (r.trainer_scope_id=0 OR r.trainer_scope_id=?)').' ORDER BY r.module_id,r.trainer_scope_id,r.successes');
        $rStmt->execute([$scope,...($includeSecrets?[]:[$trainerId??0])]);$respRows=$rStmt->fetchAll();
    }elseif ($includeSecrets) {
        $respRows = $pdo->query($respSql)->fetchAll();
    } else {
        $rStmt = $pdo->prepare($respSql);
        $rStmt->execute([$trainerId ?? 0]);
        $respRows = $rStmt->fetchAll();
    }
    $moduleResponses = [];
    foreach ($respRows as $row) {
        $modId = strtoupper((string) $row['module_id']);
        if (!$includeSecrets && isset($reserved[$modId])) continue;
        $scopeId = (int) ($row['trainer_scope_id'] ?? 0);
        // Se non master e esiste già una risposta specifica per questo trainer, non sovrascrivere col default globale
        if (!$includeSecrets && $scopeId === 0 && isset($moduleResponses[$modId]['tiers'][(string) $row['successes']])) {
            continue;
        }
        if (!isset($moduleResponses[$modId])) {
            $moduleResponses[$modId] = [
                'tiers' => [],
                'lastUpdated' => (string) ($row['updated_at'] ?? ''),
            ];
        }
        $s = (int) $row['successes'];
        $moduleResponses[$modId]['tiers'][(string) $s] = [
            'id' => (int) $row['id'],
            'successes' => $s,
            'successLabel' => (string) $row['success_label'],
            'title' => (string) $row['title'],
            'description' => (string) ($row['description'] ?? ''),
            'telemetry' => $row['telemetry'] !== null && $row['telemetry'] !== '' ? (string) $row['telemetry'] : null,
            'notes' => $includeSecrets && $row['notes'] !== null && $row['notes'] !== '' ? (string) $row['notes'] : null,
            'trainerId' => $row['trainer_id'] !== null ? (int) $row['trainer_id'] : null,
            'isSecret' => (bool) ($row['is_secret'] ?? 0),
            'isActive' => (bool) ($row['is_active'] ?? 1),
        ];
        if ((string) $row['updated_at'] > $moduleResponses[$modId]['lastUpdated']) {
            $moduleResponses[$modId]['lastUpdated'] = (string) $row['updated_at'];
        }
    }

    // 4. Master DEX Target
    $dexStmt=$pdo->prepare($scope===null?"SELECT * FROM master_dex_target WHERE id='active' LIMIT 1":
        "SELECT d.* FROM master_dex_target d WHERE d.campaign_id=? AND (d.trainer_pokemon_id IS NULL OR EXISTS(
         SELECT 1 FROM trainer_pokemon p WHERE p.id=d.trainer_pokemon_id AND p.campaign_id=d.campaign_id AND
         (p.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.id=p.trainer_id AND t.campaign_id=p.campaign_id)))) LIMIT 2");
    $dexStmt->execute($scope!==null?[$scope]:[]);
    $authorizedDexLevel = $includeSecrets ? 3 : pokelar_equipped_module_level($pdo, $trainerId, 'DEX',$scope);
    $dexRows=$dexStmt->fetchAll();
    $dexRow = $authorizedDexLevel > 0 && count($dexRows)===1 ? $dexRows[0] : false;
    $dexTarget = $dexRow ? [
        'authorizedDexLevel' => $authorizedDexLevel,
        'speciesId' => isset($dexRow['species_id']) ? (int) $dexRow['species_id'] : null,
        'pokemonName' => (string) $dexRow['pokemon_name'],
        'dexNumber' => (string) $dexRow['dex_number'],
        'variant' => $dexRow['variant'] ?: null,
        'contextNotes' => $dexRow['context_notes'] ?: null,
        'rankNature' => $dexRow['rank_nature'] ?: null,
        'rank' => $dexRow['rank_label'] ?: null,
        'nature' => $dexRow['nature_label'] ?: null,
        'dexLevel' => (int) ($dexRow['dex_level'] ?? 1),
        'levelStatus' => $dexRow['level_status'] ?: null,
        'sheetStats' => pokelar_json_decode_array($dexRow['sheet_stats_json'], []),
        'sheetHp' => pokelar_json_decode_array($dexRow['sheet_hp_json'], []),
        'sheetSkills' => pokelar_json_decode_array($dexRow['sheet_skills_json'], []),
        'sheetMoves' => pokelar_json_decode_array($dexRow['sheet_moves_json'], []),
        'lastUpdated' => (string) ($dexRow['updated_at'] ?? ''),
    ] : null;

    if ($dexTarget && !empty($dexRow['trainer_pokemon_id'])) {
        $pokemonId = (int) $dexRow['trainer_pokemon_id'];
        $member = pokelar_admin_fetch_single_pokemon($pdo, $pokemonId,[],$scope);
        if($scope!==null&&!$member)return ['campaignConfig'=>$campaignConfig,'moduleDefinitions'=>$modDefs,'moduleResponses'=>$moduleResponses,'dexTarget'=>null];
        if ($member) {
            $fields = array_flip([
                'name', 'nickname', 'species', 'speciesId', 'formName', 'dexNumber', 'types', 'rank', 'nature', 'level',
                'spriteUrl', 'notes', 'evolutionLine', 'learnsetSummary', 'stats', 'attrLimits', 'socialStats',
                'skills', 'moves', 'abilities', 'hpCurrent', 'hpMax', 'hpBase', 'willCurrent', 'willMax',
                'willBase', 'statusCondition', 'size', 'gender', 'trainingPoints', 'derived',
            ]);
            $dexTarget['pokemon'] = array_intersect_key($member, $fields);
            $dexTarget['speciesId'] = $member['speciesId'] ?? $dexTarget['speciesId'];
            if ($includeSecrets) $dexTarget['pokemonId'] = $pokemonId;
            $dexTarget['pokemonName'] = $member['name'];
            $dexTarget['dexNumber'] = $member['dexNumber'] ?? '';
            $dexTarget['variant'] = $member['formName'];
            $dexTarget['rank'] = $member['rank'];
            $dexTarget['nature'] = $member['nature'];
            $dexTarget['rankNature'] = implode(' / ', array_filter([$member['rank'], $member['nature']]));
        }
    }

    if ($dexTarget && !$dexTarget['nature'] && !empty($dexTarget['rankNature'])) {
        $parts = preg_split('/\s*[\/|]\s*/u', $dexTarget['rankNature']);
        $candidate = end($parts);
        $nature = $pdo->prepare('SELECT name_en FROM pokemon_natures WHERE name_en = ? OR name_it = ? ORDER BY id LIMIT 1');
        $nature->execute([$candidate, $candidate]);
        $dexTarget['nature'] = $nature->fetchColumn() ?: null;
    }

    if ($dexTarget && !$includeSecrets) {
        if (pokelar_equipped_module_level($pdo, $trainerId, 'MED',$scope) > 0) {
            $currentHp = $dexTarget['pokemon']['hpCurrent'] ?? $dexTarget['sheetHp']['current'] ?? null;
            if (is_numeric($currentHp)) $dexTarget['currentHp'] = max(0, (int) $currentHp);
        }
        $dexTarget['dexLevel'] = $authorizedDexLevel;
        unset($dexTarget['levelStatus'], $dexTarget['rankNature']);
        if (!empty($dexTarget['sheetHp'])) {
            $dexTarget['sheetHp'] = array_intersect_key($dexTarget['sheetHp'], ['max' => true]);
        }
        // Only the authenticated trainer's unlocked DEX determines these fields.
        if ($authorizedDexLevel < 3) {
            unset($dexTarget['sheetMoves'], $dexTarget['sheetSkills']);
        }
        if ($authorizedDexLevel < 2) {
            unset($dexTarget['rank'], $dexTarget['sheetStats'], $dexTarget['sheetHp']);
        }
        if (isset($dexTarget['pokemon'])) {
            $visible = ['name', 'nickname', 'species', 'speciesId', 'formName', 'dexNumber', 'types', 'nature', 'spriteUrl'];
            if ($authorizedDexLevel >= 2) $visible = [...$visible, 'rank', 'stats', 'socialStats', 'hpMax', 'abilities', 'derived'];
            if ($authorizedDexLevel >= 3) {
                $visible = [...$visible, 'skills', 'moves'];
                $dexTarget['pokemon']['moves'] = array_values(array_filter(
                    $dexTarget['pokemon']['moves'] ?? [],
                    static fn(array $move): bool => $move['isLearned'] ?? true
                ));
            }
            $dexTarget['pokemon'] = array_intersect_key($dexTarget['pokemon'], array_flip($visible));
            if (isset($dexTarget['pokemon']['derived'])) {
                $dexTarget['pokemon']['derived'] = array_intersect_key($dexTarget['pokemon']['derived'], [
                    'defense' => true, 'specialDefense' => true,
                ]);
            }
        }
    }
    if ($dexTarget && !$dexTarget['speciesId']) {
        $dexTarget['speciesId'] = pokelar_resolve_species_id(
            $pdo, $dexTarget['dexNumber'], $dexTarget['variant'] ?? $dexTarget['pokemon']['species'] ?? $dexTarget['pokemonName']
        );
    }
    if ($dexTarget && $dexTarget['speciesId']) {
        $query = $pdo->prepare('SELECT * FROM pokemon_species WHERE id = ?');
        $query->execute([$dexTarget['speciesId']]);
        if ($speciesRow = $query->fetch()) {
            $dexTarget['speciesProfile'] = array_intersect_key(pokelar_species_payload($speciesRow), array_flip([
                'id', 'dexNumber', 'name', 'formName', 'catalogName', 'categoryIt', 'pokedexDescriptionIt',
                'pokedexDescriptionSource', 'cryAudioUrl', 'pokeapiPokemonId', 'heightM', 'weightKg', 'gen', 'types', 'baseStats', 'spriteUrl',
            ]));
        }
    }

    $bootstrap = [
        'campaignConfig' => $campaignConfig,
        'moduleDefinitions' => $modDefs,
        'moduleResponses' => $moduleResponses,
        'dexTarget' => $dexTarget,
    ];
    if (!$includeCatalog) {
        return $bootstrap;
    }

    // 5. Encyclopedias. All catalog models are shared.
    if($scope!==null){
        $q=$pdo->prepare('SELECT i.* FROM items i WHERE '.pokelar_item_scope_sql('i','?').' ORDER BY i.name,i.id');
        $q->execute([$scope]);$itemRows=$q->fetchAll();
        // Only local model icons with the canonical media ACL; official
        // image classification is a separate platform catalog gate.
        $icons=[];
        foreach($itemRows as &$row){
            $url=$row['image_url'];
            if(!is_string($url)){$row['image_url']=null;continue;}
            if(!array_key_exists($url,$icons))$icons[$url]=pokelar_cam_local_item_media_url($pdo,$scope,$url);
            $row['image_url']=$icons[$url];
        }
        unset($row);
    }else $itemRows=$pdo->query('SELECT * FROM items ORDER BY name ASC, id ASC')->fetchAll();
    $items = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'name' => (string) $r['name'],
        'category' => (string) $r['category'],
        'isPokeball' => pokelar_is_pokeball($r),
        'description' => (string) ($r['description'] ?? ''),
        'effect' => (string) ($r['effect'] ?? ''),
        'cost' => $r['cost'] ?: null,
        'imageUrl' => $r['image_url'] ?: null,
        'isHealingItem' => (bool) ($r['is_healing_item'] ?? 0),
        'defaultMaxUses' => $r['default_max_uses'] !== null ? (int) $r['default_max_uses'] : null,
        'isConsumable' => (bool) ($r['is_consumable'] ?? 1),
        'isStackable' => (bool) ($r['is_stackable'] ?? 1),
        'healingUnits' => $r['healing_units'] !== null ? (int) $r['healing_units'] : null,
        'medicine' => (!empty($r['use_profile_json']) && array_filter(json_decode($r['use_profile_json'],true)['effects'] ?? [],static fn($e)=>!empty($e['requiresRest']))) ? null : pokelar_item_medicine($r['name']),
        'useProfile' => isset($r['use_profile_json']) ? json_decode($r['use_profile_json'], true) : null,
        'effectDefinitions'=>isset($r['effect_definitions_json']) ? json_decode($r['effect_definitions_json'],true) : null,
        'specialProperties' => $r['special_properties'] ?: null,
        'isCustom' => (bool) ($r['is_custom'] ?? 0),
        'isFromCatalog' => true,
    ], $itemRows);

    $warehouseSql = $includeSecrets
        ? 'SELECT * FROM warehouse_items ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM warehouse_items WHERE COALESCE(is_available, 1) = 1 ORDER BY sort_order ASC, id ASC';
    // Stock is administrative metadata in the campaign application. Player
    // distribution is intentionally closed until the colocated service ACL.
    $scopedStock=static function(string $table)use($pdo,$scope,$includeSecrets):array{
        if(!$includeSecrets)return [];
        if(!in_array($table,['warehouse_items','mensa_items'],true))throw new LogicException('Invalid stock table');
        $q=$pdo->prepare('SELECT s.* FROM '.$table.' s WHERE s.campaign_id=? AND (s.item_id IS NULL OR EXISTS(
            SELECT 1 FROM items i WHERE i.id=s.item_id AND '.pokelar_item_scope_sql('i','?').')) ORDER BY s.sort_order,s.id');
        $q->execute([$scope,$scope]);$rows=$q->fetchAll();
        foreach($rows as &$row)$row['image_url']=null;
        unset($row);
        return $rows;
    };
    $warehouse = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'itemId' => $r['item_id'] !== null ? (int) $r['item_id'] : null,
        'name' => (string) $r['item_name'],
        'category' => (string) ($r['category'] ?? 'Attrezzatura di reparto'),
        'reparto' => (string) ($r['category'] ?? 'Attrezzatura di reparto'),
        'scortaIniziale' => $scope!==null&&$r['stock_qty']===null?null:(int) $r['stock_qty'],
        'impiego' => (string) ($r['impiego'] ?? ''),
        'description' => (string) ($r['description'] ?? ''),
        'effect' => (string) ($r['effect'] ?? ''),
        'imageUrl' => $r['image_url'] ?: null,
        'cost' => $r['price'] ?: ($scope!==null&&$r['stock_qty']===null?null:('Scorta: ' . (int) $r['stock_qty'])),
        'isAvailable' => (bool) ($r['is_available'] ?? 1),
        'maxLimitPerTrainer' => $r['max_limit_per_trainer'] !== null ? (int) $r['max_limit_per_trainer'] : null,
        'notes' => $r['notes'] ?: null,
        'isFromCatalog' => true,
    ], $scope===null?$pdo->query($warehouseSql)->fetchAll():$scopedStock('warehouse_items'));

    $mensaSql = $includeSecrets
        ? 'SELECT * FROM mensa_items ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM mensa_items WHERE available = 1 ORDER BY sort_order ASC, id ASC';
    $mensa = array_map(static fn(array $r): array => [
        'itemId' => isset($r['item_id']) ? (int) $r['item_id'] : null,
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'name' => (string) $r['item_name'],
        'category' => (string) ($r['category'] ?? 'Mensa'),
        'cost' => $r['price'] ?: null,
        'scorta' => $r['stock_qty'] !== null ? (int) $r['stock_qty'] : null,
        'description' => (string) ($r['description'] ?? ''),
        'effect' => (string) ($r['effect'] ?? ''),
        'imageUrl' => $r['image_url'] ?: null,
        'available' => (bool) $r['available'],
        'dailyLimit' => $r['daily_limit'] !== null ? (int) $r['daily_limit'] : null,
        'notes' => $r['notes'] ?: null,
        'isFromCatalog' => true,
    ], $scope===null?$pdo->query($mensaSql)->fetchAll():$scopedStock('mensa_items'));

    $moves = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'name' => (string) $r['name_it'],
        'nameEn' => $r['name_en'] ?: null,
        'type' => (string) $r['move_type'],
        'category' => (string) $r['category'],
        'power' => $r['power'] ?? '--',
        'accuracy' => $r['accuracy'] ?? '--',
        'pp' => (int) $r['pp'],
        'priority' => (int) $r['priority'],
        'accuracyStat' => $r['accuracy_stat'] ?: null,
        'accuracySkill' => $r['accuracy_skill'] ?: null,
        'accuracyFormula' => $r['accuracy_formula'] ?: null,
        'accuracyPenalty' => $r['accuracy_penalty'] ?? null,
        'reaction' => $r['reaction'] ?? null,
        'moveGroup' => $r['move_group'] ?? null,
        'sourcePage' => $r['source_page'] ?? null,
        'damageStat' => $r['damage_stat'] ?: null,
        'damageFormula' => $r['damage_formula'] ?: null,
        'target' => $r['target'] ?: null,
        'effectsJson' => pokelar_battle_move_profile($r['effects_json'] ?? null),
        'mechanicsJson' => pokelar_battle_move_mechanics($r['mechanics_json'] ?? null),
        'fixedDamage' => pokelar_battle_fixed_damage($r),
        'effect' => (string) ($r['effect_description'] ?? ''),
        'description' => $r['short_description'] ?: null,
        'properties' => $r['properties_text'] ?: null,
        'comments' => $r['comments'] ?: null,
    ], $pdo->query('SELECT * FROM moves ORDER BY name_it ASC, id ASC')->fetchAll());

    $movePropertyNotes = array_map(static fn(array $r): array => [
        'id' => (int) $r['id'],
        'key' => (string) $r['property_key'],
        'label' => (string) $r['label'],
        'comment' => (string) ($r['description'] ?? ''),
        'notes' => $r['notes'],
    ], $pdo->query('SELECT id, property_key, label, description, notes FROM move_property_notes ORDER BY id ASC')->fetchAll());

    $abilities = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'name' => (string) $r['name_it'],
        'nameEn' => $r['name_en'] ?: null,
        'type' => (string) $r['ability_type'],
        'trigger' => (string) ($r['trigger_text'] ?? ''),
        'description' => (string) ($r['description'] ?? ''),
        'mechanicalEffects' => $r['mechanical_effects'] ?: null,
        'sourcePage' => $r['source_page'] ?? null,
        'isCustom' => (bool) ($r['is_custom'] ?? 0),
    ], $pdo->query('SELECT * FROM abilities ORDER BY name_it ASC, id ASC')->fetchAll());

    $species = array_map('pokelar_species_payload', $pdo->query('SELECT * FROM pokemon_species ORDER BY id ASC')->fetchAll());

    return $bootstrap + [
        'encyclopedias' => [
            'species' => $species,
            'natures' => array_map(static fn(array $r): array => [
                'id' => (int) $r['id'], 'name' => $r['name_it'], 'nameEn' => $r['name_en'],
                'temperament' => $r['temperament'], 'description' => $r['description'],
            ], $pdo->query('SELECT * FROM pokemon_natures ORDER BY name_it, id')->fetchAll()),
            'items' => $items,
            'warehouse' => $warehouse,
            'mensa' => $mensa,
            'moves' => $moves,
            'movePropertyNotes' => $movePropertyNotes,
            'abilities' => $abilities,
            'lastUpdated' => $campaignConfig['updatedAt'] ?? date('H:i:s'),
        ],
    ];
}

function pokelar_upsert_encyclopedias(PDO $pdo, array $enc): array
{
    $counts = [
        'items' => 0,
        'warehouse' => 0,
        'mensa' => 0,
        'moves' => 0,
        'movePropertyNotes' => 0,
        'abilities' => 0,
    ];

    if (!empty($enc['items']) && is_array($enc['items'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO items (slug, name, category, description, effect, cost, image_url, is_healing_item, default_max_uses)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               name = VALUES(name),
               category = VALUES(category),
               description = VALUES(description),
               effect = VALUES(effect),
               cost = VALUES(cost),
               image_url = VALUES(image_url),
               is_healing_item = VALUES(is_healing_item),
               default_max_uses = VALUES(default_max_uses)'
        );
        foreach ($enc['items'] as $idx => $it) {
            $name = trim((string) ($it['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $slug = pokelar_slug($name, 'item', (int) $idx);
            $cat = (string) ($it['category'] ?? 'Strumento Base');
            $isHealing = preg_match('/pozion|antidot|antiscott|antigel|antisopor|antipar|ricarica|revital|cura/i', $name . ' ' . $cat) ? 1 : 0;
            $maxUses = preg_match('/iper\s*pozione/i', $name) ? 14 : (preg_match('/super\s*pozione/i', $name) ? 4 : (preg_match('/pozione/i', $name) ? 2 : null));
            $stmt->execute([
                $slug,
                $name,
                $cat,
                (string) ($it['description'] ?? ''),
                (string) ($it['effect'] ?? ''),
                isset($it['cost']) && $it['cost'] !== '' ? (string) $it['cost'] : null,
                isset($it['imageUrl']) && $it['imageUrl'] !== '' ? (string) $it['imageUrl'] : null,
                $isHealing,
                $maxUses,
            ]);
            $counts['items']++;
        }
    }

    if (!empty($enc['warehouse']) && is_array($enc['warehouse'])) {
        $findItem = $pdo->prepare('SELECT id FROM items WHERE slug = ? OR LOWER(name) = LOWER(?) LIMIT 1');
        $stmt = $pdo->prepare(
            'INSERT INTO warehouse_items (item_id, slug, item_name, category, impiego, stock_qty, price, description, effect, image_url, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               item_id = COALESCE(VALUES(item_id), item_id),
               item_name = VALUES(item_name),
               category = VALUES(category),
               impiego = VALUES(impiego),
               stock_qty = VALUES(stock_qty),
               price = VALUES(price),
               description = VALUES(description),
               effect = VALUES(effect),
               image_url = VALUES(image_url),
               sort_order = VALUES(sort_order)'
        );
        foreach ($enc['warehouse'] as $idx => $w) {
            $name = trim((string) ($w['name'] ?? $w['itemName'] ?? ''));
            if ($name === '') {
                continue;
            }
            $slug = pokelar_slug($name, 'wh', (int) $idx);
            $findItem->execute([$slug, $name]);
            $itemId = $findItem->fetchColumn();
            $stmt->execute([
                $itemId !== false ? (int) $itemId : null,
                $slug,
                $name,
                (string) ($w['reparto'] ?? $w['category'] ?? 'Attrezzatura di reparto'),
                (string) ($w['impiego'] ?? ''),
                max(0, (int) ($w['scortaIniziale'] ?? $w['stockQty'] ?? 0)),
                isset($w['cost']) && $w['cost'] !== '' ? (string) $w['cost'] : null,
                (string) ($w['description'] ?? ''),
                (string) ($w['effect'] ?? ''),
                isset($w['imageUrl']) && $w['imageUrl'] !== '' ? (string) $w['imageUrl'] : null,
                (int) $idx + 1,
            ]);
            $counts['warehouse']++;
        }
    }

    if (!empty($enc['mensa']) && is_array($enc['mensa'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO mensa_items (slug, item_name, category, price, stock_qty, effect, description, image_url, available, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
             ON DUPLICATE KEY UPDATE
               item_name = VALUES(item_name),
               category = VALUES(category),
               price = VALUES(price),
               stock_qty = VALUES(stock_qty),
               effect = VALUES(effect),
               description = VALUES(description),
               image_url = VALUES(image_url),
               available = 1,
               sort_order = VALUES(sort_order)'
        );
        foreach ($enc['mensa'] as $idx => $m) {
            $name = trim((string) ($m['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $slug = pokelar_slug($name, 'mensa', (int) $idx);
            $stmt->execute([
                $slug,
                $name,
                (string) ($m['category'] ?? 'Mensa'),
                isset($m['cost']) && $m['cost'] !== '' ? (string) $m['cost'] : null,
                isset($m['scorta']) && $m['scorta'] !== null && $m['scorta'] !== '' ? (int) $m['scorta'] : null,
                (string) ($m['effect'] ?? ''),
                (string) ($m['description'] ?? ''),
                isset($m['imageUrl']) && $m['imageUrl'] !== '' ? (string) $m['imageUrl'] : null,
                (int) $idx + 1,
            ]);
            $counts['mensa']++;
        }
    }

    if (!empty($enc['movePropertyNotes']) && is_array($enc['movePropertyNotes'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO move_property_notes (property_key, label, description)
             VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE label = VALUES(label), description = VALUES(description)'
        );
        foreach ($enc['movePropertyNotes'] as $idx => $n) {
            $label = trim((string) ($n['label'] ?? ''));
            if ($label === '') {
                continue;
            }
            $stmt->execute([pokelar_slug($label, 'prop', (int) $idx), $label, (string) ($n['comment'] ?? '')]);
            $counts['movePropertyNotes']++;
        }
    }

    if (!empty($enc['moves']) && is_array($enc['moves'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO moves (slug, name_it, name_en, move_type, category, power, accuracy, pp, priority, accuracy_stat, accuracy_skill, accuracy_formula, damage_stat, damage_formula, target, effect_description, short_description, properties_text, comments)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               name_it = VALUES(name_it),
               name_en = VALUES(name_en),
               move_type = VALUES(move_type),
               category = VALUES(category),
               power = VALUES(power),
               accuracy = VALUES(accuracy),
               pp = VALUES(pp),
               priority = VALUES(priority),
               accuracy_stat = VALUES(accuracy_stat),
               accuracy_skill = VALUES(accuracy_skill),
               accuracy_formula = VALUES(accuracy_formula),
               damage_stat = VALUES(damage_stat),
               damage_formula = VALUES(damage_formula),
               target = VALUES(target),
               effect_description = VALUES(effect_description),
               short_description = VALUES(short_description),
               properties_text = VALUES(properties_text),
               comments = VALUES(comments)'
        );
        foreach ($enc['moves'] as $idx => $mv) {
            $name = trim((string) ($mv['name'] ?? ''));
            if ($name === '' || $name === '__PROPERTY_GLOSSARY__') {
                continue;
            }
            $slug = pokelar_slug((string) ($mv['id'] ?? $name), 'move', (int) $idx);
            $stmt->execute([
                $slug,
                $name,
                isset($mv['nameEn']) && $mv['nameEn'] !== '' ? (string) $mv['nameEn'] : null,
                (string) ($mv['type'] ?? 'Normale'),
                (string) ($mv['category'] ?? 'Fisico'),
                (string) ($mv['power'] ?? '--'),
                (string) ($mv['accuracy'] ?? '--'),
                (int) ($mv['pp'] ?? 15),
                (int) ($mv['priority'] ?? 0),
                isset($mv['accuracyStat']) ? (string) $mv['accuracyStat'] : null,
                isset($mv['accuracySkill']) ? (string) $mv['accuracySkill'] : null,
                isset($mv['accuracyFormula']) ? (string) $mv['accuracyFormula'] : null,
                isset($mv['damageStat']) ? (string) $mv['damageStat'] : null,
                isset($mv['damageFormula']) ? (string) $mv['damageFormula'] : null,
                isset($mv['target']) ? (string) $mv['target'] : null,
                (string) ($mv['effect'] ?? ''),
                isset($mv['description']) ? (string) $mv['description'] : null,
                isset($mv['properties']) ? (string) $mv['properties'] : null,
                isset($mv['comments']) ? (string) $mv['comments'] : null,
            ]);
            $counts['moves']++;
        }
    }

    if (!empty($enc['abilities']) && is_array($enc['abilities'])) {
        $stmt = $pdo->prepare(
            'INSERT INTO abilities (slug, name_it, name_en, ability_type, trigger_text, description)
             VALUES (?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               name_it = VALUES(name_it),
               name_en = VALUES(name_en),
               ability_type = VALUES(ability_type),
               trigger_text = VALUES(trigger_text),
               description = VALUES(description)'
        );
        foreach ($enc['abilities'] as $idx => $ab) {
            $name = trim((string) ($ab['name'] ?? ''));
            if ($name === '') {
                continue;
            }
            $slug = pokelar_slug((string) ($ab['id'] ?? $name), 'ab', (int) $idx);
            $stmt->execute([
                $slug,
                $name,
                isset($ab['nameEn']) && $ab['nameEn'] !== '' ? (string) $ab['nameEn'] : null,
                (string) ($ab['type'] ?? 'Passiva'),
                (string) ($ab['trigger'] ?? ''),
                (string) ($ab['description'] ?? ''),
            ]);
            $counts['abilities']++;
        }
    }

    return $counts;
}

function pokelar_upsert_module_responses(PDO $pdo, array $modulesMap, ?string $email): int
{
    $defCheck = $pdo->prepare('INSERT IGNORE INTO module_definitions (module_id, display_name) VALUES (?, ?)');
    $stmt = $pdo->prepare(
        'INSERT INTO master_module_responses (module_id, successes, success_label, title, description, telemetry, notes, updated_by_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           success_label = VALUES(success_label),
           title = VALUES(title),
           description = VALUES(description),
           telemetry = VALUES(telemetry),
           notes = VALUES(notes),
           updated_by_email = VALUES(updated_by_email)'
    );
    $saved = 0;
    foreach ($modulesMap as $modIdRaw => $tiers) {
        $modId = strtoupper(trim((string) $modIdRaw));
        if ($modId === '' || $modId === 'DEX' || !is_array($tiers)) {
            continue;
        }
        $defCheck->execute([$modId, 'Modulo ' . $modId]);
        foreach ($tiers as $sKey => $tier) {
            if (!is_array($tier)) {
                continue;
            }
            $s = (int) ($tier['successes'] ?? $sKey);
            if ($s < 0 || $s > 10) {
                continue;
            }
            $stmt->execute([
                $modId,
                $s,
                (string) ($tier['successLabel'] ?? ($s === 4 ? '4+ Successi' : $s . ' Successi')),
                (string) ($tier['title'] ?? ''),
                (string) ($tier['description'] ?? ''),
                isset($tier['telemetry']) ? (string) $tier['telemetry'] : null,
                isset($tier['notes']) ? (string) $tier['notes'] : null,
                $email,
            ]);
            $saved++;
        }
    }
    return $saved;
}

function pokelar_upsert_dex_target(PDO $pdo, array $dex, ?string $email,?string $scope=null): void
{
    $speciesId = pokelar_resolve_species_id(
        $pdo,
        isset($dex['dexNumber']) ? (string) $dex['dexNumber'] : null,
        isset($dex['pokemonName']) ? (string) $dex['pokemonName'] : null
    );
    $pokemonId = (int) ($dex['pokemonId'] ?? 0) ?: null;
    if ($pokemonId !== null) {
        $member = pokelar_admin_fetch_single_pokemon($pdo, $pokemonId,[],$scope);
        if (!$member) {
            if($scope!==null)throw new DomainException('Pokémon individuale non disponibile.',404);
            pokelar_json(400, ['ok' => false, 'error' => 'Pokémon individuale non trovato.']);
        }
        $speciesId = $member['speciesId'];
        $dex = array_intersect_key($dex, array_flip(['contextNotes', 'dexLevel', 'levelStatus'])) + [
            'pokemonName' => $member['name'], 'dexNumber' => $member['dexNumber'] ?? '',
            'variant' => $member['formName'], 'rank' => $member['rank'], 'nature' => $member['nature'],
        ];
    }
    $id='active';$local=$scope!==null;
    if($local){
        if(!$pdo->inTransaction())throw new LogicException('Scoped DEX requires transaction');
        $q=$pdo->prepare('SELECT id FROM master_dex_target WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);$ids=$q->fetchAll(PDO::FETCH_COLUMN);
        if(count($ids)>1)throw new DomainException('Bersagli duplicati da verificare.',409);
        // Existing legacy singleton retains its ID. New rows use the campaign
        // ID as a distinct key, compatible with both additive and final schema.
        $id=$ids[0]??$scope;
        $q=$pdo->prepare('SELECT campaign_id FROM master_dex_target WHERE id=? FOR UPDATE');$q->execute([$id]);
        foreach($q->fetchAll(PDO::FETCH_COLUMN) as $owner)if($owner!==$scope)throw new DomainException('Chiave DEX non disponibile.',409);
    }
    $stmt = $pdo->prepare(
        "INSERT INTO master_dex_target (id, species_id, trainer_pokemon_id, pokemon_name, dex_number, variant, context_notes, rank_nature, rank_label, nature_label, dex_level, level_status, sheet_stats_json, sheet_hp_json, sheet_skills_json, sheet_moves_json, updated_by_email".($local?',campaign_id':'').")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?".($local?',?':'').")
         ON DUPLICATE KEY UPDATE
           species_id = VALUES(species_id),
           trainer_pokemon_id = VALUES(trainer_pokemon_id),
           pokemon_name = VALUES(pokemon_name),
           dex_number = VALUES(dex_number),
           variant = VALUES(variant),
           context_notes = VALUES(context_notes),
           rank_nature = VALUES(rank_nature),
           rank_label = VALUES(rank_label),
           nature_label = VALUES(nature_label),
           dex_level = VALUES(dex_level),
           level_status = VALUES(level_status),
           sheet_stats_json = VALUES(sheet_stats_json),
           sheet_hp_json = VALUES(sheet_hp_json),
           sheet_skills_json = VALUES(sheet_skills_json),
           sheet_moves_json = VALUES(sheet_moves_json),
           updated_by_email = VALUES(updated_by_email)"
    );
    $stmt->execute([
        $id,$speciesId, $pokemonId,
        (string) ($dex['pokemonName'] ?? 'Scyther'),
        (string) ($dex['dexNumber'] ?? '#123'),
        isset($dex['variant']) ? (string) $dex['variant'] : null,
        isset($dex['contextNotes']) ? (string) $dex['contextNotes'] : null,
        isset($dex['rankNature']) ? (string) $dex['rankNature'] : null,
        isset($dex['rank']) ? (string) $dex['rank'] : null,
        isset($dex['nature']) ? (string) $dex['nature'] : null,
        max(1, min(3, (int) ($dex['dexLevel'] ?? 1))),
        isset($dex['levelStatus']) ? (string) $dex['levelStatus'] : null,
        pokelar_json_encode_nullable($dex['sheetStats'] ?? null),
        pokelar_json_encode_nullable($dex['sheetHp'] ?? null),
        pokelar_json_encode_nullable($dex['sheetSkills'] ?? null),
        pokelar_json_encode_nullable($dex['sheetMoves'] ?? null),
        $email,...($local?[$scope]:[]),
    ]);
}

function pokelar_lock_trainer_inventory(PDO $pdo, int $trainerId,?string $scope=null): void
{
    $lock = $pdo->prepare('SELECT id FROM trainers WHERE id = ?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $lock->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    if (!$lock->fetchColumn()) {
        throw new RuntimeException('Allenatore non disponibile.');
    }
}

function pokelar_inventory_assignments(PDO $pdo, int $trainerId,?string $scope=null): array
{
    $query = $pdo->prepare('SELECT p.id,p.name,p.held_inventory_id FROM trainer_pokemon p
        JOIN trainer_inventory i ON i.id=p.held_inventory_id AND i.trainer_id=p.trainer_id
        WHERE p.trainer_id=?'.($scope!==null?' AND p.campaign_id=?':'').' ORDER BY p.is_reserve,p.slot_number,p.id');
    $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    $assigned = [];
    foreach ($query as $row) {
        $assigned[(int)$row['held_inventory_id']][] = ['pokemonId'=>(int)$row['id'],'name'=>$row['name']];
    }
    return $assigned;
}

function pokelar_inventory_reserved(PDO $pdo, int $inventoryId, int $exceptPokemon = 0,?string $scope=null): int
{
    $query = $pdo->prepare('SELECT COUNT(*) FROM trainer_pokemon p JOIN trainer_inventory i
        ON i.id=p.held_inventory_id AND i.trainer_id=p.trainer_id WHERE i.id=? AND p.id<>?' .
        ($scope!==null?' AND p.campaign_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=i.trainer_id AND t.campaign_id=p.campaign_id)':''));
    $query->execute([$inventoryId,$exceptPokemon,...($scope!==null?[$scope]:[])]);
    $reserved=(int)$query->fetchColumn();
    if($scope!==null&&pokelar_table_exists($pdo,'entity_operations')){
        $q=$pdo->prepare("SELECT COALESCE(SUM(o.reserved_quantity),0) FROM entity_operations o JOIN trainer_inventory i ON i.id=o.inventory_id AND i.trainer_id=o.trainer_id WHERE o.campaign_id=? AND o.inventory_id=? AND o.status='pending'");$q->execute([$scope,$inventoryId]);$reserved+=(int)$q->fetchColumn();
    }
    return $reserved;
}

function pokelar_inventory_require_free(PDO $pdo, array $item, int $quantity = 1,?string $scope=null): void
{
    if ((int)$item['quantity'] - pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope) < $quantity) {
        throw new DomainException('Quantità libera insufficiente: gli esemplari assegnati ai Pokémon restano equipaggiati.',409);
    }
}

function pokelar_held_catalog_kind(array $item, array $megaDevices): ?string
{
    if (pokelar_mega_device_name((string)$item['name']) ||
        pokelar_mega_device_name((string)$item['slug']) || in_array((int)$item['id'],$megaDevices,true)) return 'trainerMega';
    if (pokelar_mega_item_category((string)$item['category'])) return 'megaStone';
    if (pokelar_is_pokeball($item)) return null;
    if (pokelar_item_held_profile($item['effect_definitions_json'] ?? null) ||
        pokelar_battle_berry_rule((string)$item['name']) ||
        in_array(pokelar_slug((string)$item['category']),['held','held-items','in-battle-held','strumenti-tenuti',
            'strumenti-da-tenere','type-boosting','berries','bacche','choice','plates','incense'],true)) return 'held';
    // These base catalog entries are held gear filed under Miscellaneous, including effects handled at the table.
    if (in_array(pokelar_slug((string)$item['slug']),[
        'everstone','pietrastante','palloncino','monetamuleto','polverelucente','bendascelta','stolascelta','lentiscelta',
        'amuleto-chiaro','destincomune','pulsantefuga','evolcondensa','cintura-esperta','fiammasfera','focalnastro',
        'scarponi-robusti','ferropalla','roccia-di-re','porro','avanzi','assorbisfera','elettropalla','dado-truccato',
        'fortupugno','metronomo','vigorerba','pesi-allenamento','smorzacolpi','rapidartigli','affilartigli','affilodente',
        'cartellino-rosso','facilsaglio','bitorzolelmo','visieraprotettiva','viscospina','ossospesso','golaspray',
        'tossicsfera','ombrello','vulneropolizza','erbachiara','grandelente','zoomlente',
    ],true)) return 'held';
    return null;
}

function pokelar_held_inventory_catalog(PDO $pdo, int $trainerId, int $inventoryId,?string $scope=null): ?array
{
    $held = pokelar_col_exists($pdo,'items','effect_definitions_json') ? 'i.effect_definitions_json' : 'NULL';
    $query = $pdo->prepare("SELECT i.id,i.name,i.slug,i.category, $held AS effect_definitions_json,ti.quantity
        FROM trainer_inventory ti".pokelar_item_catalog_join($scope!==null).' WHERE ti.trainer_id=? AND ti.id=?'.
        ($scope!==null?' AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=ti.trainer_id AND t.campaign_id=?)':'').' FOR UPDATE');
    $query->execute([$trainerId,$inventoryId,...($scope!==null?[$scope]:[])]);
    $row = $query->fetch();
    return !empty($row['id']) ? $row : null;
}

function pokelar_held_change_block(PDO $pdo,array $pokemon): ?string
{
    if (!pokelar_table_exists($pdo,'battle_encounters')) return null;
    $states = $pdo->prepare("SELECT b.state_json FROM battle_encounters b
        LEFT JOIN battle_memberships m ON b.id=m.battle_id AND m.trainer_id=?
        WHERE b.status IN ('active','paused') AND (? IS NULL OR m.trainer_id IS NOT NULL)".
        (isset($pokemon['campaign_id'])?' AND b.campaign_id=?':''));
    $states->execute([$pokemon['trainer_id'],$pokemon['trainer_id'],...(isset($pokemon['campaign_id'])?[$pokemon['campaign_id']]:[])]);
    foreach ($states as $state) {
        foreach (pokelar_json_decode_array($state['state_json'])['participants'] ?? [] as $member) {
            if ((int)($member['pokemonId'] ?? 0)===(int)$pokemon['id']) return 'Rimuovi il Pokémon dall’incontro o attendi la fine della lotta.';
        }
    }
    return null;
}

// Serialize equipment changes with the owner's stock mutations.
function pokelar_set_held_inventory(PDO $pdo, int $trainerId, int $pokemonId, ?int $inventoryId,?string $scope=null): void
{
    pokelar_lock_trainer_inventory($pdo,$trainerId,$scope);
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    $query = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=? AND trainer_id=?'.$where.' FOR UPDATE');
    $query->execute([$pokemonId,$trainerId,...$args]);
    $pokemon = $query->fetch();
    if (!$pokemon) throw new DomainException('Pokémon non disponibile per questo Allenatore.',404);
    $catalog = null;
    if ($inventoryId !== null) {
        $catalog = pokelar_held_inventory_catalog($pdo,$trainerId,$inventoryId,$scope);
        if (!$catalog || !in_array(pokelar_held_catalog_kind($catalog,pokelar_mega_device_ids($pdo,$scope)),['held','megaStone'],true)) {
            throw new DomainException('Scegli uno strumento tenuto compatibile dalla Borsa.',400);
        }
        if ((int)$catalog['quantity'] <= pokelar_inventory_reserved($pdo,$inventoryId,$pokemonId,$scope)) {
            throw new DomainException('Non ci sono esemplari liberi di questo strumento.',409);
        }
    }
    if ($inventoryId === ($pokemon['held_inventory_id'] === null ? null : (int)$pokemon['held_inventory_id']) &&
        ($catalog['id'] ?? null) == $pokemon['held_item_id'] && ($catalog['name'] ?? null) === $pokemon['held_item_name']) return;
    if ($reason = pokelar_held_change_block($pdo,$pokemon)) throw new DomainException($reason,409);
    if ($inventoryId !== null) {
        $pdo->prepare('UPDATE trainer_inventory SET item_id=? WHERE id=? AND trainer_id=? AND item_id IS NULL')->execute([$catalog['id'],$inventoryId,$trainerId]);
    }
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=?,held_inventory_id=? WHERE id=? AND trainer_id=?'.$where)
        ->execute([$catalog['id'] ?? null,$catalog['name'] ?? null,$inventoryId,$pokemonId,$trainerId,...$args]);
}

function pokelar_held_equipment(PDO $pdo, array $pokemon,?string $scope=null): ?array
{
    if (empty($pokemon['heldItemId']) && empty($pokemon['heldItemName'])) return null;
    $held = pokelar_col_exists($pdo,'items','effect_definitions_json') ? 'effect_definitions_json' : 'NULL';
    $use = pokelar_col_exists($pdo,'items','use_profile_json') ? 'use_profile_json' : 'NULL';
    $query = $pdo->prepare("SELECT id,name,slug,category,description,effect,image_url,is_consumable,
        $held AS effect_definitions_json,$use AS use_profile_json FROM items i
        WHERE (id=? OR (? IS NULL AND name=?))".($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):'').' ORDER BY id LIMIT 2');
    $id = $pokemon['heldItemId'] ?? null;
    $query->execute([$id,$id,$pokemon['heldItemName'] ?? '',...($scope!==null?[$scope]:[])]);
    $rows = $query->fetchAll();
    $item = count($rows)===1 ? $rows[0] : null;
    if($scope!==null&&$id!==null&&!$item)return null;
    $inventoryId = $pokemon['heldInventoryId'] ?? null;
    $linked = false;
    if ($inventoryId !== null) {
        $link = $pdo->prepare('SELECT quantity FROM trainer_inventory ti'.pokelar_item_catalog_join($scope!==null).'
            WHERE ti.id=? AND ti.trainer_id=? AND i.id=?');
        $link->execute([$inventoryId,$pokemon['inventoryOwner'] ?? $pokemon['trainerId'] ?? null,$item['id'] ?? null]);
        $linked = (int)$link->fetchColumn() >= max(1,pokelar_inventory_reserved($pdo,(int)$inventoryId,0,$scope));
    }
    return ['name'=>$item['name'] ?? $pokemon['heldItemName'] ?? 'Strumento tenuto','imageUrl'=>$scope!==null?null:($item['image_url'] ?? null),
        'description'=>$item['description'] ?? null,'effectText'=>$item['effect'] ?? null,
        'kind'=>$item ? pokelar_held_catalog_kind($item,pokelar_mega_device_ids($pdo,$scope)) : null,
        'status'=>$inventoryId === null ? 'direct' : ($linked ? 'linked' : 'unverified'),
        'heldEffects'=>pokelar_item_held_profile($item['effect_definitions_json'] ?? null)['effects'] ?? [],
        'useProfile'=>$item ? pokelar_item_use_profile($item) : null,
        'consumable'=>isset($item['is_consumable']) ? (bool)$item['is_consumable'] : null,
        'berryRule'=>pokelar_battle_berry_rule($item['name'] ?? $pokemon['heldItemName'] ?? null),
    ];
}

function pokelar_append_inventory(PDO $pdo, int $trainerId, array $item, int $quantity, string $section, ?array $units = null,?string $scope=null): void
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped inventory append requires context lock');
        pokelar_lock_trainer_inventory($pdo,$trainerId,$scope);
        if(isset($item['item_id'])&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$item['item_id']))throw new DomainException('Strumento non disponibile.',404);
    }
    // trainer_inventory inherits scope through the locked trainer FK.
    $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
    $slot->execute([$trainerId, $section]);
    $pdo->prepare(
        'INSERT INTO trainer_inventory (trainer_id, item_id, section, slot_index, item_name, category, description, quantity, image_url, max_uses, used_count, units_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $trainerId, $item['item_id'] ?? null, $section, (int) $slot->fetchColumn(), $item['item_name'],
        $item['category'] ?? null, $item['description'] ?? null, $quantity, $item['image_url'] ?? null,
        $item['max_uses'] ?? null, $units ? array_sum(array_column($units,'usedCount')) : (int) ($item['used_count'] ?? 0), pokelar_json_encode_nullable($units),
    ]);
}

// This is an optimistic-concurrency token, not an authorization credential.
// Derive it from exactly the projection delivered with the bundle, with stable order.
function pokelar_inventory_snapshot_token(int $trainerId, array $inventory): string
{
    return hash('sha256', json_encode([$trainerId, $inventory], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_PRESERVE_ZERO_FRACTION));
}

function pokelar_require_inventory_snapshot(int $trainerId, array $inventory, mixed $expected): void
{
    if (!is_string($expected) || !preg_match('/^[a-f0-9]{64}$/D', $expected) ||
        !hash_equals(pokelar_inventory_snapshot_token($trainerId, $inventory), $expected)) {
        throw new DomainException('La Borsa è cambiata. Aggiornala prima di ripetere la modifica.', 409);
    }
}

function pokelar_sync_trainer_inventory(PDO $pdo, int $trainerId, array $borsaItems,?string $scope=null): void
{
    pokelar_lock_trainer_inventory($pdo, $trainerId,$scope);
    $existing = $pdo->prepare('SELECT id, item_id, item_name, section, slot_index FROM trainer_inventory WHERE trainer_id = ?');
    $existing->execute([$trainerId]);
    $rows = $existing->fetchAll();
    $byId = array_column($rows, null, 'id');
    if($scope!==null){
        // Scoped synchronization currently permits layout only. Never rebuild
        // physical stock from a client projection, nor resolve IDs by name.
        if(!array_is_list($borsaItems)||count($borsaItems)!==count($rows))throw new DomainException('Per modificare le quantità usa le operazioni della Borsa.',409);
        $seen=[];$slots=[];$current=array_column(pokelar_fetch_trainer_inventory($pdo,$trainerId,$scope),null,'dbId');
        foreach($borsaItems as $bi){
            if(!is_array($bi)||!is_int($bi['dbId']??null)||!is_int($bi['slotIndex']??null)||$bi['slotIndex']<1||$bi['slotIndex']>2147483647)
                throw new DomainException('Posizione della Borsa non valida.',409);
            $id=$bi['dbId'];$old=$current[$id]??null;
            if(!$old||isset($seen[$id])||($bi['section']??null)!==$old['section'])throw new DomainException('Riga o sezione della Borsa non valida.',409);
            foreach($old as $key=>$value){
                if(in_array($key,['slotIndex','cellLocation'],true))continue;
                if(array_key_exists($key,$bi)&&$bi[$key]!==$value)throw new DomainException('Il riordino non modifica strumenti, dosi o quantità.',409);
            }
            $key=$old['section'].':'.$bi['slotIndex'];
            if(isset($slots[$key]))throw new DomainException('Posizione della Borsa duplicata.',409);
            $slots[$key]=true;$seen[$id]=$bi['slotIndex'];
        }
        foreach($rows as $row)pokelar_cam_inventory_guard($pdo,$trainerId,(int)$row['id'],$scope);
        // Same temporary-slot strategy as the legacy writer; only layout
        // columns are touched. The root and owner are already locked.
        $move=$pdo->prepare('UPDATE trainer_inventory SET slot_index=? WHERE id=? AND trainer_id=?');
        foreach($rows as $i=>$row)$move->execute([-($i+1),$row['id'],$trainerId]);
        foreach($seen as $id=>$slot)$move->execute([$slot,$id,$trainerId]);
        return;
    }
    $bySlot = [];
    foreach ($rows as $row) {
        $bySlot[$row['section'] . ':' . $row['slot_index']] = $row;
    }
    $assigned = pokelar_inventory_assignments($pdo,$trainerId);
    $kept = [];
    $moveAside = $pdo->prepare('UPDATE trainer_inventory SET slot_index = ? WHERE id = ? AND trainer_id = ?');
    foreach ($rows as $index => $row) {
        $moveAside->execute([-($index + 1), $row['id'], $trainerId]);
    }
    $findItem = $pdo->prepare('SELECT id FROM items WHERE slug = ? OR LOWER(name) = LOWER(?) LIMIT 1');
    $invStmt = $pdo->prepare(
         'INSERT INTO trainer_inventory (id, trainer_id, item_id, section, slot_index, item_name, category, description, quantity, max_uses, used_count, units_json, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           item_id = VALUES(item_id), section = VALUES(section), slot_index = VALUES(slot_index),
           item_name = VALUES(item_name), category = VALUES(category), description = VALUES(description),
           quantity = VALUES(quantity), max_uses = VALUES(max_uses), used_count = VALUES(used_count),
           units_json = VALUES(units_json), image_url = VALUES(image_url)'
    );
    $usedSlotKeys = [];
    foreach ($borsaItems as $idx => $bi) {
        if (!is_array($bi)) {
            continue;
        }
        $itemName = trim((string) ($bi['name'] ?? ''));
        if ($itemName === '') {
            continue;
        }
        $sec = strtoupper((string) ($bi['section'] ?? 'BORSA'));
        if (!in_array($sec, ['BORSA', 'HEALING', 'TASCA'], true)) {
            $sec = 'BORSA';
        }
        $slotIndex = (int) ($bi['slotIndex'] ?? ($idx + 1));
        if ($slotIndex <= 0) {
            $slotIndex = $idx + 1;
        }
        while (isset($usedSlotKeys[$sec . ':' . $slotIndex])) {
            $slotIndex++;
        }
        $usedSlotKeys[$sec . ':' . $slotIndex] = true;

        $findItem->execute([pokelar_slug($itemName, 'item', $idx), $itemName]);
        $itemId = $findItem->fetchColumn();
        $qty = is_numeric($bi['quantity'] ?? null) ? (int) $bi['quantity'] : 1;
        $id = (int) ($bi['dbId'] ?? ($bySlot[$sec . ':' . $slotIndex]['id'] ?? 0));
        $id = isset($byId[$id]) && !isset($kept[$id]) ? $id : null;
        if ($id !== null) {
            if (isset($assigned[$id]) && ($qty<count($assigned[$id]) || (int)$byId[$id]['item_id']!==(int)$itemId || $byId[$id]['item_name']!==$itemName)) {
                throw new DomainException('Rimuovi l’assegnazione ai Pokémon prima di ridurre o sostituire lo strumento.',409);
            }
            $kept[$id] = true;
        }
        $invStmt->execute([
            $id,
            $trainerId,
            $itemId !== false ? (int) $itemId : null,
            $sec,
            $slotIndex,
            $itemName,
            isset($bi['category']) ? (string) $bi['category'] : null,
            isset($bi['description']) ? (string) $bi['description'] : null,
            max(0, $qty),
            isset($bi['maxUses']) ? (int) $bi['maxUses'] : null,
            (int) ($bi['usedCount'] ?? 0),
            pokelar_json_encode_nullable($bi['units'] ?? null),
            isset($bi['imageUrl']) ? (string) $bi['imageUrl'] : (isset($bi['spriteUrl']) ? (string) $bi['spriteUrl'] : null),
        ]);
    }
    if (array_diff_key($assigned,$kept)) throw new DomainException('Rimuovi l’assegnazione ai Pokémon prima di eliminare lo strumento.',409);
    $pdo->prepare(
        'UPDATE trainer_pokemon p JOIN trainer_inventory i ON i.id = p.held_inventory_id
         SET p.held_inventory_id = NULL, p.held_item_id = NULL, p.held_item_name = NULL
         WHERE p.trainer_id = ? AND i.trainer_id = ? AND i.slot_index < 0'
    )->execute([$trainerId, $trainerId]);
    $pdo->prepare('DELETE FROM trainer_inventory WHERE trainer_id = ? AND slot_index < 0')->execute([$trainerId]);
}

function pokelar_sync_trainer_vitals(PDO $pdo, int $trainerId, array $ts,?string $scope=null): void
{
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    $q = $pdo->prepare('SELECT * FROM trainers WHERE id=?'.$where.($scope!==null?' FOR UPDATE':''));
    $q->execute([$trainerId,...$args]);
    $row = $q->fetch();
    if (!$row) return;
    $traits = pokelar_trainer_traits(pokelar_campaign_project($pdo,$row,false), []);
    $derived = pokelar_derived($traits['attributes'], [], $row['rank_label'], 4, pokelar_defense_mode($pdo,$scope));
    $pdo->prepare('UPDATE trainers SET hp_current=COALESCE(?,hp_current),will_current=COALESCE(?,will_current) WHERE id=?'.$where)->execute([
        isset($ts['hpCurrent']) ? max(0,min($derived['maxHp'],(int) $ts['hpCurrent'])) : null,
        isset($ts['willCurrent']) ? max(0,min($derived['maxWill'],(int) $ts['willCurrent'])) : null,
        $trainerId,...$args,
    ]);
}

function pokelar_fetch_trainer_inventory(PDO $pdo, int $trainerId,?string $scope=null): array
{
    $profile = pokelar_col_exists($pdo,'items','use_profile_json') ? 'i.use_profile_json' : 'NULL';
    $held = pokelar_col_exists($pdo,'items','effect_definitions_json') ? 'i.effect_definitions_json' : 'NULL';
    $assigned = pokelar_inventory_assignments($pdo,$trainerId,$scope);
    $devices = pokelar_mega_device_ids($pdo,$scope);
    $invStmt = $pdo->prepare(
        "SELECT ti.*, i.id AS catalog_id,i.slug AS catalog_slug,i.name AS catalog_name,i.image_url AS catalog_image_url,
         $held AS effect_definitions_json,$profile AS use_profile_json, i.is_consumable,i.category AS catalog_category,i.effect AS catalog_effect, COALESCE(i.default_max_uses,i.healing_units) AS catalog_uses,
         COALESCE(i.is_stackable, 1) AS is_stackable FROM trainer_inventory ti".pokelar_item_catalog_join($scope!==null).'
         WHERE ti.trainer_id = ?'.($scope!==null?' AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=ti.trainer_id AND t.campaign_id=?)':'').' ORDER BY ti.section ASC, ti.slot_index ASC, ti.id ASC'
    );
    $invStmt->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    return array_map(static function (array $r) use ($pdo,$profile,$assigned,$devices,$scope): array {
        // Preserve the row and its quantities without exposing a foreign catalog
        // snapshot. Mutations of inconsistent rows are blocked by the caller.
        if($scope!==null&&$r['item_id']!==null&&$r['catalog_id']===null){
            $r['item_id']=null;$r['item_name']='Strumento da verificare';$r['category']=null;$r['description']=null;
        }
        $kind = $r['catalog_id'] ? pokelar_held_catalog_kind(['id'=>$r['catalog_id'],'slug'=>$r['catalog_slug'],
            'name'=>$r['catalog_name'],'category'=>$r['catalog_category'],'effect_definitions_json'=>$r['effect_definitions_json']],$devices) : null;
        $equipped = $assigned[$r['id']] ?? [];
        return [
            'id' => 'db-inv-' . $r['id'],
            'equippedTo'=>$equipped,'availableQuantity'=>max(0,(int)$r['quantity']-count($equipped)),
            'equipmentKind'=>$kind,'consumable'=>isset($r['is_consumable']) ? (bool)$r['is_consumable'] : null,
            'heldEffects'=>pokelar_item_held_profile($r['effect_definitions_json'])['effects'] ?? [],
            'useProfile' => pokelar_item_use_profile($r),
            'useAction' => pokelar_item_action((string) ($r['catalog_category'] ?? $r['category'])) ?? 'Usa',
            'medicine' => $profile !== 'NULL' ? (pokelar_item_dose_medicine(pokelar_item_use_profile($r)) ?? (array_filter(pokelar_item_use_profile($r)['effects'] ?? [],static fn($e)=>!empty($e['requiresRest'])) ? null : pokelar_item_medicine($r['item_name']))) : null,
            'useRevision' => $profile !== 'NULL' ? pokelar_item_revision($r) : null,
            'dbId' => (int) $r['id'],
            'itemId' => $r['item_id'] !== null ? (int) $r['item_id'] : null,
            'name' => (string) $r['item_name'],
            'quantity' => (int) $r['quantity'],
            'section' => (string) $r['section'],
            'isStackable' => (bool) $r['is_stackable'],
            'category' => (string) ($r['catalog_category'] ?? $r['category'] ?? 'Strumento'),
            'description' => (string) ($r['description'] ?? ''),
            'slotIndex' => (int) $r['slot_index'],
            'cellLocation' => 'DB #' . $r['slot_index'],
            'maxUses' => $r['max_uses'] !== null ? (int) $r['max_uses'] : null,
            'usedCount' => (int) $r['used_count'],
            'units' => pokelar_json_decode_array($r['units_json'], []),
            'imageUrl' => $scope!==null?($r['catalog_id']!==null?pokelar_cam_local_item_media_url($pdo,$scope,$r['catalog_image_url']):null):($r['image_url'] ?: null),
            'isFromItemCatalog' => $scope===null||$r['catalog_id']!==null,
        ];
    }, $invStmt->fetchAll());
}

function pokelar_prepare_pokemon_abilities(PDO $pdo): PDOStatement
{
    return $pdo->prepare(
        'SELECT pa.id, pa.ability_id, pa.ability_name, pa.description, pa.is_active,
                a.name_it AS catalog_name, a.name_en, a.slug AS catalog_slug, a.ability_type, a.trigger_text, a.mechanical_effects,
                a.description AS catalog_description
         FROM trainer_pokemon_abilities pa
         LEFT JOIN abilities a ON a.id = COALESCE(pa.ability_id, (
             SELECT candidate.id FROM abilities candidate
             WHERE candidate.name_it = pa.ability_name OR candidate.name_en = pa.ability_name
             ORDER BY candidate.name_it = pa.ability_name DESC, candidate.id LIMIT 1
         ))
         WHERE pa.trainer_pokemon_id = ? ORDER BY pa.id'
    );
}

function pokelar_fetch_pokemon_abilities(PDOStatement $query, int $pokemonId): array
{
    $query->execute([$pokemonId]);
    return array_map(static fn(array $a): array => [
        'id' => (int) $a['id'],
        'abilityId' => $a['ability_id'] !== null ? (int) $a['ability_id'] : null,
        'name' => (string) $a['ability_name'],
        'description' => (string) ($a['description'] ?? ''),
        'isActive' => (bool) $a['is_active'],
        'catalogName' => $a['catalog_name'],
        'slug' => $a['catalog_slug'] ?? null,
        'nameEn' => $a['name_en'],
        'type' => $a['ability_type'],
        'trigger' => $a['trigger_text'],
        'mechanicalEffects' => $a['mechanical_effects'],
        'catalogDescription' => $a['catalog_description'],
    ], $query->fetchAll());
}

// Canonical client identifiers of active, locally owned Porygon evolutions.
// Never trust nickname, client species or another campaign's Pokemon ID.
function pokelar_porygon_allowed(PDO $pdo,int $tid,string $scope):array{
    $q=$pdo->prepare('SELECT p.id,p.dex_number,p.species_name,s.dex_number AS catalog_dex,s.name AS catalog_name
        FROM trainer_pokemon p LEFT JOIN pokemon_species s ON s.id=p.species_id
        WHERE p.trainer_id=? AND p.campaign_id=? AND p.is_reserve=0 ORDER BY p.id');
    $q->execute([$tid,$scope]);$ids=[];
    foreach($q->fetchAll() as $r){
        $dex=ltrim(preg_replace('/[^0-9]/','',(string)($r['catalog_dex']??$r['dex_number']??'')),'0');
        $species=preg_replace('/[^a-z0-9]/','',strtolower((string)($r['catalog_name']??$r['species_name']??'')));
        if(in_array($dex,['137','233','474'],true)||(!$dex&&in_array($species,['porygon','porygon2','porygonz'],true)))$ids[]='db-pkmn-'.$r['id'];
    }
    return $ids;
}
function pokelar_porygon_write(PDO $pdo,int $tid,mixed $ids,?string $scope=null):void{
    if($scope!==null){
        if(!is_array($ids)||!array_is_list($ids)||count($ids)>6||array_filter($ids,static fn($id)=>!is_string($id)||!preg_match('/^db-pkmn-[1-9][0-9]*$/D',$id))||count(array_unique($ids))!==count($ids))
            throw new DomainException('Elenco Porygon non valido.',400);
        if(array_diff($ids,pokelar_porygon_allowed($pdo,$tid,$scope)))throw new DomainException('Porygon non disponibile nella squadra attiva.',404);
    }
    if(!is_array($ids))return;
    $pdo->prepare('UPDATE trainers SET porygon_state_json=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([pokelar_json_encode_nullable($ids),$tid,...($scope!==null?[$scope]:[])]);
}
function pokelar_porygon_prune(PDO $pdo,int $tid,string $scope):void{
    $q=$pdo->prepare('SELECT porygon_state_json FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$tid,$scope]);
    $saved=pokelar_json_decode_array($q->fetchColumn()?:null);
    if(!$saved)return;
    $allowed=pokelar_porygon_allowed($pdo,$tid,$scope);
    $ids=array_values(array_unique(array_filter($saved,static fn($id)=>is_string($id)&&in_array($id,$allowed,true))));
    if($ids!==$saved)pokelar_porygon_write($pdo,$tid,$ids,$scope);
}
function pokelar_fetch_trainer_bundle(PDO $pdo, int $trainerId, bool $includeMasterNotes = false, bool $includeMegaSummary = true,?string $scope=null): ?array
{
    $tStmt = $pdo->prepare('SELECT * FROM trainers WHERE id = ?'.($scope!==null?' AND campaign_id=?':'').' LIMIT 1');
    $tStmt->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    $t = $tStmt->fetch();
    if (!$t) {
        return null;
    }

    $skStmt = $pdo->prepare('SELECT * FROM trainer_skills WHERE trainer_id = ? ORDER BY id ASC');
    $skStmt->execute([$trainerId]);
    $skillRows = $skStmt->fetchAll();
    $skillsObj = [];
    $skillList = [];
    foreach ($skillRows as $sr) {
        $skillsObj[$sr['skill_key']] = (int) $sr['value'];
        $skillList[] = [
            'key' => (string) $sr['skill_key'],
            'name' => (string) $sr['skill_name'],
            'category' => (string) $sr['category'],
            'baseAttrName' => (string) ($sr['base_attr_name'] ?? ''),
            'baseAttrVal' => (int) $sr['base_attr_val'],
            'value' => (int) $sr['value'],
        ];
    }

    $defenseMode = pokelar_defense_mode($pdo,$scope);
    $t=pokelar_campaign_project($pdo,$t,false);
    $campaignHour = null;
    foreach ($t['_campaignEffects'] ?? [] as $effect) {
        if ($effect['expires'] === null) continue;
        // Use the campaign clock from the same refresh as the effect list.
        $q=$pdo->prepare('SELECT campaign_hour FROM campaign_config WHERE id=?');$q->execute([$scope??'master']);$hour=$q->fetchColumn();
        $campaignHour = is_numeric($hour) ? (int) $hour : null;
        break;
    }
    $trainerTraits = pokelar_trainer_traits($t,$skillsObj);
    $trainerDerived = pokelar_derived($trainerTraits['attributes'],$trainerTraits['skills'],$t['rank_label'],4,$defenseMode);
    $trainerDerived['physicalClash'] = null;
    $porygonAllowed=$scope!==null?pokelar_porygon_allowed($pdo,$trainerId,$scope):[];
    $trainerStatus = [
        'id' => (int) $t['id'],
        'trnrCode' => (string) $t['trnr_code'],
        'name' => (string) $t['name'],
        'trainerType' => (string) ($t['trainer_type'] ?? 'PG'),
        'age' => $t['age'] ?: null,
        'rank' => $t['rank_label'] ?: null,
        'nature' => $t['nature'] ?: null,
        'concept' => $t['concept'] ?: null,
        'imageUrl' => $scope!==null?pokelar_cam_personal_media_url($pdo,$scope,$trainerId,$includeMasterNotes,$t['image_url'],'trainer_avatar'):($t['image_url'] ?: null),
        'hpCurrent' => min((int) $t['hp_current'], $trainerDerived['maxHp']),
        'hpMax' => $trainerDerived['maxHp'],
        'willCurrent' => min((int) $t['will_current'], $trainerDerived['maxWill']),
        'willMax' => $trainerDerived['maxWill'],
        'derived' => $trainerDerived,
        'campaignEffects'=>$t['_campaignEffects'] ?? [],
        'campaignHour'=>$campaignHour,
        'baseStats'=>$t['_baseStats'] ?? null,'baseSocialStats'=>$t['_baseSocial'] ?? null,
        'batteryPercent'=>($t['trainer_type']??null)==='PG'&&isset($t['battery_percent'])?(int)$t['battery_percent']:null,
        'hungerPercent'=>isset($t['hunger_percent']) ? (int)$t['hunger_percent'] : null,
        'pendingProgression' => pokelar_progression_state($t)['pending'],
        'pokedollars' => (int) ($t['pokedollars'] ?? 0),
        'stats' => [
            'strength' => (int) $t['strength'],
            'dexterity' => (int) $t['dexterity'],
            'vitality' => (int) $t['vitality'],
            'special' => (int) $t['special'],
            'insight' => (int) $t['insight'],
            'accuracy' => (int) $t['accuracy'],
        ],
        'socialStats' => [
            'tough' => (int) $t['tough'],
            'cool' => (int) $t['cool'],
            'beauty' => (int) $t['beauty'],
            'cute' => (int) $t['cute'],
            'clever' => (int) $t['clever'],
        ],
        'specializations' => pokelar_json_decode_array($t['specializations_json'] ?? null, []),
        'publicNotes' => $t['public_notes'] ?: null,
        'masterNotes' => $includeMasterNotes ? ($t['notes'] ?: null) : null,
        'screensaverUrl' => $scope!==null?pokelar_cam_personal_media_url($pdo,$scope,$trainerId,$includeMasterNotes,$t['screensaver_url'],'screensaver'):($t['screensaver_url'] ?: null),
        'porygonInsideIds' => $scope!==null?array_values(array_unique(array_filter(pokelar_json_decode_array($t['porygon_state_json']??null,[]),static fn($id)=>is_string($id)&&in_array($id,$porygonAllowed,true)))):pokelar_json_decode_array($t['porygon_state_json'] ?? null, []),
        'isArchived' => (bool) ($t['is_archived'] ?? 0),
        'skills' => $skillsObj,
        'skillList' => $skillList,
    ];
    if($includeMasterNotes && $trainerStatus['trainerType']==='PNG' && !empty(pokelar_progression_state($t)['limits'])){
        $trainerStatus['trainerAttributeLimits']=pokelar_trainer_editor_limits(pokelar_progression_state($t));
    }
    $trainerStatus = array_filter($trainerStatus, static fn($v) => $v !== null);

    // Squadra Pokémon + Box Riserva
    $pkStmt = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE trainer_id = ?'.($scope!==null?' AND campaign_id=?':'').' ORDER BY is_reserve ASC, slot_number ASC, id ASC');
    $pkStmt->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    $pkRows = $pkStmt->fetchAll();

    $mvQ = $pdo->prepare('SELECT * FROM trainer_pokemon_moves WHERE trainer_pokemon_id = ? ORDER BY slot_order ASC, id ASC');
    $abQ = pokelar_prepare_pokemon_abilities($pdo);
    $members = [];
    foreach ($pkRows as $pr) {
        if($scope!==null){
            if(($pr['held_item_id']!==null&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$pr['held_item_id']))||
                ($pr['held_inventory_id']!==null&&!pokelar_cam_inventory_exists($pdo,['campaignId'=>$scope],$pr['held_inventory_id'],(string)$trainerId))){
                $pr['held_item_id']=$pr['held_item_name']=$pr['held_inventory_id']=null;
            }
        }
        $mvQ->execute([$pr['id']]);
        $moves = array_map(static fn(array $m): array => [
            'id' => (int) $m['id'],
            'moveId' => $m['move_id'] !== null ? (int) $m['move_id'] : null,
            'name' => (string) $m['move_name'],
            'type' => (string) ($m['move_type'] ?? 'Normale'),
            'category' => (string) ($m['category'] ?? 'Fisico'),
            'accuracyFormula' => $m['accuracy_formula'] ?: null,
            'accuracyDice' => $m['accuracy_dice'] !== null ? (int) $m['accuracy_dice'] : null,
            'damageFormula' => $m['damage_formula'] ?: null,
            'damageDice' => $m['damage_dice'] !== null ? (int) $m['damage_dice'] : null,
            'effects' => $m['effects'] ?: null,
            'isLearned' => (bool) $m['is_learned'],
            'isPrepared' => (bool) $m['is_prepared'],
        ], $mvQ->fetchAll());

        $abilities = pokelar_fetch_pokemon_abilities($abQ, (int) $pr['id']);

        $species = pokelar_progression_species($pdo, isset($pr['species_id']) ? (int) $pr['species_id'] : null);
        $pr=pokelar_campaign_project($pdo,$pr,true);
        $derived = pokelar_pokemon_derived($pr, $species, $defenseMode);
        $hpMax = max(1, $derived['maxHp'] ?? (int) $pr['hp_max']);
        $hpCur = min($hpMax, max(0, (int) $pr['hp_current']));
        $members[] = [
            'id' => 'db-pkmn-' . $pr['id'],
            'dbId' => (int) $pr['id'],
            'speciesId' => $pr['species_id'] !== null ? (int) $pr['species_id'] : null,
            'name' => (string) $pr['name'],
            'nickname' => $pr['nickname'] ?: null,
            'species' => $pr['species_name'] ?: null,
            'formName' => $pr['form_name'] ?: null,
            'dexNumber' => $pr['dex_number'] ?: null,
            'gender' => $pr['gender'] ?: null,
            'rank' => $pr['rank_label'] ?: null,
            'level' => $pr['level_label'] ?: null,
            'nature' => $pr['nature'] ?: null,
            'types' => (string) $pr['types'],
            'size' => $pr['size_label'] ?: null,
            'slotNumber' => (int) $pr['slot_number'],
            'isReserve' => (bool) ($pr['is_reserve'] ?? 0),
            'hpCurrent' => $hpCur,
            'hpMax' => $hpMax,
            'derived' => $derived,
            'megaSummary'=>$includeMegaSummary ? pokelar_mega_sheet_summary($pdo,$pr,$species,$t,$scope) : null,
            'campaignEffects'=>$pr['_campaignEffects'] ?? [],
            'baseStats'=>$pr['_baseStats'] ?? null,'baseSocialStats'=>$pr['_baseSocial'] ?? null,
            'pendingProgression' => pokelar_progression_state($pr)['pending'],
            'hpBase' => $pr['hp_base'] !== null ? (int) $pr['hp_base'] : null,
            'hpPercent' => (int) round(($hpCur / $hpMax) * 100),
            'potionStabilized' => $hpCur === 0 && isset(pokelar_json_decode_array($pr['battle_profile_json'] ?? null)['potionStabilization']),
            'willCurrent' => min((int) $pr['will_current'], $derived['maxWill'] ?? (int) $pr['will_max']),
            'willMax' => $derived['maxWill'] ?? (int) $pr['will_max'],
            'willBase' => $pr['will_base'] !== null ? (int) $pr['will_base'] : null,
            'statusCondition' => (string) $pr['status_condition'],
            'happiness' => $pr['happiness'] === null ? null : ($pr['happiness'] === '' ? null : $pr['happiness']),
            'loyalty' => $pr['loyalty'] === null ? null : ($pr['loyalty'] === '' ? null : $pr['loyalty']),
            'hungerPercent' => $pr['hunger_percent'] !== null ? (int) $pr['hunger_percent'] : null,
            ...($scope!==null?array_replace(pokelar_pokeball_fields($pdo,$pr),['pokeballImageUrl'=>null]):pokelar_pokeball_fields($pdo,$pr)),
            'heldItemId' => $pr['held_item_id'] !== null ? (int) $pr['held_item_id'] : null,
            'heldItemName' => $pr['held_item_name'] ?: null,
            'heldInventoryId' => $pr['held_inventory_id'] !== null ? (int) $pr['held_inventory_id'] : null,
            'heldEquipment' => pokelar_held_equipment($pdo,['heldItemId'=>$pr['held_item_id'],'heldItemName'=>$pr['held_item_name'],
                'heldInventoryId'=>$pr['held_inventory_id'],'trainerId'=>$trainerId],$scope),
            'stats' => pokelar_json_decode_array($pr['stats_json'], []),
            'attrLimits' => pokelar_json_decode_array($pr['attr_limits_json'] ?? null, []),
            'socialStats' => pokelar_json_decode_array($pr['social_stats_json'] ?? null, []),
            'skills' => pokelar_filter_removed_pokemon_skills(pokelar_json_decode_array($pr['skills_json'], [])),
            'trainingPoints' => (int) $pr['training_points'],
            'progressionVersion' => pokelar_progression_version($pr),
            'disobedience' => pokelar_disobedience($pr['rank_label'], $t['rank_label']),
            'modifiers' => pokelar_json_decode_array($pr['modifiers_json'] ?? null, []),
            'typeMatchups' => pokelar_type_matchups((string) $pr['types'], pokelar_json_decode_array($pr['battle_profile_json'] ?? null)['typeOverrides'] ?? []),
            'moves' => $moves,
            'abilities' => $abilities,
            'evolutionLine' => $pr['evolution_line'] ?: null,
            'learnsetSummary' => $pr['learnset_summary'] ?: null,
            'spriteUrl' => $scope!==null?null:($pr['sprite_url'] ?: null),
            'notes' => $pr['notes'] ?: null,
            'masterNotes' => $includeMasterNotes ? ($pr['master_notes'] ?: null) : null,
        ];
    }

    $inventory = pokelar_fetch_trainer_inventory($pdo, $trainerId,$scope);
    // Moduli PokéLar: the parent trainer is already verified and locked.
    if($scope!==null)$moduleConfig=pokelar_trainer_module_config(pokelar_module_rows($pdo,$trainerId,$scope));
    else{
        $modStmt = $pdo->prepare('SELECT * FROM trainer_modules WHERE trainer_id = ? ORDER BY id ASC');
        $modStmt->execute([$trainerId]);
        $moduleConfig = pokelar_trainer_module_config($modStmt->fetchAll());
    }

    // Pokédex entries
    $dxStmt = $pdo->prepare(
        'SELECT tp.*, ps.dex_number, ps.name, ps.gen
         FROM trainer_pokedex tp
         JOIN pokemon_species ps ON ps.id = tp.species_id
         WHERE tp.trainer_id = ?
         ORDER BY ps.id ASC'
    );
    $dxStmt->execute([$trainerId]);
    $pokedex = array_map(static fn(array $r): array => [
        'speciesId' => (int) $r['species_id'],
        'dexNumber' => (string) $r['dex_number'],
        'name' => (string) $r['name'],
        'gen' => (int) $r['gen'],
        'types' => 'Normale',
        'seen' => (bool) $r['seen'],
        'caught' => (bool) $r['caught'],
        'notes' => $r['notes'] ?: null,
    ], $dxStmt->fetchAll());

    if($scope!==null){
        return ['trainerId'=>(int)$t['id'],'trnrCode'=>(string)$t['trnr_code'],'trainerType'=>(string)$t['trainer_type'],
            'trainerStatus'=>$trainerStatus,'members'=>$members,'borsaItems'=>$inventory,
            'inventorySnapshotToken'=>pokelar_inventory_snapshot_token($trainerId,$inventory),
            'pokelarConfig'=>$moduleConfig,'pokedexUpdates'=>$pokedex,
            'unavailableDomains'=>['archiveBundle','media']];
    }
    $archiveDocs = array_map(static function (array $row) use ($includeMasterNotes): array {
        $doc = pokelar_archive_document_payload($row);
        if ($includeMasterNotes) $doc['masterNotes'] = $row['master_notes'] ?? null;
        $doc['externalUrl'] = $row['external_url'] ?: null;
        $doc['hasLocalFile'] = !empty($row['storage_path']);
        $doc['fileUrl'] ??= $doc['externalUrl'];
        return $doc;
    }, pokelar_accessible_archive_documents($pdo, $trainerId));

    return [
        'trainerId' => (int) $t['id'],
        'trnrCode' => (string) $t['trnr_code'],
        'trainerType' => (string) ($t['trainer_type'] ?? 'PG'),
        'trainerStatus' => $trainerStatus,
        'members' => $members,
        'borsaItems' => $inventory,
        'inventorySnapshotToken' => pokelar_inventory_snapshot_token($trainerId, $inventory),
        'pokedexUpdates' => $pokedex,
        'pokelarConfig' => $moduleConfig,
        'archiveDocuments' => $archiveDocs,
    ];
}
