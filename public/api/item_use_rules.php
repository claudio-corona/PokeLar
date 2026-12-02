<?php
declare(strict_types=1);

function pokelar_item_guarded_effect(array $e): ?array
{
    $type=$e['type'] ?? '';
    if ($type==='campaignFlag') {
        if (($e['flag'] ?? '')!=='repelWildPokemon' || ($e['durationHours'] ?? null)!==8 || ($e['delayHours'] ?? 0)!==0 || array_diff(array_keys($e),['type','flag','delayHours','durationHours'])) throw new DomainException('Promemoria di campagna non supportato.');
        return $e;
    }
    if ($type==='healingUnits') {
        if (!in_array($e['capacity'] ?? null,[4,14],true) || array_diff(array_keys($e),['type','capacity'])) throw new DomainException('Dosi non supportate.');
        return $e;
    }
    if ($type==='revive') {
        if (!in_array($e['mode'] ?? '',['oneHp','fullHp'],true) || !is_bool($e['outsideBattleOnly'] ?? null) || array_diff(array_keys($e),['type','mode','outsideBattleOnly'])) throw new DomainException('Risveglio non supportato.');
        return $e;
    }
    if ($type!=='healing' || !array_intersect(array_keys($e),['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious','maxLethalDamageHealed'])) return null;
    if (!is_int($e['amount'] ?? null) || $e['amount']<1 || $e['amount']>8 || array_diff(array_keys($e),['type','amount','delayHours','requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious','maxLethalDamageHealed'])) throw new DomainException('Guarigione protetta non valida.');
    foreach (['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious'] as $key) if (isset($e[$key]) && !is_bool($e[$key])) throw new DomainException('Vincolo di guarigione non valido.');
    if (isset($e['maxLethalDamageHealed']) && $e['maxLethalDamageHealed']!==1) throw new DomainException('Ferite letali non supportate.');
    if (!empty($e['requiresRest']) && (($e['delayHours'] ?? null)!==1 || empty($e['normalDamageOnly']) || empty($e['outsideBattleOnly']) || empty($e['requireConscious']))) throw new DomainException('Configura tutti i vincoli del riposo.');
    return $e;
}

function pokelar_item_dose_medicine(?array $profile): ?array
{
    if (count($profile['effects'] ?? [])!==1 || ($profile['effects'][0]['type'] ?? '')!=='healingUnits') return null;
    return ['kind'=>'potion','capacity'=>$profile['effects'][0]['capacity'],'target'=>$profile['target']];
}

function pokelar_item_confirm_rest(PDO $pdo,int $id): array
{
    $pdo->beginTransaction();
    try {
        $clock=pokelar_campaign_lock($pdo);
        if (!$clock || $clock['campaign_hour']===null) throw new DomainException('Tempo della campagna non impostato.');
        $q=$pdo->prepare('SELECT * FROM campaign_item_effects WHERE id=? FOR UPDATE');$q->execute([$id]);$record=$q->fetch();
        if (!$record) throw new DomainException('Riposo non disponibile.');
        $effect=json_decode($record['effect_json'],true,512,JSON_THROW_ON_ERROR);
        if (($effect['type'] ?? '')!=='restHealing') throw new DomainException('Questo effetto non richiede riposo.');
        if ($record['state']==='resolved') {$pdo->commit();return json_decode($record['result_json'],true);}
        if (!in_array($record['state'],['pending','active'],true)) throw new DomainException('Effetto non più disponibile.');
        $pokemon=$record['pokemon_id']!==null;$table=$pokemon ? 'trainer_pokemon' : 'trainers';
        $q=$pdo->prepare("SELECT * FROM $table WHERE id=? FOR UPDATE");$q->execute([$record['pokemon_id'] ?? $record['trainer_id']]);$row=$q->fetch();
        if (!$row) throw new DomainException('Destinatario non disponibile.');
        $q=$pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON b.id=m.battle_id WHERE m.trainer_id=? AND b.status IN ('active','paused')");
        $q->execute([$record['trainer_id']]);
        foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $json) foreach (pokelar_json_decode_array($json)['participants'] ?? [] as $member) {
            if (!empty($member['active']) && (int)($member['trainerId'] ?? 0)===(int)$record['trainer_id']) throw new DomainException('Il riposo non è compatibile con una lotta attiva.');
        }
        $e=$effect;$e['type']='healing';unset($e['requiresRest'],$e['delayHours']);
        $result=pokelar_apply_item_effects($pdo,['effects'=>[$e]],$row,$pokemon);
        $hour=max((int)$clock['campaign_hour'],(int)$record['activate_hour']);
        $pdo->prepare("UPDATE campaign_item_effects SET state='resolved',processed_hour=?,result_json=? WHERE id=?")->execute([$hour,json_encode($result,JSON_THROW_ON_ERROR),$id]);
        $pdo->commit();return $result;
    } catch (Throwable $e) {if ($pdo->inTransaction()) $pdo->rollBack();throw $e;}
}
