<?php
declare(strict_types=1);

function pokelar_battle_campaign_hour(PDO $pdo,?string $scope=null): ?int
{
    if (!pokelar_col_exists($pdo,'campaign_config','campaign_hour')) return null;
    $q=$pdo->prepare('SELECT campaign_hour FROM campaign_config WHERE id=?');$q->execute([$scope??'master']);$hour=$q->fetchColumn();
    return $hour === false || $hour === null ? null : (int)$hour;
}

function pokelar_battle_locked_wounds(PDO $pdo, int $pokemonId, ?int $hour=null,?string $scope=null): int
{
    if (!pokelar_table_exists($pdo,'battle_shadow_wounds')) return 0;
    $hour ??= pokelar_battle_campaign_hour($pdo,$scope);
    $query=$pdo->prepare('SELECT COALESCE(SUM(amount),0) FROM battle_shadow_wounds WHERE pokemon_id=? AND (? IS NULL OR expires_at_hour>?)'.($scope!==null?' AND campaign_id=?':''));
    $query->execute([$pokemonId,$hour,$hour,...($scope!==null?[$scope]:[])]);
    return (int)$query->fetchColumn();
}

function pokelar_battle_wounds(PDO $pdo, array $state, array $member): array
{
    $record=$state['combatEffects'][$member['key']]['lethalHp'] ?? null;
    if ($record === null && !empty($member['pokemonId'])) {
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId']);
        if (($card['hpCurrent'] ?? -1) === 0) $record = $card['battleProfile']['potionStabilization']['untreatedLethal'] ?? null;
    }
    $locked=empty($member['pokemonId']) || isset($state['battleForms'][$member['pokemonId']]['mega']) ? 0 : pokelar_battle_locked_wounds($pdo,$member['pokemonId']);
    $overlap=min($locked,$record ?? 0,$state['combatEffects'][$member['key']]['shadowLethalHp'] ?? 0);
    $reported=($record ?? 0)+$locked-$overlap;
    $vitals=pokelar_battle_vitals($pdo,$member,false,$state);
    return ['lethal'=>min($reported,max(0,($vitals['hpMax'] ?? 0)-($vitals['hpCurrent'] ?? 0))),'verified'=>$record!==null];
}

function pokelar_battle_stabilize(array &$state, array $member, ?int $hour): void
{
    $state['combatEffects'][$member['key']]['stabilized']=['campaignHour'=>$hour];
}

function pokelar_battle_hp_room(PDO $pdo, array $state, array $member, array $card,?string $scope=null): int
{
    if (($state['combatEffects'][$member['key'] ?? '']['healBlockedUntil'] ?? 0)>=($state['round'] ?? PHP_INT_MAX)) return 0;
    $id = (int)($member['pokemonId'] ?? $card['dbId'] ?? 0);
    if (pokelar_campaign_heal_block($pdo,$id,$scope) !== null) return 0;
    $locked = isset($state['battleForms'][$id]['mega']) ? 0 : pokelar_battle_locked_wounds($pdo,$id,null,$scope);
    return max(0,$card['hpMax']-$card['hpCurrent']-$locked);
}

function pokelar_battle_stabilization_attempt(PDO $pdo, array $source, array $target, ?int $hour, bool $passed): void
{
    if ($hour===null || !pokelar_table_exists($pdo,'battle_stabilizations')) return;
    $kind=empty($source['pokemonId']) ? 'trainer' : 'pokemon';
    $targetKind=empty($target['pokemonId']) ? 'trainer' : 'pokemon';
    $insert=$pdo->prepare('INSERT IGNORE INTO battle_stabilizations(subject_kind,subject_id,used_hour,stabilized_kind,stabilized_id) VALUES (?,?,?,?,?)');
    $insert->execute([$kind,$source['pokemonId'] ?? $source['trainerId'],$hour,$passed ? $targetKind : null,
        $passed ? ($target['pokemonId'] ?? $target['trainerId']) : null]);
    if ($insert->rowCount()!==1) throw new DomainException('Questo combattente ha già tentato Stabilizzare nella stessa ora di campagna.');
}

function pokelar_potion_wound_treatment(int $missing,int $lethal,int $locked,int $remaining,int $units): array
{
    $normal = min(max(0,$missing-$lethal),$units);
    $lethalUnits = $units-$normal;
    $treatedLethal = intdiv($lethalUnits,2);
    if ($lethalUnits % 2 || $treatedLethal > max(0,$lethal-$locked) || $normal+$treatedLethal > $remaining) {
        throw new DomainException('Adegua le unità alle ferite curabili e alla capacità curativa residua.');
    }
    return ['normal'=>$normal,'lethal'=>$treatedLethal];
}

function pokelar_record_potion_stabilization(PDO $pdo,int $pokemon,?int $hour,?array $treatment,?int $untreatedLethal=null,?string $scope=null): void
{
    $data = json_encode(['campaignHour'=>$hour,'treatment'=>$treatment,'untreatedLethal'=>$untreatedLethal],JSON_THROW_ON_ERROR);
    $pdo->prepare("UPDATE trainer_pokemon SET battle_profile_json=JSON_SET(
        COALESCE(battle_profile_json,'{}'),'$.potionStabilization',JSON_EXTRACT(?,'
}

function pokelar_clear_potion_stabilization(PDO $pdo,int $pokemon,?string $scope=null): void
{
    $pdo->prepare("UPDATE trainer_pokemon SET battle_profile_json=JSON_REMOVE(battle_profile_json,'$.potionStabilization')
        WHERE id=? AND JSON_CONTAINS_PATH(battle_profile_json,'one','$.potionStabilization')".($scope!==null?' AND campaign_id=?':''))
        ->execute([$pokemon,...($scope!==null?[$scope]:[])]);
}

function pokelar_battle_form_restore_hp(PDO $pdo,array $previous,array $form): int
{
    if (pokelar_campaign_heal_block($pdo,$previous['dbId']) === null) return $form['hpMax'];
    // Keep the new maximum, but preserve missing HP while recovery is blocked.
    return $previous['hpCurrent'] > 0
        ? max(1,$form['hpMax']-max(0,$previous['hpMax']-$previous['hpCurrent'])) : 0;
}
)) WHERE id=?".($scope!==null?' AND campaign_id=?':''))
        ->execute([$data,$pokemon,...($scope!==null?[$scope]:[])]);
}

function pokelar_clear_potion_stabilization(PDO $pdo,int $pokemon): void
{
    $pdo->prepare("UPDATE trainer_pokemon SET battle_profile_json=JSON_REMOVE(battle_profile_json,'$.potionStabilization')
        WHERE id=? AND JSON_CONTAINS_PATH(battle_profile_json,'one','$.potionStabilization')")
        ->execute([$pokemon]);
}

function pokelar_battle_form_restore_hp(PDO $pdo,array $previous,array $form): int
{
    if (pokelar_campaign_heal_block($pdo,$previous['dbId']) === null) return $form['hpMax'];
    // Keep the new maximum, but preserve missing HP while recovery is blocked.
    return $previous['hpCurrent'] > 0
        ? max(1,$form['hpMax']-max(0,$previous['hpMax']-$previous['hpCurrent'])) : 0;
}
