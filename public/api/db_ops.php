<?php
declare(strict_types=1);

/**
 * Helper di lettura/scrittura relazionale per tutte le 21 tabelle MySQL/MariaDB di PokéLar.
 * Tutte le query usano esclusivamente prepared statements PDO.
 */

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

function pokelar_rocket_folder(PDO $pdo, bool $lock = false): ?string
{
    $sql = "SELECT config_json FROM module_definitions WHERE module_id = 'ROCKET'";
    $raw = $pdo->query($sql . ($lock ? ' LOCK IN SHARE MODE' : ''))->fetchColumn();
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

function pokelar_equipped_module_level(PDO $pdo, ?int $trainerId, string $moduleId): int
{
    if (!$trainerId) return 0;
    $stmt = $pdo->prepare(
        "SELECT tm.level FROM trainer_modules tm
         JOIN trainers t ON t.id = tm.trainer_id AND t.is_archived = 0
         JOIN module_definitions md ON md.module_id = tm.module_id AND md.is_enabled = 1
         WHERE tm.trainer_id = ? AND tm.module_id = ? AND tm.is_unlocked = 1 AND tm.equipped_slot BETWEEN 1 AND 3"
    );
    $stmt->execute([$trainerId, $moduleId]);
    $level = $stmt->fetchColumn();
    return $level === false ? 0 : max(1, min(3, (int) $level));
}

function pokelar_fetch_master_bootstrap(PDO $pdo, bool $includeSecrets = false, ?int $trainerId = null, bool $includeCatalog = true): array
{
    // 1. Campaign Config
    $cfgStmt = $pdo->query("SELECT * FROM campaign_config WHERE id = 'master' LIMIT 1");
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
    $modDefs = array_map(static fn(array $r): array => [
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
    ], $pdo->query('SELECT * FROM module_definitions ORDER BY sort_order ASC, module_id ASC')->fetchAll());

    // 3. Module Responses (0..4+, con filtro is_secret e precedenza eventuale scope allenatore)
    $respSql = $includeSecrets
        ? 'SELECT * FROM master_module_responses ORDER BY module_id ASC, trainer_scope_id ASC, successes ASC'
        : 'SELECT * FROM master_module_responses WHERE COALESCE(is_secret, 0) = 0 AND COALESCE(is_active, 1) = 1 AND (trainer_scope_id = 0 OR trainer_scope_id = ?) ORDER BY module_id ASC, trainer_scope_id ASC, successes ASC';
    if ($includeSecrets) {
        $respRows = $pdo->query($respSql)->fetchAll();
    } else {
        $rStmt = $pdo->prepare($respSql);
        $rStmt->execute([$trainerId ?? 0]);
        $respRows = $rStmt->fetchAll();
    }
    $moduleResponses = [];
    foreach ($respRows as $row) {
        $modId = strtoupper((string) $row['module_id']);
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
            'notes' => $row['notes'] !== null && $row['notes'] !== '' ? (string) $row['notes'] : null,
            'trainerId' => $row['trainer_id'] !== null ? (int) $row['trainer_id'] : null,
            'isSecret' => (bool) ($row['is_secret'] ?? 0),
            'isActive' => (bool) ($row['is_active'] ?? 1),
        ];
        if ((string) $row['updated_at'] > $moduleResponses[$modId]['lastUpdated']) {
            $moduleResponses[$modId]['lastUpdated'] = (string) $row['updated_at'];
        }
    }

    // 4. Master DEX Target
    $dexStmt = $pdo->query("SELECT * FROM master_dex_target WHERE id = 'active' LIMIT 1");
    $authorizedDexLevel = $includeSecrets ? 3 : pokelar_equipped_module_level($pdo, $trainerId, 'DEX');
    $dexRow = $authorizedDexLevel > 0 ? $dexStmt->fetch() : false;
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
        $member = pokelar_admin_fetch_single_pokemon($pdo, $pokemonId);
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
        if (pokelar_equipped_module_level($pdo, $trainerId, 'MED') > 0) {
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

    // 5. Encyclopedias
    $items = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'name' => (string) $r['name'],
        'category' => (string) $r['category'],
        'description' => (string) ($r['description'] ?? ''),
        'effect' => (string) ($r['effect'] ?? ''),
        'cost' => $r['cost'] ?: null,
        'imageUrl' => $r['image_url'] ?: null,
        'isHealingItem' => (bool) ($r['is_healing_item'] ?? 0),
        'defaultMaxUses' => $r['default_max_uses'] !== null ? (int) $r['default_max_uses'] : null,
        'isConsumable' => (bool) ($r['is_consumable'] ?? 1),
        'isStackable' => (bool) ($r['is_stackable'] ?? 1),
        'healingUnits' => $r['healing_units'] !== null ? (int) $r['healing_units'] : null,
        'specialProperties' => $r['special_properties'] ?: null,
        'isCustom' => (bool) ($r['is_custom'] ?? 0),
        'isFromSheet' => true,
    ], $pdo->query('SELECT * FROM items ORDER BY name ASC, id ASC')->fetchAll());

    $warehouseSql = $includeSecrets
        ? 'SELECT * FROM warehouse_items ORDER BY sort_order ASC, id ASC'
        : 'SELECT * FROM warehouse_items WHERE COALESCE(is_available, 1) = 1 ORDER BY sort_order ASC, id ASC';
    $warehouse = array_map(static fn(array $r): array => [
        'id' => (string) $r['slug'],
        'dbId' => (int) $r['id'],
        'itemId' => $r['item_id'] !== null ? (int) $r['item_id'] : null,
        'name' => (string) $r['item_name'],
        'category' => (string) ($r['category'] ?? 'Attrezzatura di reparto'),
        'reparto' => (string) ($r['category'] ?? 'Attrezzatura di reparto'),
        'scortaIniziale' => (int) $r['stock_qty'],
        'impiego' => (string) ($r['impiego'] ?? ''),
        'description' => (string) ($r['description'] ?? ''),
        'effect' => (string) ($r['effect'] ?? ''),
        'imageUrl' => $r['image_url'] ?: null,
        'cost' => $r['price'] ?: ('Scorta: ' . (int) $r['stock_qty']),
        'isAvailable' => (bool) ($r['is_available'] ?? 1),
        'maxLimitPerTrainer' => $r['max_limit_per_trainer'] !== null ? (int) $r['max_limit_per_trainer'] : null,
        'notes' => $r['notes'] ?: null,
        'isFromSheet' => true,
    ], $pdo->query($warehouseSql)->fetchAll());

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
        'isFromSheet' => true,
    ], $pdo->query($mensaSql)->fetchAll());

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

