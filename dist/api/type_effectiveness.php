<?php
declare(strict_types=1);

function pokelar_type_matchups(string $rawTypes): array
{
    static $chart;
    $chart ??= json_decode(file_get_contents(__DIR__ . '/type-effectiveness.json'), true, flags: JSON_THROW_ON_ERROR);
    $labels = preg_split('/[\s\/,;|]+/u', mb_strtolower($rawTypes), -1, PREG_SPLIT_NO_EMPTY);
    $types = array_filter($chart, static fn(array $type, string $key): bool =>
        in_array($key, $labels, true) || in_array(mb_strtolower($type['name']), $labels, true), ARRAY_FILTER_USE_BOTH);
    $result = ['veryWeak'=>[], 'weak'=>[], 'resist'=>[], 'veryResisted'=>[], 'immune'=>[]];
    foreach ($chart as $attack => $definition) {
        $factor = 1.0;
        foreach ($types as $type) {
            if (in_array($attack, $type['immune'], true)) {
                $factor = 0.0;
                break;
            }
            if (in_array($attack, $type['weak'], true)) $factor *= 2;
            elseif (in_array($attack, $type['resist'], true)) $factor *= 0.5;
        }
        $bucket = match (true) {
            $factor === 0.0 => 'immune', $factor >= 4 => 'veryWeak', $factor === 2.0 => 'weak',
            $factor <= 0.25 => 'veryResisted', $factor === 0.5 => 'resist', default => null,
        };
        if ($bucket) $result[$bucket][] = $definition['name'];
    }
    return $result;
}
