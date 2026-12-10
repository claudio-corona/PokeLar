<?php
declare(strict_types=1);

const POKELAR_BATTLE_CONDITIONS = [
    'burn'=>['Scottatura I','fissa',1,1,0,4], 'majorBurn'=>['Scottatura II','fissa',2,2,0,6],
    'severeBurn'=>['Scottatura III','aggravante',3,3,2,8], 'freeze'=>['Congelamento','fissa',1,0,0,0],
    'paralysis'=>['Paralisi','fissa',1,0,0,0], 'poison'=>['Avvelenamento','fissa',1,2,0,0],
    'toxic'=>['Avvelenamento grave','aggravante',2,2,2,0], 'sleep'=>['Sonno','fissa',1,0,0,5],
    'confusion'=>['Confusione','volatile',1,0,0,2], 'flinch'=>['Tentennamento','volatile',1,0,0,0],
    'attraction'=>['Innamoramento','volatile',1,0,0,3], 'disable'=>['Inibizione','volatile',1,0,0,0],
];

function pokelar_battle_new_condition_blocked(array $state, array $pokemon, string $kind): bool
{
    if (!empty($pokemon['ignoreStatusImmunity'])) return false;
    if (str_contains(pokelar_slug($pokemon['species'] ?? ''),'core') &&
        pokelar_battle_has_ability($pokemon,'shields-down','scudosoglia') &&
        (POKELAR_BATTLE_CONDITIONS[$kind][1] ?? 'volatile') !== 'volatile') return true;
    if (pokelar_battle_status_immune($pokemon,$kind)) return true;
    if ($kind==='sleep' && isset($state['round']) && ($state['closeoutField']['uproar'] ?? 0)===$state['round']) return true;
    if ($kind === 'sleep' && pokelar_battle_has_ability($pokemon,'sweet-veil','dolcevelo')) return true;
    $weather = pokelar_battle_weather($state,$pokemon);
    if (($weather === 'temporale' && in_array($kind,['burn','majorBurn','severeBurn'],true)) ||
        ($weather === 'desertico' && $kind === 'freeze')) return true;
    $terrain = pokelar_battle_terrain_type($state);
    if ($terrain === 'fairy') return true;
    if ($weather==='sole-cocente' && $kind==='freeze' || $weather==='pioggia' && in_array($kind,['majorBurn','severeBurn'],true)) return true;
    foreach ($state['participants'] as $member) if (($member['pokemonId'] ?? null)===($pokemon['dbId'] ?? null)) {
        foreach (pokelar_battle_field_records($state,'forceField',$member) as $record) if (!empty($record['fieldRule']['preventNewConditions']) && empty($pokemon['_battleIgnoreForceFields'])) return true;
    }
    if ($weather === 'sole-cocente' &&
        pokelar_battle_has_ability($pokemon,'leaf-guard','fogliamanto')) return true;
    return (POKELAR_BATTLE_CONDITIONS[$kind][1] ?? 'volatile') !== 'volatile' &&
        pokelar_battle_has_ability($pokemon,'purifying-salt','sale-purificante');
}

function pokelar_battle_condition_cards(array $state, string $key, array $pokemon): array
{
    $cards = [];
    if (pokelar_battle_has_ability($pokemon,'comatose','sonno-assoluto')) {
        return [['id'=>'comatose','label'=>'Sonno Assoluto','category'=>'fissa','grade'=>1,
            'damage'=>0,'growth'=>0,'recovery'=>0,'origin'=>'Sonno Assoluto','round'=>null,'successes'=>0,'iceHp'=>null]];
    }
    foreach (array_unique(array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) $pokemon['statusCondition']))) as $kind) {
        if (!isset(POKELAR_BATTLE_CONDITIONS[$kind])) continue;
        [$label,$category,$grade,$damage,$growth,$recovery] = POKELAR_BATTLE_CONDITIONS[$kind];
        $saved = $state['conditions'][$key][$kind] ?? [];
        $cards[] = ['id'=>$kind,'label'=>$label,'category'=>$category,'grade'=>$grade,'damage'=>$damage,
            'growth'=>$growth,'recovery'=>$recovery,'origin'=>$saved['origin'] ?? 'Scheda Pokémon','round'=>$saved['appliedRound'] ?? null,
            'successes'=>$saved['successes'] ?? 0,'iceHp'=>$saved['iceHp'] ?? null,'expiresRound'=>$saved['expiresRound'] ?? null];
    }
    return $cards;
}

