<?php
declare(strict_types=1);

// These helpers extend the existing action ledger; they do not advance turns.
function pokelar_battle_chain_context(array $state,string $key,array $move,array $targets): array
{
    $token = implode(':',[$state['round'],$state['turnSequence'] ?? 0,$move['id'],implode(',',$targets)]);
    $chain = $state['combatEffects'][$key]['moveChains'][$token] ?? [];
    return ['chainKey'=>$token,'repeatAttempt'=>($chain['attempts'] ?? 0)+1,'priorSuccessfulHits'=>$chain['hits'] ?? 0];
}

function pokelar_battle_repeat_modifier(array $rules,array $move): array
{
    $result=['damageDice'=>0,'accuracyPenalty'=>0];
    foreach (pokelar_battle_mechanics($rules,'repeatModifiers') as $rule) foreach ($rule['hits'] as $hit) {
        if ($hit['attempt']!==($move['repeatAttempt'] ?? 1) ||
            (isset($hit['priorSuccessfulHits']) && $hit['priorSuccessfulHits']!==($move['priorSuccessfulHits'] ?? 0))) continue;
        foreach (array_keys($result) as $key) $result[$key]+=$hit[$key] ?? 0;
    }
    return $result;
}

function pokelar_battle_chain_attempt(array &$state,array &$pending,array $rules): void
{
    if (!array_intersect(['repeatModifiers','repeatHitEffect','repeatConditionLimit','chainReward'],array_column(pokelar_battle_mechanics($rules),'kind'))) return;
    $key=$pending['key'];
    $pending['move'] += pokelar_battle_chain_context($state,$key,$pending['move'],$pending['originalTargets'] ?? $pending['targets']);
    $token=$pending['move']['chainKey'];
    $state['combatEffects'][$key]['moveChains'][$token]['attempts']=$pending['move']['repeatAttempt'];
}

function pokelar_battle_chain_hit(PDO $pdo,array &$state,array &$pending,array $rules,array $source,array $target,?callable $roller,bool $targetEffects=true): array
{
    $journal=[];$key=$source['key'];$token=$pending['move']['chainKey'] ?? null;
    if (pokelar_battle_mechanics($rules,'recordMoveSuccess')) $state['combatEffects'][$key]['recordedMoves'][$rules['slug']]=$state['round'];
    if ($token===null || !isset($state['combatEffects'][$key]['moveChains'][$token])) return $journal;
    $chain=&$state['combatEffects'][$key]['moveChains'][$token];
    $chain['hits']=($chain['hits'] ?? 0)+1;
    foreach ($targetEffects ? pokelar_battle_mechanics($rules,'repeatConditionLimit') : [] as $rule) {
        if (empty($chain['conditionApplied'])) {
            $effect=pokelar_battle_extra_status($pdo,$state,$pending['move'],$target,$source,['Tentennamento',$rule['chanceDice']],$roller,$rules);
            if (!empty($effect['applied'])) $chain['conditionApplied']=true;
        } else {
            $a=pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? [];$b=pokelar_battle_card($pdo,$state,$target['pokemonId']) ?? [];
            $faces=$roller ? $roller($rule['chanceDice'],$a,$b,true) : pokelar_battle_opportunity($rule['chanceDice'],$a,$b,true,true);
            $effect=['condition'=>'Tentennamento','opportunity'=>$faces,'applied'=>false];
        }
        $journal[]=$effect;
    }
    foreach (pokelar_battle_mechanics($rules,'chainReward') as $reward) {
        if ($chain['hits']!==$reward['successfulHits'] || !empty($chain['rewarded'])) continue;
        $chain['rewarded']=true;$effect=$reward['effect'];
        if ($effect['kind']==='grantMoveProperty') {
            $state['combatEffects'][$key]['highCriticalScene']=true;$journal[]='Critico facilitato · scena';
        } else {
            $profile=['version'=>1,'groups'=>[['id'=>'g1','recipient'=>'user','chanceDice'=>0,'rollScope'=>'per_action','effects'=>$effect['effects']]]];
            $temporary=['move'=>$pending['move']];
            $journal[]=pokelar_battle_resolve_profile($pdo,$state,$temporary,['addedProfile'=>$profile]+$rules,$source,$target,$roller);
        }
    }
    return $journal;
}

function pokelar_battle_charge_actions(array $rules,array $state): int
{
    $charge=pokelar_battle_mechanics($rules,'charge')[0] ?? null;if (!$charge) return 0;
    $weather=pokelar_battle_weather($state);
    $canonical=['sun'=>'sole-cocente','rain'=>'pioggia','sandstorm'=>'tempesta-di-sabbia','hail'=>'grandine','snow'=>'neve'];
    foreach ($charge['weatherOverrides'] ?? [] as $name=>$actions) if (($canonical[$name] ?? $name)===$weather) return $actions;
    return $charge['chargeActions'];
}

function pokelar_battle_charge_access(array $state,array $target,array $rules): bool
{
    $charge=$state['combatEffects'][$target['key']]['charge'] ?? null;
    $range=$charge['rule']['outOfRange'] ?? null;
    if (!$range) return false;
    if (!in_array($rules['slug'] ?? '',$range['allowedMoves'],true)) throw new DomainException('Il bersaglio è fuori portata durante la carica.');
    return !empty($range['vulnerable']);
}

