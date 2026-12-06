<?php
declare(strict_types=1);
/**
 * Prepare only explicitly allowed fields from a trusted, server-resolved subject.
 * Facts must already be filtered to the same subject and revision. `authorized`
 * and `observable` are computed server-side; never accept them from a player.
 * A direct (no roll) result requires direct approval per fact. Known historical
 * facts are stored separately and never removed by this function.
 */
function pokelar_world_project_fields(array $facts, array $fieldKeys, array $operationModules, array $equippedModules, ?int $successes, ?int $difficulty): array {
    if (!$operationModules || array_diff($operationModules,$equippedModules)) return [];
    $direct = $successes === null && $difficulty === null;
    if (!$direct && ($successes === null || $difficulty === null || $successes < 0 || $difficulty < 1 || $successes < $difficulty)) return [];
    $tier = $direct ? null : min(4,$successes);
    $out = [];
    $seen = [];
    foreach ($facts as $fact) {
        if (!is_array($fact)) continue;
        $key = $fact['key'] ?? null;
        if (!is_string($key) || !in_array($key,$fieldKeys,true)) continue;
        // Reject ambiguous bindings instead of choosing one silently.
        if (isset($seen[$key])) throw new DomainException('Campo duplicato: '.$key);
        $seen[$key] = true;
        if (($fact['authorized'] ?? null) !== true || ($fact['observable'] ?? null) !== true) continue;
        $required = $fact['modules'] ?? null;
        if (!is_array($required) || !$required || array_diff($required,$operationModules)) continue;
        $min = $fact['minTier'] ?? null;
        if (!is_int($min) || $min < 1 || $min > 4) continue;
        if ($direct ? (($fact['directApproved'] ?? null) !== true) : $tier < $min) continue;
        $value = $fact['value'] ?? null;
        // Current synergy result fields are scalar; no raw entity or notes objects.
        if (is_string($value) && trim($value)!=='') $out[$key] = $value;
        elseif (is_int($value)) $out[$key] = $value;
    }
    return $out;
}