// Shared preflight for ordinary status mutations in the CAM transaction.
// Do not silently drop automatic held effects or form-specific mechanics.
function pokelar_battle_scoped_condition_card(PDO $pdo,array $state,string $key,string $scope,bool $allowHeld=false,bool $closeoutCleanup=false):array
{
    if(!$pdo->inTransaction())throw new LogicException('Scoped condition requires context lock');
    $m=$state['participants'][$key]??[];
    $id=$m['pokemonId']??null;
    if(!is_int($id)||$id<1||($m['kind']??null)!=='pokemon'||($m['sourceId']??null)!==$id)
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $q=$pdo->prepare('SELECT trainer_id,held_item_id,held_item_name,held_inventory_id FROM trainer_pokemon WHERE id=? AND campaign_id=? FOR UPDATE');
    $q->execute([$id,$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)throw new DomainException('Pokémon non disponibile.',404);
    $owner=$row['trainer_id']===null?null:(int)$row['trainer_id'];
    if($owner!==($m['trainerId']??null)||(!$allowHeld&&(!empty($row['held_item_id'])||!empty($row['held_item_name'])||!empty($row['held_inventory_id'])))||
        !empty($state['heldOverrides'][$id])||!empty($state['battleForms'][$id])||!empty($state['transformations'][$id])||
        !empty($state['combatEffects'][$key]['commanderTarget']))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $card=pokelar_battle_card($pdo,$state,$id,$scope);
    if(!$card)throw new DomainException('Pokémon non disponibile.',404);
    if(isset($card['iceFaceHp'])||!empty($card['battleProfile']['battlePersistentForm']))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $held=pokelar_battle_held_item($card);
    if($row['held_item_id']!==null||!empty($row['held_item_name'])||$row['held_inventory_id']!==null||$held){
        if(!$allowHeld||!$held||(!$closeoutCleanup&&empty($m['active']))||
            $held['originalHolder']!==$id||$held['inventoryOwner']!==$owner||
            (int)($row['held_item_id']??0)!==(int)($held['heldItemId']??0)||
            (string)($row['held_item_name']??'')!==(string)($held['heldItemName']??'')||
            (int)($row['held_inventory_id']??0)!==(int)($held['heldInventoryId']??0))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $card=pokelar_battle_scoped_held_card($pdo,$state,$m,$held,$scope,$closeoutCleanup);
        $supported=['roundEndHeal','roundEndDamage','consumeHeld','surviveMoveKO','onSuperEffectiveHitStats','reflectCondition','restoreLoweredTraits','afterSoundMoveStat','entryCondition'];
        $kinds=array_column($card['_heldEffects']??[],'kind');
        if(array_diff($kinds,$supported)||(!$kinds&&!pokelar_battle_berry_rule($held['heldItemName'])))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }elseif(!empty($card['_heldEffects']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    return $card;
}

function pokelar_battle_edit_condition(PDO $pdo, array &$state, array $participant, array $body, string $origin = 'Master', ?string $applier = null, bool $bypass = false,?string $scope=null): array
{
    $key = $participant['key'];
    $kind = $body['condition'] ?? null;
    if (!is_string($kind) || !isset(POKELAR_BATTLE_CONDITIONS[$kind])) throw new DomainException('Condizione non valida.');
    if($scope!==null&&(($state['participants'][$key]??null)!==$participant||empty($participant['active'])))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$key,$scope,true):pokelar_battle_card($pdo,$state,$participant['pokemonId']);
    if (!$pokemon) throw new DomainException('Pokémon non disponibile.');
    if($scope!==null&&$applier!==null){
        $source=$state['participants'][$applier]??[];
        if(empty($source['active'])||empty($source['pokemonId']))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        // Validate the reflected target before the first status write.
        // Fury supplies the same key and cannot reflect onto itself.
        if($applier!==$key) {
            $sourceCard=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
            if(!$sourceCard||$sourceCard['trainerId']!==($source['trainerId']??null))throw new DomainException('Pokémon non disponibile.',404);
            if($source['team']!==$participant['team']&&pokelar_battle_has_ability($pokemon,'synchronize','sincronismo'))
                pokelar_battle_scoped_condition_card($pdo,$state,$applier,$scope,true);
        }
    }
    $pokemon = pokelar_battle_combat_type($state,$key,$pokemon);
    if ($bypass) $pokemon['ignoreStatusImmunity'] = true;
    $labels = pokelar_battle_statuses((string) $pokemon['statusCondition']);
    if (!empty($body['remove'])) {
        $labels = array_filter($labels,static fn(string $label): bool => pokelar_battle_status_key($label) !== $kind);
        pokelar_battle_apply_status($pdo,$state,$key,$pokemon,implode(', ',$labels),[],$scope);
        return ['label'=>'Rimossa · '.POKELAR_BATTLE_CONDITIONS[$kind][0]];
    }
    if ($pokemon['hpCurrent'] <= 0 || pokelar_battle_new_condition_blocked($state,$pokemon,$kind) ||
        (!$bypass && $kind === 'sleep' && pokelar_battle_team_protected_in_scope($pdo,$state,$participant,$scope,'sweet-veil','dolcevelo'))) throw new DomainException('Il Pokémon non può ricevere questa condizione.');
    $params = [];
    if ($kind === 'attraction') {
        $loved = is_string($body['loved'] ?? null) ? ($state['participants'][$body['loved']] ?? null) : null;
        if (!$loved || $loved['key'] === $key) throw new DomainException('Seleziona il soggetto amato.');
        $params['sourceKey'] = $loved['key'];
    }
    if ($kind === 'disable') {
        $moveId = $body['moveId'] ?? null;
        if (!is_int($moveId) || !array_filter($pokemon['moves'],static fn(array $move): bool => $move['id'] === $moveId && $move['isLearned'])) {
            throw new DomainException('Seleziona una mossa appresa da inibire.');
        }
        $prior = !empty($body['retainDisabledMoves']) && $origin === 'Corpofunesto' ?
            ($state['conditions'][$key][$kind]['moveIds'] ?? []) : [];
        $params['moveIds'] = array_values(array_unique([...$prior,$moveId]));
        $params['moveId'] = $moveId;
    }
    if ($kind === 'flinch') {
        if (($state['flinchRound'][$key] ?? null) === $state['round']) throw new DomainException('Il Pokémon ha già tentennato in questo round.');
        pokelar_battle_register_flinch($state,$key,$pokemon);
    }
    foreach ([['burn','majorBurn','severeBurn'],['poison','toxic']] as $family) {
        if (!in_array($kind,$family,true)) continue;
        $existing = array_intersect($family,array_map('pokelar_battle_status_key',$labels));
        if ($existing) {
            $kind = $family[max(array_search($kind,$family,true),min(count($family)-1,array_key_last($existing)+1))];
            $labels = array_filter($labels,static fn(string $label): bool => !in_array(pokelar_battle_status_key($label),$family,true));
        }
    }
    $label = POKELAR_BATTLE_CONDITIONS[$kind][0];
    $labels = array_filter($labels,static fn(string $value): bool => pokelar_slug($value) !== 'sano' && pokelar_battle_status_key($value) !== $kind);
    $labels[] = $label;
    pokelar_battle_apply_status($pdo,$state,$key,$pokemon,implode(', ',$labels),$params + ['origin'=>$origin,'applier'=>$applier,'bypassedImmunity'=>$bypass],$scope);
    if ($params) $state['conditions'][$key][$kind] = array_replace($state['conditions'][$key][$kind] ?? [],$params);
    if ($applier !== null && isset($state['participants'][$applier])) {
        pokelar_battle_synchronize($pdo,$state,$state['participants'][$applier],$participant,['applied'=>true,'condition'=>$label],$scope);
    }
    return ['label'=>'Applicata · '.$label];
}

function pokelar_battle_confusion_penalty(array $state, string $key, array $pokemon): int
{
    if (($state['conditions'][$key]['confusion']['clearRound'] ?? null) === $state['round']) return 0;
    $keys = array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) ($pokemon['statusCondition'] ?? '')));
    if (!in_array('confusion',$keys,true) || pokelar_battle_status_immune($pokemon,'confusion')) return 0;
    $rank = pokelar_rank_index($pokemon['rank'] ?? null) ?? 0;
    return $rank >= 6 ? 3 : ($rank >= 3 ? 2 : 1);
}

