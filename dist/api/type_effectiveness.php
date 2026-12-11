<?php
declare(strict_types=1);

function pokelar_type_chart(): array
{
    static $chart;
    return $chart ??= json_decode(file_get_contents(__DIR__ . '/type-effectiveness.json'), true, flags: JSON_THROW_ON_ERROR);
}

function pokelar_type_key(string $type): ?string
{
    $label = mb_strtolower(trim($type));
    foreach (pokelar_type_chart() as $key => $data) {
        if ($key === $label || mb_strtolower($data['name']) === $label) return $key;
    }
    return null;
}

/** Null denotes a type immunity. An unknown or typeless attack is neutral. */
function pokelar_type_modifier(string $attack, string $defense, array $overrides = [], bool $damaging = true, bool $ignoreChartImmunities = false): ?int
{
    if (!$damaging || !($attack = pokelar_type_key($attack))) return 0;
    if (array_key_exists($attack, $overrides)) {
        $value = $overrides[$attack];
        if ($value === 'immune') return null;
        if (is_int($value) && $value >= -2 && $value <= 2) return $value;
    }
    $chart = pokelar_type_chart();
    $types = array_unique(array_filter(array_map('pokelar_type_key',
        preg_split('/[\s\/,;|]+/u', $defense, -1, PREG_SPLIT_NO_EMPTY))));
    $total = 0;
    foreach ($types as $type) {
        if (in_array($attack, $chart[$type]['immune'], true)) {
            if (!$ignoreChartImmunities) return null;
            continue;
        }
        $total += (int) in_array($attack, $chart[$type]['weak'], true) - (int) in_array($attack, $chart[$type]['resist'], true);
    }
    return $total;
}

function pokelar_damage_after_type(int $successes, ?int $modifier): int
{
    return $successes <= 0 || $modifier === null ? 0 : max(0, $successes + $modifier);
}

function pokelar_type_matchups(string $types, array $overrides = []): array
{
    $output = ['veryWeak'=>[], 'weak'=>[], 'resist'=>[], 'veryResisted'=>[], 'immune'=>[]];
    foreach (pokelar_type_chart() as $type => $data) {
        $bucket = match (pokelar_type_modifier($type, $types, $overrides)) {
            2 => 'veryWeak', 1 => 'weak', -1 => 'resist', -2 => 'veryResisted', null => 'immune', default => null,
        };
        if ($bucket) $output[$bucket][] = $data['name'];
    }
    return $output;
}
