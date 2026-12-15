<?php
declare(strict_types=1);
require_once __DIR__.'/trainer_delete.php';

/**
 * API Console Master (/api/admin/*).
 * Ogni rotta è protetta da pokelar_require_master() nel router index.php.
 */

function pokelar_admin_store_trainer_modules(PDO $pdo, int $tid, array $cfgMod,?string $scope=null): void
{
    $installedSlots = is_array($cfgMod['installedSlots'] ?? null) ? $cfgMod['installedSlots'] : [];
    $levels = is_array($cfgMod['moduleLevels'] ?? null) ? $cfgMod['moduleLevels'] : [];
    $unlocked = is_array($cfgMod['installableModuleIds'] ?? null) ? $cfgMod['installableModuleIds'] : [];
    if($scope!==null&&(!array_is_list($installedSlots)||count($installedSlots)>3||!array_is_list($unlocked)||
        array_filter($installedSlots,static fn($x)=>$x!==null&&!is_string($x))||
        array_filter($unlocked,static fn($x)=>!is_string($x)||trim($x)==='')))
        throw new DomainException('Configurazione dei moduli non valida.',400);

    $slotLookup = [];
    foreach ($installedSlots as $sIdx => $mod) {
        if (is_string($mod) && trim($mod) !== '') {
            $norm = strtoupper(trim($mod));
            if ($norm === 'NERO') {
                $norm = 'ROCKET';
            }
            $slotLookup[$norm] = $sIdx + 1;
        }
    }
    $allMods = [];
    foreach ($unlocked as $mod) {
        $norm = strtoupper(trim((string) $mod));
        if ($norm !== '') {
            $allMods[$norm === 'NERO' ? 'ROCKET' : $norm] = true;
        }
    }
    foreach (array_keys($slotLookup) as $mod) {
        $allMods[$mod] = true;
    }
    if (!empty($cfgMod['hasBlackModule'])) {
        $allMods['ROCKET'] = true;
    }

    if($scope!==null){
        if(!pokelar_cam_root_exists($pdo,['campaignId'=>$scope],'trainers',$tid,true))throw new DomainException('Allenatore non disponibile.',404);
        if(count($installedSlots)>3||count($slotLookup)!==count(array_filter($installedSlots,static fn($x)=>is_string($x)&&trim($x)!=='')))throw new DomainException('Slot modulo duplicato o non valido.',409);
        $check=$pdo->prepare('SELECT COALESCE(s.is_enabled,d.is_enabled) FROM module_definitions d LEFT JOIN campaign_module_settings s ON s.module_id=d.module_id AND s.campaign_id=? WHERE d.module_id=?');
        foreach(array_keys($allMods) as $modId){$check->execute([$scope,$modId]);$enabled=$check->fetchColumn();
            if($enabled===false||(isset($slotLookup[$modId])&&!(bool)$enabled))throw new DomainException('Modulo non disponibile.',409);}
    }
    // ACCESS is permanently outside slots and survives old client payloads.
    if(isset($allMods['ACCESS']))throw new DomainException('ACCESS non occupa slot e non è trasferibile.',400);
    $device=$scope!==null&&pokelar_device_ready($pdo);
    if($device){
        pokelar_device_initialize_trainer($pdo,$tid,$scope);
        if(array_key_exists('accessLevel',$cfgMod)){
            $level=$cfgMod['accessLevel'];
            if(!is_int($level)||$level<1||$level>3||pokelar_device_access_level($pdo,$tid,$scope)===null)throw new DomainException('Livello ACCESS non valido.',400);
            $pdo->prepare("UPDATE trainer_modules SET level=? WHERE trainer_id=? AND module_id='ACCESS'")->execute([$level,$tid]);
        }
    }
    $pdo->prepare("DELETE FROM trainer_modules WHERE trainer_id=? AND module_id<>'ACCESS'")->execute([$tid]);
    $defCheck = $pdo->prepare('INSERT IGNORE INTO module_definitions (module_id, display_name) VALUES (?, ?)');
    $tmStmt = $pdo->prepare(
        'INSERT INTO trainer_modules (trainer_id, module_id, is_unlocked, level, equipped_slot)
         VALUES (?, ?, 1, ?, ?)'
    );
    foreach (array_keys($allMods) as $modId) {
        if($scope===null)$defCheck->execute([$modId, 'Modulo ' . $modId]);
        $lvl = $modId === 'DEX'
            ? (int) ($cfgMod['dexLevel'] ?? $levels[$modId] ?? 1)
            : ($modId === 'ROCKET' ? (int) ($cfgMod['blackModuleLevel'] ?? 1) : (int) ($levels[$modId] ?? 1));
        $tmStmt->execute([$tid, $modId, max(1, min(3, $lvl)), $slotLookup[$modId] ?? null]);
    }
}

function pokelar_admin_inherit_species(PDO $pdo, array $body, int $speciesId): array
{
    $query = $pdo->prepare('SELECT * FROM pokemon_species WHERE id = ?');
    $query->execute([$speciesId]);
    $species = $query->fetch();
    if (!$species) {
        pokelar_json(400, ['ok' => false, 'error' => 'Specie non presente nel catalogo.']);
    }

    $limits = pokelar_json_decode_array($species['attr_limits_json']);
    foreach (['str', 'dex', 'vit', 'spe', 'ins'] as $attribute) {
        if (isset($limits[$attribute]) && !isset($limits[$attribute . 'Max'])) {
            $limits[$attribute . 'Max'] = $limits[$attribute];
            unset($limits[$attribute]);
        }
    }
    $evolution = pokelar_json_decode_array($species['evolution_json']);
    $learnset = array_map(static function ($entry): string {
        if (is_string($entry)) return $entry;
        return ($entry['rank'] ?? '') . ': ' . implode(', ', $entry['moves'] ?? []);
    }, pokelar_json_decode_array($species['learnset_json']));

    $defaults = [
        'name' => $species['catalog_name'] ?: $species['name'],
        'species' => $species['catalog_name'] ?: $species['name'],
        'formName' => $species['form_name'], 'dexNumber' => $species['dex_number'],
        'spriteUrl' => $species['sprite_url'], 'hpBase' => $species['base_hp'],
        'stats' => pokelar_json_decode_array($species['base_stats_json']), 'attrLimits' => $limits,
        'socialStats' => pokelar_json_decode_array($species['social_base_json']),
        'types' => implode(' / ', pokelar_json_decode_array($species['types_json'])) ?: 'Normale',
        'notes' => $species['notes'],
        'evolutionLine' => $evolution['description'] ?? null,
        'learnsetSummary' => $learnset ? implode("\n", $learnset) : null,
    ];
    if (!array_key_exists('abilities', $body)) {
        $defaults['abilities'] = pokelar_species_abilities($pdo,$species);
    }
    foreach (['stats', 'socialStats', 'attrLimits'] as $field) {
        if (is_array($body[$field] ?? null)) {
            $body[$field] = array_filter($body[$field], static fn($value) => $value !== null && $value !== '') + $defaults[$field];
        }
    }
    return $body + $defaults;
}

function pokelar_admin_inherit_item(PDO $pdo, array $body): array
{
    $itemId = (int) ($body['itemId'] ?? 0);
    if ($itemId <= 0) return $body;
    $query = $pdo->prepare('SELECT name, category, description, effect, cost, image_url FROM items WHERE id = ?');
    $query->execute([$itemId]);
    $item = $query->fetch();
    if (!$item) {
        pokelar_json(400, ['ok' => false, 'error' => 'Strumento non presente nel catalogo.']);
    }
    return $body + [
        'name' => $item['name'], 'category' => $item['category'], 'description' => $item['description'],
        'effect' => $item['effect'], 'cost' => $item['cost'], 'imageUrl' => $item['image_url'],
    ];
}