function pokelar_battle_infatuated(array $state, string $source, string $target): bool
{
    $loved = $state['conditions'][$source]['attraction']['sourceKey'] ?? '';
    return !empty($state['participants'][$loved]['active']) &&
        ($state['conditions'][$source]['attraction']['clearTurn'] ?? null) !== ($state['turnSequence'] ?? 0) &&
        isset($state['participants'][$target]) && $state['participants'][$target]['team'] === $state['participants'][$loved]['team'];
}

function pokelar_battle_remove_condition(PDO $pdo, array &$state, array $participant, array $pokemon, string $kind,?string $scope=null): void
{
    $labels = pokelar_battle_statuses((string) $pokemon['statusCondition']);
    $labels = array_filter($labels,static fn(string $label): bool => pokelar_battle_status_key($label) !== $kind);
    pokelar_battle_apply_status($pdo,$state,$participant['key'],$pokemon,implode(', ',$labels),[],$scope);
}

function pokelar_battle_round_confusion(PDO $pdo, array &$state,?string $scope=null): array
{
    $entries = [];
    foreach ($state['participants'] as $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        $penalty = $pokemon ? pokelar_battle_confusion_penalty($state,$participant['key'],$pokemon) : 0;
        if (!$penalty || $pokemon['hpCurrent'] <= 0) continue;
        $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>(int)($pokemon['stats']['ins'] ?? 0),'difficulty'=>2]);
        $successes = max(0,$roll['successes']-$penalty);
        if ($successes >= 2) $state['conditions'][$participant['key']]['confusion']['clearRound'] = $state['round'];
        $entries[] = $participant['name'].' · Confusione · '.$successes.'/2 successi';
    }
    return $entries;
}

