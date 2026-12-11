<?php
declare(strict_types=1);

const POKELAR_MOVE_EXTENSION_KINDS = ['otherAllies','clearAilments','recipientTypes','moveSelfDamage',
    'forbidUserType','stackStat','sceneMoveBoost','cureTargetOnHit','damageDefense','damageHpFloor',
    'sunWaterDamage','damageMoveType','sceneType','sceneBlock'];

function pokelar_battle_validate_move_extension(array $rule): void
{
    $parameters = match ($rule['kind']) {
        'otherAllies','clearAilments','sunWaterDamage' => [],
        'recipientTypes' => ['types','allActive','includeUser'],
        'moveSelfDamage' => ['amount'],
        'forbidUserType' => ['type'],
        'stackStat' => ['limit'],
        'sceneMoveBoost' => ['effect'],
        'cureTargetOnHit' => ['condition'],
        'damageDefense' => ['defense'],
        'damageHpFloor' => ['minimum'],
        'damageMoveType' => ['source'],
        'sceneType' => ['mode','type'],
        'sceneBlock' => ['recipients'],
    };
    $valid = match ($rule['kind']) {
        'otherAllies','clearAilments','sunWaterDamage' => true,
        'recipientTypes' => in_array($rule['types'] ?? null,[['grass'],['electric','steel'],['dragon']],true) &&
            (!array_key_exists('allActive',$rule) || $rule['allActive']===true && $rule['types']===['grass']) &&
            (!array_key_exists('includeUser',$rule) || $rule['includeUser']===true && $rule['types']===['electric','steel']),
        'moveSelfDamage' => ($rule['amount'] ?? null)===2,
        'forbidUserType' => ($rule['type'] ?? null)==='ghost',
        'stackStat' => ($rule['limit'] ?? null)===3,
        'sceneMoveBoost' => in_array($rule['effect'] ?? null,['highCritical','closePhysicalDice','soundLock'],true),
        'cureTargetOnHit' => in_array($rule['condition'] ?? null,['sleep','paralysis'],true),
        'damageDefense' => ($rule['defense'] ?? null)==='physical',
        'damageHpFloor' => ($rule['minimum'] ?? null)===1,
        'damageMoveType' => in_array($rule['source'] ?? null,['primary','secondary','typeless'],true),
        'sceneType' => in_array([$rule['mode'] ?? null,$rule['type'] ?? null],
            [['replace','water'],['replace','psychic'],['add','grass'],['add','ghost']],true),
        'sceneBlock' => in_array($rule['recipients'] ?? null,[['resolved_target'],['user'],['user','resolved_target']],true),
    };
    if (!$valid || array_diff(array_keys($rule),['kind',...$parameters])) {
        throw new DomainException('Profilo delle mosse aggiuntive non valido.');
    }
}

function pokelar_battle_type_list(string $typeString): array
{
    return array_values(array_unique(array_filter(array_map('pokelar_type_key',
        preg_split('/[\s\/,;|]+/u',$typeString,-1,PREG_SPLIT_NO_EMPTY)))));
}

function pokelar_battle_add_battle_type(array $state, array $pokemon): array
{
    $extra = $state['moveTypeChanges'][$pokemon['dbId'] ?? 0]['add'] ?? null;
    if ($extra===null) return $pokemon;
    $base = array_slice(pokelar_battle_type_list((string)($pokemon['types'] ?? '')),0,2);
    if (!in_array($extra,$base,true)) $base[]=$extra;
    $pokemon['types']=implode('/',$base);
    return $pokemon;
}

function pokelar_battle_extension_card(PDO $pdo, array $state, array $member,?string $scope=null): ?array
{
    if (empty($member['pokemonId'])) return null;
    $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
    return $card ? pokelar_battle_combat_type($state,$member['key'],$card) : null;
}

function pokelar_battle_extension_user(array $state, array $member, array $card, array $rules): void
{
    $forbidden = pokelar_battle_mechanics($rules,'forbidUserType')[0]['type'] ?? null;
    if ($forbidden!==null && pokelar_battle_has_type($card,$forbidden)) {
        throw new DomainException('Questa versione di Maledizione richiede un utilizzatore non Spettro.');
    }
    if (!empty($state['moveSoundLocks'][$member['pokemonId'] ?? 0]) &&
        pokelar_battle_has_move_property($rules,'sonora','sound','sound-based')) {
        throw new DomainException('Colpo Infernale impedisce di usare mosse sonore per la scena.');
    }
}

