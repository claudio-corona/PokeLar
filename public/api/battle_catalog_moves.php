<?php
declare(strict_types=1);

const POKELAR_CATALOG_MOVE_KINDS = ['catalogMove','dynamicDamagePool','battleDamageDice','usageWindow',
    'delayedCondition','sacrificeUser','pierceBattleProtection','healTeamConditions','attackReactionOnly','shieldContact'];

function pokelar_battle_validate_catalog_move(array $rule): void
{
    $valid = match ($rule['kind']) {
        'catalogMove' => !array_diff(array_keys($rule),['kind','category','moveType','accuracy','damage','properties','reaction','power','penalty']) &&
            in_array($rule['category'] ?? null,['Fisica','Speciale','Supporto'],true) &&
            is_string($rule['moveType'] ?? null) && pokelar_type_key($rule['moveType'])!==null &&
            is_string($rule['accuracy'] ?? null) && preg_match('/^[\pL\pM\d +()\/-]{1,120}$/uD',$rule['accuracy']) &&
            is_string($rule['damage'] ?? null) && preg_match('/^[\pL\pM\d +()\/—-]{1,120}$/uD',$rule['damage']) &&
            is_string($rule['properties'] ?? null) && mb_strlen($rule['properties'])<=200 &&
            in_array($rule['power'] ?? null,['0','1','2','3','4','5','6','7','8','9','10','Variabile','—'],true) &&
            in_array($rule['penalty'] ?? null,[0,1,2,3,4,5],true) &&
            is_string($rule['reaction'] ?? null) && preg_match('/^(?:Reazione(?: tardiva)? [1-6])?$/uD',$rule['reaction']),
        'dynamicDamagePool' => !array_diff(array_keys($rule),['kind','source','requiresTwoHp']) &&
            in_array($rule['source'] ?? null,['halfTargetHp','userRank'],true) &&
            (!array_key_exists('requiresTwoHp',$rule) || $rule['requiresTwoHp']===true && $rule['source']==='halfTargetHp'),
        'battleDamageDice' => !array_diff(array_keys($rule),['kind','source','amount','maximum']) &&
            in_array($rule['source'] ?? null,['hitsTaken','hasTakenDamage','damagedByTarget','damagedTarget'],true) &&
            ($rule['amount'] ?? null)===2 && ($rule['maximum'] ?? null)===($rule['source']==='hitsTaken' ? 8 : 2),
        'usageWindow' => !array_diff(array_keys($rule),['kind','window']) &&
            in_array($rule['window'] ?? null,['entryRound','skipPreviousRound'],true),
        'delayedCondition' => !array_diff(array_keys($rule),['kind','condition']) && ($rule['condition'] ?? null)==='sleep',
        'sacrificeUser','attackReactionOnly' => array_keys($rule)===['kind'],
        'pierceBattleProtection' => !array_diff(array_keys($rule),['kind','layers']) &&
            in_array($rule['layers'] ?? null,[['shield'],['shield','forceField']],true),
        'healTeamConditions' => !array_diff(array_keys($rule),['kind','scope','includeUser']) &&
            in_array($rule['scope'] ?? null,['allAilments','exceptSleep'],true) &&
            (!array_key_exists('includeUser',$rule) || $rule['includeUser']===true && $rule['scope']==='allAilments'),
        'shieldContact' => count($rule)===2 && (($rule['dice'] ?? null)===2 ||
            in_array($rule['condition'] ?? null,['burn','poison'],true) ||
            in_array($rule['stat'] ?? null,['defense','str','dex'],true)),
    };
    if (!$valid) throw new DomainException('Profilo del catalogo mosse non valido.');
}

function pokelar_battle_catalog_move(array $move, array $rules): array
{
    $profile=pokelar_battle_mechanics($rules,'catalogMove')[0] ?? null;
    if (!$profile) return $move;
    if (!empty($move['closeoutPollenHeal']) || !empty($move['closeoutPreparation'])) $profile['category']='Supporto';
    if (!empty($move['closeoutPhysicalShell'])) {
        $profile['category']='Fisica';
        $profile['accuracy']='Forza + Rissa';
        $profile['damage']='Forza + '.$profile['power'];
    }
    return array_replace($move,['category'=>$profile['category'],'type'=>$profile['moveType'],
        'accuracyFormula'=>$profile['accuracy'],'damageFormula'=>$profile['damage']]);
}