function pokelar_upsert_dex_target(PDO $pdo, array $dex, ?string $email): void
{
    $speciesId = pokelar_resolve_species_id(
        $pdo,
        isset($dex['dexNumber']) ? (string) $dex['dexNumber'] : null,
        isset($dex['pokemonName']) ? (string) $dex['pokemonName'] : null
    );
    $pokemonId = (int) ($dex['pokemonId'] ?? 0) ?: null;
    if ($pokemonId !== null) {
        $member = pokelar_admin_fetch_single_pokemon($pdo, $pokemonId);
        if (!$member) {
            pokelar_json(400, ['ok' => false, 'error' => 'Pokémon individuale non trovato.']);
        }
        $speciesId = $member['speciesId'];
        $dex = array_intersect_key($dex, array_flip(['contextNotes', 'dexLevel', 'levelStatus'])) + [
            'pokemonName' => $member['name'], 'dexNumber' => $member['dexNumber'] ?? '',
            'variant' => $member['formName'], 'rank' => $member['rank'], 'nature' => $member['nature'],
        ];
    }
    $stmt = $pdo->prepare(
        "INSERT INTO master_dex_target (id, species_id, trainer_pokemon_id, pokemon_name, dex_number, variant, context_notes, rank_nature, rank_label, nature_label, dex_level, level_status, sheet_stats_json, sheet_hp_json, sheet_skills_json, sheet_moves_json, updated_by_email)
         VALUES ('active', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
        $speciesId, $pokemonId,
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
        $email,
    ]);
}

function pokelar_lock_trainer_inventory(PDO $pdo, int $trainerId): void
{
    $lock = $pdo->prepare('SELECT id FROM trainers WHERE id = ? FOR UPDATE');
    $lock->execute([$trainerId]);
    if (!$lock->fetchColumn()) {
        throw new RuntimeException('Allenatore non disponibile.');
    }
}

function pokelar_append_inventory(PDO $pdo, int $trainerId, array $item, int $quantity, string $section, ?array $units = null): void
{
    $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
    $slot->execute([$trainerId, $section]);
    $pdo->prepare(
        'INSERT INTO trainer_inventory (trainer_id, item_id, section, slot_index, item_name, category, description, quantity, image_url, max_uses, units_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )->execute([
        $trainerId, $item['item_id'] ?? null, $section, (int) $slot->fetchColumn(), $item['item_name'],
        $item['category'] ?? null, $item['description'] ?? null, $quantity, $item['image_url'] ?? null,
        $item['max_uses'] ?? null, pokelar_json_encode_nullable($units),
    ]);
}

