<?php
declare(strict_types=1);

function pokelar_battle_campaign_hour(PDO $pdo): ?int
{
    if (!pokelar_col_exists($pdo,'campaign_config','campaign_hour')) return null;
    $hour = $pdo->query("SELECT campaign_hour FROM campaign_config WHERE id='master'")->fetchColumn();
    return $hour === false || $hour === null ? null : (int)$hour;
}

function pokelar_battle_locked_wounds(PDO $pdo, int $pokemonId, ?int $hour=null): int
{
    if (!pokelar_table_exists($pdo,'battle_shadow_wounds')) return 0;
    $hour ??= pokelar_battle_campaign_hour($pdo);
    $query=$pdo->prepare('SELECT COALESCE(SUM(amount),0) FROM battle_shadow_wounds WHERE pokemon_id=? AND (? IS NULL OR expires_at_hour>?)');
    $query->execute([$pokemonId,$hour,$hour]);
    return (int)$query->fetchColumn();
}

function pokelar_battle_wounds(PDO $pdo, array $state, array $member): array
{
    $record=$state['combatEffects'][$member['key']]['lethalHp'] ?? null;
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

function pokelar_battle_hp_room(PDO $pdo, array $state, array $member, array $card): int
{
    if (($state['combatEffects'][$member['key'] ?? '']['healBlockedUntil'] ?? 0)>=($state['round'] ?? PHP_INT_MAX)) return 0;
    $id = (int)($member['pokemonId'] ?? $card['dbId'] ?? 0);
    $locked = isset($state['battleForms'][$id]['mega']) ? 0 : pokelar_battle_locked_wounds($pdo,$id);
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
