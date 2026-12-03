<?php
declare(strict_types=1);

function pokelar_battle_bypasses_protection(array $attacker, array $move, array $rules, bool $hostile): bool
{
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
        if ($bypass && in_array($effect['kind'],['Barriera','Copertura','Sostituto'],true)) continue;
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