function pokelar_sync_trainer_inventory(PDO $pdo, int $trainerId, array $borsaItems): void
{
    pokelar_lock_trainer_inventory($pdo, $trainerId);
    $existing = $pdo->prepare('SELECT id, section, slot_index FROM trainer_inventory WHERE trainer_id = ?');
    $existing->execute([$trainerId]);
    $rows = $existing->fetchAll();
    $byId = array_column($rows, null, 'id');
    $bySlot = [];
    foreach ($rows as $row) {
        $bySlot[$row['section'] . ':' . $row['slot_index']] = $row;
    }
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
    $pdo->prepare(
        'UPDATE trainer_pokemon p JOIN trainer_inventory i ON i.id = p.held_inventory_id
         SET p.held_inventory_id = NULL, p.held_item_id = NULL, p.held_item_name = NULL
         WHERE p.trainer_id = ? AND i.trainer_id = ? AND i.slot_index < 0'
    )->execute([$trainerId, $trainerId]);
    $pdo->prepare('DELETE FROM trainer_inventory WHERE trainer_id = ? AND slot_index < 0')->execute([$trainerId]);
}

function pokelar_sync_trainer_vitals(PDO $pdo, int $trainerId, array $ts): void
{
    $q = $pdo->prepare('SELECT * FROM trainers WHERE id=?');
    $q->execute([$trainerId]);
    $row = $q->fetch();
    if (!$row) return;
    $traits = pokelar_trainer_traits($row, []);
    $derived = pokelar_derived($traits['attributes'], [], $row['rank_label'], 4, pokelar_defense_mode($pdo));
    $pdo->prepare('UPDATE trainers SET hp_current=COALESCE(?,hp_current),will_current=COALESCE(?,will_current) WHERE id=?')->execute([
        isset($ts['hpCurrent']) ? max(0,min($derived['maxHp'],(int) $ts['hpCurrent'])) : null,
        isset($ts['willCurrent']) ? max(0,min($derived['maxWill'],(int) $ts['willCurrent'])) : null,
        $trainerId,
    ]);
}