function pokelar_battle_extension_profile_target(array $rules, array $card): bool
{
    $types = pokelar_battle_mechanics($rules,'recipientTypes')[0]['types'] ?? [];
    return !$types || (bool)array_intersect($types,pokelar_battle_type_list((string)($card['types'] ?? '')));
}

function pokelar_battle_extension_targets(PDO $pdo, array $state, array $source, array $rules, array $targets,?string $scope=null): array
{
    $recipientRule = pokelar_battle_mechanics($rules,'recipientTypes')[0] ?? [];
    if (!empty($recipientRule['includeUser'])) $targets=array_values(array_unique([$source['key'],...$targets]));
    if (!empty($recipientRule['allActive'])) {
        $targets = [];
        foreach ($state['participants'] as $member) {
            if (empty($member['active'])) continue;
            $card = pokelar_battle_extension_card($pdo,$state,$member,$scope);
            if (($card['hpCurrent'] ?? 0)<=0 || !pokelar_battle_extension_profile_target($rules,$card)) continue;
            try {
                pokelar_battle_charge_access($state,$member,$rules);
            } catch (DomainException) {
                continue;
            }
            $targets[]=$member['key'];
        }
        if (!$targets) throw new DomainException('Nessun Pokémon Erba raggiungibile sul campo.');
    }
    if (pokelar_battle_mechanics($rules,'otherAllies')) {
        foreach ($targets as $target) {
            if ($target===$source['key'] || ($state['participants'][$target]['team'] ?? null)!==$source['team']) {
                throw new DomainException('Scegli esclusivamente altri alleati a portata.');
            }
        }
    }
    return $targets;
}

function pokelar_battle_extension_apply(PDO $pdo, array &$state, array $rules, array $source, array $target): array
{
    $messages = [];
    foreach (pokelar_battle_mechanics($rules) as $rule) {
        switch ($rule['kind']) {
            case 'clearAilments':
                $removed=pokelar_battle_v6_cure($pdo,$state,$source);
                if ($removed) $messages[]='Problemi di stato rimossi';
                break;
            case 'moveSelfDamage':
                pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$rule['amount'],$state,false);
                $messages[]='L’utilizzatore subisce '.$rule['amount'].' danni';
                break;
            case 'sceneMoveBoost':
                $effect=$rule['effect'];
                if ($effect==='soundLock') {
                    if ((pokelar_battle_vitals($pdo,$target,false,$state)['hpCurrent'] ?? 0)<=0) break;
                    $state['moveSoundLocks'][$target['pokemonId']]=true;
                    $messages[]='Mosse sonore inibite per la scena';
                } else {
                    $key=$target['key'];
                    $state['combatEffects'][$key][$effect==='highCritical' ? 'highCriticalScene' : 'closePhysicalDice']=true;
                    $messages[]=$effect==='highCritical' ? 'Critico facilitato per la scena' : '+1 dado alle mosse fisiche da vicino';
                }
                break;
            case 'cureTargetOnHit':
                $card = pokelar_battle_card($pdo,$state,$target['pokemonId']);
                if ($card && in_array($rule['condition'],array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'])),true)) {
                    pokelar_battle_remove_condition($pdo,$state,$target,$card,$rule['condition']);
                    $messages[] = 'Condizione rimossa dopo il colpo';
                }
                break;
            case 'sceneType':
                $id=$target['pokemonId'];
                if ($rule['mode']==='replace') $state['moveTypeChanges'][$id]=['replace'=>$rule['type']];
                else {
                    $card=pokelar_battle_extension_card($pdo,$state,$target) ?? [];
                    if (pokelar_battle_has_type($card,$rule['type'])) break;
                    $state['moveTypeChanges'][$id]['add']=$rule['type'];
                }
                $messages[] = 'Tipo modificato per la scena';
                break;
            case 'sceneBlock':
                foreach ($rule['recipients'] as $recipient) {
                    $member=$recipient==='user' ? $source : $target;
                    if ((pokelar_battle_vitals($pdo,$member,false,$state)['hpCurrent'] ?? 0)<=0) continue;
                    $key=$member['key'];
                    $id='scene-block:'.$rules['slug'].':'.$key;
                    $state['effects'][$id] ??= ['key'=>$id,'kind'=>'Blocco','name'=>$rules['name_it'],'team'=>$member['team'],
                        'rounds'=>null,'secret'=>false,'protectedKey'=>$key,'linkedTarget'=>$key,'timingBlock'=>true];
                    $messages[] = 'Blocco · '.$member['name'];
                }
                break;
        }
    }
    return $messages;
}