function pokelar_battle_catalog_damage_pool(array $rule, ?array $source, ?array $target): ?int
{
    if ($rule['source']==='userRank') {
        $rank=pokelar_rank_index($source['rank'] ?? null);
        return $rank===null ? null : [1,2,4,6,8,10,10,10][$rank];
    }
    if (!isset($target['hpCurrent'])) return null;
    if (!empty($rule['requiresTwoHp']) && $target['hpCurrent']<2) {
        throw new DomainException('Ira della Natura richiede almeno 2 PS al bersaglio.');
    }
    return min(10,intdiv($target['hpCurrent'],2));
}

function pokelar_battle_catalog_hit_dice(array $state, array $rule, array $source, array $target): int
{
    $byId=array_column($state['participants'] ?? [],'key','pokemonId');
    $user=$byId[$source['dbId'] ?? 0] ?? '';
    $victim=$byId[$target['dbId'] ?? 0] ?? '';
    $round=$state['round'] ?? 0;
    $damageTaken=$state['combatEffects'][$user]['damageTaken'] ?? [];
    $count=($damageTaken['round'] ?? null)===$round ? $damageTaken['count'] : 0;
    $units=match($rule['source']) {
        'hitsTaken'=>$count,
        'hasTakenDamage'=>(int)($count>0),
        'damagedByTarget'=>(int)(($state['combatEffects'][$user]['damageThisTurn'][$target['dbId'] ?? 0]['round'] ?? null)===$round),
        'damagedTarget'=>(int)(($state['combatEffects'][$victim]['damageThisTurn'][$source['dbId'] ?? 0]['round'] ?? null)===$round),
    };
    return min($rule['maximum'],$rule['amount']*$units);
}

function pokelar_battle_catalog_usage(array $state, array $rules, array $member): void
{
    $rule=pokelar_battle_mechanics($rules,'usageWindow')[0]['window'] ?? null;
    $id=$member['pokemonId'] ?? 0;
    if ($rule==='entryRound' && ($state['firstPokemonRound'][$id] ?? $state['combatEffects'][$member['key']]['enteredRound'] ?? 1)!==$state['round']) {
        throw new DomainException('Questa mossa è disponibile solo nel primo round del Pokémon in lotta.');
    }
    if ($rule==='skipPreviousRound' && ($state['catalogMoveRounds'][$id][$rules['slug']] ?? null)===$state['round']-1) {
        throw new DomainException('Questa mossa è stata usata nel round precedente.');
    }
}

function pokelar_battle_catalog_reaction(array $rules, array $state, array $member, array $targets, mixed $reactionTo): void
{
    if (!pokelar_battle_mechanics($rules,'attackReactionOnly')) return;
    $parent=is_string($reactionTo) ? ($state['pending'][$reactionTo] ?? []) : [];
    $attacker=$parent['key'] ?? '';
    if (($parent['kind'] ?? '')!=='move' || $targets!==[$attacker] || pokelar_battle_is_support($parent['move'] ?? []) ||
        !empty($parent['chargePreparation']) || ($state['participants'][$attacker]['team'] ?? null)===$member['team']) {
        throw new DomainException('Scegli come bersaglio l’avversario che sta usando una mossa fisica o speciale.');
    }
}

function pokelar_battle_pierces_layer(array $rules,string $layer): bool
{
    return in_array($layer,pokelar_battle_mechanics($rules,'pierceBattleProtection')[0]['layers'] ?? [],true);
}

