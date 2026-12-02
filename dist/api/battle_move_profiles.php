<?php
declare(strict_types=1);

// NULL selects the legacy rules for the entire added-effect profile.
function pokelar_battle_move_profile(?string $json): ?array
{
    if ($json === null) return null;
    try {
        $profile = json_decode($json,true,512,JSON_THROW_ON_ERROR);
        if (!is_array($profile) || array_diff(array_keys($profile),['version','groups']) ||
            ($profile['version'] ?? null) !== 1 || !is_array($profile['groups'] ?? null) ||
            !array_is_list($profile['groups']) || count($profile['groups']) < 1 || count($profile['groups']) > 16) {
            throw new DomainException('Profilo v1 non valido.');
        }
        $ids = [];
        foreach ($profile['groups'] as $group) {
            if (!is_array($group) || array_diff(array_keys($group),['id','recipient','chanceDice','rollScope','effects']) ||
                !is_string($group['id'] ?? null) || !preg_match('/^g[1-9][0-9]*$/D',$group['id']) ||
                isset($ids[$group['id']]) || !in_array($group['recipient'] ?? null,['user','resolved_target'],true) ||
                ($group['rollScope'] ?? null) !== ($group['recipient'] === 'user' ? 'per_action' : 'per_recipient') ||
                !is_int($group['chanceDice'] ?? null) || $group['chanceDice'] < 0 || $group['chanceDice'] > 5 ||
                !is_array($group['effects'] ?? null) || !array_is_list($group['effects']) ||
                count($group['effects']) < 1 || count($group['effects']) > 16) {
                throw new DomainException('Gruppo v1 non valido.');
            }
            $ids[$group['id']] = true;
            $parameters = [];
            foreach ($group['effects'] as $effect) {
                if (!is_array($effect)) throw new DomainException('Effetto non valido.');
                $kind = $effect['kind'] ?? '';
                if ($kind === 'condition') {
                    $valid = !array_diff(array_keys($effect),['kind','condition']) &&
                        in_array($effect['condition'] ?? null,['burn','majorBurn','severeBurn','paralysis','poison','toxic','freeze','confusion','flinch','sleep'],true);
                } else {
                    $valid = is_int($effect['amount'] ?? null) && $effect['amount'] !== 0 && abs($effect['amount']) <= 3 &&
                        (($kind === 'stat' && !array_diff(array_keys($effect),['kind','stat','amount']) &&
                            in_array($effect['stat'] ?? null,['str','dex','vit','spe','ins','defense','specialDefense'],true)) ||
                        (in_array($kind,['accuracy_dice','accuracy_successes'],true) && !array_diff(array_keys($effect),['kind','amount'])));
                }
                $parameter = $kind.':'.($effect['stat'] ?? $effect['condition'] ?? '');
                if (!$valid || isset($parameters[$parameter])) throw new DomainException('Parametro v1 non valido o duplicato.');
                $parameters[$parameter] = true;
            }
        }
        return $profile;
    } catch (Throwable $e) {
        error_log('Pokelar effects_json: '.$e->getMessage().' Fallback legacy.');
        return null;
    }
}

function pokelar_battle_accuracy_trait(array $state, string $key, string $stat): int
{
    $directions = $state['statEffects'][$key][$stat] ?? [];
    return ($directions['up']['amount'] ?? 0) + ($directions['down']['amount'] ?? 0);
}

// A roller is injectable only at this internal seam so tests use deterministic faces.
function pokelar_battle_resolve_profile(PDO $pdo, array &$state, array &$pending, array $rules,
    array $source, array $target, ?callable $roller = null): array
{
    $journal = [];
    $holder=!empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? []) : [];
    $groups=pokelar_item_added_groups($rules['addedProfile']['groups'],$holder,$pending['move']);
    foreach ($groups as $group) {
        $self = $group['recipient'] === 'user';
        $recipient = $self ? $source : $target;
        $token = $group['id'].':'.($self ? 'user' : $recipient['key']);
        if (isset($pending['profileResolved'][$token])) continue;
        $pending['profileResolved'][$token] = true;
        $faces = null;
        $roll = static function (int $dice, array $attacker, array $defender, bool $enemy) use (&$faces,$roller): array {
            if ($dice === 0) return [];
            return $faces ??= ($roller ? $roller(pokelar_item_chance_dice($dice,$attacker),$attacker,$defender,$enemy) :
                pokelar_battle_opportunity($dice,$attacker,$defender,$enemy,true));
        };
        $results = [];
        foreach ($group['effects'] as $effect) {
            if ($effect['kind'] === 'condition') {
                $label = POKELAR_BATTLE_CONDITIONS[$effect['condition']][0];
                $result = pokelar_battle_extra_status($pdo,$state,$pending['move'],$recipient,$source,
                    [$label,$group['chanceDice']],$roll,$rules);
                if ($result) {
                    $results[] = $result;
                    pokelar_battle_status_followup($pdo,$state,$source,$recipient,$result,$results);
                }
            } else {
                $stat = match ($effect['kind']) {
                    'accuracy_dice'=>'accuracyDice', 'accuracy_successes'=>'accuracySuccesses',
                    default=>$effect['stat'],
                };
                $result = pokelar_battle_stat_move($pdo,$state,$rules,$source,$target,
                    [$stat,$effect['amount'],$self,[
                        'str'=>'Forza','dex'=>'Destrezza','vit'=>'Vitalità','spe'=>'Speciale','ins'=>'Intuito',
                        'defense'=>'Difesa','specialDefense'=>'Difesa speciale',
                        'accuracyDice'=>'Dadi precisione','accuracySuccesses'=>'Successi precisione',
                    ][$stat],$group['chanceDice']],$roll);
                if ($result) $results[] = $result;
            }
        }
        $journal[] = ['group'=>$group['id'],'recipient'=>$recipient['key'],'opportunity'=>$faces ?? [],'effects'=>$results];
    }
    return $journal;
}

function pokelar_battle_status_followup(PDO $pdo, array &$state, array $source, array $victim, array $effect, array &$messages): void
{
    $kind = pokelar_battle_status_key($effect['condition']);
    if (!empty($effect['applied']) && in_array($kind,['poison','toxic'],true)) {
        $inflicter = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? []);
        $recipient = pokelar_battle_card($pdo,$state,$victim['pokemonId']) ?? [];
        if (pokelar_battle_has_ability($inflicter,'poison-puppeteer','malia-tossica') &&
            pokelar_battle_ability_condition($pdo,$state,$source,$victim,$recipient,0,['confusion'],'Malia Tossica')) {
            $messages[] = 'Malia Tossica';
        }
    }
    if (pokelar_battle_synchronize($pdo,$state,$source,$victim,$effect)) {
        $messages[] = 'Sincronismo · stato propagato all’attaccante';
    }
}
