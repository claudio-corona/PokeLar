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

function pokelar_battle_chain_hit(PDO $pdo,array &$state,array &$pending,array $rules,array $source,array $target,?callable $roller): array
{
    $journal=[];$key=$source['key'];$token=$pending['move']['chainKey'] ?? null;
    if (pokelar_battle_mechanics($rules,'recordMoveSuccess')) $state['combatEffects'][$key]['recordedMoves'][$rules['slug']]=$state['round'];
    if ($token===null || !isset($state['combatEffects'][$key]['moveChains'][$token])) return $journal;
    $chain=&$state['combatEffects'][$key]['moveChains'][$token];
    $chain['hits']=($chain['hits'] ?? 0)+1;
    foreach (pokelar_battle_mechanics($rules,'repeatConditionLimit') as $rule) {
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