function pokelar_battle_catalog_apply(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $target): array
{
    $notes=[];
    if (pokelar_battle_mechanics($rules,'delayedCondition')) {
        $state['catalogDelayedConditions'][$target['key']] ??= ['due'=>$state['round']+1,'source'=>$source['key'],
            'pokemonId'=>$target['pokemonId'],'move'=>$pending['move'],'name'=>$rules['name_it']];
        $notes[]='Sbadiglio · sonno all’inizio del prossimo round se il bersaglio resta in campo';
    }
    if (pokelar_battle_mechanics($rules,'sacrificeUser')) {
        $caster=$state['participants'][$pending['key']] ?? $source;
        $vitals=pokelar_battle_vitals($pdo,$caster,true,$state);
        if (($vitals['hpCurrent'] ?? 0)>0) {
            pokelar_battle_closeout_sacrifice($pdo,$state,$caster);
        }
        $notes[]='L’utilizzatore va KO';
    }
    $heal=pokelar_battle_mechanics($rules,'healTeamConditions')[0] ?? null;
    if ($heal) {
        $conditions=POKELAR_V6_AILMENTS;
        if ($heal['scope']==='exceptSleep') $conditions=array_diff($conditions,['sleep']);
        foreach ($conditions as $kind) pokelar_battle_v6_cure($pdo,$state,$target,$kind);
        $notes[]='Problemi di stato curati';
    }
    return $notes;
}

function pokelar_battle_catalog_start_round(PDO $pdo,array &$state,?string $scope=null): array
{
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        // Validate the persisted deferred record before removing it.
        foreach($state['catalogDelayedConditions']??[] as $key=>$effect){
            if(!is_array($effect)||!is_int($effect['due']??null)||$effect['due']<1||
                !is_int($effect['pokemonId']??null)||!is_string($effect['source']??null)||
                !is_array($effect['move']??null)||!is_string($effect['name']??null)||
                !isset($state['participants'][$key],$state['participants'][$effect['source']])||
                (pokelar_battle_move_rules($pdo,$effect['move'])['slug']??null)!=='yawn')
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        }
    }
    $results=[];
    foreach ($state['catalogDelayedConditions'] ?? [] as $key=>$effect) {
        if ($effect['due']>$state['round']) continue;
        unset($state['catalogDelayedConditions'][$key]);
        $target=$state['participants'][$key] ?? [];
        if (empty($target['active']) || $target['pokemonId']!==$effect['pokemonId']) continue;
        $results[]=['name'=>$effect['name'],'key'=>$key,'condition'=>pokelar_battle_extra_status(
            $pdo,$state,$effect['move'],$target,$state['participants'][$effect['source']] ?? [],['Sonno',0],null,null,$scope)];
    }
    return $results;
}

function pokelar_battle_catalog_shield_contact(PDO $pdo,array &$state,array $source,array $target,array $move,
    array $rules,array $attacker,?callable $roller): ?array
{
    $shield=$state['combatEffects'][$target['key']]['profileShield'] ?? [];
    $contact=$shield['contact'] ?? null;
    if (!$contact || ($shield['round'] ?? null)!==$state['round'] || !empty($state['terrainSuppressed']) ||
        pokelar_battle_is_support($move) || pokelar_battle_pierces_layer($rules,'shield') ||
        in_array($rules['slug'] ?? '',['feint','sonic-boom'],true)) return null;

    unset($state['combatEffects'][$target['key']]['profileShield']);
    if (!pokelar_battle_is_close_physical($move,$rules,$attacker)) return null;

    $counter=$shield['move'];
    $counterRules=pokelar_battle_move_rules($pdo,$counter);
    if (isset($contact['condition'])) {
        $effect=pokelar_battle_extra_status($pdo,$state,$counter,$source,$target,
            [POKELAR_BATTLE_CONDITIONS[$contact['condition']][0],0],$roller,$counterRules);
        if (!empty($effect['applied'])) {
            $messages=[];
            pokelar_battle_status_followup($pdo,$state,$target,$source,$effect,$messages);
            if ($messages) $effect['followup']=$messages;
        }
        return $effect;
    }
    if (isset($contact['stat'])) {
        return pokelar_battle_stat_move($pdo,$state,$counterRules,$target,$source,[$contact['stat'],-2,false,
            ['str'=>'Forza','dex'=>'Destrezza','defense'=>'Difesa'][$contact['stat']],0],$roller);
    }
    if (pokelar_battle_has_ability($attacker,'magic-guard','magicscudo')) return null;
    $pool=$contact['dice'];
    $roll=pokelar_battle_roll($roller ? ['mode'=>'physical','faces'=>$roller($pool)] + ['pool'=>$pool] :
        ['mode'=>'digital','pool'=>$pool,'formula'=>$shield['name']]);
    return ['roll'=>$roll,'applied'=>pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$roll['successes'],$state)];
}