function pokelar_admin_insert_trainer_skills(PDO $pdo, int $tid, array $skillList): void
{
    $skStmt = $pdo->prepare(
        'INSERT INTO trainer_skills (trainer_id, skill_key, skill_name, category, base_attr_name, base_attr_val, value)
         VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    foreach ($skillList as $sk) {
        $sKey = trim((string) ($sk['key'] ?? $sk['name'] ?? ''));
        if ($sKey === '') {
            continue;
        }
        $skStmt->execute([
            $tid,
            substr($sKey, 0, 64),
            (string) ($sk['name'] ?? $sKey),
            (string) ($sk['category'] ?? 'EXTRA'),
            isset($sk['baseAttrName']) ? (string) $sk['baseAttrName'] : null,
            (int) ($sk['baseAttrVal'] ?? 0),
            max(0, (int) ($sk['value'] ?? 0)),
        ]);
    }
}

function pokelar_admin_save_pokemon_children(PDO $pdo, int $tpId, array $body): void
{
    if (isset($body['moves']) && is_array($body['moves'])) {
        $previousMoves = $pdo->prepare('SELECT move_id, move_name, learning_source FROM trainer_pokemon_moves WHERE trainer_pokemon_id=?');
        $previousMoves->execute([$tpId]);
        $sources = [];
        foreach ($previousMoves->fetchAll() as $entry) $sources[$entry['move_id'] ?: pokelar_slug($entry['move_name'])] = $entry['learning_source'];
        $pdo->prepare('DELETE FROM trainer_pokemon_moves WHERE trainer_pokemon_id = ?')->execute([$tpId]);
        $findMove = $pdo->prepare('SELECT id FROM moves WHERE id = ? OR LOWER(name_it) = LOWER(?) OR LOWER(name_en) = LOWER(?) ORDER BY id = ? DESC, id ASC LIMIT 1');
        $mvStmt = $pdo->prepare(
            'INSERT INTO trainer_pokemon_moves (
               trainer_pokemon_id, move_id, slot_order, move_name, move_type, category,
               accuracy_formula, accuracy_dice, damage_formula, damage_dice, effects, is_learned, is_prepared, learning_source
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($body['moves'] as $idx => $mv) {
            if (!is_array($mv)) {
                continue;
            }
            $mName = trim((string) ($mv['name'] ?? ''));
            if ($mName === '') {
                continue;
            }
            $givenMoveId = isset($mv['moveId']) && is_numeric($mv['moveId']) ? (int) $mv['moveId'] : 0;
            $findMove->execute([$givenMoveId, $mName, $mName, $givenMoveId]);
            $moveId = $findMove->fetchColumn();
            $mvStmt->execute([
                $tpId,
                $moveId !== false ? (int) $moveId : null,
                (int) $idx + 1,
                $mName,
                isset($mv['type']) ? (string) $mv['type'] : 'Normale',
                isset($mv['category']) ? (string) $mv['category'] : 'Fisico',
                isset($mv['accuracyFormula']) ? (string) $mv['accuracyFormula'] : null,
                isset($mv['accuracyDice']) && $mv['accuracyDice'] !== '' ? (int) $mv['accuracyDice'] : null,
                isset($mv['damageFormula']) ? (string) $mv['damageFormula'] : null,
                isset($mv['damageDice']) && $mv['damageDice'] !== '' ? (int) $mv['damageDice'] : null,
                isset($mv['effects']) ? (string) $mv['effects'] : null,
                !isset($mv['isLearned']) || $mv['isLearned'] ? 1 : 0,
                !isset($mv['isPrepared']) || $mv['isPrepared'] ? 1 : 0,
                $sources[$moveId ?: pokelar_slug($mName)] ?? null,
            ]);
        }
    }

    if (isset($body['abilities']) && is_array($body['abilities'])) {
        $pdo->prepare('DELETE FROM trainer_pokemon_abilities WHERE trainer_pokemon_id = ?')->execute([$tpId]);
        $findAbility = $pdo->prepare('SELECT id FROM abilities WHERE id = ? OR LOWER(name_it) = LOWER(?) OR LOWER(name_en) = LOWER(?) ORDER BY id = ? DESC, id ASC LIMIT 1');
        $abStmt = $pdo->prepare(
            'INSERT INTO trainer_pokemon_abilities (trainer_pokemon_id, ability_id, ability_name, description, is_active)
             VALUES (?, ?, ?, ?, ?)'
        );
        foreach ($body['abilities'] as $ab) {
            if (!is_array($ab)) {
                continue;
            }
            $aName = trim((string) ($ab['name'] ?? ''));
            if ($aName === '') {
                continue;
            }
            $givenAbId = isset($ab['abilityId']) && is_numeric($ab['abilityId']) ? (int) $ab['abilityId'] : 0;
            $findAbility->execute([$givenAbId, $aName, $aName, $givenAbId]);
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

function pokelar_admin_fetch_single_pokemon(PDO $pdo, int $tpId, array $battleForm = [],?string $scope=null): ?array
{
    $st = $pdo->prepare(
        'SELECT tp.*, t.name AS trainer_name, t.trnr_code
         FROM trainer_pokemon tp
         LEFT JOIN trainers t ON t.id = tp.trainer_id'.($scope!==null?' AND t.campaign_id=tp.campaign_id':'').'
         WHERE tp.id = ?'.($scope!==null?' AND tp.campaign_id=? AND (tp.trainer_id IS NULL OR t.id IS NOT NULL)':'').' LIMIT 1'
    );
    $st->execute([$tpId,...($scope!==null?[$scope]:[])]);
    $pr = $st->fetch();
    if (!$pr) {
        return null;
    }

    $mvQ = $pdo->prepare('SELECT * FROM trainer_pokemon_moves WHERE trainer_pokemon_id = ? ORDER BY slot_order ASC, id ASC');
    $mvQ->execute([$tpId]);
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

    $abilities = pokelar_fetch_pokemon_abilities(pokelar_prepare_pokemon_abilities($pdo), $tpId);

    $species = pokelar_progression_species($pdo, isset($pr['species_id']) ? (int) $pr['species_id'] : null);
    if($scope!==null){
        if($pr['held_item_id']!==null&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$pr['held_item_id'])){
            $pr['held_item_id']=$pr['held_item_name']=$pr['held_inventory_id']=null;
        }
        if($pr['held_inventory_id']!==null&&($pr['trainer_id']===null||!pokelar_cam_inventory_exists($pdo,['campaignId'=>$scope],$pr['held_inventory_id'],(string)$pr['trainer_id']))){
            $pr['held_item_id']=$pr['held_item_name']=$pr['held_inventory_id']=null;
        }
    }
    $persistentForm = pokelar_json_decode_array($pr['battle_profile_json'] ?? null)['battlePersistentForm'] ?? [];
    if (!$battleForm && $persistentForm && ($persistentForm['expiresAt'] ?? PHP_INT_MAX) > time()) {
        $battleForm = $persistentForm;
    }
    $mega = $battleForm['mega'] ?? null;
    if ($mega) {
        $species = pokelar_progression_species($pdo,(int)$battleForm['speciesId']);
        if (!$species) return null;
        $pr = array_replace($pr,[
            'species_id'=>$species['id'],'species_name'=>$species['catalog_name'] ?: $species['name'],
            'form_name'=>$species['form_name'],'types'=>implode(' / ',pokelar_json_decode_array($species['types_json'])),
            'rank_label'=>$mega['rank'],
            'stats_json'=>pokelar_json_encode_nullable($mega['traits']['attributes']),
            'social_stats_json'=>pokelar_json_encode_nullable($mega['traits']['social']),
            'skills_json'=>pokelar_json_encode_nullable($mega['traits']['skills']),
            'attr_limits_json'=>$species['attr_limits_json'],'hp_base'=>$species['base_hp'],'sprite_url'=>$species['sprite_url'],
            'hp_current'=>$mega['vitals']['hp'] ?? PHP_INT_MAX,'will_current'=>$mega['vitals']['will'] ?? PHP_INT_MAX,
            'status_condition'=>$mega['vitals']['status'],'_battleMega'=>true,
        ]);
        $moves = $mega['moves'];
        $abilities = $mega['abilities'];
    } elseif ($battleForm) {
        $form = pokelar_progression_species($pdo,(int) $battleForm['speciesId']);
        if ($form) {
            $attributes = pokelar_pokemon_traits($pr,$species)['attributes'];
            $oldBase = pokelar_json_decode_array($species['base_stats_json'] ?? null);
            $newBase = pokelar_json_decode_array($form['base_stats_json']);
            $limits = pokelar_json_decode_array($form['attr_limits_json']);
            foreach ($attributes as $stat=>$value) {
                if (!isset($oldBase[$stat],$newBase[$stat])) continue;
                $adjusted = max((int) $newBase[$stat],(int) $newBase[$stat] + $value - (int) $oldBase[$stat]);
                $attributes[$stat] = min($adjusted,(int) ($limits[$stat] ?? $adjusted));
            }
            $pr = array_replace($pr,[
                'species_id'=>$form['id'],'species_name'=>$form['name'],'form_name'=>$form['form_name'],
                'stats_json'=>json_encode($attributes),'attr_limits_json'=>$form['attr_limits_json'],
                'rank_label'=>$battleForm['rank'] ?? $pr['rank_label'],
                'types'=>implode(' / ',pokelar_json_decode_array($form['types_json'])),'sprite_url'=>$form['sprite_url'],
            ]);
            $species = $form;
        }
    }
    $pr=pokelar_campaign_project($pdo,$pr,true);
    $derived = pokelar_pokemon_derived($pr, $species, pokelar_defense_mode($pdo,$scope));
    $hpMax = max(1, $battleForm['sharedHp'] ?? $derived['maxHp'] ?? (int) $pr['hp_max']);
    $hpCur = min($hpMax, max(0, (int) $pr['hp_current']));
    $willMax = max(1, $derived['maxWill'] ?? (int) $pr['will_max']);
    return [
        'id' => 'db-pkmn-' . $pr['id'],
        'dbId' => (int) $pr['id'],
        'trainerId' => isset($pr['trainer_id']) ? (int) $pr['trainer_id'] : null,
        'trainerName' => $pr['trainer_name'],
        'trnrCode' => $pr['trnr_code'],
        'speciesId' => $pr['species_id'] !== null ? (int) $pr['species_id'] : null,
        'weightKg' => isset($species['weight_kg']) ? (float) $species['weight_kg'] : null,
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
        'campaignEffects'=>$pr['_campaignEffects'] ?? [],
        'baseStats'=>$pr['_baseStats'] ?? null,'baseSocialStats'=>$pr['_baseSocial'] ?? null,
        'hpBase' => $pr['hp_base'] !== null ? (int) $pr['hp_base'] : null,
        'hpPercent' => (int) round(($hpCur / $hpMax) * 100),
        'willCurrent' => min($willMax, max(0, (int) $pr['will_current'])),
        'willMax' => $willMax,
        'willBase' => $pr['will_base'] !== null ? (int) $pr['will_base'] : null,
        'statusCondition' => (string) $pr['status_condition'],
        'happiness' => $pr['happiness'] === '' ? null : $pr['happiness'],
        'loyalty' => $pr['loyalty'] === '' ? null : $pr['loyalty'],
        'hungerPercent' => $pr['hunger_percent'] !== null ? (int) $pr['hunger_percent'] : null,
        ...pokelar_pokeball_fields($pdo,$pr),
        'heldItemId' => $pr['held_item_id'] !== null ? (int) $pr['held_item_id'] : null,
        'heldItemName' => $pr['held_item_name'] ?: null,
        'heldInventoryId' => $pr['held_inventory_id'] !== null ? (int) $pr['held_inventory_id'] : null,
        'stats' => pokelar_json_decode_array($pr['stats_json'], []),
        'attrLimits' => pokelar_json_decode_array($pr['attr_limits_json'] ?? null, []),
        'socialStats' => pokelar_json_decode_array($pr['social_stats_json'] ?? null, []),
        'skills' => pokelar_filter_removed_pokemon_skills(pokelar_json_decode_array($pr['skills_json'], [])),
        'trainingPoints' => (int) $pr['training_points'],
        'progressionVersion' => pokelar_progression_version($pr),
        'pendingProgression' => pokelar_progression_state($pr)['pending'],
        'modifiers' => pokelar_json_decode_array($pr['modifiers_json'] ?? null, []),
        'typeMatchups' => pokelar_type_matchups((string) $pr['types'], pokelar_json_decode_array($pr['battle_profile_json'] ?? null)['typeOverrides'] ?? []),
        'battleProfile' => pokelar_json_decode_array($pr['battle_profile_json'] ?? null),
        '_battleMega' => (bool)$mega,
        'moves' => $moves,
        'abilities' => $abilities,
        'evolutionLine' => $pr['evolution_line'] ?: null,
        'learnsetSummary' => $pr['learnset_summary'] ?: null,
        'spriteUrl' => $scope!==null?null:($pr['sprite_url'] ?: null),
        'notes' => $pr['notes'] ?: null,
        'masterNotes' => $pr['master_notes'] ?: null,
    ];
}

/** Replace the requested set of assignees, keeping each existing permission. */
function pokelar_replace_archive_assignments(PDO $pdo, int $documentId, array $trainerIds,?string $scope=null): void
{
    if($scope!==null){
        if(!array_is_list($trainerIds)||array_filter($trainerIds,static fn($id)=>!is_int($id)||$id<1))throw new DomainException('Allenatori non validi.',400);
        pokelar_archive_validate_trainers($pdo,$trainerIds,$scope);
        pokelar_archive_guard_document($pdo,$documentId,$scope);
    }
    $ids = array_values(array_unique(array_filter(array_map('intval', $trainerIds), static fn(int $id): bool => $id > 0)));
    $delete = 'DELETE FROM archive_document_assignments WHERE document_id = ?';
    if ($ids) {
        $delete .= ' AND trainer_id NOT IN (' . implode(',', array_fill(0, count($ids), '?')) . ')';
    }
    $pdo->prepare($delete)->execute([$documentId, ...$ids]);
    $insert = $pdo->prepare(
        'INSERT INTO archive_document_assignments (document_id, trainer_id) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE document_id = VALUES(document_id)'
    );
    foreach ($ids as $id) {
        $insert->execute([$documentId, $id]);
    }
}

function pokelar_admin_roster_match(string $method,string $route):bool{
    if(in_array($route,['/admin/trainers','/admin/pokemon'],true))return in_array($method,['GET','POST'],true);
    if($method==='GET'&&$route==='/admin/pokemon/movepool')return true;
    if(preg_match('~^/admin/trainers/[1-9][0-9]*(?:/(duplicate|archive|skills|modules|pokedex|inventory|pokemon|pokemon/reorder))?$~D',$route,$m)){
        return in_array($method,match($m[1]??''){''=>['GET','PUT','DELETE'],'duplicate','inventory','pokemon'=>['POST'],'archive','pokemon/reorder'=>['PATCH'],default=>['PUT']},true);
    }
    if(preg_match('~^/admin/(inventory|pokemon)/[1-9][0-9]*(?:/(transfer|equip|duplicate))?$~D',$route,$m)){
        if(empty($m[2]))return $m[1]==='inventory'?in_array($method,['PATCH','DELETE'],true):in_array($method,['GET','PUT','DELETE'],true);
        return $method==='POST'&&($m[1]==='inventory'?in_array($m[2],['transfer','equip'],true):in_array($m[2],['transfer','duplicate'],true));
    }
    return false;
}
function pokelar_cam_admin_trainer_guard(PDO $pdo,string $scope,int $id,bool $write):array{
    $q=$pdo->prepare('SELECT * FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$id,$scope]);$r=$q->fetch();
    if(!$r)throw new DomainException('Allenatore non disponibile.',404);
    if($write){
        $q=$pdo->prepare("SELECT state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('draft','active','paused')");$q->execute([$scope]);
        foreach($q->fetchAll(PDO::FETCH_COLUMN) as $json)foreach(pokelar_json_decode_array($json)['participants']??[] as $m)
            if((int)($m['trainerId']??0)===$id)throw new DomainException('Concludi l’incontro prima di modificare la scheda.',409);
        $q=$pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE trainer_id=? AND NOT(campaign_id <=> ?) LIMIT 1');$q->execute([$id,$scope]);
        if($q->fetchColumn())throw new DomainException('Collegamenti squadra da verificare.',409);
    }
    return $r;
}
function pokelar_cam_admin_pokemon_guard(PDO $pdo,string $scope,int $id,bool $write):array{
    $q=$pdo->prepare('SELECT p.* FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.id=? AND p.campaign_id=? AND (p.trainer_id IS NULL OR t.id IS NOT NULL) FOR UPDATE');
    $q->execute([$id,$scope]);$r=$q->fetch();if(!$r)throw new DomainException('Pokémon non disponibile.',404);
    if($write){
        if($r['trainer_id']!==null)pokelar_cam_admin_trainer_guard($pdo,$scope,(int)$r['trainer_id'],true);
        $q=$pdo->prepare("SELECT state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('draft','active','paused')");$q->execute([$scope]);
        foreach($q->fetchAll(PDO::FETCH_COLUMN) as $json)foreach(pokelar_json_decode_array($json)['participants']??[] as $m)
            if((int)($m['pokemonId']??0)===$id)throw new DomainException('Concludi l’incontro prima di modificare il Pokémon.',409);
        if(($reason=pokelar_evolution_battle_block($pdo,$r))!==null)throw new DomainException($reason,409);
    }
    return $r;
}
function pokelar_cam_admin_slot_guard(PDO $pdo,string $scope,int $tid,int $reserve,int $slot,?int $exclude):void{
    $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,$tid,true);if($owner['is_archived'])throw new DomainException('Allenatore archiviato.',409);
    $q=$pdo->prepare('SELECT slot_number FROM trainer_pokemon WHERE trainer_id=? AND campaign_id=? AND is_reserve=? AND id<>?');$q->execute([$tid,$scope,$reserve,$exclude??0]);$slots=array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN));
    if((!$reserve&&count($slots)>=6)||($slot>0&&in_array($slot,$slots,true)))throw new DomainException('Squadra piena o slot occupato.',409);
}
function pokelar_cam_admin_ledger(mixed $quantity,mixed $max,mixed $used,mixed $units):void{
    $q=filter_var($quantity,FILTER_VALIDATE_INT,['options'=>['min_range'=>0,'max_range'=>2147483647]]);
    $u=filter_var($used,FILTER_VALIDATE_INT,['options'=>['min_range'=>0]]);
    $m=$max===null?null:filter_var($max,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
    if($q===false||$u===false||$m===false||!is_array($units)||!array_is_list($units)||($q===0&&($u||$units))||($m===null&&($u||$units)))throw new DomainException('Registro dosi non valido.',409);
    if(!$units){if($m!==null&&$u>=$m)throw new DomainException('Registro dosi non valido.',409);return;}
    if(count($units)!==$q)throw new DomainException('Numero esemplari e dosi incoerente.',409);
    $sum=0;foreach($units as $i=>$v){
        if(!is_array($v)||($v['unitIndex']??null)!==$i+1||($v['maxUses']??null)!==$m||!is_int($v['usedCount']??null)||$v['usedCount']<0||$v['usedCount']>=$m)throw new DomainException('Registro dosi non valido.',409);
        $sum+=$v['usedCount'];
    }
    if($sum!==$u)throw new DomainException('Totale dosi incoerente.',409);
}
// Called inside the roster transaction after the campaign and battle checks.
function pokelar_cam_prepare_pokemon_delete(PDO $pdo,string $scope,int $id):void{
    $tables=array_flip($pdo->query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()')->fetchAll(PDO::FETCH_COLUMN));
    $run=static function(string $sql)use($pdo,$scope,$id):PDOStatement{
        $q=$pdo->prepare($sql);
        $q->execute([$scope,$id]);
        return $q;
    };
    if(isset($tables['as_training_entries'])){
        $active=$run("SELECT e.id FROM as_training_entries e
            JOIN as_operations o ON o.campaign_id=e.campaign_id AND o.id=e.operation_id
            WHERE e.campaign_id=? AND e.pokemon_id=? AND o.status='started' LIMIT 1 FOR UPDATE");
        if($active->fetchColumn()!==false)throw new DomainException('Concludi l’allenamento prima di eliminare il Pokémon.',409);
        $run('DELETE FROM as_training_entries WHERE campaign_id=? AND pokemon_id=?');
    }
    if(isset($tables['location_positions'])){
        $run('DELETE r FROM location_action_requests r JOIN location_positions p
            ON p.campaign_id=r.campaign_id AND p.id=r.subject_position_id
            WHERE p.campaign_id=? AND p.pokemon_id=?');
        if($run('DELETE FROM location_positions WHERE campaign_id=? AND pokemon_id=?')->rowCount()){
            $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
        }
    }
    if(isset($tables['master_dex_target']))$run('DELETE FROM master_dex_target WHERE campaign_id=? AND trainer_pokemon_id=?');
    if(isset($tables['campaign_item_effects']))$run('DELETE FROM campaign_item_effects WHERE campaign_id=? AND pokemon_id=?');
    if(isset($tables['battle_shadow_wounds']))$run('DELETE FROM battle_shadow_wounds WHERE campaign_id=? AND pokemon_id=?');
    // Keep completed battle snapshots, item receipts and the trainer's inventory.
    // Moves, abilities and personal training history cascade with the Pokémon.
}
function pokelar_admin_roster_service(PDO $pdo,array $actor,string $method,string $route,array $body,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('Roster requires transaction');
    $args=$scope!==null?[$scope]:[];$where=$scope!==null?' AND campaign_id=?':'';
    $log=fn($action,$table,$id,$details=[])=>pokelar_log_operation($pdo,$actor,$action,$table,$id,$details,$scope!==null,$scope);
    $bundle=fn($id)=>pokelar_fetch_trainer_bundle($pdo,(int)$id,true,true,$scope);
    $card=fn($id)=>pokelar_admin_fetch_single_pokemon($pdo,(int)$id,[],$scope);
    $camPreviousOwner=null;
    if($scope!==null){
        $write=$method!=='GET';
        if(preg_match('~^/admin/trainers/([1-9][0-9]*)~D',$route,$m)){
            $tid=(int)$m[1];$trainer=pokelar_cam_admin_trainer_guard($pdo,$scope,$tid,$write);
        }
        if(preg_match('~^/admin/pokemon/([1-9][0-9]*)~D',$route,$m)){
            $pid=(int)$m[1];$camPreviousOwner=pokelar_cam_admin_pokemon_guard($pdo,$scope,$pid,$write)['trainer_id'];
        }
        if(preg_match('~^/admin/inventory/([1-9][0-9]*)~D',$route,$m)){
            $inv=(int)$m[1];$q=$pdo->prepare('SELECT i.trainer_id FROM trainer_inventory i JOIN trainers t ON t.id=i.trainer_id WHERE i.id=? AND t.campaign_id=?');$q->execute([$inv,$scope]);$owner=$q->fetchColumn();
            if(!$owner)throw new DomainException('Strumento non disponibile.',404);
            pokelar_cam_admin_trainer_guard($pdo,$scope,(int)$owner,true);
            pokelar_cam_inventory_guard($pdo,(int)$owner,$inv,$scope);
            if(str_ends_with($route,'/equip'))pokelar_cam_admin_pokemon_guard($pdo,$scope,(int)($body['pokemonId']??0),true);
        }
        foreach(['trainerId','targetTrainerId'] as $f)if(isset($body[$f])&&(int)$body[$f]>0){
            if(!is_int($body[$f]))throw new DomainException('Allenatore non valido.',400);
            $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,$body[$f],true);
            if($owner['is_archived'])throw new DomainException('Allenatore archiviato.',409);
        }
        if(isset($body['heldItemId'])&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$body['heldItemId']))throw new DomainException('Strumento non disponibile.',409);
        if(isset($body['pokeballItemId']))pokelar_pokeball_catalog_item($pdo,$body['pokeballItemId'],$scope);
        if($method==='POST'){
            if($route==='/admin/trainers'&&array_key_exists('imageUrl',$body))
                $body['imageUrl']=pokelar_cam_master_personal_image($pdo,$scope,0,$body['imageUrl'],null,'trainer_avatar');
            else unset($body['imageUrl']);
            unset($body['spriteUrl'],$body['screensaverUrl']);
        }
    }
    if ($method === 'GET' && $route === '/admin/trainers') {
        if($scope!==null){
            $q=$pdo->prepare("SELECT t.id,t.trnr_code,t.name,t.trainer_type,t.age,t.rank_label,t.is_archived,t.hp_current,t.hp_max,t.will_current,t.will_max,t.pokedollars,
                (SELECT COUNT(*) FROM trainer_pokemon p WHERE p.trainer_id=t.id AND p.campaign_id=t.campaign_id AND p.is_reserve=0) team_count,
                (SELECT COUNT(*) FROM trainer_pokemon p WHERE p.trainer_id=t.id AND p.campaign_id=t.campaign_id AND p.is_reserve=1) reserve_count,
                (SELECT COUNT(*) FROM trainer_inventory i WHERE i.trainer_id=t.id) inventory_count,
                (SELECT COUNT(*) FROM trainer_pokedex d WHERE d.trainer_id=t.id AND d.caught=1) dex_caught_count,
                (SELECT GROUP_CONCAT(u.email SEPARATOR ', ') FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id WHERE m.campaign_id=t.campaign_id AND m.trainer_id=t.id AND m.status='active' AND u.status='active') linked_emails
                FROM trainers t WHERE t.campaign_id=? ORDER BY t.is_archived,t.trainer_type,t.name");
            $q->execute([$scope]);return [200,['ok'=>true,'trainers'=>$q->fetchAll()]];
        }
        $rows = $pdo->query(
            'SELECT t.*,
                    (SELECT COUNT(*) FROM trainer_pokemon tp WHERE tp.trainer_id = t.id AND tp.is_reserve = 0) AS team_count,
                    (SELECT COUNT(*) FROM trainer_pokemon tp WHERE tp.trainer_id = t.id AND tp.is_reserve = 1) AS reserve_count,
                    (SELECT COUNT(*) FROM trainer_inventory ti WHERE ti.trainer_id = t.id) AS inventory_count,
                    (SELECT COUNT(*) FROM trainer_pokedex td WHERE td.trainer_id = t.id AND td.caught = 1) AS dex_caught_count,
                    (SELECT GROUP_CONCAT(au.email SEPARATOR \', \') FROM app_users au WHERE au.trainer_id = t.id AND au.status = \'active\') AS linked_emails
             FROM trainers t
             ORDER BY t.is_archived ASC, t.trainer_type ASC, t.name ASC'
        )->fetchAll();
        return [200,['ok' => true, 'trainers' => $rows]];
    }

    if ($method === 'GET' && preg_match('#^/admin/trainers/(\d+)$#', $route, $m)) {
        $tid = (int) $m[1];
        $bundle = $bundle($tid);
        if (!$bundle) {
            return [404,['ok' => false, 'error' => 'Allenatore non trovato.']];
        }
        $uStmt = $pdo->prepare($scope===null?'SELECT id, email, display_name, role, status, last_login_at FROM app_users WHERE trainer_id = ? ORDER BY email ASC':
            'SELECT u.id,u.email,u.display_name,m.campaign_role AS role,m.status,u.last_login_at FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id WHERE m.trainer_id=? AND m.campaign_id=? ORDER BY u.email');
        $uStmt->execute([$tid,...$args]);
        $bundle['linkedUsers'] = $uStmt->fetchAll();
        return [200,['ok' => true, 'trainer' => $bundle]];
    }

    if ($method === 'POST' && $route === '/admin/trainers') {
        
        $name = trim((string) ($body['name'] ?? ''));
        if ($name === '') {
            return [400,['ok' => false, 'error' => 'Il nome dell\'allenatore è obbligatorio.']];
        }
        $trnrCode = strtoupper(trim((string) ($body['trnrCode'] ?? '')));
        if ($trnrCode === '') {
            $trnrCode = 'TRNR-' . strtoupper(substr(pokelar_slug($name, 'AG', 0), 0, 12)) . '-' . random_int(100, 999);
        }
        $tType = ($body['trainerType'] ?? 'PG') === 'PNG' ? 'PNG' : 'PG';
        $stats = is_array($body['stats'] ?? null) ? $body['stats'] : [];
        $social = is_array($body['socialStats'] ?? null) ? $body['socialStats'] : [];

        
        try {
            $ins = $pdo->prepare(
                'INSERT INTO trainers (
                   trnr_code, name, trainer_type, age, rank_label, nature, concept, image_url,
                   hp_current, hp_max, will_current, will_max, pokedollars,
                   strength, dexterity, vitality, special, insight, accuracy,
                   tough, cool, beauty, cute, clever,
                   specializations_json, public_notes, notes'.($scope!==null?',campaign_id':'').'
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
            );
            $ins->execute([
                $trnrCode,
                $name,
                $tType,
                isset($body['age']) && $body['age'] !== '' ? (string) $body['age'] : null,
                isset($body['rank']) && $body['rank'] !== '' ? (string) $body['rank'] : 'Principiante',
                isset($body['nature']) && $body['nature'] !== '' ? (string) $body['nature'] : null,
                isset($body['concept']) && $body['concept'] !== '' ? (string) $body['concept'] : null,
                isset($body['imageUrl']) && $body['imageUrl'] !== '' ? (string) $body['imageUrl'] : null,
                (int) ($body['hpCurrent'] ?? 4),
                max(1, (int) ($body['hpMax'] ?? 4)),
                (int) ($body['willCurrent'] ?? 4),
                max(1, (int) ($body['willMax'] ?? 4)),
                (int) ($body['pokedollars'] ?? 0),
                max(1, (int) ($stats['strength'] ?? 1)),
                max(1, (int) ($stats['dexterity'] ?? 1)),
                max(1, (int) ($stats['vitality'] ?? 1)),
                max(1, (int) ($stats['special'] ?? 1)),
                max(1, (int) ($stats['insight'] ?? 1)),
                max(1, (int) ($stats['accuracy'] ?? 1)),
                max(1, (int) ($social['tough'] ?? 1)),
                max(1, (int) ($social['cool'] ?? 1)),
                max(1, (int) ($social['beauty'] ?? 1)),
                max(1, (int) ($social['cute'] ?? 1)),
                max(1, (int) ($social['clever'] ?? 1)),
                pokelar_json_encode_nullable($body['specializations'] ?? []),
                isset($body['publicNotes']) && $body['publicNotes'] !== '' ? (string) $body['publicNotes'] : null,
                isset($body['masterNotes']) && $body['masterNotes'] !== '' ? (string) $body['masterNotes'] : null,...$args,
            ]);
            $newId = (int) $pdo->lastInsertId();

            $moduleConfig = is_array($body['pokelarConfig'] ?? null) ? $body['pokelarConfig'] : [
                'installableModuleIds' => ['DEX'],
                'installedSlots' => ['DEX', '', ''],
                'dexLevel' => 1,
            ];
            pokelar_admin_store_trainer_modules($pdo,$newId,$moduleConfig,$scope);

            if (is_array($body['skillList'] ?? null)) {
                pokelar_admin_insert_trainer_skills($pdo, $newId, $body['skillList']);
            }
            
        } catch (Throwable $error) {
            
            throw $error;
        }
        $log('create_trainer', 'trainers', (string) $newId, ['name' => $name, 'trnrCode' => $trnrCode, 'type' => $tType]);
        return [201,['ok' => true, 'trainerId' => $newId, 'trainer' => $bundle($newId)]];
    }

    if ($method === 'PUT' && preg_match('#^/admin/trainers/(\d+)$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $ts = is_array($body['trainerStatus'] ?? null) ? $body['trainerStatus'] : $body;
        $stats = is_array($ts['stats'] ?? null) ? $ts['stats'] : [];
        $social = is_array($ts['socialStats'] ?? null) ? $ts['socialStats'] : [];

        $name = trim((string) ($ts['name'] ?? ''));
        if ($name === '') {
            return [400,['ok' => false, 'error' => 'Il nome dell\'allenatore non può essere vuoto.']];
        }
        $trnrCode = strtoupper(trim((string) ($ts['trnrCode'] ?? $body['trnrCode'] ?? '')));
        if ($trnrCode === '') {
            return [400,['ok' => false, 'error' => 'Il codice TRNR è obbligatorio.']];
        }
        $tType = ($ts['trainerType'] ?? $body['trainerType'] ?? 'PG') === 'PNG' ? 'PNG' : 'PG';

        if($scope!==null){
            $q=$pdo->prepare('SELECT trainer_type,image_url,screensaver_url FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$tid,$scope]);$old=$q->fetch();
            if($tType!==$old['trainer_type']){
                $q=$pdo->prepare('SELECT 1 FROM campaign_memberships WHERE campaign_id=? AND trainer_id=? LIMIT 1');$q->execute([$scope,$tid]);
                if($q->fetchColumn())throw new DomainException('Rimuovi prima i collegamenti alla scheda.',409);
            }
            $ts['imageUrl']=pokelar_cam_master_personal_image($pdo,$scope,$tid,$ts['imageUrl']??null,$old['image_url'],'trainer_avatar');
            $ts['screensaverUrl']=pokelar_cam_master_personal_image($pdo,$scope,$tid,$ts['screensaverUrl']??null,$old['screensaver_url'],'screensaver');
        }
        $upd = $pdo->prepare(
            'UPDATE trainers SET
               trnr_code = ?, name = ?, trainer_type = ?, age = ?, rank_label = ?, nature = ?, concept = ?, image_url = ?,
               hp_current = ?, hp_max = ?, will_current = ?, will_max = ?, pokedollars = ?,
               strength = ?, dexterity = ?, vitality = ?, special = ?, insight = ?, accuracy = ?,
               tough = ?, cool = ?, beauty = ?, cute = ?, clever = ?,
               specializations_json = ?, public_notes = ?, notes = ?, screensaver_url = ?
             WHERE id = ?'.$where
        );
        $upd->execute([
            $trnrCode,
            $name,
            $tType,
            isset($ts['age']) && $ts['age'] !== '' ? (string) $ts['age'] : null,
            isset($ts['rank']) && $ts['rank'] !== '' ? (string) $ts['rank'] : null,
            isset($ts['nature']) && $ts['nature'] !== '' ? (string) $ts['nature'] : null,
            isset($ts['concept']) && $ts['concept'] !== '' ? (string) $ts['concept'] : null,
            isset($ts['imageUrl']) && $ts['imageUrl'] !== '' ? (string) $ts['imageUrl'] : null,
            max(0, (int) ($ts['hpCurrent'] ?? 4)),
            max(1, (int) ($ts['hpMax'] ?? 4)),
            max(0, (int) ($ts['willCurrent'] ?? 4)),
            max(1, (int) ($ts['willMax'] ?? 4)),
            (int) ($ts['pokedollars'] ?? 0),
            max(0, (int) ($stats['strength'] ?? 1)),
            max(0, (int) ($stats['dexterity'] ?? 1)),
            max(0, (int) ($stats['vitality'] ?? 1)),
            max(0, (int) ($stats['special'] ?? 1)),
            max(0, (int) ($stats['insight'] ?? 1)),
            max(0, (int) ($stats['accuracy'] ?? 1)),
            max(0, (int) ($social['tough'] ?? 1)),
            max(0, (int) ($social['cool'] ?? 1)),
            max(0, (int) ($social['beauty'] ?? 1)),
            max(0, (int) ($social['cute'] ?? 1)),
            max(0, (int) ($social['clever'] ?? 1)),
            pokelar_json_encode_nullable($ts['specializations'] ?? []),
            isset($ts['publicNotes']) && $ts['publicNotes'] !== '' ? (string) $ts['publicNotes'] : null,
            isset($ts['masterNotes']) && $ts['masterNotes'] !== '' ? (string) $ts['masterNotes'] : null,
            isset($ts['screensaverUrl']) && $ts['screensaverUrl'] !== '' ? (string) $ts['screensaverUrl'] : null,$tid,...$args,
        ]);

        pokelar_device_initialize_trainer($pdo,$tid,$scope);
        $log('update_trainer', 'trainers', (string) $tid, ['name' => $name, 'trnrCode' => $trnrCode]);
        return [200,['ok' => true, 'trainer' => $bundle($tid)]];
    }

    if ($method === 'POST' && preg_match('#^/admin/trainers/(\d+)/duplicate$#', $route, $m)) {
        $srcId = (int) $m[1];
        $src = $pdo->prepare('SELECT * FROM trainers WHERE id = ? LIMIT 1');
        $src->execute([$srcId]);
        $t = $src->fetch();
        if (!$t) {
            return [404,['ok' => false, 'error' => 'Allenatore sorgente non trovato.']];
        }
        $newCode = substr($t['trnr_code'] . '-COPY-' . random_int(10, 99), 0, 64);
        $newName = $t['name'] . ' (Copia)';

        
        try {
            $ins = $pdo->prepare(
                'INSERT INTO trainers (
                   trnr_code, name, trainer_type, age, rank_label, nature, concept, image_url,
                   hp_current, hp_max, will_current, will_max, pokedollars,
                   strength, dexterity, vitality, special, insight, accuracy,
                   tough, cool, beauty, cute, clever,
                   specializations_json, public_notes, notes'.($scope!==null?',campaign_id':'').'
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
            );
            $ins->execute([
                $newCode, $newName, $t['trainer_type'], $t['age'], $t['rank_label'], $t['nature'], $t['concept'], $t['image_url'],
                $t['hp_max'], $t['hp_max'], $t['will_max'], $t['will_max'], $t['pokedollars'],
                $t['strength'], $t['dexterity'], $t['vitality'], $t['special'], $t['insight'], $t['accuracy'],
                $t['tough'], $t['cool'], $t['beauty'], $t['cute'], $t['clever'],
                $t['specializations_json'], $t['public_notes'], $t['notes'],...$args,
            ]);
            $newId = (int) $pdo->lastInsertId();

            $sks = $pdo->prepare('SELECT * FROM trainer_skills WHERE trainer_id = ?');
            $sks->execute([$srcId]);
            $skIns = $pdo->prepare('INSERT INTO trainer_skills (trainer_id, skill_key, skill_name, category, base_attr_name, base_attr_val, value) VALUES (?, ?, ?, ?, ?, ?, ?)');
            foreach ($sks->fetchAll() as $s) {
                $skIns->execute([$newId, $s['skill_key'], $s['skill_name'], $s['category'], $s['base_attr_name'], $s['base_attr_val'], $s['value']]);
            }

            $mods = $pdo->prepare('SELECT * FROM trainer_modules WHERE trainer_id = ?');
            $mods->execute([$srcId]);
            $modIns = $pdo->prepare('INSERT INTO trainer_modules (trainer_id, module_id, is_unlocked, level, equipped_slot) VALUES (?, ?, ?, ?, ?)');
            foreach ($mods->fetchAll() as $md) {
                $modIns->execute([$newId, $md['module_id'], $md['is_unlocked'], $md['level'], $md['equipped_slot']]);
            }

            
            pokelar_device_initialize_trainer($pdo,$newId,$scope);
            $log('duplicate_trainer', 'trainers', (string) $newId, ['sourceId' => $srcId]);
            return [201,['ok' => true, 'trainerId' => $newId, 'trainer' => $bundle($newId)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            return [500,['ok' => false, 'error' => 'Duplicazione allenatore fallita: ' . $e->getMessage()]];
        }
    }

    if ($method === 'PATCH' && preg_match('#^/admin/trainers/(\d+)/archive$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $arch = !empty($body['isArchived']) ? 1 : 0;
        $pdo->prepare('UPDATE trainers SET is_archived = ? WHERE id = ?'.$where)->execute([$arch,$tid,...$args]);
        $log($arch ? 'archive_trainer' : 'unarchive_trainer', 'trainers', (string) $tid);
        return [200,['ok' => true, 'isArchived' => (bool) $arch]];
    }

    if ($method === 'DELETE' && preg_match('#^/admin/trainers/(\d+)$#', $route, $m)) {
        $tid = (int) $m[1];
        if($scope===null || ($actor['role']??null)!=='master')throw new DomainException('Apri la campagna come Master.',403);
        try{
            $result=pokelar_delete_trainer($pdo,$scope,$trainer,$body);
        }catch(PDOException $e){
            if((int)($e->errorInfo[1]??0)!==1451)throw $e;
            throw new DomainException('Eliminazione annullata. Un collegamento alla scheda è ancora in uso.',409);
        }
        $log('delete_trainer','trainers',(string)$tid,$result);
        return [200,['ok'=>true]+$result];
    }

    if ($method === 'PUT' && preg_match('#^/admin/trainers/(\d+)/skills$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $skillList = is_array($body['skillList'] ?? null) ? $body['skillList'] : [];
        
        try {
            $pdo->prepare('DELETE FROM trainer_skills WHERE trainer_id = ?')->execute([$tid]);
            pokelar_admin_insert_trainer_skills($pdo, $tid, $skillList);
            if (array_key_exists('specializations', $body)) {
                $pdo->prepare('UPDATE trainers SET specializations_json = ? WHERE id = ?'.$where)
                    ->execute([pokelar_json_encode_nullable($body['specializations']),$tid,...$args]);
            }
            
            $log('update_trainer_skills', 'trainers', (string) $tid);
            return [200,['ok' => true, 'trainer' => $bundle($tid)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            return [500,['ok' => false, 'error' => $e->getMessage()]];
        }
    }

    if ($method === 'PUT' && preg_match('#^/admin/trainers/(\d+)/modules$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $cfgMod = is_array($body['pokelarConfig'] ?? null) ? $body['pokelarConfig'] : $body;
        
        try {
            pokelar_lock_trainer_inventory($pdo,$tid,$scope);
            pokelar_admin_store_trainer_modules($pdo,$tid,$cfgMod,$scope);
            
            $log('update_trainer_modules', 'trainers', (string) $tid);
            return [200,['ok' => true, 'trainer' => $bundle($tid)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            error_log('Pokelar module update failed: ' . get_class($e));
            return [500,['ok' => false, 'error' => 'Aggiornamento moduli non completato.']];
        }
    }

    if ($method === 'PUT' && preg_match('#^/admin/trainers/(\d+)/pokedex$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $entries = is_array($body['entries'] ?? null) ? $body['entries'] : [];
        $st = $pdo->prepare(
            'INSERT INTO trainer_pokedex (trainer_id, species_id, seen, caught, notes)
             VALUES (?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE seen = VALUES(seen), caught = VALUES(caught), notes = VALUES(notes)'
        );
        foreach ($entries as $e) {
            $spId = isset($e['speciesId']) ? (int) $e['speciesId'] : 0;
            if ($spId <= 0) {
                continue;
            }
            $st->execute([
                $tid,
                $spId,
                !empty($e['seen']) ? 1 : 0,
                !empty($e['caught']) ? 1 : 0,
                isset($e['notes']) && trim((string) $e['notes']) !== '' ? trim((string) $e['notes']) : null,
            ]);
        }
        $log('update_trainer_pokedex', 'trainers', (string) $tid, ['count' => count($entries)]);
        return [200,['ok' => true, 'trainer' => $bundle($tid)]];
    }

    // =========================================================================
    // 5. INVENTARIO ALLENATORE (atomico per singolo slot)
    // =========================================================================
    if ($method === 'POST' && preg_match('#^/admin/trainers/(\d+)/inventory$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $itemName = trim((string) ($body['name'] ?? $body['itemName'] ?? ''));
        if ($itemName === '') {
            return [400,['ok' => false, 'error' => 'Nome strumento obbligatorio.']];
        }
        $sec = strtoupper((string) ($body['section'] ?? 'BORSA'));
        if (!in_array($sec, ['BORSA', 'HEALING', 'TASCA'], true)) {
            $sec = 'BORSA';
        }
        
        try {
            pokelar_lock_trainer_inventory($pdo,$tid,$scope);
            $maxSlotSt = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
            $maxSlotSt->execute([$tid, $sec]);
            $slotIndex = isset($body['slotIndex']) && (int) $body['slotIndex'] > 0
                ? (int) $body['slotIndex']
                : (int) $maxSlotSt->fetchColumn();

            $itemId = isset($body['itemId']) && is_numeric($body['itemId']) ? (int) $body['itemId'] : null;
            if($scope!==null){
                $fi=$pdo->prepare('SELECT i.id,i.name,i.category,i.description,i.default_max_uses,i.is_stackable FROM items i WHERE '.pokelar_item_scope_sql('i','?').' AND (i.id=? OR (? IS NULL AND LOWER(i.name)=LOWER(?)))');
                $fi->execute([$scope,$itemId,$itemId,$itemName]);$models=$fi->fetchAll();
                if(count($models)!==1)throw new DomainException('Seleziona un modello univoco del catalogo locale o ufficiale.',409);
                $foundItem=$models[0];$body['category']=$foundItem['category'];
                if(!$foundItem['is_stackable']&&(int)($body['quantity']??1)>1)throw new DomainException('Strumento non impilabile.',409);
                pokelar_cam_admin_ledger($body['quantity']??1,$body['maxUses']??$foundItem['default_max_uses'],$body['usedCount']??0,$body['units']??[]);
            }else{
                $fi=$pdo->prepare('SELECT id,name,category,description,image_url,default_max_uses FROM items WHERE id=? OR LOWER(name)=LOWER(?) ORDER BY id=? DESC LIMIT 1');
                $fi->execute([$itemId,$itemName,$itemId]);$foundItem=$fi->fetch()?:[];
            }
            $itemId = isset($foundItem['id']) ? (int) $foundItem['id'] : null;

            $ins = $pdo->prepare(
                'INSERT INTO trainer_inventory (trainer_id, item_id, section, slot_index, item_name, category, description, quantity, max_uses, used_count, units_json, image_url)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $ins->execute([
                $tid,
                $itemId,
                $sec,
                $slotIndex,
                $itemName,
                $body['category'] ?? $foundItem['category'] ?? 'Strumento Base',
                $body['description'] ?? $foundItem['description'] ?? '',
                max(0, (int) ($body['quantity'] ?? 1)),
                isset($body['maxUses']) && $body['maxUses'] !== '' ? (int) $body['maxUses'] : ($foundItem['default_max_uses'] ?? null),
                max(0, (int) ($body['usedCount'] ?? 0)),
                pokelar_json_encode_nullable($body['units'] ?? null),
                $scope!==null?null:($body['imageUrl'] ?? $foundItem['image_url'] ?? null),
            ]);
            $invId = (int) $pdo->lastInsertId();
            $log('add_trainer_inventory', 'trainer_inventory', (string) $invId, ['trainerId' => $tid, 'itemName' => $itemName]);
            
        } catch (Throwable $error) {
            
            throw $error;
        }
        return [201,['ok' => true, 'inventoryId' => $invId, 'trainer' => $bundle($tid)]];
    }

    if ($method === 'PATCH' && preg_match('#^/admin/inventory/(\d+)$#', $route, $m)) {
        $invId = (int) $m[1];
        
        $cur = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? LIMIT 1');
        $cur->execute([$invId]);
        $row = $cur->fetch();
        if (!$row) {
            return [404,['ok' => false, 'error' => 'Oggetto inventario non trovato.']];
        }
        
        try {
            pokelar_lock_trainer_inventory($pdo,(int)$row['trainer_id'],$scope);
            $locked = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
            $locked->execute([$invId,(int)$row['trainer_id']]);
            $row = $locked->fetch();
            if (!$row) throw new DomainException('Oggetto inventario non disponibile.',404);
            if (isset($body['quantityDelta'])) {
                $delta = (int) $body['quantityDelta'];
                if (abs($delta) !== 1) {
                    return [400,['ok' => false, 'error' => 'Variazione di quantità non valida.']];
                }
                if ($delta<0) pokelar_inventory_require_free($pdo,$row,1,$scope);
                $change = $pdo->prepare(
                    "UPDATE trainer_inventory ti LEFT JOIN items i ON i.id = ti.item_id
                     SET ti.quantity = ti.quantity + ?
                     WHERE ti.id = ? AND ti.quantity + ? BETWEEN 1 AND 2147483647
                       AND (COALESCE(i.is_stackable, 1) = 1 OR ? < 0)
                       AND ti.max_uses IS NULL AND ti.used_count = 0
                       AND (ti.units_json IS NULL OR ti.units_json = '[]')"
                );
                $change->execute([$delta, $invId, $delta, $delta]);
                if (!$change->rowCount()) {
                    return [409,['ok' => false, 'error' => 'Quantità non modificabile per questo strumento.']];
                }
                $log('update_inventory', 'trainer_inventory', (string) $invId);
                
                return [200,['ok' => true, 'trainer' => $bundle((int) $row['trainer_id'])]];
            }
            $assigned = pokelar_inventory_reserved($pdo,$invId,0,$scope);
            if($scope!==null){
                if($assigned&&array_intersect(['quantity','maxUses','usedCount','units','name','category'],array_keys($body)))throw new DomainException('Rimuovi prima gli strumenti assegnati.',409);
                pokelar_cam_admin_ledger($body['quantity']??(int)$row['quantity'],array_key_exists('maxUses',$body)?$body['maxUses']:$row['max_uses'],
                    $body['usedCount']??(int)$row['used_count'],$body['units']??pokelar_json_decode_array($row['units_json']));
                if(isset($body['quantity'])&&(int)$body['quantity']>1&&$row['item_id']!==null){
                    $q=$pdo->prepare('SELECT is_stackable FROM items WHERE id=?');$q->execute([$row['item_id']]);if(!(bool)$q->fetchColumn())throw new DomainException('Strumento non impilabile.',409);
                }
                unset($body['imageUrl']);
            }
            if ($assigned && ((array_key_exists('quantity',$body) && (int)$body['quantity']<$assigned) ||
                (array_key_exists('name',$body) && trim((string)$body['name'])!==$row['item_name']))) {
                throw new DomainException('Rimuovi l’assegnazione prima di modificare gli esemplari equipaggiati.',409);
            }
            if (array_key_exists('quantity',$body) && (int)$body['quantity']<1 && ($scope===null&&pokelar_mega_inventory_locked($pdo,$invId))) {
                return [409,['ok'=>false,'error'=>'La Megapietra resta equipaggiata durante la lotta.']];
            }
            $sec = array_key_exists('section', $body) && in_array(strtoupper((string) $body['section']), ['BORSA', 'HEALING', 'TASCA'], true)
                ? strtoupper((string) $body['section'])
                : (string) $row['section'];
            $upd = $pdo->prepare(
                'UPDATE trainer_inventory SET
                   section = ?, item_name = ?, category = ?, description = ?,
                   quantity = ?, max_uses = ?, used_count = ?, units_json = ?, image_url = ?
                 WHERE id = ?'
            );
            $upd->execute([
                $sec,
                array_key_exists('name', $body) ? trim((string) $body['name']) : $row['item_name'],
                array_key_exists('category', $body) ? (string) $body['category'] : $row['category'],
                array_key_exists('description', $body) ? (string) $body['description'] : $row['description'],
                array_key_exists('quantity', $body) ? max(0, (int) $body['quantity']) : (int) $row['quantity'],
                array_key_exists('maxUses', $body) ? ($body['maxUses'] !== null && $body['maxUses'] !== '' ? (int) $body['maxUses'] : null) : $row['max_uses'],
                array_key_exists('usedCount', $body) ? max(0, (int) $body['usedCount']) : (int) $row['used_count'],
                array_key_exists('units', $body) ? pokelar_json_encode_nullable($body['units']) : $row['units_json'],
                array_key_exists('imageUrl', $body) ? ($body['imageUrl'] ?: null) : $row['image_url'],
                $invId,
            ]);
            $log('update_inventory', 'trainer_inventory', (string) $invId);
            
            return [200,['ok' => true, 'trainer' => $bundle((int) $row['trainer_id'])]];
        } catch (DomainException $error) {
            if($scope!==null)throw $error;
            
            return [$error->getCode() ?: 400,['ok'=>false,'error'=>$error->getMessage()]];
        } catch (Throwable $error) {
            
            throw $error;
        }
    }

    if ($method === 'DELETE' && preg_match('#^/admin/inventory/(\d+)$#', $route, $m)) {
        $invId = (int) $m[1];
        $cur = $pdo->prepare('SELECT trainer_id FROM trainer_inventory WHERE id = ? LIMIT 1');
        $cur->execute([$invId]);
        $tid = $cur->fetchColumn();
        if (!$tid) return [404,['ok'=>false,'error'=>'Oggetto inventario non trovato.']];
        
        try {
            pokelar_lock_trainer_inventory($pdo,(int)$tid,$scope);
            $locked = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
            $locked->execute([$invId,(int)$tid]);
            $row = $locked->fetch();
            if (!$row) throw new DomainException('Oggetto inventario non disponibile.',404);
            if (pokelar_inventory_reserved($pdo,$invId,0,$scope)) throw new DomainException('Rimuovi l’assegnazione prima di eliminare lo strumento.',409);
            if (($scope===null&&pokelar_mega_inventory_locked($pdo,$invId))) return [409,['ok'=>false,'error'=>'La Megapietra resta equipaggiata durante la lotta.']];
            $pdo->prepare('DELETE FROM trainer_inventory WHERE id = ?')->execute([$invId]);
            $log('delete_inventory', 'trainer_inventory', (string) $invId);
            
            return [200,['ok' => true, 'trainer' => $tid ? $bundle((int) $tid) : null]];
        } catch (DomainException $error) {
            if($scope!==null)throw $error;
            
            return [$error->getCode() ?: 400,['ok'=>false,'error'=>$error->getMessage()]];
        } catch (Throwable $error) {
            
            throw $error;
        }
    }

    if ($method === 'POST' && preg_match('#^/admin/inventory/(\d+)/transfer$#', $route, $m)) {
        $invId = (int) $m[1];
        
        $targetTrainerId = (int) ($body['targetTrainerId'] ?? 0);
        if ($targetTrainerId <= 0) {
            return [400,['ok' => false, 'error' => 'Allenatore destinatario mancante.']];
        }
        $cur = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? LIMIT 1');
        $cur->execute([$invId]);
        $row = $cur->fetch();
        if (!$row) {
            return [404,['ok' => false, 'error' => 'Oggetto non trovato.']];
        }
        
        try {
            $owners = array_values(array_unique([(int)$row['trainer_id'], $targetTrainerId]));
            sort($owners, SORT_NUMERIC);
            foreach ($owners as $owner) pokelar_lock_trainer_inventory($pdo,$owner,$scope);
            $locked = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
            $locked->execute([$invId,(int)$row['trainer_id']]);
            $row = $locked->fetch();
            if (!$row) throw new DomainException('Oggetto inventario non disponibile.',404);
            if (pokelar_inventory_reserved($pdo,$invId,0,$scope)) throw new DomainException('Rimuovi l’assegnazione prima di trasferire la riga.',409);
            $maxSlotSt = $pdo->prepare('SELECT COALESCE(MAX(slot_index), 0) + 1 FROM trainer_inventory WHERE trainer_id = ? AND section = ?');
            $maxSlotSt->execute([$targetTrainerId, $row['section']]);
            $nextSlot = (int) $maxSlotSt->fetchColumn();

            if (($scope===null&&pokelar_mega_inventory_locked($pdo,$invId))) return [409,['ok'=>false,'error'=>'La Megapietra resta equipaggiata durante la lotta.']];
            $pdo->prepare('UPDATE trainer_inventory SET trainer_id = ?, slot_index = ? WHERE id = ?')
                ->execute([$targetTrainerId, $nextSlot, $invId]);
            $log('transfer_inventory', 'trainer_inventory', (string) $invId, [
                'fromTrainer' => (int) $row['trainer_id'],
                'toTrainer' => $targetTrainerId,
            ]);
            
            return [200,['ok' => true]];
        } catch (DomainException $error) {
            if($scope!==null)throw $error;
            
            return [$error->getCode() ?: 400,['ok'=>false,'error'=>$error->getMessage()]];
        } catch (Throwable $error) {
            
            throw $error;
        }
    }

    if ($method === 'POST' && preg_match('#^/admin/inventory/(\d+)/equip$#', $route, $m)) {
        $invId = (int) $m[1];
        
        $tpId = (int) ($body['pokemonId'] ?? 0);
        if ($tpId <= 0) {
            return [400,['ok' => false, 'error' => 'ID Pokémon target mancante.']];
        }
        $cur = $pdo->prepare('SELECT * FROM trainer_inventory WHERE id = ? LIMIT 1');
        $cur->execute([$invId]);
        $inv = $cur->fetch();
        if (!$inv) {
            return [404,['ok' => false, 'error' => 'Oggetto non trovato.']];
        }
        
        try {
            pokelar_set_held_inventory($pdo,(int)$inv['trainer_id'],$tpId,$invId,$scope);
            
        } catch (DomainException $error) {
            if($scope!==null)throw $error;
            
            return [$error->getCode() ?: 400,['ok'=>false,'error'=>$error->getMessage()]];
        } catch (Throwable $error) {
            
            throw $error;
        }
        $log('equip_held_item', 'trainer_pokemon', (string) $tpId, ['itemName' => $inv['item_name']]);
        return [200,['ok' => true, 'trainer' => $bundle((int) $inv['trainer_id'])]];
    }

    // =========================================================================
    // 6. POKÉMON INDIVIDUALI (Pokérole 3.0)
    // =========================================================================
    if ($method === 'GET' && $route === '/admin/pokemon') {
        $q=$pdo->prepare('SELECT tp.id FROM trainer_pokemon tp LEFT JOIN trainers t ON t.id=tp.trainer_id'.
            ($scope!==null?' AND t.campaign_id=tp.campaign_id WHERE tp.campaign_id=? AND (tp.trainer_id IS NULL OR t.id IS NOT NULL)':'').
            ' ORDER BY t.name ASC,tp.is_reserve ASC,tp.slot_number ASC,tp.id ASC');
        $q->execute($args);$rows=$q->fetchAll();
        $list = [];
        foreach ($rows as $r) {
            $list[] = $card((int) $r['id']);
        }
        return [200,['ok' => true, 'pokemon' => $list]];
    }

    if ($method === 'GET' && $route === '/admin/pokemon/movepool') {
        $species = pokelar_progression_species($pdo, (int) ($_GET['speciesId'] ?? 0));
        if (!$species) return [404,['ok'=>false,'error'=>'Specie o forma non disponibile.']];
        return [200,['ok'=>true,'moves'=>array_values(pokelar_species_move_pool($pdo, $species))]];
    }

    if ($method === 'GET' && preg_match('#^/admin/pokemon/(\d+)$#', $route, $m)) {
        $pk = $card((int) $m[1]);
        if (!$pk) {
            return [404,['ok' => false, 'error' => 'Pokémon non trovato.']];
        }
        return [200,['ok' => true, 'pokemon' => $pk]];
    }

    if ($method === 'POST' && ($route === '/admin/pokemon' || preg_match('#^/admin/trainers/(\d+)/pokemon$#', $route, $m))) {
        
        $automatic = ($body['autoGenerate'] ?? false) === true;
        if ($automatic && $route === '/admin/pokemon' && isset($body['trainerId']) &&
            (!is_int($body['trainerId']) || $body['trainerId'] < 1)) {
            return [400,['ok'=>false, 'error'=>'Allenatore non valido.']];
        }
        $tid = $route === '/admin/pokemon' ? ((int) ($body['trainerId'] ?? 0) ?: null) : (int) $m[1];
        if($scope!==null&&$tid!==null)pokelar_cam_admin_trainer_guard($pdo,$scope,$tid,true);
        $speciesId = isset($body['speciesId']) && is_numeric($body['speciesId'])
            ? (int) $body['speciesId']
            : pokelar_resolve_species_id($pdo, $body['dexNumber'] ?? null, (string) ($body['species'] ?? $body['name'] ?? ''));

        $species = pokelar_progression_species($pdo, $speciesId);
        $rank = $automatic && !is_string($body['rank'] ?? null) ? '' : (string) ($body['rank'] ?? 'Starter');
        $rankIndex = pokelar_rank_index($rank);
        if ($automatic) {
            $name = is_string($body['name'] ?? null) ? trim($body['name']) : '';
            if ($name === '' || !is_int($body['speciesId'] ?? null) || !$species || $rankIndex === null) {
                return [400,['ok'=>false, 'error'=>'Indica il nome e scegli una specie o forma dal catalogo e un rango valido.']];
            }
            $rank = POKELAR_RANKS[$rankIndex]['name'];
            try {
                $body = ['name'=>$name, 'rank'=>$rank] + pokelar_generate_initial_pokemon($pdo, $species, $rankIndex);
            } catch (DomainException $error) {
            if($scope!==null)throw $error;
                return [400,['ok'=>false, 'error'=>$error->getMessage()]];
            }
        }

        if ($speciesId !== null) {
            $body = pokelar_admin_inherit_species($pdo, $body, $speciesId);
        }
        $rawStats = is_array($body['stats'] ?? null) ? $body['stats'] : [];
        $body['stats'] = array_filter($rawStats, static fn($value) => $value !== null && $value !== '') +
            array_fill_keys(['str','dex','vit','spe','ins'], 1);
        $social = is_array($body['socialStats'] ?? null) ? $body['socialStats'] : [];
        foreach (['tough'=>'tou','cool'=>'coo','beauty'=>'bea','cute'=>'cut','clever'=>'cle'] as $key => $short) {
            $social[$key] = $social[$key] ?? $social[$short] ?? $rawStats[$short] ?? 1;
        }
        $body['socialStats'] = $social;
        try {
            pokelar_assert_pokemon_skill_input($body['skills'] ?? []);
            if (array_key_exists('happiness',$body)) $body['happiness']=pokelar_mc08_happiness($body['happiness']);
        }
        catch (DomainException $error) {
            if ($scope!==null) throw $error;
            return [400,['ok'=>false,'error'=>$error->getMessage()]];
        }
        $profile = is_array($body['battleProfile'] ?? null) ? $body['battleProfile'] : [];
        $derived = pokelar_pokemon_derived([
            'stats_json' => pokelar_json_encode_nullable($body['stats']),
            'social_stats_json' => pokelar_json_encode_nullable($social),
            'skills_json' => pokelar_json_encode_nullable($body['skills'] ?? []),
            'rank_label' => $rank,
            'hp_base' => is_numeric($body['hpBase'] ?? null) ? (int) $body['hpBase'] : null,
            'battle_profile_json' => pokelar_json_encode_nullable($profile),
        ], $species, pokelar_defense_mode($pdo,$scope));
        try {
            $pool = null;
            if ($automatic) {
                $pool = pokelar_species_move_pool($pdo, $species);
                $eligible = array_keys(array_filter($pool, static fn(array $move): bool => $move['rank'] !== null && $move['rank'] <= $rankIndex));
                shuffle($eligible);
                $body['moves'] = array_map(static fn(int $id): array => ['moveId'=>$id], array_slice($eligible, 0, $derived['moveLimit']));
            }
            $body['moves'] = pokelar_initial_moves($pdo, $species, $rankIndex, $derived['moveLimit'], $body['moves'] ?? [], $pool);
        } catch (DomainException $error) {
            if($scope!==null)throw $error;
            return [400,['ok'=>false, 'error'=>$error->getMessage()]];
        }
        $hpMax = max(1, $derived['maxHp'] ?? (4 + pokelar_alpha_hp_bonus($profile)));
        $willMax = max(1, $derived['maxWill'] ?? 4);
        $name = trim((string) ($body['name'] ?? $body['species'] ?? ''));
        if ($name === '') {
            return [400,['ok' => false, 'error' => 'Nome o specie Pokémon obbligatorio.']];
        }
        $isReserve = !empty($body['isReserve']) ? 1 : 0;
        $slotNumber = (int) ($body['slotNumber'] ?? 0);
        if($scope!==null){
            if($tid!==null&&!$automatic)pokelar_cam_admin_slot_guard($pdo,$scope,$tid,$isReserve,$slotNumber,null);
            if(!empty($body['heldItemId'])||!empty($body['heldItemName'])||!empty($body['heldInventoryId']))throw new DomainException('Assegna lo strumento dalla Borsa dopo la creazione.',409);
            unset($body['spriteUrl']);
        }
        if (!empty($body['heldInventoryId']) || pokelar_catalog_mega_equipment($pdo,(int)($body['heldItemId'] ?? 0),(string)($body['heldItemName'] ?? ''))) {
            return [400,['ok'=>false,'error'=>'Crea il Pokémon e assegna l’equipaggiamento dalla Borsa. I dispositivi Mega spettano agli Allenatori.']];
        }

        
        try {
            if ($automatic && $tid !== null) {
                $owner = $pdo->prepare('SELECT id FROM trainers WHERE id = ? AND is_archived = 0 FOR UPDATE');
                $owner->execute([$tid]);
                if (!$owner->fetchColumn()) {
                    
                    return [400,['ok'=>false, 'error'=>'Allenatore non disponibile.']];
                }
                $slots = $pdo->prepare('SELECT slot_number FROM trainer_pokemon WHERE trainer_id = ? AND is_reserve = 0'.$where.' FOR UPDATE');
                $slots->execute([$tid,...$args]);
                $occupied = $slots->fetchAll(PDO::FETCH_COLUMN);
                $free = array_diff(range(1, 6), $occupied);
                $isReserve = (int) (count($occupied) >= 6 || !$free);
                if (!$isReserve) $slotNumber = min($free);
            }
            if ($slotNumber <= 0) {
                $slotQ = $pdo->prepare('SELECT COALESCE(MAX(slot_number), 0) + 1 FROM trainer_pokemon WHERE trainer_id <=> ? AND is_reserve = ?'.$where);
                $slotQ->execute([$tid,$isReserve,...$args]);
                $slotNumber = (int) $slotQ->fetchColumn();
            }
            $ins = $pdo->prepare(
                'INSERT INTO trainer_pokemon (
                   trainer_id, species_id, slot_number, is_reserve, name, nickname, species_name, form_name, dex_number, gender,
                   rank_label, level_label, nature, types, size_label,
                   hp_current, hp_max, hp_base, will_current, will_max, will_base,
                   status_condition, happiness, loyalty, hunger_percent,
                   held_item_id, held_item_name, held_inventory_id,
                   stats_json, attr_limits_json, social_stats_json, skills_json, modifiers_json, type_matchups_json,
                   evolution_line, learnset_summary, sprite_url, notes, master_notes, training_points, progression_json'.($scope!==null?',campaign_id':'').'
                 ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
            );
            $ins->execute([
                $tid,
                $speciesId,
                $slotNumber,
                $isReserve,
                $name,
                isset($body['nickname']) && $body['nickname'] !== '' ? (string) $body['nickname'] : null,
                isset($body['species']) && $body['species'] !== '' ? (string) $body['species'] : $name,
                isset($body['formName']) && $body['formName'] !== '' ? (string) $body['formName'] : null,
                isset($body['dexNumber']) && $body['dexNumber'] !== '' ? (string) $body['dexNumber'] : null,
                isset($body['gender']) && $body['gender'] !== '' ? (string) $body['gender'] : null,
                isset($body['rank']) && $body['rank'] !== '' ? (string) $body['rank'] : 'Principiante',
                isset($body['level']) && $body['level'] !== '' ? (string) $body['level'] : '1',
                isset($body['nature']) && $body['nature'] !== '' ? (string) $body['nature'] : null,
                (string) ($body['types'] ?? 'Normale'),
                isset($body['size']) && $body['size'] !== '' ? (string) $body['size'] : null,
                max(0, min($hpMax, (int) ($body['hpCurrent'] ?? $hpMax))),
                $hpMax,
                isset($body['hpBase']) && $body['hpBase'] !== '' ? (int) $body['hpBase'] : null,
                max(0, min($willMax, (int) ($body['willCurrent'] ?? $willMax))),
                $willMax,
                isset($body['willBase']) && $body['willBase'] !== '' ? (int) $body['willBase'] : null,
                (string) ($body['statusCondition'] ?? 'Sano'),
                pokelar_mc08_happiness($body['happiness'] ?? null),
                isset($body['loyalty']) ? (string) $body['loyalty'] : null,
                isset($body['hungerPercent']) && $body['hungerPercent'] !== '' ? (int) $body['hungerPercent'] : 100,
                isset($body['heldItemId']) && is_numeric($body['heldItemId']) ? (int) $body['heldItemId'] : null,
                isset($body['heldItemName']) && $body['heldItemName'] !== '' ? (string) $body['heldItemName'] : null,
                isset($body['heldInventoryId']) && is_numeric($body['heldInventoryId']) ? (int) $body['heldInventoryId'] : null,
                pokelar_json_encode_nullable($body['stats'] ?? []),
                pokelar_json_encode_nullable($body['attrLimits'] ?? []),
                pokelar_json_encode_nullable($body['socialStats'] ?? []),
                pokelar_json_encode_nullable($body['skills'] ?? []),
                pokelar_json_encode_nullable($body['modifiers'] ?? []),
                pokelar_json_encode_nullable(pokelar_type_matchups((string) ($body['types'] ?? 'Normale'))),
                isset($body['evolutionLine']) ? (string) $body['evolutionLine'] : null,
                isset($body['learnsetSummary']) ? (string) $body['learnsetSummary'] : null,
                isset($body['spriteUrl']) && $body['spriteUrl'] !== '' ? (string) $body['spriteUrl'] : null,
                isset($body['notes']) ? (string) $body['notes'] : null,
                isset($body['masterNotes']) ? (string) $body['masterNotes'] : null,
                min(4294967295, max(0, (int) ($body['trainingPoints'] ?? 0))),
                pokelar_json_encode_nullable($automatic ? $body['progression'] : null),...$args,
            ]);
            $tpId = (int) $pdo->lastInsertId();
            if (array_key_exists('pokeballItemId',$body)) {
                $ball = pokelar_pokeball_catalog_item($pdo,$body['pokeballItemId'],$scope);
                $pdo->prepare('UPDATE trainer_pokemon SET pokeball_item_id=? WHERE id=?'.$where)->execute([$ball['id']??null,$tpId,...$args]);
            }
            pokelar_admin_save_pokemon_children($pdo, $tpId, $body);
            pokelar_battle_save_profile($pdo, $tpId, $body);
            
            $log('create_pokemon', 'trainer_pokemon', (string) $tpId, ['trainerId' => $tid, 'name' => $name]);
            return [201,['ok' => true, 'pokemon' => $card($tpId)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            return [500,['ok' => false, 'error' => 'Creazione Pokémon fallita: ' . $e->getMessage()]];
        }
    }

    if ($method === 'PUT' && preg_match('#^/admin/pokemon/(\d+)$#', $route, $m)) {
        $tpId = (int) $m[1];
        
        $cur = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id = ? LIMIT 1');
        $cur->execute([$tpId]);
        $row = $cur->fetch();
        if (!$row) {
            return [404,['ok' => false, 'error' => 'Pokémon non trovato.']];
        }
        $speciesId = $row['species_id'] === null ? null : (int)$row['species_id'];
        if (array_key_exists('speciesId',$body) || array_key_exists('species',$body) || array_key_exists('dexNumber',$body)) {
            $speciesId = is_numeric($body['speciesId'] ?? null)
                ? (int)$body['speciesId']
                : pokelar_resolve_species_id($pdo, $body['dexNumber'] ?? $row['dex_number'], (string)($body['species'] ?? $row['species_name']));
        }

        $previousTrainer = isset($row['trainer_id']) ? (int) $row['trainer_id'] : null;
        $trainerId = array_key_exists('trainerId', $body) ? ((int) $body['trainerId'] ?: null) : $previousTrainer;
        $isReserve = array_key_exists('isReserve', $body) ? (!empty($body['isReserve']) ? 1 : 0) : (int) $row['is_reserve'];
        $reassigned = $trainerId !== $previousTrainer;

        
        try {
            // Match transfer routes: lock every involved trainer in ascending ID order,
            // then the Pokemon. Never lock the destination after the child row.
            $owners = array_values(array_unique(array_filter([$previousTrainer, $trainerId], static fn($id) => $id !== null)));
            sort($owners, SORT_NUMERIC);
            foreach ($owners as $owner) pokelar_lock_trainer_inventory($pdo,$owner,$scope);
            $verify = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=? FOR UPDATE');
            $verify->execute([$tpId]);
            $current = $verify->fetch();
            if (!$current || (isset($current['trainer_id']) ? (int)$current['trainer_id'] : null) !== $previousTrainer ||
                (isset($body['progressionVersion']) && $body['progressionVersion'] !== pokelar_progression_version($current))) {
                
                return [409,['ok'=>false,'error'=>'La progressione è cambiata. Riapri la scheda prima di salvare.']];
            }
            foreach (['held_item_id','held_item_name','held_inventory_id'] as $field) $row[$field] = $current[$field];
            $heldChanges = $reassigned || (array_key_exists('heldItemId',$body) && (int)$body['heldItemId']!==(int)$row['held_item_id']) ||
                (array_key_exists('heldInventoryId',$body) && (int)$body['heldInventoryId']!==(int)$row['held_inventory_id']) ||
                (array_key_exists('heldItemName',$body) && (string)$body['heldItemName']!==(string)$row['held_item_name']);
            if ($heldChanges && ($reason = pokelar_held_change_block($pdo,$current))) {
                
                return [409,['ok'=>false,'error'=>$reason]];
            }
            $inventoryLink = array_key_exists('heldInventoryId',$body) ? $body['heldInventoryId'] : $row['held_inventory_id'];
            if ($heldChanges && $inventoryLink &&
                ((int)$inventoryLink!==(int)$row['held_inventory_id'] ||
                    (int)($body['heldItemId'] ?? $row['held_item_id'])!==(int)$row['held_item_id'] ||
                    ($body['heldItemName'] ?? $row['held_item_name'])!==$row['held_item_name'])) {
                
                return [400,['ok'=>false,'error'=>'Per cambiare uno strumento collegato usa la Borsa dell’Allenatore.']];
            }
            if ($heldChanges && !$reassigned && !$inventoryLink &&
                pokelar_catalog_mega_equipment($pdo,(int)(array_key_exists('heldItemId',$body) ? $body['heldItemId'] : $row['held_item_id']),
                    (string)(array_key_exists('heldItemName',$body) ? $body['heldItemName'] : $row['held_item_name']))) {
                
                return [400,['ok'=>false,'error'=>'Assegna le Megapietre dalla Borsa. I dispositivi Mega spettano agli Allenatori.']];
            }
            if (($heldChanges && ($scope===null&&pokelar_mega_equipped_locked($pdo,$tpId))) ||
                ($previousTrainer && pokelar_mega_active($pdo,$previousTrainer,$tpId,$scope))) {
                
                return [409,['ok'=>false,'error'=>'Per la Megaevoluzione usa i controlli del Battle Organizer.']];
            }
            $row = array_replace($row,$current);
            if (array_key_exists('happiness',$body)) {
                try {$body['happiness']=pokelar_mc08_happiness($body['happiness']);}
                catch (DomainException $error) {if ($scope!==null) throw $error;return [400,['ok'=>false,'error'=>$error->getMessage()]];}
            }
            if(array_key_exists('skills',$body)&&pokelar_pokemon_skills_unchanged($row,$body['skills']))unset($body['skills']);
            if (array_key_exists('skills',$body)) {
                try {
                    if (array_key_exists('expectedSkills',$body)) {
                        $body['skills']=pokelar_merge_visible_pokemon_skills($row,$body['expectedSkills'],$body['skills']);
                    } else {
                        pokelar_assert_pokemon_skill_cleanup_ready($row);
                        pokelar_assert_pokemon_skill_input($body['skills']);
                    }
                } catch (DomainException $error) {
                    if ($scope!==null) throw $error;
                    return [$error->getCode()===409?409:400,['ok'=>false,'error'=>$error->getMessage()]];
                }
            }
            if($scope!==null){
                if($trainerId!==null && pokelar_cam_admin_trainer_guard($pdo,$scope,$trainerId,true)['is_archived'])
                    throw new DomainException('Allenatore archiviato.',409);
                if(!$reassigned&&$heldChanges)throw new DomainException('Usa la Borsa per modificare l’equipaggiamento.',409);
                if($row['held_inventory_id']!==null)pokelar_cam_inventory_guard($pdo,(int)$previousTrainer,(int)$row['held_inventory_id'],$scope);
                $body['spriteUrl']=$row['sprite_url'];
            }
            $slot = (int) ($body['slotNumber'] ?? $row['slot_number']);
            if ($reassigned) {
                $next = $pdo->prepare('SELECT COALESCE(MAX(slot_number), 0) + 1 FROM trainer_pokemon WHERE trainer_id <=> ? AND is_reserve = ?'.$where);
                $next->execute([$trainerId,$isReserve,...$args]);
                $slot = (int) $next->fetchColumn();
            }
            $slot=max(1,$slot);
            if($scope!==null && $trainerId!==null && ($reassigned || $isReserve!==(int)$row['is_reserve'] || $slot!==(int)$row['slot_number'])){
                pokelar_cam_admin_slot_guard($pdo,$scope,$trainerId,$isReserve,$slot,$tpId);
            }
            $baseHp = array_key_exists('hpBase', $body)
                ? (is_numeric($body['hpBase']) ? (int) $body['hpBase'] : null)
                : $row['hp_base'];
            $oldProfile = pokelar_json_decode_array($row['battle_profile_json'] ?? null);
            $profile = $oldProfile;
            if (is_array($body['battleProfile'] ?? null)) {
                $profile = $body['battleProfile'] + $oldProfile;
                $body['battleProfile'] = $profile;
            }
            $projected = array_replace($row, [
                'stats_json' => array_key_exists('stats', $body) ? pokelar_json_encode_nullable($body['stats']) : $row['stats_json'],
                'hp_base' => $baseHp,
                'rank_label' => $body['rank'] ?? $row['rank_label'],
                'battle_profile_json' => pokelar_json_encode_nullable($profile),
            ]);
            $derived = pokelar_pokemon_derived($projected, pokelar_progression_species($pdo, $speciesId), pokelar_defense_mode($pdo,$scope));
            $fallbackHp = max(1, (int) $row['hp_max'] - pokelar_alpha_hp_bonus($oldProfile)) + pokelar_alpha_hp_bonus($profile);
            $hpMax = max(1, $derived['maxHp'] ?? $fallbackHp);
            $willMax = max(1, $derived['maxWill'] ?? (int) $row['will_max']);
            $upd = $pdo->prepare(
                'UPDATE trainer_pokemon SET
                   trainer_id = ?, species_id = ?, slot_number = ?, is_reserve = ?, name = ?, nickname = ?, species_name = ?, form_name = ?,
                   dex_number = ?, gender = ?, rank_label = ?, level_label = ?, nature = ?, types = ?, size_label = ?,
                   hp_current = ?, hp_max = ?, hp_base = ?, will_current = ?, will_max = ?, will_base = ?,
                   status_condition = ?, happiness = ?, loyalty = ?, hunger_percent = ?,
                   held_item_id = ?, held_item_name = ?, held_inventory_id = ?,
                   stats_json = ?, attr_limits_json = ?, social_stats_json = ?, skills_json = ?, modifiers_json = ?, type_matchups_json = ?,
                   evolution_line = ?, learnset_summary = ?, sprite_url = ?, notes = ?, master_notes = ?
                 WHERE id = ?'.$where
            );
            $upd->execute([
                $trainerId, $speciesId, max(1, $slot), $isReserve,
                trim((string) ($body['name'] ?? $row['name'])),
                array_key_exists('nickname', $body) ? ($body['nickname'] ?: null) : $row['nickname'],
                array_key_exists('species', $body) ? ($body['species'] ?: null) : $row['species_name'],
                array_key_exists('formName', $body) ? ($body['formName'] ?: null) : $row['form_name'],
                array_key_exists('dexNumber', $body) ? ($body['dexNumber'] ?: null) : $row['dex_number'],
                array_key_exists('gender', $body) ? ($body['gender'] ?: null) : $row['gender'],
                array_key_exists('rank', $body) ? ($body['rank'] ?: null) : $row['rank_label'],
                array_key_exists('level', $body) ? ($body['level'] ?: null) : $row['level_label'],
                array_key_exists('nature', $body) ? ($body['nature'] ?: null) : $row['nature'],
                (string) ($body['types'] ?? $row['types']),
                array_key_exists('size', $body) ? ($body['size'] ?: null) : $row['size_label'],
                max(0, min($hpMax, (int) ($body['hpCurrent'] ?? $row['hp_current']))),
                $hpMax,
                $baseHp,
                max(0, min($willMax, (int) ($body['willCurrent'] ?? $row['will_current']))),
                $willMax,
                array_key_exists('willBase', $body) ? ($body['willBase'] !== null && $body['willBase'] !== '' ? (int) $body['willBase'] : null) : $row['will_base'],
                (string) ($body['statusCondition'] ?? $row['status_condition']),
                array_key_exists('happiness', $body) ? pokelar_mc08_happiness($body['happiness']) : $row['happiness'],
                array_key_exists('loyalty', $body) ? ($body['loyalty'] ?: null) : $row['loyalty'],
                array_key_exists('hungerPercent', $body) ? ($body['hungerPercent'] !== null ? (int) $body['hungerPercent'] : null) : $row['hunger_percent'],
                $reassigned ? null : (array_key_exists('heldItemId', $body) ? (is_numeric($body['heldItemId']) ? (int) $body['heldItemId'] : null) : $row['held_item_id']),
                $reassigned ? null : (array_key_exists('heldItemName', $body) ? ($body['heldItemName'] ?: null) : $row['held_item_name']),
                $reassigned ? null : (array_key_exists('heldInventoryId', $body) ? (is_numeric($body['heldInventoryId']) ? (int) $body['heldInventoryId'] : null) : $row['held_inventory_id']),
                array_key_exists('stats', $body) ? pokelar_json_encode_nullable($body['stats']) : $row['stats_json'],
                array_key_exists('attrLimits', $body) ? pokelar_json_encode_nullable($body['attrLimits']) : $row['attr_limits_json'],
                array_key_exists('socialStats', $body) ? pokelar_json_encode_nullable($body['socialStats']) : $row['social_stats_json'],
                array_key_exists('skills', $body) ? pokelar_json_encode_nullable($body['skills']) : $row['skills_json'],
                array_key_exists('modifiers', $body) ? pokelar_json_encode_nullable($body['modifiers']) : $row['modifiers_json'],
                pokelar_json_encode_nullable(pokelar_type_matchups((string) ($body['types'] ?? $row['types']),
                    pokelar_json_decode_array($row['battle_profile_json'] ?? null)['typeOverrides'] ?? [])),
                array_key_exists('evolutionLine', $body) ? ($body['evolutionLine'] ?: null) : $row['evolution_line'],
                array_key_exists('learnsetSummary', $body) ? ($body['learnsetSummary'] ?: null) : $row['learnset_summary'],
                array_key_exists('spriteUrl', $body) ? ($body['spriteUrl'] ?: null) : $row['sprite_url'],
                array_key_exists('notes', $body) ? ($body['notes'] ?: null) : $row['notes'],
                array_key_exists('masterNotes', $body) ? ($body['masterNotes'] ?: null) : $row['master_notes'],
                $tpId,...$args,
            ]);
            if (array_key_exists('pokeballItemId',$body)) {
                $ball = pokelar_pokeball_catalog_item($pdo,$body['pokeballItemId'],$scope);
                $pdo->prepare('UPDATE trainer_pokemon SET pokeball_item_id=? WHERE id=?'.$where)->execute([$ball['id']??null,$tpId,...$args]);
            }
            pokelar_admin_save_pokemon_children($pdo, $tpId, $body);
            pokelar_battle_save_profile($pdo, $tpId, $body);
            
            if($scope!==null)foreach(array_unique(array_filter([$previousTrainer,$trainerId])) as $owner)pokelar_porygon_prune($pdo,(int)$owner,$scope);
            $log('update_pokemon', 'trainer_pokemon', (string) $tpId);
            return [200,['ok' => true, 'pokemon' => $card($tpId)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            error_log('Pokelar Pokemon update failed: ' . get_class($e));
            return [500,['ok' => false, 'error' => 'Aggiornamento Pokémon non completato.']];
        }
    }

    if ($method === 'DELETE' && preg_match('#^/admin/pokemon/([1-9][0-9]*)$#D', $route, $m)) {
        $tpId = (int) $m[1];
        if($scope!==null)pokelar_cam_prepare_pokemon_delete($pdo,$scope,$tpId);
        $delete=$pdo->prepare('DELETE FROM trainer_pokemon WHERE id = ?'.$where);
        try{
            $delete->execute([$tpId,...$args]);
        }catch(PDOException $e){
            if((int)($e->errorInfo[1]??0)===1451)throw new DomainException('Un altro record richiede ancora questo Pokémon. Eliminazione annullata.',409,$e);
            throw $e;
        }
        if(!$delete->rowCount())throw new DomainException('Pokémon non disponibile.',404);
        if($scope!==null&&$camPreviousOwner!==null)pokelar_porygon_prune($pdo,(int)$camPreviousOwner,$scope);
        $log('delete_pokemon', 'trainer_pokemon', (string) $tpId);
        return [200,['ok' => true]];
    }

    if ($method === 'POST' && preg_match('#^/admin/pokemon/(\d+)/duplicate$#', $route, $m)) {
        $src = $card((int) $m[1]);
        if (!$src) {
            return [404,['ok' => false, 'error' => 'Pokémon sorgente non trovato.']];
        }
        $slotQ = $pdo->prepare('SELECT COALESCE(MAX(slot_number), 0) + 1 FROM trainer_pokemon WHERE trainer_id <=> ? AND is_reserve = 1'.$where);
        $slotQ->execute([$src['trainerId'],...$args]);
        $nextSlot = (int) $slotQ->fetchColumn();

        
        try {
            $ins = $pdo->prepare(
                'INSERT INTO trainer_pokemon (
                   trainer_id, species_id, slot_number, is_reserve, name, nickname, species_name, form_name, dex_number, gender,
                   rank_label, level_label, nature, types, size_label, hp_current, hp_max, hp_base, will_current, will_max, will_base,
                   status_condition, happiness, loyalty, hunger_percent,
                   stats_json, attr_limits_json, social_stats_json, skills_json, modifiers_json, type_matchups_json,
                   evolution_line, learnset_summary, sprite_url, notes, master_notes, training_points'.($scope!==null?',campaign_id':'').'
                 ) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?'.($scope!==null?',?':'').')'
            );
            $ins->execute([
                $src['trainerId'], $src['speciesId'], $nextSlot, $src['name'] . ' (Copia)', $src['nickname'], $src['species'],
                $src['formName'], $src['dexNumber'], $src['gender'], $src['rank'], $src['level'], $src['nature'], $src['types'],
                $src['size'], $src['hpMax'], $src['hpMax'], $src['hpBase'], $src['willMax'], $src['willMax'], $src['willBase'],
                'Sano', $src['happiness'], $src['loyalty'], $src['hungerPercent'],
                pokelar_json_encode_nullable($src['stats']), pokelar_json_encode_nullable($src['attrLimits']),
                pokelar_json_encode_nullable($src['socialStats']), pokelar_json_encode_nullable($src['skills']),
                pokelar_json_encode_nullable($src['modifiers']), pokelar_json_encode_nullable($src['typeMatchups']),
                $src['evolutionLine'], $src['learnsetSummary'], $src['spriteUrl'], $src['notes'], $src['masterNotes'], $src['trainingPoints'],...$args,
            ]);
            $newId = (int) $pdo->lastInsertId();
            pokelar_admin_save_pokemon_children($pdo, $newId, $src);
            pokelar_battle_save_profile($pdo, $newId, $src);
            
            $log('duplicate_pokemon', 'trainer_pokemon', (string) $newId, ['sourceId' => (int) $m[1]]);
            return [201,['ok' => true, 'pokemon' => $card($newId)]];
        } catch (Throwable $e) {
            if($scope!==null)throw $e;
            
            return [500,['ok' => false, 'error' => $e->getMessage()]];
        }
    }

    if ($method === 'POST' && preg_match('#^/admin/pokemon/(\d+)/transfer$#', $route, $m)) {
        $tpId = (int) $m[1];
        
        $targetTrainerId = (int) ($body['targetTrainerId'] ?? 0);
        if ($targetTrainerId <= 0) {
            return [400,['ok' => false, 'error' => 'Allenatore destinatario obbligatorio.']];
        }
        $isReserve = !empty($body['isReserve']) ? 1 : 0;
        if($scope!==null)pokelar_cam_admin_slot_guard($pdo,$scope,$targetTrainerId,$isReserve,0,$tpId);
        $slotQ = $pdo->prepare('SELECT COALESCE(MAX(slot_number), 0) + 1 FROM trainer_pokemon WHERE trainer_id = ? AND is_reserve = ?'.$where);
        $slotQ->execute([$targetTrainerId,$isReserve,...$args]);
        $nextSlot = (int) $slotQ->fetchColumn();

        $pdo->prepare('UPDATE trainer_pokemon SET trainer_id=?,is_reserve=?,slot_number=?,held_inventory_id=NULL'.
            ($scope!==null?',held_item_id=NULL,held_item_name=NULL':'').' WHERE id=?'.$where)
            ->execute([$targetTrainerId,$isReserve,$nextSlot,$tpId,...$args]);
        if($scope!==null)foreach(array_unique(array_filter([$camPreviousOwner,$targetTrainerId])) as $owner)pokelar_porygon_prune($pdo,(int)$owner,$scope);
        $log('transfer_pokemon', 'trainer_pokemon', (string) $tpId, ['toTrainer' => $targetTrainerId]);
        return [200,['ok' => true, 'pokemon' => $card($tpId)]];
    }

    if ($method === 'PATCH' && preg_match('#^/admin/trainers/(\d+)/pokemon/reorder$#', $route, $m)) {
        $tid = (int) $m[1];
        
        $items = is_array($body['order'] ?? null) ? $body['order'] : [];
        if($scope!==null){
            $q=$pdo->prepare('SELECT id,slot_number,is_reserve FROM trainer_pokemon WHERE trainer_id=? AND campaign_id=? FOR UPDATE');$q->execute([$tid,$scope]);$current=array_column($q->fetchAll(),null,'id');$seen=[];
            foreach($items as $it){
                if(!is_int($it['id']??null)||!isset($current[$it['id']])||isset($seen[$it['id']])||!is_int($it['slotNumber']??null)||$it['slotNumber']<1||!is_bool($it['isReserve']??null))throw new DomainException('Ordine squadra non valido.',409);
                $seen[$it['id']]=true;$current[$it['id']]['slot_number']=$it['slotNumber'];$current[$it['id']]['is_reserve']=(int)$it['isReserve'];
            }
            $used=[];$active=0;foreach($current as $p){$k=$p['is_reserve'].':'.$p['slot_number'];if(isset($used[$k]))throw new DomainException('Slot duplicato.',409);$used[$k]=true;if(!$p['is_reserve'])$active++;}
            if($active>6)throw new DomainException('Squadra piena.',409);
        }
        $st = $pdo->prepare('UPDATE trainer_pokemon SET slot_number = ?, is_reserve = ? WHERE id = ? AND trainer_id = ?'.$where);
        foreach ($items as $it) {
            if (!empty($it['id'])) {
                $st->execute([(int) ($it['slotNumber'] ?? 1), !empty($it['isReserve']) ? 1 : 0, (int)$it['id'],$tid,...$args]);
            }
        }
        if($scope!==null){
            pokelar_porygon_prune($pdo,$tid,$scope);
            $log('reorder_pokemon','trainers',(string)$tid);
        }
        return [200,['ok' => true]];
    }


    throw new LogicException('Unknown roster route');
}

function pokelar_handle_admin_routes(PDO $pdo, array $cfg, array $actor, string $method, string $route): bool
{
    $email = (string) ($actor['email'] ?? '');

    // =========================================================================
    // 1. DASHBOARD
    // =========================================================================
    if ($method === 'GET' && $route === '/admin/dashboard') {
        $counts = [
            'trainersTotal' => (int) $pdo->query('SELECT COUNT(*) FROM trainers')->fetchColumn(),
            'trainersPg' => (int) $pdo->query("SELECT COUNT(*) FROM trainers WHERE trainer_type = 'PG' AND is_archived = 0")->fetchColumn(),
            'trainersPng' => (int) $pdo->query("SELECT COUNT(*) FROM trainers WHERE trainer_type = 'PNG' AND is_archived = 0")->fetchColumn(),
            'trainersArchived' => (int) $pdo->query('SELECT COUNT(*) FROM trainers WHERE is_archived = 1')->fetchColumn(),
            'usersActive' => (int) $pdo->query("SELECT COUNT(*) FROM app_users WHERE status = 'active'")->fetchColumn(),
            'usersPending' => (int) $pdo->query("SELECT COUNT(*) FROM app_users WHERE status = 'pending'")->fetchColumn(),
            'pokemonTotal' => (int) $pdo->query('SELECT COUNT(*) FROM trainer_pokemon')->fetchColumn(),
            'pokemonActive' => (int) $pdo->query('SELECT COUNT(*) FROM trainer_pokemon WHERE is_reserve = 0')->fetchColumn(),
            'pokemonReserve' => (int) $pdo->query('SELECT COUNT(*) FROM trainer_pokemon WHERE is_reserve = 1')->fetchColumn(),
            'species' => (int) $pdo->query('SELECT COUNT(*) FROM pokemon_species')->fetchColumn(),
            'moves' => (int) $pdo->query('SELECT COUNT(*) FROM moves')->fetchColumn(),
            'abilities' => (int) $pdo->query('SELECT COUNT(*) FROM abilities')->fetchColumn(),
            'items' => (int) $pdo->query('SELECT COUNT(*) FROM items')->fetchColumn(),
            'warehouseItems' => (int) $pdo->query('SELECT COUNT(*) FROM warehouse_items')->fetchColumn(),
            'mensaItems' => (int) $pdo->query('SELECT COUNT(*) FROM mensa_items')->fetchColumn(),
            'archiveDocs' => (int) $pdo->query('SELECT COUNT(*) FROM archive_documents')->fetchColumn(),
            'locations' => (int) $pdo->query('SELECT COUNT(*) FROM locations')->fetchColumn(),
        ];

        $pendingUsers = $pdo->query(
            "SELECT id, email, display_name, avatar_url, status, trainer_id, access_note, last_login_at, created_at
             FROM app_users WHERE status = 'pending' ORDER BY created_at DESC"
        )->fetchAll();

        $recentLogs = $pdo->query(
            'SELECT id, actor_email, actor_role, action, entity_type, entity_id, details_json, created_at
             FROM operation_logs ORDER BY id DESC LIMIT 15'
        )->fetchAll();

        $cfgRow = $pdo->query("SELECT campaign_name, data_mode, updated_at FROM campaign_config WHERE id = 'master' LIMIT 1")->fetch();

        pokelar_json(200, [
            'ok' => true,
            'counts' => $counts,
            'pendingUsers' => $pendingUsers,
            'recentLogs' => $recentLogs,
            'campaign' => $cfgRow ?: ['campaign_name' => 'Progetto Argento', 'data_mode' => 'db_only'],
        ]);
    }

    // =========================================================================
    // 2. UPLOAD MEDIA LOCALE (Cloudways public_html/uploads)
    // =========================================================================
    if ($method === 'POST' && $route === '/admin/upload') {
        $asset = pokelar_handle_media_upload($pdo, $cfg, $actor);
        pokelar_json(200, ['ok' => true, 'asset' => $asset]);
    }

    // =========================================================================
    // 3. ACCOUNT & AUTORIZZAZIONI (app_users)
    // =========================================================================
    if ($method === 'GET' && $route === '/admin/users') {
        $rows = $pdo->query(
            'SELECT u.id, u.google_sub, u.email, u.display_name, u.avatar_url, u.role, u.status,
                    u.trainer_id, u.access_note, u.invited_by_email, u.last_login_at, u.created_at,
                    t.trnr_code, t.name AS trainer_name
             FROM app_users u
             LEFT JOIN trainers t ON t.id = u.trainer_id
             ORDER BY FIELD(u.status, \'pending\', \'active\', \'disabled\', \'revoked\'), u.email ASC'
        )->fetchAll();
        pokelar_json(200, ['ok' => true, 'users' => $rows]);
    }

    if ($method === 'POST' && $route === '/admin/users') {
        $body = pokelar_read_json_body();
        $uEmail = strtolower(trim((string) ($body['email'] ?? '')));
        if ($uEmail === '' || !filter_var($uEmail, FILTER_VALIDATE_EMAIL)) {
            pokelar_json(400, ['ok' => false, 'error' => 'Email Google non valida.']);
        }
        $role = ($body['role'] ?? 'trainer') === 'master' ? 'master' : 'trainer';
        $status = in_array($body['status'] ?? 'active', ['active', 'pending', 'disabled', 'revoked'], true)
            ? (string) $body['status']
            : 'active';
        $trainerId = isset($body['trainerId']) && is_numeric($body['trainerId']) ? (int) $body['trainerId'] : null;
        $displayName = trim((string) ($body['displayName'] ?? ''));
        $accessNote = trim((string) ($body['accessNote'] ?? ''));

        $st = $pdo->prepare(
            'INSERT INTO app_users (email, display_name, role, status, trainer_id, access_note, invited_by_email)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               display_name = COALESCE(NULLIF(VALUES(display_name), \'\'), display_name),
               role = VALUES(role),
               status = VALUES(status),
               trainer_id = VALUES(trainer_id),
               access_note = VALUES(access_note)'
        );
        $st->execute([
            $uEmail,
            $displayName !== '' ? $displayName : null,
            $role,
            $status,
            $trainerId,
            $accessNote !== '' ? $accessNote : null,
            $email,
        ]);
        pokelar_log_operation($pdo, $actor, 'upsert_user', 'app_users', $uEmail, [
            'role' => $role,
            'status' => $status,
            'trainerId' => $trainerId,
        ]);
        pokelar_json(200, ['ok' => true, 'email' => $uEmail]);
    }

    if ($method === 'PATCH' && preg_match('#^/admin/users/(\d+)$#', $route, $m)) {
        $uid = (int) $m[1];
        $body = pokelar_read_json_body();
        $cur = $pdo->prepare('SELECT * FROM app_users WHERE id = ? LIMIT 1');
        $cur->execute([$uid]);
        $row = $cur->fetch();
        if (!$row) {
            pokelar_json(404, ['ok' => false, 'error' => 'Utente non trovato.']);
        }

        $role = array_key_exists('role', $body)
            ? (($body['role'] === 'master') ? 'master' : 'trainer')
            : (string) $row['role'];
        $status = array_key_exists('status', $body) && in_array($body['status'], ['active', 'pending', 'disabled', 'revoked'], true)
            ? (string) $body['status']
            : (string) $row['status'];
        $trainerId = array_key_exists('trainerId', $body)
            ? (is_numeric($body['trainerId']) ? (int) $body['trainerId'] : null)
            : ($row['trainer_id'] !== null ? (int) $row['trainer_id'] : null);
        $accessNote = array_key_exists('accessNote', $body)
            ? (trim((string) ($body['accessNote'] ?? '')) ?: null)
            : $row['access_note'];
        $displayName = array_key_exists('displayName', $body)
            ? (trim((string) ($body['displayName'] ?? '')) ?: null)
            : $row['display_name'];

        $upd = $pdo->prepare(
            'UPDATE app_users SET role = ?, status = ?, trainer_id = ?, access_note = ?, display_name = ? WHERE id = ?'
        );
        $upd->execute([$role, $status, $trainerId, $accessNote, $displayName, $uid]);
        pokelar_log_operation($pdo, $actor, 'update_user', 'app_users', (string) $uid, [
            'email' => $row['email'],
            'role' => $role,
            'status' => $status,
            'trainerId' => $trainerId,
        ]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'DELETE' && preg_match('#^/admin/users/(\d+)$#', $route, $m)) {
        $uid = (int) $m[1];
        if ((int) $actor['id'] === $uid) {
            pokelar_json(400, ['ok' => false, 'error' => 'Non puoi eliminare il tuo stesso account Master attivo.']);
        }
        $pdo->prepare('DELETE FROM app_users WHERE id = ?')->execute([$uid]);
        pokelar_log_operation($pdo, $actor, 'delete_user', 'app_users', (string) $uid);
        pokelar_json(200, ['ok' => true]);
    }

    // =========================================================================
    // 4. ALLENATORI PG / PNG
    // =========================================================================
    if(pokelar_admin_roster_match($method,$route)){
        $body=in_array($method,['POST','PUT','PATCH'],true)?pokelar_read_json_body():[];
        $pdo->beginTransaction();
        try{[$status,$result]=pokelar_admin_roster_service($pdo,$actor,$method,$route,$body);
            if($status>=400)$pdo->rollBack();else $pdo->commit();}
        catch(DomainException $e){if($pdo->inTransaction())$pdo->rollBack();pokelar_json($e->getCode()?:400,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
        pokelar_json($status,$result);
    }

    // =========================================================================
    // 7. ENCICLOPEDIE (Specie, Mosse, Proprietà Mosse, Abilità, Strumenti) + CSV
    // =========================================================================
    if ($method === 'POST' && $route === '/admin/species') {
        $b = pokelar_read_json_body();
        $id = (int) ($b['id'] ?? 0);
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome specie obbligatorio.']);
        }
        if ($id <= 0) {
            $maxId = (int) $pdo->query('SELECT COALESCE(MAX(id), 1000) + 1 FROM pokemon_species')->fetchColumn();
            $id = max(1026, $maxId);
        }
        $dexNum = trim((string) ($b['dexNumber'] ?? ('#' . str_pad((string) $id, 3, '0', STR_PAD_LEFT))));
        $speciesKey = $pdo->prepare('SELECT catalog_form_key FROM pokemon_species WHERE id = ?');
        $speciesKey->execute([$id]);
        $formKey = $speciesKey->fetchColumn();
        if ($formKey === false) {
            $formKey = trim((string) ($b['formName'] ?? '')) !== '' ? 'manual-' . $id : '';
        }
        $st = $pdo->prepare(
            'INSERT INTO pokemon_species (id, dex_number, catalog_form_key, name, form_name, gen, types_json, base_hp, base_stats_json, attr_limits_json, social_base_json, abilities_json, learnset_json, evolution_json, sprite_url, is_custom, notes, catalog_name, height_m, weight_kg, category_it, pokedex_description_it, pokedex_description_source, cry_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               dex_number = VALUES(dex_number), name = VALUES(name), form_name = VALUES(form_name), gen = VALUES(gen),
               types_json = VALUES(types_json), base_hp = VALUES(base_hp), base_stats_json = VALUES(base_stats_json),
               attr_limits_json = VALUES(attr_limits_json), social_base_json = VALUES(social_base_json),
               abilities_json = VALUES(abilities_json), learnset_json = VALUES(learnset_json),
               evolution_json = VALUES(evolution_json), sprite_url = VALUES(sprite_url), is_custom = VALUES(is_custom), notes = VALUES(notes), catalog_name = VALUES(catalog_name), height_m = VALUES(height_m), weight_kg = VALUES(weight_kg),
               category_it = IF(?, VALUES(category_it), category_it),
               pokedex_description_it = IF(?, VALUES(pokedex_description_it), pokedex_description_it),
               pokedex_description_source = IF(?, VALUES(pokedex_description_source), pokedex_description_source),
               cry_url = IF(?, VALUES(cry_url), cry_url)'
        );
        $st->execute([
            $id, $dexNum, $formKey, $name, $b['formName'] ?? null, max(1, (int) ($b['gen'] ?? 1)),
            pokelar_json_encode_nullable($b['types'] ?? ['Normale']),
            isset($b['baseHp']) && $b['baseHp'] !== '' ? (int) $b['baseHp'] : 4,
            pokelar_json_encode_nullable($b['baseStats'] ?? []),
            pokelar_json_encode_nullable($b['attrLimits'] ?? []),
            pokelar_json_encode_nullable($b['socialBase'] ?? []),
            pokelar_json_encode_nullable($b['abilities'] ?? []),
            pokelar_json_encode_nullable($b['learnset'] ?? []),
            pokelar_json_encode_nullable($b['evolution'] ?? []),
            isset($b['spriteUrl']) && $b['spriteUrl'] !== '' ? (string) $b['spriteUrl'] : null,
            !empty($b['isCustom']) ? 1 : 0,
            $b['notes'] ?? null, $b['catalogName'] ?? null, $b['heightM'] ?? null, $b['weightKg'] ?? null,
            $b['categoryIt'] ?? null, $b['pokedexDescriptionIt'] ?? null, $b['pokedexDescriptionSource'] ?? null, $b['cryAudioUrl'] ?? null,
            (int) array_key_exists('categoryIt', $b), (int) array_key_exists('pokedexDescriptionIt', $b),
            (int) array_key_exists('pokedexDescriptionSource', $b), (int) array_key_exists('cryAudioUrl', $b),
        ]);
        pokelar_log_operation($pdo, $actor, 'save_species', 'pokemon_species', (string) $id, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'id' => $id]);
    }
    if ($method === 'POST' && $route === '/admin/natures') {
        $b = pokelar_read_json_body();
        $id = (int) ($b['id'] ?? 0);
        $it = trim((string) ($b['name'] ?? ''));
        $en = trim((string) ($b['nameEn'] ?? ''));
        if ($it === '' || $en === '' || mb_strlen($it) > 80 || mb_strlen($en) > 80) {
            pokelar_json(400, ['ok' => false, 'error' => 'Inserisci entrambi i nomi della natura (massimo 80 caratteri).']);
        }
        $pdo->beginTransaction();
        try {
            $args = [$it, $en, (string) ($b['temperament'] ?? ''), (string) ($b['description'] ?? '')];
            if ($id > 0) {
                $get = $pdo->prepare('SELECT name_it, name_en FROM pokemon_natures WHERE id = ? FOR UPDATE');
                $get->execute([$id]);
                $before = $get->fetch();
                if (!$before) {
                    $pdo->rollBack();
                    pokelar_json(404, ['ok' => false, 'error' => 'Natura non trovata.']);
                }
                $pdo->prepare('UPDATE pokemon_natures SET name_it=?, name_en=?, temperament=?, description=? WHERE id=?')
                    ->execute([...$args, $id]);
                if ($before['name_en'] !== $en) {
                    $pdo->prepare('UPDATE trainer_pokemon SET nature=? WHERE nature=?')->execute([$en, $before['name_en']]);
                    $pdo->prepare('UPDATE master_dex_target SET nature_label=? WHERE nature_label=?')->execute([$en, $before['name_en']]);
                }
                if ($before['name_it'] !== $it) {
                    $shared = $pdo->prepare('SELECT 1 FROM pokemon_natures WHERE name_it=? AND id<>? LIMIT 1');
                    $shared->execute([$before['name_it'], $id]);
                    if (!$shared->fetchColumn()) {
                        $pdo->prepare('UPDATE trainer_pokemon SET nature=? WHERE nature=?')->execute([$en, $before['name_it']]);
                        $pdo->prepare('UPDATE master_dex_target SET nature_label=? WHERE nature_label=?')->execute([$en, $before['name_it']]);
                    }
                }
            } else {
                $pdo->prepare('INSERT INTO pokemon_natures (name_it,name_en,temperament,description) VALUES (?,?,?,?)')->execute($args);
                $id = (int) $pdo->lastInsertId();
            }
            $pdo->commit();
        } catch (PDOException $error) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            if ($error->getCode() === '23000') {
                pokelar_json(409, ['ok' => false, 'error' => 'Il nome inglese è già utilizzato da una natura.']);
            }
            throw $error;
        }
        pokelar_json(200, ['ok' => true, 'id' => $id]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/species/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM pokemon_species WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_species', 'pokemon_species', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $route === '/admin/moves') {
        $b = pokelar_read_json_body();
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome mossa obbligatorio.']);
        }
        $dbId = isset($b['dbId']) && is_numeric($b['dbId']) ? (int) $b['dbId'] : null;
        $slug = pokelar_slug((string) ($b['id'] ?? $name), 'move', 0);
        $metadata = [
            $b['accuracyPenalty'] ?? null, $b['reaction'] ?? null, $b['moveGroup'] ?? null, $b['sourcePage'] ?? null
        ];
        if ($dbId) {
            $st = $pdo->prepare(
                'UPDATE moves SET name_it=?, name_en=?, move_type=?, category=?, power=?, accuracy=?, pp=?, priority=?,
                 accuracy_stat=?, accuracy_skill=?, accuracy_formula=?, damage_stat=?, damage_formula=?, target=?,
                 effect_description=?, short_description=?, properties_text=?, comments=?, accuracy_penalty=?, reaction=?, move_group=?, source_page=? WHERE id=?'
            );
            $st->execute([
                $name, $b['nameEn'] ?? null, (string) ($b['type'] ?? 'Normale'), (string) ($b['category'] ?? 'Fisico'),
                (string) ($b['power'] ?? '--'), (string) ($b['accuracy'] ?? '--'), (int) ($b['pp'] ?? 15), (int) ($b['priority'] ?? 0),
                $b['accuracyStat'] ?? null, $b['accuracySkill'] ?? null, $b['accuracyFormula'] ?? null,
                $b['damageStat'] ?? null, $b['damageFormula'] ?? null, $b['target'] ?? null,
                (string) ($b['effect'] ?? ''), $b['description'] ?? null, $b['properties'] ?? null, $b['comments'] ?? null,
                ...$metadata, $dbId,
            ]);
        } else {
            $st = $pdo->prepare(
                'INSERT INTO moves (slug, name_it, name_en, move_type, category, power, accuracy, pp, priority, accuracy_stat, accuracy_skill, accuracy_formula, damage_stat, damage_formula, target, effect_description, short_description, properties_text, comments, accuracy_penalty, reaction, move_group, source_page)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE name_it=VALUES(name_it), name_en=VALUES(name_en), move_type=VALUES(move_type), category=VALUES(category), power=VALUES(power), accuracy=VALUES(accuracy), pp=VALUES(pp), priority=VALUES(priority), accuracy_stat=VALUES(accuracy_stat), accuracy_skill=VALUES(accuracy_skill), accuracy_formula=VALUES(accuracy_formula), damage_stat=VALUES(damage_stat), damage_formula=VALUES(damage_formula), target=VALUES(target), effect_description=VALUES(effect_description), short_description=VALUES(short_description), properties_text=VALUES(properties_text), comments=VALUES(comments), accuracy_penalty=VALUES(accuracy_penalty), reaction=VALUES(reaction), move_group=VALUES(move_group), source_page=VALUES(source_page)'
            );
            $st->execute([
                $slug, $name, $b['nameEn'] ?? null, (string) ($b['type'] ?? 'Normale'), (string) ($b['category'] ?? 'Fisico'),
                (string) ($b['power'] ?? '--'), (string) ($b['accuracy'] ?? '--'), (int) ($b['pp'] ?? 15), (int) ($b['priority'] ?? 0),
                $b['accuracyStat'] ?? null, $b['accuracySkill'] ?? null, $b['accuracyFormula'] ?? null,
                $b['damageStat'] ?? null, $b['damageFormula'] ?? null, $b['target'] ?? null,
                (string) ($b['effect'] ?? ''), $b['description'] ?? null, $b['properties'] ?? null, $b['comments'] ?? null,
                ...$metadata,
            ]);
            $dbId = (int) $pdo->lastInsertId();
        }
        pokelar_log_operation($pdo, $actor, 'save_move', 'moves', (string) $dbId, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'dbId' => $dbId]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/moves/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM moves WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_move', 'moves', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $route === '/admin/move-properties') {
        $b = pokelar_read_json_body();
        $label = trim((string) ($b['label'] ?? ''));
        if ($label === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Etichetta proprietà mossa obbligatoria.']);
        }
        $key = pokelar_slug((string) ($b['key'] ?? $label), 'prop', 0);
        $pdo->prepare(
            'INSERT INTO move_property_notes (property_key, label, description, notes)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE label=VALUES(label), description=VALUES(description), notes=VALUES(notes)'
        )->execute([$key, $label, (string) ($b['comment'] ?? $b['description'] ?? ''), $b['notes'] ?? null]);
        pokelar_json(200, ['ok' => true]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/move-properties/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM move_property_notes WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $route === '/admin/abilities') {
        $b = pokelar_read_json_body();
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome abilità obbligatorio.']);
        }
        $dbId = isset($b['dbId']) && is_numeric($b['dbId']) ? (int) $b['dbId'] : null;
        $slug = pokelar_slug((string) ($b['id'] ?? $name), 'ab', 0);
        if ($dbId) {
            $pdo->prepare('UPDATE abilities SET name_it=?, name_en=?, ability_type=?, trigger_text=?, description=?, mechanical_effects=?, is_custom=?, source_page=? WHERE id=?')
                ->execute([$name, $b['nameEn'] ?? null, (string) ($b['type'] ?? 'Passiva'), (string) ($b['trigger'] ?? ''), (string) ($b['description'] ?? ''), $b['mechanicalEffects'] ?? null, !empty($b['isCustom']) ? 1 : 0, $b['sourcePage'] ?? null, $dbId]);
        } else {
            $pdo->prepare(
                'INSERT INTO abilities (slug, name_it, name_en, ability_type, trigger_text, description, mechanical_effects, is_custom, source_page)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE name_it=VALUES(name_it), name_en=VALUES(name_en), ability_type=VALUES(ability_type), trigger_text=VALUES(trigger_text), description=VALUES(description), mechanical_effects=VALUES(mechanical_effects), is_custom=VALUES(is_custom), source_page=VALUES(source_page)'
            )->execute([$slug, $name, $b['nameEn'] ?? null, (string) ($b['type'] ?? 'Passiva'), (string) ($b['trigger'] ?? ''), (string) ($b['description'] ?? ''), $b['mechanicalEffects'] ?? null, !empty($b['isCustom']) ? 1 : 0, $b['sourcePage'] ?? null]);
            $dbId = (int) $pdo->lastInsertId();
        }
        pokelar_log_operation($pdo, $actor, 'save_ability', 'abilities', (string) $dbId, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'dbId' => $dbId]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/abilities/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM abilities WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_ability', 'abilities', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && $route === '/admin/items') {
        $b = pokelar_read_json_body();
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome strumento obbligatorio.']);
        }
        $dbId = isset($b['dbId']) && is_numeric($b['dbId']) ? (int) $b['dbId'] : null;
        $slug = pokelar_slug((string) ($b['id'] ?? $name), 'item', 0);
        try {
            $profile = pokelar_item_profile($b['useProfile'] ?? null);
            $definition=array_key_exists('effectDefinitions',$b) ? pokelar_item_validate_definition($b['effectDefinitions']) : null;
            if ($profile && in_array(pokelar_item_medicine($name)['kind'] ?? '',['potion','full','cure'],true)) throw new DomainException('Questo medicinale usa gli effetti ufficiali Pokérole.');
        } catch (DomainException $e) {
            pokelar_json(422, ['ok'=>false,'error'=>$e->getMessage()]);
        }
        $pdo->beginTransaction();
        try {
            if ($dbId) {
                $pdo->prepare(
                    'UPDATE items SET name=?, category=?, description=?, effect=?, cost=?, image_url=?, is_healing_item=?, default_max_uses=?, is_consumable=?, is_stackable=?, healing_units=?, special_properties=?, is_custom=? WHERE id=?'
                )->execute([
                    $name, (string) ($b['category'] ?? 'Strumento Base'), (string) ($b['description'] ?? ''), (string) ($b['effect'] ?? ''),
                    $b['cost'] ?? null, $b['imageUrl'] ?? null, !empty($b['isHealingItem']) ? 1 : 0,
                    isset($b['defaultMaxUses']) && $b['defaultMaxUses'] !== '' ? (int) $b['defaultMaxUses'] : null,
                    !isset($b['isConsumable']) || $b['isConsumable'] ? 1 : 0,
                    !isset($b['isStackable']) || $b['isStackable'] ? 1 : 0,
                    isset($b['healingUnits']) && $b['healingUnits'] !== '' ? (int) $b['healingUnits'] : null,
                    $b['specialProperties'] ?? null, !empty($b['isCustom']) ? 1 : 0, $dbId,
                ]);
            } else {
                $pdo->prepare(
                    'INSERT INTO items (slug, name, category, description, effect, cost, image_url, is_healing_item, default_max_uses, is_consumable, is_stackable, healing_units, special_properties, is_custom)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), name=VALUES(name), category=VALUES(category), description=VALUES(description), effect=VALUES(effect), cost=VALUES(cost), image_url=VALUES(image_url), is_healing_item=VALUES(is_healing_item), default_max_uses=VALUES(default_max_uses), is_consumable=VALUES(is_consumable), is_stackable=VALUES(is_stackable), healing_units=VALUES(healing_units), special_properties=VALUES(special_properties), is_custom=VALUES(is_custom)'
                )->execute([
                    $slug, $name, (string) ($b['category'] ?? 'Strumento Base'), (string) ($b['description'] ?? ''), (string) ($b['effect'] ?? ''),
                    $b['cost'] ?? null, $b['imageUrl'] ?? null, !empty($b['isHealingItem']) ? 1 : 0,
                    isset($b['defaultMaxUses']) && $b['defaultMaxUses'] !== '' ? (int) $b['defaultMaxUses'] : null,
                    !isset($b['isConsumable']) || $b['isConsumable'] ? 1 : 0,
                    !isset($b['isStackable']) || $b['isStackable'] ? 1 : 0,
                    isset($b['healingUnits']) && $b['healingUnits'] !== '' ? (int) $b['healingUnits'] : null,
                    $b['specialProperties'] ?? null, !empty($b['isCustom']) ? 1 : 0,
                ]);
                $dbId = (int) $pdo->lastInsertId();
            }
            if (array_key_exists('useProfile', $b) && ($profile || pokelar_col_exists($pdo,'items','use_profile_json'))) {
                $pdo->prepare('UPDATE items SET use_profile_json=? WHERE id=?')
                    ->execute([pokelar_json_encode_nullable($profile), $dbId]);
            }
            if (array_key_exists('effectDefinitions',$b)) {
                if (!pokelar_col_exists($pdo,'items','effect_definitions_json')) throw new DomainException('Applicare prima la migrazione della colonna effetti strutturati.');
                $pdo->prepare('UPDATE items SET effect_definitions_json=? WHERE id=?')->execute([pokelar_json_encode_nullable($definition),$dbId]);
            }
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
        pokelar_log_operation($pdo, $actor, 'save_item', 'items', (string) $dbId, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'dbId' => $dbId]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/items/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM items WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_item', 'items', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && preg_match('#^/admin/import-csv/([a-z]+)$#', $route, $m)) {
        $entity = $m[1];
        $body = pokelar_read_json_body();
        $rows = is_array($body['rows'] ?? null) ? $body['rows'] : [];
        if (empty($rows)) {
            pokelar_json(400, ['ok' => false, 'error' => 'Nessuna riga CSV valida ricevuta.']);
        }
        $pdo->beginTransaction();
        try {
            $imported = 0;
            if ($entity === 'species') {
                $st = $pdo->prepare(
                    'INSERT INTO pokemon_species (id, dex_number, name, form_name, gen, types_json, base_hp, sprite_url, notes)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE name=VALUES(name), form_name=VALUES(form_name), gen=VALUES(gen), types_json=VALUES(types_json), base_hp=VALUES(base_hp), sprite_url=COALESCE(VALUES(sprite_url), sprite_url), notes=VALUES(notes)'
                );
                foreach ($rows as $idx => $r) {
                    $name = trim((string) ($r['name'] ?? $r['nome'] ?? ''));
                    if ($name === '') {
                        continue;
                    }
                    $id = (int) ($r['id'] ?? preg_replace('/\D/', '', (string) ($r['dex_number'] ?? $r['dexNumber'] ?? '')) ?: (2000 + $idx));
                    $dex = trim((string) ($r['dex_number'] ?? $r['dexNumber'] ?? ('#' . str_pad((string) $id, 3, '0', STR_PAD_LEFT))));
                    $typesRaw = (string) ($r['types'] ?? $r['tipi'] ?? 'Normale');
                    $types = array_values(array_filter(array_map('trim', preg_split('/[,\/|]/', $typesRaw))));
                    $st->execute([$id, $dex, $name, $r['form_name'] ?? $r['formName'] ?? null, max(1, (int) ($r['gen'] ?? 1)), json_encode($types ?: ['Normale']), isset($r['base_hp']) ? (int) $r['base_hp'] : 4, $r['sprite_url'] ?? $r['spriteUrl'] ?? null, $r['notes'] ?? null]);
                    $imported++;
                }
            } elseif (in_array($entity, ['moves', 'abilities', 'items', 'warehouse', 'mensa'], true)) {
                $res = pokelar_upsert_encyclopedias($pdo, [$entity => $rows]);
                $imported = (int) ($res[$entity] ?? 0);
            } else {
                $pdo->rollBack();
                pokelar_json(400, ['ok' => false, 'error' => 'Entità CSV non supportata: ' . $entity]);
            }
            $pdo->commit();
            pokelar_log_operation($pdo, $actor, 'import_csv', $entity, null, ['imported' => $imported]);
            pokelar_json(200, ['ok' => true, 'imported' => $imported]);
        } catch (Throwable $e) {
            $pdo->rollBack();
            pokelar_json(500, ['ok' => false, 'error' => 'Errore importazione CSV: ' . $e->getMessage()]);
        }
    }

    // =========================================================================
    // 8. MAGAZZINO & MENSA
    // =========================================================================
    if ($method === 'POST' && $route === '/admin/warehouse') {
        $b = pokelar_admin_inherit_item($pdo, pokelar_read_json_body());
        $itemId = (int) ($b['itemId'] ?? 0) ?: null;
        $replaceLink = array_key_exists('itemId', $b);
        $name = trim((string) ($b['name'] ?? $b['itemName'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome articolo magazzino obbligatorio.']);
        }
        $dbId = isset($b['dbId']) && is_numeric($b['dbId']) ? (int) $b['dbId'] : null;
        $slug = pokelar_slug((string) ($b['id'] ?? $name), 'wh', 0);
        if ($dbId) {
            $pdo->prepare(
                'UPDATE warehouse_items SET item_id=IF(?, ?, item_id), item_name=?, category=?, impiego=?, stock_qty=?, price=?, description=?, effect=?, image_url=?, is_available=?, max_limit_per_trainer=?, notes=? WHERE id=?'
            )->execute([
                (int) $replaceLink, $itemId, $name, (string) ($b['category'] ?? 'Attrezzatura'), (string) ($b['impiego'] ?? ''),
                max(0, (int) ($b['scortaIniziale'] ?? $b['stockQty'] ?? 0)), $b['cost'] ?? $b['price'] ?? null,
                (string) ($b['description'] ?? ''), (string) ($b['effect'] ?? ''), $b['imageUrl'] ?? null,
                !isset($b['isAvailable']) || $b['isAvailable'] ? 1 : 0,
                isset($b['maxLimitPerTrainer']) && $b['maxLimitPerTrainer'] !== '' ? (int) $b['maxLimitPerTrainer'] : null,
                $b['notes'] ?? null, $dbId,
            ]);
        } else {
            $pdo->prepare(
                'INSERT INTO warehouse_items (slug, item_id, item_name, category, impiego, stock_qty, price, description, effect, image_url, is_available, max_limit_per_trainer, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), item_id=COALESCE(VALUES(item_id), item_id), item_name=VALUES(item_name), category=VALUES(category), impiego=VALUES(impiego), stock_qty=VALUES(stock_qty), price=VALUES(price), description=VALUES(description), effect=VALUES(effect), image_url=VALUES(image_url), is_available=VALUES(is_available), max_limit_per_trainer=VALUES(max_limit_per_trainer), notes=VALUES(notes)'
            )->execute([
                $slug, $itemId, $name, (string) ($b['category'] ?? 'Attrezzatura'), (string) ($b['impiego'] ?? ''),
                max(0, (int) ($b['scortaIniziale'] ?? $b['stockQty'] ?? 0)), $b['cost'] ?? $b['price'] ?? null,
                (string) ($b['description'] ?? ''), (string) ($b['effect'] ?? ''), $b['imageUrl'] ?? null,
                !isset($b['isAvailable']) || $b['isAvailable'] ? 1 : 0,
                isset($b['maxLimitPerTrainer']) && $b['maxLimitPerTrainer'] !== '' ? (int) $b['maxLimitPerTrainer'] : null,
                $b['notes'] ?? null,
            ]);
            $dbId = (int) $pdo->lastInsertId();
        }
        pokelar_log_operation($pdo, $actor, 'save_warehouse_item', 'warehouse_items', (string) $dbId, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'dbId' => $dbId]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/warehouse/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM warehouse_items WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_warehouse_item', 'warehouse_items', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }
    if ($method === 'GET' && $route === '/admin/warehouse/movements') {
        $rows = $pdo->query(
            'SELECT wm.*, t.name AS trainer_name FROM warehouse_movements wm LEFT JOIN trainers t ON t.id = wm.trainer_id ORDER BY wm.id DESC LIMIT 100'
        )->fetchAll();
        pokelar_json(200, ['ok' => true, 'movements' => $rows]);
    }

    if ($method === 'POST' && $route === '/admin/mensa') {
        $b = pokelar_admin_inherit_item($pdo, pokelar_read_json_body());
        $itemId = (int) ($b['itemId'] ?? 0) ?: null;
        $replaceLink = array_key_exists('itemId', $b);
        $name = trim((string) ($b['name'] ?? $b['itemName'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome piatto/razione mensa obbligatorio.']);
        }
        $dbId = isset($b['dbId']) && is_numeric($b['dbId']) ? (int) $b['dbId'] : null;
        $slug = pokelar_slug((string) ($b['id'] ?? $name), 'mensa', 0);
        if ($dbId) {
            $pdo->prepare(
                'UPDATE mensa_items SET item_id=IF(?, ?, item_id), item_name=?, category=?, price=?, stock_qty=?, effect=?, description=?, image_url=?, available=?, daily_limit=?, notes=? WHERE id=?'
            )->execute([
                (int) $replaceLink, $itemId, $name, (string) ($b['category'] ?? 'Mensa'), $b['cost'] ?? $b['price'] ?? null,
                isset($b['scorta']) && $b['scorta'] !== '' ? (int) $b['scorta'] : null,
                (string) ($b['effect'] ?? ''), (string) ($b['description'] ?? ''), $b['imageUrl'] ?? null,
                !isset($b['available']) || $b['available'] ? 1 : 0,
                isset($b['dailyLimit']) && $b['dailyLimit'] !== '' ? (int) $b['dailyLimit'] : null,
                $b['notes'] ?? null, $dbId,
            ]);
        } else {
            $pdo->prepare(
                'INSERT INTO mensa_items (slug, item_id, item_name, category, price, stock_qty, effect, description, image_url, available, daily_limit, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE id=LAST_INSERT_ID(id), item_id=COALESCE(VALUES(item_id), item_id), item_name=VALUES(item_name), category=VALUES(category), price=VALUES(price), stock_qty=VALUES(stock_qty), effect=VALUES(effect), description=VALUES(description), image_url=VALUES(image_url), available=VALUES(available), daily_limit=VALUES(daily_limit), notes=VALUES(notes)'
            )->execute([
                $slug, $itemId, $name, (string) ($b['category'] ?? 'Mensa'), $b['cost'] ?? $b['price'] ?? null,
                isset($b['scorta']) && $b['scorta'] !== '' ? (int) $b['scorta'] : null,
                (string) ($b['effect'] ?? ''), (string) ($b['description'] ?? ''), $b['imageUrl'] ?? null,
                !isset($b['available']) || $b['available'] ? 1 : 0,
                isset($b['dailyLimit']) && $b['dailyLimit'] !== '' ? (int) $b['dailyLimit'] : null,
                $b['notes'] ?? null,
            ]);
            $dbId = (int) $pdo->lastInsertId();
        }
        pokelar_log_operation($pdo, $actor, 'save_mensa_item', 'mensa_items', (string) $dbId, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'dbId' => $dbId]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/mensa/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM mensa_items WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_mensa_item', 'mensa_items', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }
    if ($method === 'GET' && $route === '/admin/mensa/transactions') {
        $rows = $pdo->query(
            'SELECT mt.*, t.name AS trainer_name FROM mensa_transactions mt LEFT JOIN trainers t ON t.id = mt.trainer_id ORDER BY mt.id DESC LIMIT 100'
        )->fetchAll();
        pokelar_json(200, ['ok' => true, 'transactions' => $rows]);
    }

    // =========================================================================
    // 9. MODULI POKÉLAR & RISPOSTE MASTER
    // =========================================================================
    if ($method === 'GET' && $route === '/admin/modules') {
        $trainers = $pdo->query("SELECT id,name,trnr_code FROM trainers WHERE is_archived=0 AND trainer_type='PG' ORDER BY name,id")->fetchAll();
        $modules = $pdo->query('SELECT tm.* FROM trainer_modules tm JOIN trainers t ON t.id=tm.trainer_id
            WHERE t.is_archived=0 AND tm.is_unlocked=1 ORDER BY tm.id')->fetchAll();
        $byTrainer = [];
        $owners = [];
        foreach ($modules as $row) {
            $byTrainer[$row['trainer_id']][] = $row;
            $code = strtoupper($row['module_id']);
            $owners[$code === 'NERO' ? 'ROCKET' : $code][$row['trainer_id']] = true;
        }
        foreach ($trainers as &$trainer) {
            $trainer['id'] = (int)$trainer['id'];
            $trainer['config'] = pokelar_trainer_module_config($byTrainer[$trainer['id']] ?? []);
        }
        unset($trainer);
        pokelar_json(200,['definitions'=>pokelar_fetch_module_definitions($pdo,true),'devices'=>$trainers,
            'owners'=>(object)array_map('count',$owners)]);
    }

    if ($method === 'GET' && $route === '/admin/modules/operations') {
        $before = filter_var($_GET['before'] ?? PHP_INT_MAX,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
        if ($before === false) pokelar_json(400,['error'=>'Cursore non valido.']);
        $query = $pdo->prepare("SELECT l.id,l.trainer_id,t.name AS trainer_name,t.trnr_code,l.module_id,
            l.action_name,l.dice_count,l.successes,l.outcome,l.created_at
            FROM dice_roll_logs l LEFT JOIN trainers t ON t.id=l.trainer_id
            WHERE l.id<? AND (UPPER(l.module_id) IN
                ('ACCESS','STATUS','COM','ARCHIVE','INTERFACE','SCAN','MAP','RADAR','SONAR','TRACE','DEX','CAMERA','MED','REPAIR','SPETTROSONDA','ROCKET','NERO')
                OR EXISTS (SELECT 1 FROM module_definitions m WHERE m.module_id=l.module_id))
            ORDER BY l.id DESC LIMIT 51");
        $query->execute([$before]);
        $rows = $query->fetchAll();
        $more = count($rows)>50;
        if ($more) array_pop($rows);
        pokelar_json(200,['operations'=>$rows,'nextBefore'=>$more ? (int)end($rows)['id'] : null]);
    }

    if ($method === 'POST' && $route === '/admin/modules') {
        $b = pokelar_read_json_body();
        $modId = strtoupper(trim((string) ($b['moduleId'] ?? '')));
        $disp = trim((string) ($b['displayName'] ?? ''));
        if ($modId === '' || $disp === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'ID modulo e nome visualizzato obbligatori.']);
        }
        $pdo->prepare(
            'INSERT INTO module_definitions (module_id, display_name, description, icon_name, category, behavior_type, config_json, is_enabled, is_secret, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               display_name=VALUES(display_name), description=VALUES(description), icon_name=VALUES(icon_name),
               category=VALUES(category), behavior_type=VALUES(behavior_type), config_json=VALUES(config_json),
               is_enabled=VALUES(is_enabled), is_secret=VALUES(is_secret), sort_order=VALUES(sort_order)'
        )->execute([
            $modId, $disp, (string) ($b['description'] ?? ''), $b['iconName'] ?? null,
            $b['category'] ?? null, $b['behaviorType'] ?? null,
            pokelar_json_encode_nullable($b['config'] ?? []),
            !isset($b['isEnabled']) || $b['isEnabled'] ? 1 : 0,
            !empty($b['isSecret']) ? 1 : 0,
            (int) ($b['sortOrder'] ?? 0),
        ]);
        pokelar_log_operation($pdo, $actor, 'save_module_def', 'module_definitions', $modId);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $route === '/admin/responses') {
        $rows = $pdo->query(
            'SELECT r.*, t.name AS trainer_name, t.trnr_code
             FROM master_module_responses r
             LEFT JOIN trainers t ON t.id = r.trainer_id
             ORDER BY r.module_id ASC, r.trainer_scope_id ASC, r.successes ASC'
        )->fetchAll();
        pokelar_json(200, ['ok' => true, 'responses' => $rows]);
    }
    if ($method === 'POST' && $route === '/admin/responses') {
        $b = pokelar_read_json_body();
        $modId = strtoupper(trim((string) ($b['moduleId'] ?? '')));
        if ($modId === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Modulo obbligatorio.']);
        }
        $trainerId = isset($b['trainerId']) && is_numeric($b['trainerId']) && (int) $b['trainerId'] > 0 ? (int) $b['trainerId'] : null;
        $scopeId = $trainerId ?? 0;
        $successes = max(0, min(10, (int) ($b['successes'] ?? 0)));
        $contents = [
            (string) ($b['successLabel'] ?? ($successes === 4 ? '4+ Successi' : $successes . ' Successi')),
            (string) ($b['title'] ?? ''), (string) ($b['description'] ?? ''),
            $b['telemetry'] ?? null, $b['notes'] ?? null,
            !empty($b['isSecret']) ? 1 : 0, !isset($b['isActive']) || $b['isActive'] ? 1 : 0, $email,
        ];
        if (isset($b['id'])) {
            $id = (int)$b['id'];
            $existing = $pdo->prepare('SELECT 1 FROM master_module_responses WHERE id=? AND module_id=? AND trainer_scope_id=? AND successes=?');
            $existing->execute([$id,$modId,$scopeId,$successes]);
            if (!$existing->fetchColumn()) pokelar_json(409,['error'=>'Risposta cambiata. Aggiorna il modulo.']);
            $pdo->prepare('UPDATE master_module_responses SET success_label=?,title=?,description=?,telemetry=?,notes=?,is_secret=?,is_active=?,updated_by_email=?
                WHERE id=? AND module_id=? AND trainer_scope_id=? AND successes=?')
                ->execute([...$contents,$id,$modId,$scopeId,$successes]);
        } else {
            $pdo->prepare('INSERT IGNORE INTO module_definitions (module_id, display_name) VALUES (?, ?)')->execute([$modId, 'Modulo ' . $modId]);
            $insert = 'INSERT INTO master_module_responses (module_id,trainer_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active,updated_by_email)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?)';
            if (empty($b['createOnly'])) {
                $insert .= ' ON DUPLICATE KEY UPDATE trainer_id=VALUES(trainer_id),success_label=VALUES(success_label),title=VALUES(title),
                    description=VALUES(description),telemetry=VALUES(telemetry),notes=VALUES(notes),is_secret=VALUES(is_secret),
                    is_active=VALUES(is_active),updated_by_email=VALUES(updated_by_email)';
            }
            try {
                $pdo->prepare($insert)->execute([$modId,$trainerId,$scopeId,$successes,...$contents]);
            } catch (PDOException $error) {
                if (!empty($b['createOnly']) && (int)($error->errorInfo[1] ?? 0) === 1062) {
                    pokelar_json(409,['error'=>'Esiste già una risposta per questa soglia e questo allenatore.']);
                }
                throw $error;
            }
        }
        pokelar_log_operation($pdo, $actor, 'save_module_response', 'master_module_responses', $modId . ':' . $scopeId . ':' . $successes);
        pokelar_json(200, ['ok' => true]);
    }
    if ($method === 'DELETE' && preg_match('#^/admin/responses/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM master_module_responses WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_module_response', 'master_module_responses', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    // =========================================================================
    // 10. GESTIONE DEX
    // =========================================================================
    if ($method === 'PUT' && $route === '/admin/dex-target') {
        $b = pokelar_read_json_body();
        pokelar_upsert_dex_target($pdo, $b, $email);
        pokelar_log_operation($pdo, $actor, 'update_dex_target', 'master_dex_target', 'active', ['pokemon' => $b['pokemonName'] ?? '']);
        pokelar_json(200, ['ok' => true]);
    }
    if ($method === 'GET' && $route === '/admin/dex-logs') {
        $rows = $pdo->query(
            'SELECT dl.*, t.name AS trainer_name, t.trnr_code
             FROM dex_scan_logs dl
             LEFT JOIN trainers t ON t.id = dl.trainer_id
             ORDER BY dl.id DESC LIMIT 100'
        )->fetchAll();
        pokelar_json(200, ['ok' => true, 'logs' => $rows]);
    }

    // =========================================================================
    // 11. ARCHIVE DOCUMENTI & ASSEGNAZIONI
    // =========================================================================
    if(($archive=pokelar_archive_match($method,$route))&&$archive['master'])pokelar_archive_legacy_dispatch($pdo,$cfg,$actor,$method,$archive);

    if ($method === 'PUT' && $route === '/admin/archive/rocket-folder') {
        $folder = pokelar_read_json_body()['folder'] ?? null;
        if ($folder !== null) {
            if (!is_string($folder) || !preg_match('/^PC-\S/iu', $folder)) {
                pokelar_json(400, ['ok' => false, 'error' => 'Seleziona una cartella ARCHIVE con nome PC-nomePNG.']);
            }
            $query = $pdo->prepare('SELECT label FROM archive_folders WHERE label = ?');
            $query->execute([$folder]);
            $folder = $query->fetchColumn();
            if ($folder === false) pokelar_json(404, ['ok' => false, 'error' => 'Cartella ARCHIVE non trovata.']);
        }
        $pdo->exec("INSERT IGNORE INTO module_definitions (module_id, display_name, is_secret) VALUES ('ROCKET', 'Modulo Nero', 1)");
        $config = "IF(JSON_VALID(config_json) AND JSON_TYPE(config_json) = 'OBJECT', config_json, '{}')";
        $update = $folder === null ? "JSON_REMOVE($config, '$.scanFolder')" : "JSON_SET($config, '$.scanFolder', ?)";
        $pdo->prepare("UPDATE module_definitions SET config_json = $update WHERE module_id = 'ROCKET'")
            ->execute($folder === null ? [] : [$folder]);
        pokelar_log_operation($pdo, $actor, 'select_rocket_folder', 'module_definitions', 'ROCKET', ['folder' => $folder]);
        pokelar_json(200, ['ok' => true, 'folder' => $folder]);
    }

    // =========================================================================
    // 12. LUOGHI & OGGETTI RACCOGLIBILI
    // =========================================================================
    if ($method === 'GET' && $route === '/admin/locations') {
        $locs = $pdo->query('SELECT * FROM locations ORDER BY sort_order ASC, id DESC')->fetchAll();
        $lootQ = $pdo->prepare('SELECT ll.*, t.name AS collected_by_name FROM location_loot ll LEFT JOIN trainers t ON t.id = ll.collected_by_trainer_id WHERE ll.location_id = ? ORDER BY ll.id ASC');
        foreach ($locs as &$loc) {
            $lootQ->execute([$loc['id']]);
            $loc['loot'] = $lootQ->fetchAll();
        }
        pokelar_json(200, ['ok' => true, 'locations' => $locs]);
    }

    if ($method === 'POST' && $route === '/admin/locations') {
        $b = pokelar_read_json_body();
        $name = trim((string) ($b['name'] ?? ''));
        if ($name === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome luogo obbligatorio.']);
        }
        $slug = pokelar_slug((string) ($b['slug'] ?? $name), 'loc', 0);
        $prior=$pdo->prepare('SELECT map_image_url,camera_image_url FROM locations WHERE slug=?');
        $prior->execute([$slug]);
        $old=$prior->fetch(PDO::FETCH_ASSOC) ?: [];
        pokelar_validate_location_media_change($pdo,$b['mapImageUrl'] ?? null,$old['map_image_url'] ?? null);
        pokelar_validate_location_media_change($pdo,$b['cameraImageUrl'] ?? null,$old['camera_image_url'] ?? null);
        $pdo->prepare(
            'INSERT INTO locations (slug, name, region_label, description, map_image_url, camera_image_url, radar_notes, is_published, is_secret, sort_order)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE name=VALUES(name), region_label=VALUES(region_label), description=VALUES(description), map_image_url=VALUES(map_image_url), camera_image_url=VALUES(camera_image_url), radar_notes=VALUES(radar_notes), is_published=VALUES(is_published), is_secret=VALUES(is_secret), sort_order=VALUES(sort_order)'
        )->execute([
            $slug, $name, $b['regionLabel'] ?? null, $b['description'] ?? null,
            $b['mapImageUrl'] ?? null, $b['cameraImageUrl'] ?? null, $b['radarNotes'] ?? null,
            !isset($b['isPublished']) || $b['isPublished'] ? 1 : 0,
            !empty($b['isSecret']) ? 1 : 0,
            (int) ($b['sortOrder'] ?? 0),
        ]);
        $id = (int) $pdo->lastInsertId();
        pokelar_log_operation($pdo, $actor, 'save_location', 'locations', (string) $id, ['name' => $name]);
        pokelar_json(200, ['ok' => true, 'id' => $id]);
    }

    if ($method === 'PUT' && preg_match('#^/admin/locations/(\d+)$#', $route, $m)) {
        $id = (int) $m[1];
        $b = pokelar_read_json_body();
        $prior=$pdo->prepare('SELECT map_image_url,camera_image_url FROM locations WHERE id=?');
        $prior->execute([$id]);
        $old=$prior->fetch(PDO::FETCH_ASSOC) ?: [];
        pokelar_validate_location_media_change($pdo,$b['mapImageUrl'] ?? null,$old['map_image_url'] ?? null);
        pokelar_validate_location_media_change($pdo,$b['cameraImageUrl'] ?? null,$old['camera_image_url'] ?? null);
        $pdo->prepare(
            'UPDATE locations SET name=?, region_label=?, description=?, map_image_url=?, camera_image_url=?, radar_notes=?, is_published=?, is_secret=?, sort_order=? WHERE id=?'
        )->execute([
            trim((string) ($b['name'] ?? 'Luogo')), $b['regionLabel'] ?? null, $b['description'] ?? null,
            $b['mapImageUrl'] ?? null, $b['cameraImageUrl'] ?? null, $b['radarNotes'] ?? null,
            !isset($b['isPublished']) || $b['isPublished'] ? 1 : 0,
            !empty($b['isSecret']) ? 1 : 0,
            (int) ($b['sortOrder'] ?? 0), $id,
        ]);
        pokelar_log_operation($pdo, $actor, 'update_location', 'locations', (string) $id);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'DELETE' && preg_match('#^/admin/locations/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM locations WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_log_operation($pdo, $actor, 'delete_location', 'locations', $m[1]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'POST' && preg_match('#^/admin/locations/(\d+)/loot$#', $route, $m)) {
        $locId = (int) $m[1];
        $b = pokelar_read_json_body();
        $itemName = trim((string) ($b['itemName'] ?? ''));
        if ($itemName === '') {
            pokelar_json(400, ['ok' => false, 'error' => 'Nome oggetto raccoglibile obbligatorio.']);
        }
        $pdo->prepare('INSERT INTO location_loot (location_id, item_id, item_name, quantity, rarity, notes) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$locId, isset($b['itemId']) && is_numeric($b['itemId']) ? (int) $b['itemId'] : null, $itemName, max(1, (int) ($b['quantity'] ?? 1)), $b['rarity'] ?? null, $b['notes'] ?? null]);
        pokelar_json(201, ['ok' => true, 'id' => (int) $pdo->lastInsertId()]);
    }

    if ($method === 'PATCH' && preg_match('#^/admin/location-loot/(\d+)$#', $route, $m)) {
        $lootId = (int) $m[1];
        $b = pokelar_read_json_body();
        $isCol = !empty($b['isCollected']) ? 1 : 0;
        $trainerId = isset($b['collectedByTrainerId']) && is_numeric($b['collectedByTrainerId']) ? (int) $b['collectedByTrainerId'] : null;
        $pdo->prepare('UPDATE location_loot SET is_collected=?, collected_by_trainer_id=?, collected_at = CASE WHEN ? = 1 THEN NOW() ELSE NULL END WHERE id=?')
            ->execute([$isCol, $trainerId, $isCol, $lootId]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'DELETE' && preg_match('#^/admin/location-loot/(\d+)$#', $route, $m)) {
        $pdo->prepare('DELETE FROM location_loot WHERE id = ?')->execute([(int) $m[1]]);
        pokelar_json(200, ['ok' => true]);
    }

    // =========================================================================
    // 13. CONFIGURAZIONE CAMPAGNA, AUDIT LOGS & DIAGNOSTICA DATABASE
    // =========================================================================
    if($method==='PUT'&&$route==='/admin/campaign/effects/cancel'){
        $body=pokelar_read_json_body();
        $pdo->beginTransaction();
        try{
            $result=pokelar_campaign_cancel_effects($pdo,$body,null);
            pokelar_log_operation($pdo,$actor,'cancel_effects','campaign_item_effects',(string)$result['ids'][0],$result);
            $pdo->commit();
        }catch(Throwable $e){
            if($pdo->inTransaction())$pdo->rollBack();
            if($e instanceof DomainException)pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]);
            throw $e;
        }
        pokelar_json(200,['ok'=>true]);
    }
    if ($method==='PUT' && preg_match('#^/admin/campaign/rest/(\d+)$#D',$route,$rest)) {
        $result=pokelar_item_confirm_rest($pdo,(int)$rest[1]);
        pokelar_log_operation($pdo,$actor,'confirm_rest','campaign_item_effects',$rest[1],$result);
        pokelar_json(200,['ok'=>true,'changes'=>$result]);
    }
    if ($method==='PUT' && in_array($route,['/admin/campaign/time','/admin/campaign/feed','/admin/campaign/center'],true)) {
        try {
            $result=pokelar_campaign_change($pdo,pokelar_read_json_body(),$route==='/admin/campaign/feed',null,$route==='/admin/campaign/center');
            pokelar_log_operation($pdo,$actor,$route==='/admin/campaign/center'?'pokemon_center':'campaign_time','campaign_config','master',$result);
            pokelar_json(200,['ok'=>true]+$result);
        } catch (DomainException $e) { pokelar_json(409,['ok'=>false,'error'=>$e->getMessage()]); }
    }
    if ($method === 'GET' && $route === '/admin/campaign') {
        $row = $pdo->query("SELECT * FROM campaign_config WHERE id = 'master' LIMIT 1")->fetch();
        $effects=pokelar_campaign_ready($pdo) ? $pdo->query("SELECT e.*,COALESCE(p.name,t.name) AS target_name FROM campaign_item_effects e LEFT JOIN trainers t ON t.id=e.trainer_id LEFT JOIN trainer_pokemon p ON p.id=e.pokemon_id WHERE e.state IN ('pending','active') ORDER BY e.activate_hour,e.id")->fetchAll() : [];
        pokelar_json(200, ['ok' => true, 'campaign' => $row,'effects'=>$effects]);
    }

    if ($method === 'PUT' && $route === '/admin/campaign') {
        $b = pokelar_read_json_body();
        $name = trim((string) ($b['campaignName'] ?? 'Progetto Argento'));
        $settings = is_array($b['settings'] ?? null) ? $b['settings'] : [];
        $pdo->prepare(
            "INSERT INTO campaign_config (id, campaign_name, data_mode, settings_json, updated_by_email)
             VALUES ('master', ?, 'db_only', ?, ?)
             ON DUPLICATE KEY UPDATE
               campaign_name = VALUES(campaign_name),
               data_mode = 'db_only',
               settings_json = VALUES(settings_json),
               updated_by_email = VALUES(updated_by_email)"
        )->execute([$name, pokelar_json_encode_nullable($settings), $email]);
        pokelar_log_operation($pdo, $actor, 'update_campaign_config', 'campaign_config', 'master', ['campaignName' => $name]);
        pokelar_json(200, ['ok' => true]);
    }

    if ($method === 'GET' && $route === '/admin/logs') {
        $rows = $pdo->query('SELECT * FROM operation_logs ORDER BY id DESC LIMIT 200')->fetchAll();
        pokelar_json(200, ['ok' => true, 'logs' => $rows]);
    }

    if ($method === 'GET' && $route === '/admin/diagnostics') {
        $tables = $pdo->query(
            'SELECT TABLE_NAME, TABLE_ROWS, DATA_LENGTH, INDEX_LENGTH
             FROM INFORMATION_SCHEMA.TABLES
             WHERE TABLE_SCHEMA = DATABASE()
             ORDER BY TABLE_NAME ASC'
        )->fetchAll();
        $uploadsBase = $cfg['UPLOADS_DIR'];
        $uploadsWritable = is_dir($uploadsBase) ? is_writable($uploadsBase) : is_writable(dirname($uploadsBase));
        $dbVersion = (string) $pdo->query('SELECT VERSION()')->fetchColumn();
        pokelar_json(200, [
            'ok' => true,
            'dbVersion' => $dbVersion,
            'phpVersion' => PHP_VERSION,
            'uploadsDir' => $uploadsBase,
            'uploadsWritable' => $uploadsWritable,
            'tableCount' => count($tables),
            'tables' => $tables,
        ]);
    }

    if ($method === 'POST' && $route === '/admin/diagnostics/migrate') {
        $applied = pokelar_run_additive_migrations($pdo);
        pokelar_log_operation($pdo, $actor, 'run_additive_migration', 'database', 'schema', ['appliedCount' => count($applied)]);
        pokelar_json(200, ['ok' => true, 'applied' => $applied]);
    }

    return false;
}