function pokelar_battle_charge_prepare(PDO $pdo,array &$state,array $pending,array $source,array $rules): array
{
    $key=$source['key'];$previous=$state['combatEffects'][$key]['charge'] ?? null;
    $rule=pokelar_battle_mechanics($rules,'charge')[0];
    $remaining=$previous ? $previous['remaining'] : ($pending['chargeActions'] ?? pokelar_battle_charge_actions($rules,$state));
    $state['combatEffects'][$key]['charge']=['moveId'=>$pending['move']['id'],'roll'=>$pending['roll'],
        'slug'=>$rules['slug'],'name'=>$rules['name_it'],
        'targets'=>$pending['originalTargets'] ?? $pending['targets'],'remaining'=>max(0,$remaining-1),
        'lastOpportunity'=>$state['round'].':'.($state['turnSequence'] ?? 0),'rule'=>$rule];
    $messages=['Carica · precisione conservata'];
    if (!$previous && !empty($rule['onChargeStart'])) {
        $profile=['version'=>1,'groups'=>[['id'=>'g1','recipient'=>'user','chanceDice'=>0,'rollScope'=>'per_action','effects'=>$rule['onChargeStart']['effects']]]];
        $temp=['move'=>$pending['move']];$messages[]=pokelar_battle_resolve_profile($pdo,$state,$temp,['addedProfile'=>$profile]+$rules,$source,$source);
    }
    return $messages;
}

function pokelar_battle_charge_on_hit(PDO $pdo,array &$state,array $attacker,array $target,array $move,array $rules): array
{
    $record=$state['combatEffects'][$target['key']]['charge'] ?? [];
    $charging=$record['rule']['whileCharging'] ?? null;
    if (!$charging) return [];
    $statusRules=['slug'=>$record['slug'] ?? '', 'name_it'=>$record['name'] ?? 'Carica'];
    if ($charging['kind']==='onHitCondition') return pokelar_battle_extra_status($pdo,$state,$move,$target,$target,['Tentennamento',0],null,$statusRules);
    if ($charging['kind']==='contactRetaliation') {
        $card=pokelar_battle_card($pdo,$state,$attacker['pokemonId']) ?? [];
        if (pokelar_battle_is_close_physical($move,$rules,$card)) return pokelar_battle_extra_status($pdo,$state,$move,$attacker,$target,['Scottatura II',0],null,$statusRules);
    }
    return [];
}

function pokelar_battle_timing_cleanup(PDO $pdo,array &$state): void
{
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($state['combatEffects'][$key]['charge'])) continue;
        $card=!empty($participant['pokemonId']) ? pokelar_battle_card($pdo,$state,$participant['pokemonId']) : null;
        if (empty($participant['active']) || ($card['hpCurrent'] ?? 0)<=0) unset($state['combatEffects'][$key]['charge']);
    }
}

function pokelar_battle_recharge_due(array $state,array $participant): int
{
    $total=0;foreach($state['rechargeDebts'][$participant['pokemonId'] ?? 0] ?? [] as $round=>$count) if($round<=$state['round']) $total+=$count;
    return $total;
}

function pokelar_battle_recharge_consume(array &$state,array $participant): int
{
    $id=$participant['pokemonId'];$debts=$state['rechargeDebts'][$id] ?? [];ksort($debts);
    foreach($debts as $round=>$count) if($round<=$state['round'] && $count>0) {
        if(--$state['rechargeDebts'][$id][$round]===0) unset($state['rechargeDebts'][$id][$round]);
        return pokelar_battle_recharge_due($state,$participant);
    }
    throw new DomainException('Nessuna ricarica dovuta in questo round.');
}

function pokelar_battle_recharge_hit(array &$state,array &$pending,array $rules,array $source,array $target): void
{
    if(pokelar_battle_mechanics($rules,'recharge') && empty($pending['rechargeRecorded'])) {
        $id=$source['pokemonId'];$due=$state['round']+1;
        $state['rechargeDebts'][$id][$due]=($state['rechargeDebts'][$id][$due] ?? 0)+1;
        $pending['rechargeRecorded']=true;
    }
    foreach(pokelar_battle_mechanics($rules,'actionWillCost') as $cost) $state['combatEffects'][$target['key']]['actionWillCost']=[
        'amount'=>$cost['amount'],'untilRound'=>$state['round']+$cost['durationRounds']-1,'origin'=>$rules['name_it']];
}

function pokelar_battle_action_will_cost(PDO $pdo,array &$state,array $participant,string $kind): void
{
    $cost=$state['combatEffects'][$participant['key']]['actionWillCost'] ?? null;
    if(!$cost || $cost['untilRound']<$state['round'] || in_array($kind,['noDefense','pass'],true) || empty($participant['pokemonId'])) return;
    $vitals=pokelar_battle_vitals($pdo,$participant,true);
    if(!$vitals || $vitals['willCurrent']<$cost['amount']) throw new DomainException('Volontà insufficiente per il costo di Fragortempo.');
    $will=$vitals['willCurrent']-$cost['amount'];
    $pdo->prepare('UPDATE trainer_pokemon SET will_current=? WHERE id=?')->execute([$will,$participant['pokemonId']]);
    $state['will'][$participant['key']]['spentLast']=$will===0;
}