function pokelar_battle_ice_break(PDO $pdo, array &$state, array $participant, array $body,?string $scope=null): array
{
    $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$participant['key'],$scope):pokelar_battle_card($pdo,$state,$participant['pokemonId']);
    if (!$pokemon || !in_array('freeze',array_map('pokelar_battle_status_key',pokelar_battle_statuses($pokemon['statusCondition'])),true)) {
        throw new DomainException('Il Pokémon non è congelato.');
    }
    $key = $participant['key'];
    $cold = pokelar_battle_weather($state) === 'neve';
    $ice = $state['conditions'][$key]['freeze'] ?? [];
    if (($ice['lastAttempt'] ?? null) === $state['round']) throw new DomainException('Tentativo già registrato in questo round.');
    $type = is_string($body['attackType'] ?? null) ? $body['attackType'] : '';
    $effective = pokelar_type_modifier($type,'ice');
    $hp = $ice['iceHp'] ?? ($cold ? 7 : 5);
    $damage = pokelar_battle_int($body['damage'] ?? 0,0,100);
    $hp = $effective > 0 ? 0 : max(0,$hp-$damage);
    $state['conditions'][$key]['freeze'] = array_replace($ice,['iceHp'=>$hp,'lastAttempt'=>$state['round']]);
    if ($hp === 0) pokelar_battle_remove_condition($pdo,$state,$participant,$pokemon,'freeze',$scope);
    return ['label'=>$hp ? "Blocco di ghiaccio · $hp PS" : 'Blocco di ghiaccio spezzato'];
}

function pokelar_battle_load_conditions(PDO $pdo, array &$state,?string $scope=null): void
{
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped conditions require context lock');
    $query = $pdo->prepare('SELECT battle_conditions_json FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    foreach ($state['participants'] as $key => $participant) {
        if (empty($participant['pokemonId']) || isset($state['conditions'][$key])) continue;
        $query->execute([$participant['pokemonId'],...($scope!==null?[$scope]:[])]);
        $raw=$query->fetchColumn();
        if($scope!==null&&$raw===false)throw new DomainException('Pokémon non disponibile.',404);
        $saved = pokelar_json_decode_array($raw ?: null);
        $state['conditions'][$key] = array_intersect_key($saved,POKELAR_BATTLE_CONDITIONS);
    }
}

function pokelar_battle_save_conditions(PDO $pdo, array $state, array $before,?string $scope=null): void
{
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped conditions require context lock');
    $update = $pdo->prepare('UPDATE trainer_pokemon SET battle_conditions_json=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    $check=$scope!==null?$pdo->prepare('SELECT id FROM trainer_pokemon WHERE id=? AND campaign_id=? FOR UPDATE'):null;
    foreach ($state['conditions'] ?? [] as $key => $byKind) {
        $id = $state['participants'][$key]['pokemonId'] ?? null;
        if (!$id || isset($state['battleForms'][$id]['mega']) || !empty($state['megaRestored'][$id]) ||
            $byKind === ($before[$key] ?? [])) continue;
        $persistent = array_filter($byKind,static fn(string $kind): bool =>
            isset(POKELAR_BATTLE_CONDITIONS[$kind]) && POKELAR_BATTLE_CONDITIONS[$kind][1] !== 'volatile',ARRAY_FILTER_USE_KEY);
        foreach ($persistent as &$record) unset($record['lastTest'],$record['lastAttempt']);
        unset($record);
        if($check){$check->execute([$id,$scope]);if($check->fetchColumn()===false)throw new DomainException('Pokémon non disponibile.',404);}
        $update->execute([pokelar_json_encode_nullable($persistent),$id,...($scope!==null?[$scope]:[])]);
    }
}

function pokelar_battle_register_flinch(array &$state, string $key, array $pokemon): void
{
    $state['flinchRound'][$key] = $state['round'];
    if (pokelar_battle_has_ability($pokemon,'steadfast','cuordeciso')) {
        $state['combatEffects'][$key]['abilityStats']['steadfast'] = ['dex'=>1];
    }
}
