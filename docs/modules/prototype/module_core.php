<?php
declare(strict_types=1);

// Isolated R04 candidate. Only the server supplies trial and authorized actions.
function pokelar_module_int(mixed $value, int $min, int $max): int
{
    if (!is_int($value) || $value < $min || $value > $max) {
        throw new DomainException('Valore numerico non valido.');
    }
    return $value;
}

// Adapt the three inputs to the existing shared roll evaluator (no second RNG).
function pokelar_module_prepare_roll(array $trial, array $input): array
{
    if (($trial['method'] ?? null) !== 'roll') {
        throw new DomainException('Questa interazione non prevede un tiro.');
    }
    $mode = $input['mode'] ?? null;
    if (!in_array($mode, ['digital', 'physical', 'successes'], true)) {
        throw new DomainException('Modalita di tiro non valida.');
    }
    $allowed = match ($mode) {
        'digital' => ['mode'],
        'physical' => ['mode', 'faces'],
        'successes' => ['mode', 'successes'],
    };
    if (array_diff(array_keys($input), $allowed)) {
        throw new DomainException('Campi non ammessi per questa modalita.');
    }
    $pool = $trial['pool'] ?? null;
    if ($pool !== null) $pool = pokelar_module_int($pool, 1, 100);
    if ($pool === null && $mode !== 'successes') {
        throw new DomainException('Riserva di dadi necessaria.');
    }
    $difficulty = pokelar_module_int($trial['difficulty'] ?? null, 1, 100);
    $automatic = pokelar_module_int($trial['automatic'] ?? 0, 0, 100);
    $formula = $trial['formula'] ?? '';
    if (!is_string($formula)) throw new DomainException('Formula non valida.');
    // Legacy evaluator requires an integer pool; zero here is an adapter sentinel.
    $prepared = ['mode'=>$mode, 'pool'=>$pool ?? 0, 'difficulty'=>$difficulty,
        'automatic'=>$automatic, 'formula'=>$formula];
    if ($mode === 'physical') {
        $faces = $input['faces'] ?? null;
        if (!is_array($faces) || !array_is_list($faces) || count($faces) !== $pool) {
            throw new DomainException('Inserisci un risultato per ogni dado.');
        }
        foreach ($faces as $face) pokelar_module_int($face, 1, 6);
        $prepared['faces'] = $faces;
    } elseif ($mode === 'successes') {
        // Null/missing is not zero. Do not silently grant an override.
        $prepared['successes'] = pokelar_module_int($input['successes'] ?? null, 0, $pool ?? 100);
    }
    return $prepared;
}

// Inject the shared server evaluator, e.g. pokelar_battle_roll after R01 review.
// This returns a provisional outcome only. The caller owns persistence/replay.
function pokelar_module_resolve_roll(array $trial, array $input, callable $sharedRoll): array
{
    $prepared = pokelar_module_prepare_roll($trial, $input);
    $roll = $sharedRoll($prepared);
    return [
        'mode'=>$prepared['mode'], 'pool'=>$trial['pool'] ?? null,
        'difficulty'=>$prepared['difficulty'], 'automatic'=>$prepared['automatic'],
        'formula'=>$prepared['formula'],
        'faces'=>$prepared['mode'] === 'successes' ? [] : $roll['faces'],
        'successes'=>$roll['successes'], 'passed'=>$roll['passed'],
        'source'=>$prepared['mode'] === 'digital' ? 'server_rng' : 'declared',
    ];
}

// Return only the selected tier number, not any possibly secret payload.
// Caller first resolves scope, visibility and active state. A failed trial cannot
// select a higher tier. A zero-tier template must itself be safe to disclose.
function pokelar_module_response_tier(array $availableTiers, int $successes, bool $passed): ?int
{
    pokelar_module_int($successes, 0, 100);
    $ceiling = $passed ? $successes : 0;
    $best = null;
    foreach ($availableTiers as $tier) {
        pokelar_module_int($tier, 0, 100);
        if ($tier <= $ceiling && ($best === null || $tier > $best)) $best = $tier;
    }
    return $best;
}

function pokelar_module_canonical_id(string $id): string
{
    $id = strtoupper(trim($id));
    return $id === 'ROCKET' ? 'NERO' : $id;
}

// This is a selector over already authorized action references, NOT an ACL.
// Luoghi/Entita resolve presence, visibility, E16/E17/D14, category scope,
// enabled actions and permissions before calling it. Hardware policy is also
// supplied by the server, including ACCESS base and unresolved NERO slot policy.
function pokelar_module_action_refs(array $authorizedActions, array $usableModules, ?string $module = null, ?int $entityId = null): array
{
    $supported = ['ACCESS', 'REPAIR', 'SCAN', 'TRACE', 'NERO'];
    $usable = array_map('pokelar_module_canonical_id', $usableModules);
    $module = $module === null ? null : pokelar_module_canonical_id($module);
    $out = [];
    foreach ($authorizedActions as $action) {
        $id = pokelar_module_int($action['entityId'] ?? null, 1, PHP_INT_MAX);
        $actionId = pokelar_module_int($action['actionId'] ?? null, 1, PHP_INT_MAX);
        $type = pokelar_module_canonical_id($action['module'] ?? '');
        if (!in_array($type, $supported, true) || !in_array($type, $usable, true)) continue;
        if ($module !== null && $module !== $type || $entityId !== null && $entityId !== $id) continue;
        // IDs and method are the only fields needed by either entry point.
        $method = $action['method'] ?? null;
        if (!in_array($method, ['simple', 'roll', 'minigame'], true)) continue;
        $key = "$id:$actionId";
        if (isset($out[$key])) throw new DomainException('Riferimento azione duplicato.');
        $out[$key] = ['entityId'=>$id, 'actionId'=>$actionId, 'module'=>$type, 'method'=>$method];
    }
    return array_values($out);
}