function pokelar_upsert_full_trainer(PDO $pdo, array $bundle): int
{
    $ts = $bundle['trainerStatus'] ?? $bundle['trainer'] ?? [];
    $sheetId = isset($bundle['spreadsheetId']) && trim((string) $bundle['spreadsheetId']) !== ''
        ? trim((string) $bundle['spreadsheetId'])
        : null;
    $sheetTitle = isset($bundle['spreadsheetTitle']) ? trim((string) $bundle['spreadsheetTitle']) : null;
    $name = trim((string) ($ts['name'] ?? $sheetTitle ?? 'Allenatore'));
    $trnrCode = trim((string) ($bundle['trnrCode'] ?? ''));
    if ($trnrCode === '') {
        $trnrCode = strtoupper(pokelar_slug($name !== '' ? $name : ($sheetId ?? 'TRNR'), 'TRNR', 0));
    }

    // Trova trainer esistente per legacy_spreadsheet_id o trnr_code
    $existingId = null;
    if ($sheetId !== null) {
        $q = $pdo->prepare('SELECT id FROM trainers WHERE legacy_spreadsheet_id = ? LIMIT 1');
        $q->execute([$sheetId]);
        $found = $q->fetchColumn();
        if ($found !== false) {
            $existingId = (int) $found;
        }
    }
    if ($existingId === null) {
        $q = $pdo->prepare('SELECT id FROM trainers WHERE trnr_code = ? LIMIT 1');
        $q->execute([$trnrCode]);
        $found = $q->fetchColumn();
        if ($found !== false) {
            $existingId = (int) $found;
        }
    }

    $stats = is_array($ts['stats'] ?? null) ? $ts['stats'] : [];
    $social = is_array($ts['socialStats'] ?? null) ? $ts['socialStats'] : [];

    $fields = [
        $trnrCode,
        $name,
        isset($ts['age']) ? (string) $ts['age'] : null,
        isset($ts['rank']) ? (string) $ts['rank'] : null,
        isset($ts['nature']) ? (string) $ts['nature'] : null,
        isset($ts['concept']) ? (string) $ts['concept'] : null,
        isset($ts['imageUrl']) ? (string) $ts['imageUrl'] : null,
        (int) ($ts['hpCurrent'] ?? 4),
        (int) ($ts['hpMax'] ?? 4),
        (int) ($ts['willCurrent'] ?? 4),
        (int) ($ts['willMax'] ?? 4),
        (int) ($stats['strength'] ?? 1),
        (int) ($stats['dexterity'] ?? 1),
        (int) ($stats['vitality'] ?? 1),
        (int) ($stats['special'] ?? 1),
        (int) ($stats['insight'] ?? 1),
        (int) ($stats['accuracy'] ?? 1),
        (int) ($social['tough'] ?? 1),
        (int) ($social['cool'] ?? 1),
        (int) ($social['beauty'] ?? 1),
        (int) ($social['cute'] ?? 1),
        (int) ($social['clever'] ?? 1),
        $sheetId,
        $sheetTitle,
    ];

    if ($existingId !== null) {
        $upd = $pdo->prepare(
            'UPDATE trainers SET
               trnr_code = ?, name = ?, age = ?, rank_label = ?, nature = ?, concept = ?, image_url = ?,
               hp_current = ?, hp_max = ?, will_current = ?, will_max = ?,
               strength = ?, dexterity = ?, vitality = ?, special = ?, insight = ?, accuracy = ?,
               tough = ?, cool = ?, beauty = ?, cute = ?, clever = ?,
               legacy_spreadsheet_id = COALESCE(?, legacy_spreadsheet_id),
               legacy_spreadsheet_title = COALESCE(?, legacy_spreadsheet_title)
             WHERE id = ?'
        );
        $upd->execute([...$fields, $existingId]);
        $trainerId = $existingId;
    } else {
        $ins = $pdo->prepare(
            'INSERT INTO trainers (
               trnr_code, name, age, rank_label, nature, concept, image_url,
               hp_current, hp_max, will_current, will_max,
               strength, dexterity, vitality, special, insight, accuracy,
               tough, cool, beauty, cute, clever,
               legacy_spreadsheet_id, legacy_spreadsheet_title
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute($fields);
        $trainerId = (int) $pdo->lastInsertId();
    }

    // Associazioni email Google -> trainer_id
    if (!empty($bundle['assignedEmail'])) {
        $email = strtolower(trim((string) $bundle['assignedEmail']));
        if ($email !== '') {
            $uStmt = $pdo->prepare(
                "INSERT INTO app_users (email, role, trainer_id) VALUES (?, 'trainer', ?)
                 ON DUPLICATE KEY UPDATE trainer_id = VALUES(trainer_id)"
            );
            $uStmt->execute([$email, $trainerId]);
        }
    }

    // Skill allenatore
    $skillList = is_array($ts['skillList'] ?? null) ? $ts['skillList'] : [];
    if (empty($skillList) && is_array($ts['skills'] ?? null)) {
        foreach ($ts['skills'] as $k => $v) {
            $skillList[] = ['key' => (string) $k, 'name' => ucfirst((string) $k), 'category' => 'EXTRA', 'baseAttrName' => '', 'baseAttrVal' => 0, 'value' => (int) $v];
        }
    }
    if (!empty($skillList)) {
        $skStmt = $pdo->prepare(
            'INSERT INTO trainer_skills (trainer_id, skill_key, skill_name, category, base_attr_name, base_attr_val, value)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               skill_name = VALUES(skill_name),
               category = VALUES(category),
               base_attr_name = VALUES(base_attr_name),
               base_attr_val = VALUES(base_attr_val),
               value = VALUES(value)'
        );
        foreach ($skillList as $sk) {
            $sKey = trim((string) ($sk['key'] ?? $sk['name'] ?? ''));
            if ($sKey === '') {
                continue;
            }
            $skStmt->execute([
                $trainerId,
                substr($sKey, 0, 64),
                (string) ($sk['name'] ?? $sKey),
                (string) ($sk['category'] ?? 'EXTRA'),
                isset($sk['baseAttrName']) ? (string) $sk['baseAttrName'] : null,
                (int) ($sk['baseAttrVal'] ?? 0),
                (int) ($sk['value'] ?? 0),
            ]);
        }
    }

    // Squadra Pokémon + Mosse + Abilità
    if (isset($bundle['members']) && is_array($bundle['members'])) {
        $pdo->prepare('DELETE FROM trainer_pokemon WHERE trainer_id = ?')->execute([$trainerId]);
        $pkStmt = $pdo->prepare(
            'INSERT INTO trainer_pokemon (
               trainer_id, species_id, slot_number, name, nickname, species_name, dex_number,
               rank_label, level_label, nature, types, size_label,
               hp_current, hp_max, hp_base, will_current, will_max, will_base,
               status_condition, happiness, loyalty, hunger_percent, happiness_percent,
               stats_json, skills_json, type_matchups_json, evolution_line, learnset_summary, notes, training_points
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $findMove = $pdo->prepare('SELECT id FROM moves WHERE LOWER(name_it) = LOWER(?) OR LOWER(name_en) = LOWER(?) LIMIT 1');
        $mvStmt = $pdo->prepare(
            'INSERT INTO trainer_pokemon_moves (
               trainer_pokemon_id, move_id, slot_order, move_name, move_type, category,
               accuracy_formula, accuracy_dice, damage_formula, damage_dice, effects, is_learned, is_prepared
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $findAbility = $pdo->prepare('SELECT id FROM abilities WHERE LOWER(name_it) = LOWER(?) OR LOWER(name_en) = LOWER(?) LIMIT 1');
        $abStmt = $pdo->prepare(
            'INSERT INTO trainer_pokemon_abilities (trainer_pokemon_id, ability_id, ability_name, description, is_active)
             VALUES (?, ?, ?, ?, ?)'
        );

        foreach ($bundle['members'] as $idx => $pk) {
            if (!is_array($pk)) {
                continue;
            }
            $slotNum = (int) ($pk['slotNumber'] ?? ($idx + 1));
            $speciesId = pokelar_resolve_species_id(
                $pdo,
                isset($pk['dexNumber']) ? (string) $pk['dexNumber'] : null,
                (string) ($pk['species'] ?? $pk['name'] ?? '')
            );
            $pkStmt->execute([
                $trainerId,
                $speciesId,
                $slotNum,
                (string) ($pk['name'] ?? 'Pokémon'),
                isset($pk['nickname']) ? (string) $pk['nickname'] : null,
                isset($pk['species']) ? (string) $pk['species'] : null,
                isset($pk['dexNumber']) ? (string) $pk['dexNumber'] : null,
                isset($pk['rank']) ? (string) $pk['rank'] : null,
                isset($pk['level']) ? (string) $pk['level'] : null,
                isset($pk['nature']) ? (string) $pk['nature'] : null,
                (string) ($pk['types'] ?? 'Normale'),
                isset($pk['size']) ? (string) $pk['size'] : null,
                (int) ($pk['hpCurrent'] ?? 4),
                (int) ($pk['hpMax'] ?? 4),
                isset($pk['hpBase']) ? (int) $pk['hpBase'] : null,
                isset($pk['willCurrent']) ? (int) $pk['willCurrent'] : 4,
                isset($pk['willMax']) ? (int) $pk['willMax'] : 4,
                isset($pk['willBase']) ? (int) $pk['willBase'] : null,
                (string) ($pk['statusCondition'] ?? 'Sano'),
                isset($pk['happiness']) ? (string) $pk['happiness'] : null,
                isset($pk['loyalty']) ? (string) $pk['loyalty'] : null,
                isset($pk['hungerPercent']) ? (int) $pk['hungerPercent'] : null,
                isset($pk['happinessPercent']) ? (int) $pk['happinessPercent'] : null,
                pokelar_json_encode_nullable($pk['stats'] ?? null),
                pokelar_json_encode_nullable($pk['skills'] ?? null),
                pokelar_json_encode_nullable($pk['typeMatchups'] ?? null),
                isset($pk['evolutionLine']) ? (string) $pk['evolutionLine'] : null,
                isset($pk['learnsetSummary']) ? (string) $pk['learnsetSummary'] : null,
                isset($pk['notes']) ? (string) $pk['notes'] : null,
                min(4294967295, max(0, (int) ($pk['trainingPoints'] ?? 0))),
            ]);
            $tpId = (int) $pdo->lastInsertId();

            if (!empty($pk['moves']) && is_array($pk['moves'])) {
                foreach ($pk['moves'] as $mIdx => $mv) {
                    $mName = trim((string) ($mv['name'] ?? ''));
                    if ($mName === '') {
                        continue;
                    }
                    $findMove->execute([$mName, $mName]);
                    $moveId = $findMove->fetchColumn();
                    $mvStmt->execute([
                        $tpId,
                        $moveId !== false ? (int) $moveId : null,
                        (int) $mIdx + 1,
                        $mName,
                        isset($mv['type']) ? (string) $mv['type'] : null,
                        isset($mv['category']) ? (string) $mv['category'] : null,
                        isset($mv['accuracyFormula']) ? (string) $mv['accuracyFormula'] : null,
                        isset($mv['accuracyDice']) ? (int) $mv['accuracyDice'] : null,
                        isset($mv['damageFormula']) ? (string) $mv['damageFormula'] : null,
                        isset($mv['damageDice']) ? (int) $mv['damageDice'] : null,
                        isset($mv['effects']) ? (string) $mv['effects'] : null,
                        !isset($mv['isLearned']) || $mv['isLearned'] ? 1 : 0,
                        !isset($mv['isPrepared']) || $mv['isPrepared'] ? 1 : 0,
                    ]);
                }
            }

            if (!empty($pk['abilities']) && is_array($pk['abilities'])) {
                foreach ($pk['abilities'] as $ab) {
                    $aName = trim((string) ($ab['name'] ?? ''));
                    if ($aName === '') {
                        continue;
                    }
                    $findAbility->execute([$aName, $aName]);
                    $abId = $findAbility->fetchColumn();
                    $abStmt->execute([
                        $tpId,
                        $abId !== false ? (int) $abId : null,
                        $aName,
                        isset($ab['description']) ? (string) $ab['description'] : null,
                        !isset($ab['isActive']) || $ab['isActive'] ? 1 : 0,
                    ]);
                }
            }
        }
    }

    // Inventario (BORSA / HEALING / TASCA)
    if (isset($bundle['borsaItems']) && is_array($bundle['borsaItems'])) {
        pokelar_sync_trainer_inventory($pdo, $trainerId, $bundle['borsaItems']);
    }

    // Pokédex (salva solo voci viste/catturate o con note per mantenere leggero il DB)
    if (isset($bundle['pokedexEntries']) && is_array($bundle['pokedexEntries'])) {
        $dexStmt = $pdo->prepare(
            'INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught, notes)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE seen = VALUES(seen), caught = VALUES(caught), notes = VALUES(notes)'
        );
        foreach ($bundle['pokedexEntries'] as $de) {
            $seen = !empty($de['seen']);
            $caught = !empty($de['caught']);
            $notes = trim((string) ($de['notes'] ?? ''));
            if (!$seen && !$caught && $notes === '') {
                continue;
            }
            $speciesId = pokelar_resolve_species_id(
                $pdo,
                isset($de['dexNumber']) ? (string) $de['dexNumber'] : null,
                isset($de['name']) ? (string) $de['name'] : null
            );
            if ($speciesId === null) {
                continue;
            }
            $dexStmt->execute([$trainerId, $speciesId, $seen ? 1 : 0, $caught ? 1 : 0, $notes !== '' ? $notes : null]);
        }
    }

    // Moduli PokéLar (sbloccati, livello, 3 slot attivi, Modulo Nero)
    if (isset($bundle['pokelarConfig']) && is_array($bundle['pokelarConfig'])) {
        $cfg = $bundle['pokelarConfig'];
        $pdo->prepare('DELETE FROM trainer_modules WHERE trainer_id = ?')->execute([$trainerId]);
        $installedSlots = is_array($cfg['installedSlots'] ?? null) ? $cfg['installedSlots'] : [];
        $levels = is_array($cfg['moduleLevels'] ?? null) ? $cfg['moduleLevels'] : [];
        $unlocked = is_array($cfg['installableModuleIds'] ?? null) ? $cfg['installableModuleIds'] : [];

        $slotLookup = [];
        foreach ($installedSlots as $sIdx => $mod) {
            if (is_string($mod) && trim($mod) !== '') {
                $norm = strtoupper(trim($mod));
                $slotLookup[$norm === 'NERO' ? 'ROCKET' : $norm] = $sIdx + 1;
            }
        }

        $allMods = [];
        foreach ($unlocked as $m) {
            $norm = strtoupper(trim((string) $m));
            if ($norm !== '') {
                $allMods[$norm === 'NERO' ? 'ROCKET' : $norm] = true;
            }
        }
        foreach (array_keys($slotLookup) as $m) {
            $allMods[$m] = true;
        }
        if (!empty($cfg['hasBlackModule'])) {
            $allMods['ROCKET'] = true;
        }

        $defCheck = $pdo->prepare('INSERT IGNORE INTO module_definitions (module_id, display_name) VALUES (?, ?)');
        $tmStmt = $pdo->prepare(
            'INSERT INTO trainer_modules (trainer_id, module_id, is_unlocked, level, equipped_slot)
             VALUES (?, ?, 1, ?, ?)
             ON DUPLICATE KEY UPDATE is_unlocked = 1, level = VALUES(level), equipped_slot = VALUES(equipped_slot)'
        );
        foreach (array_keys($allMods) as $modId) {
            $defCheck->execute([$modId, 'Modulo ' . $modId]);
            $lvl = $modId === 'DEX'
                ? (int) ($cfg['dexLevel'] ?? $levels[$modId] ?? 1)
                : ($modId === 'ROCKET' ? (int) ($cfg['blackModuleLevel'] ?? 1) : (int) ($levels[$modId] ?? 1));
            $eqSlot = $slotLookup[$modId] ?? null;
            $tmStmt->execute([$trainerId, $modId, max(1, $lvl), $eqSlot]);
        }
    }

    return $trainerId;
}

function pokelar_fetch_trainer_inventory(PDO $pdo, int $trainerId): array
{
    $invStmt = $pdo->prepare(
        'SELECT ti.*, COALESCE(i.is_stackable, 1) AS is_stackable
         FROM trainer_inventory ti LEFT JOIN items i ON i.id = ti.item_id
         WHERE ti.trainer_id = ? ORDER BY ti.section ASC, ti.slot_index ASC'
    );
    $invStmt->execute([$trainerId]);
    return array_map(static fn(array $r): array => [
        'id' => 'db-inv-' . $r['id'],
        'dbId' => (int) $r['id'],
        'itemId' => $r['item_id'] !== null ? (int) $r['item_id'] : null,
        'name' => (string) $r['item_name'],
        'quantity' => (int) $r['quantity'],
        'section' => (string) $r['section'],
        'isStackable' => (bool) $r['is_stackable'],
        'category' => (string) ($r['category'] ?? 'Strumento'),
        'description' => (string) ($r['description'] ?? ''),
        'slotIndex' => (int) $r['slot_index'],
        'cellLocation' => 'DB #' . $r['slot_index'],
        'maxUses' => $r['max_uses'] !== null ? (int) $r['max_uses'] : null,
        'usedCount' => (int) $r['used_count'],
        'units' => pokelar_json_decode_array($r['units_json'], []),
        'imageUrl' => $r['image_url'] ?: null,
        'isFromItemSheet' => true,
    ], $invStmt->fetchAll());
}

function pokelar_fetch_trainer_bundle(PDO $pdo, int $trainerId, bool $includeMasterNotes = false): ?array
{
    $tStmt = $pdo->prepare('SELECT * FROM trainers WHERE id = ? LIMIT 1');
    $tStmt->execute([$trainerId]);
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

    $defenseMode = pokelar_defense_mode($pdo);
    $trainerTraits = pokelar_trainer_traits($t,$skillsObj);
    $trainerDerived = pokelar_derived($trainerTraits['attributes'],$trainerTraits['skills'],$t['rank_label'],4,$defenseMode);
    $trainerDerived['physicalClash'] = null;
    $trainerStatus = [
        'id' => (int) $t['id'],
        'trnrCode' => (string) $t['trnr_code'],
        'name' => (string) $t['name'],
        'trainerType' => (string) ($t['trainer_type'] ?? 'PG'),
        'age' => $t['age'] ?: null,
        'rank' => $t['rank_label'] ?: null,
        'nature' => $t['nature'] ?: null,
        'concept' => $t['concept'] ?: null,
        'imageUrl' => $t['image_url'] ?: null,
        'hpCurrent' => min((int) $t['hp_current'], $trainerDerived['maxHp']),
        'hpMax' => $trainerDerived['maxHp'],
        'willCurrent' => min((int) $t['will_current'], $trainerDerived['maxWill']),
        'willMax' => $trainerDerived['maxWill'],
        'derived' => $trainerDerived,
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
        'screensaverUrl' => $t['screensaver_url'] ?: null,
        'porygonInsideIds' => pokelar_json_decode_array($t['porygon_state_json'] ?? null, []),
        'isArchived' => (bool) ($t['is_archived'] ?? 0),
        'skills' => $skillsObj,
        'skillList' => $skillList,
        'rawSheetFound' => true,
    ];
    $trainerStatus = array_filter($trainerStatus, static fn($v) => $v !== null);

    // Squadra Pokémon + Box Riserva
    $pkStmt = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE trainer_id = ? ORDER BY is_reserve ASC, slot_number ASC, id ASC');
    $pkStmt->execute([$trainerId]);
    $pkRows = $pkStmt->fetchAll();

    $mvQ = $pdo->prepare('SELECT * FROM trainer_pokemon_moves WHERE trainer_pokemon_id = ? ORDER BY slot_order ASC, id ASC');
    $abQ = $pdo->prepare('SELECT * FROM trainer_pokemon_abilities WHERE trainer_pokemon_id = ? ORDER BY id ASC');
    $members = [];
    foreach ($pkRows as $pr) {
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

        $abQ->execute([$pr['id']]);
        $abilities = array_map(static fn(array $a): array => [
            'id' => (int) $a['id'],
            'abilityId' => $a['ability_id'] !== null ? (int) $a['ability_id'] : null,
            'name' => (string) $a['ability_name'],
            'description' => (string) ($a['description'] ?? ''),
            'isActive' => (bool) $a['is_active'],
        ], $abQ->fetchAll());

        $species = pokelar_progression_species($pdo, isset($pr['species_id']) ? (int) $pr['species_id'] : null);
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
            'pendingProgression' => pokelar_progression_state($pr)['pending'],
            'hpBase' => $pr['hp_base'] !== null ? (int) $pr['hp_base'] : null,
            'hpPercent' => (int) round(($hpCur / $hpMax) * 100),
            'willCurrent' => min((int) $pr['will_current'], $derived['maxWill'] ?? (int) $pr['will_max']),
            'willMax' => $derived['maxWill'] ?? (int) $pr['will_max'],
            'willBase' => $pr['will_base'] !== null ? (int) $pr['will_base'] : null,
            'statusCondition' => (string) $pr['status_condition'],
            'happiness' => $pr['happiness'] === null ? null : ($pr['happiness'] === '' ? null : $pr['happiness']),
            'loyalty' => $pr['loyalty'] === null ? null : ($pr['loyalty'] === '' ? null : $pr['loyalty']),
            'hungerPercent' => $pr['hunger_percent'] !== null ? (int) $pr['hunger_percent'] : null,
            'happinessPercent' => $pr['happiness_percent'] !== null ? (int) $pr['happiness_percent'] : null,
            'heldItemId' => $pr['held_item_id'] !== null ? (int) $pr['held_item_id'] : null,
            'heldItemName' => $pr['held_item_name'] ?: null,
            'heldInventoryId' => $pr['held_inventory_id'] !== null ? (int) $pr['held_inventory_id'] : null,
            'stats' => pokelar_json_decode_array($pr['stats_json'], []),
            'attrLimits' => pokelar_json_decode_array($pr['attr_limits_json'] ?? null, []),
            'socialStats' => pokelar_json_decode_array($pr['social_stats_json'] ?? null, []),
            'skills' => pokelar_json_decode_array($pr['skills_json'], []),
            'trainingPoints' => (int) $pr['training_points'],
            'progressionVersion' => pokelar_progression_version($pr),
            'disobedience' => pokelar_disobedience($pr['rank_label'], $t['rank_label']),
            'modifiers' => pokelar_json_decode_array($pr['modifiers_json'] ?? null, []),
            'typeMatchups' => pokelar_type_matchups((string) $pr['types'], pokelar_json_decode_array($pr['battle_profile_json'] ?? null)['typeOverrides'] ?? []),
            'moves' => $moves,
            'abilities' => $abilities,
            'evolutionLine' => $pr['evolution_line'] ?: null,
            'learnsetSummary' => $pr['learnset_summary'] ?: null,
            'spriteUrl' => $pr['sprite_url'] ?: null,
            'notes' => $pr['notes'] ?: null,
            'masterNotes' => $includeMasterNotes ? ($pr['master_notes'] ?: null) : null,
        ];
    }

    $inventory = pokelar_fetch_trainer_inventory($pdo, $trainerId);

    // Moduli PokéLar
    $modStmt = $pdo->prepare('SELECT * FROM trainer_modules WHERE trainer_id = ? ORDER BY id ASC');
    $modStmt->execute([$trainerId]);
    $installable = [];
    $levels = [];
    $slots = ['', '', ''];
    $dexLevel = 1;
    $hasBlack = false;
    $blackLvl = 1;
    foreach ($modStmt->fetchAll() as $mr) {
        $mId = strtoupper((string) $mr['module_id']);
        $lvl = (int) $mr['level'];
        if (empty($mr['is_unlocked'])) {
            continue;
        }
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

    // Documenti Archive (propri + assegnati/condivisi)
    $arStmt = $pdo->prepare(
        'SELECT DISTINCT ad.*
         FROM archive_documents ad
         LEFT JOIN archive_document_assignments ada ON ada.document_id = ad.id AND ada.trainer_id = ?
         WHERE ad.owner_trainer_id = ? OR ada.trainer_id = ?
         ORDER BY ad.id DESC'
    );
    $arStmt->execute([$trainerId, $trainerId, $trainerId]);
    $archiveDocs = array_map(static fn(array $r): array => [
        'id' => (int) $r['id'],
        'ownerTrainerId' => $r['owner_trainer_id'] !== null ? (int) $r['owner_trainer_id'] : null,
        'title' => (string) $r['title'],
        'category' => (string) $r['category'],
        'folderLabel' => $r['folder_label'] ?: null,
        'contentType' => $r['content_type'] ?: null,
        'contentText' => $r['content_text'] ?: null,
        'externalUrl' => $r['external_url'] ?: null,
        'hasLocalFile' => !empty($r['storage_path']),
        'fileUrl' => !empty($r['storage_path']) ? ('/api/media/archive/' . $r['id']) : ($r['external_url'] ?: null),
        'originalFilename' => $r['original_filename'] ?: null,
        'fileSizeBytes' => $r['file_size_bytes'] !== null ? (int) $r['file_size_bytes'] : null,
        'copiedFromDocId' => $r['copied_from_doc_id'] !== null ? (int) $r['copied_from_doc_id'] : null,
        'masterNotes' => $includeMasterNotes ? ($r['master_notes'] ?: null) : null,
        'createdAt' => (string) $r['created_at'],
    ], $arStmt->fetchAll());

    return [
        'trainerId' => (int) $t['id'],
        'trnrCode' => (string) $t['trnr_code'],
        'trainerType' => (string) ($t['trainer_type'] ?? 'PG'),
        'spreadsheetId' => $t['legacy_spreadsheet_id'],
        'spreadsheetTitle' => $t['legacy_spreadsheet_title'],
        'trainerStatus' => $trainerStatus,
        'members' => $members,
        'borsaItems' => $inventory,
        'pokedexUpdates' => $pokedex,
        'pokelarConfig' => [
            'installableModuleIds' => $installable,
            'moduleLevels' => $levels,
            'dexLevel' => $dexLevel,
            'installedSlots' => $slots,
            'hasBlackModule' => $hasBlack,
            'blackModuleLevel' => $blackLvl,
        ],
        'archiveDocuments' => $archiveDocs,
    ];
}
