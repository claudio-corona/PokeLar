<?php
declare(strict_types=1);

function pokelar_battle_bypasses_protection(array $attacker, array $move, array $rules, bool $hostile): bool
{
    if (($rules['slug'] ?? '') === 'sonic-boom') return true;
    if (pokelar_battle_closeout_mode($rules,'immunityBypass')==='all' || pokelar_battle_closeout_mode($rules,'closeoutHit')==='futureSight') return true;
    if (pokelar_battle_has_move_property($rules,'sonora','sound','sound-based')) return true;
    $charge=pokelar_battle_mechanics($rules,'charge')[0] ?? [];
    if (!empty($move['chargeRelease']) && !empty($charge['ignoreProtection'])) return true;
    return $hostile && (pokelar_battle_breaks_effects($attacker) ||
        pokelar_battle_has_ability($attacker,'infiltrator','intrapasso') ||
        (pokelar_battle_has_ability($attacker,'unseen-fist','pugni-invisibili') &&
            pokelar_battle_is_close_physical($move,$rules,$attacker)));
}

function pokelar_battle_field_protection(array $state, array $target, array $attacker, array $move, array $rules,
    string $stage): ?string
{
    if (!empty($state['terrainSuppressed']) || pokelar_battle_breaks_effects($attacker)) return null;
    $bypass = pokelar_battle_bypasses_protection($attacker,$move,$rules,true);
    foreach ($state['effects'] ?? [] as $effect) {
        if (($effect['protectionStage'] ?? null) !== $stage || $effect['team'] !== $target['team'] ||
            (!empty($effect['protectedKey']) && $effect['protectedKey'] !== $target['key'])) continue;
        if (($bypass && in_array($effect['kind'],['Barriera','Copertura','Sostituto'],true)) ||
            ($effect['kind']==='Barriera' && pokelar_battle_pierces_layer($rules,'forceField'))) continue;
        return $effect['name'];
    }
    return null;
}

function pokelar_battle_substitute_key(array $state, array $target): ?string
{
    if (!empty($state['terrainSuppressed'])) return null;
    foreach ($state['effects'] ?? [] as $id=>$effect) {
        if ($effect['kind'] === 'Sostituto' && ($effect['protectedKey'] ?? null) === $target['key'] &&
            ($effect['hp'] ?? 0) > 0) return $id;
    }
    return null;
}

function pokelar_battle_damage_substitute(array &$state, string $key, int $damage): array
{
    $before = $state['effects'][$key]['hp'];
    $after = max(0,$before-$damage);
    if ($after === 0) unset($state['effects'][$key]);
    else $state['effects'][$key]['hp'] = $after;
    return ['before'=>$before,'after'=>$after,'delta'=>$after-$before];
}

function pokelar_battle_transfer_substitute(PDO $pdo,array &$state,array $from,array $to): void
{
    $previous=pokelar_battle_substitute_key($state,$from);
    if ($previous===null) return;
    $record=$state['effects'][$previous];
    $replaced=pokelar_battle_substitute_key($state,$to);
    unset($state['effects'][$previous]);
    if ($replaced!==null) unset($state['effects'][$replaced]);
    $key='substitute:'.$to['key'];
    $live=pokelar_battle_maneuver_card($pdo,$state,$to);
    $state['effects'][$key]=array_replace($record,[
        'key'=>$key,'protectedKey'=>$to['key'],'targetPokemonId'=>$to['pokemonId'],'team'=>$to['team'],
        'defenses'=>array_intersect_key($live['derived'] ?? [],['defense'=>true,'specialDefense'=>true]),
    ]);
}
