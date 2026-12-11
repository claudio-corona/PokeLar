<?php
declare(strict_types=1);

function pokelar_item_trigger_profile(PDO $pdo,?int $id,string $trigger,?string $scope=null): ?array
{
    if (!$id || !pokelar_col_exists($pdo,'items','effect_definitions_json')) return null;
    $q=$pdo->prepare('SELECT effect_definitions_json FROM items i WHERE id=?'.($scope!==null?' AND '.pokelar_item_scope_sql('i','?'):''));$q->execute([$id,...($scope!==null?[$scope]:[])]);
    $raw=$q->fetchColumn();
    if (!$raw) return null;
    $p=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
    if (!is_array($p)) throw new DomainException('Profilo strumento non valido.');
    if (($p['trigger'] ?? null)!==$trigger) return null;
    if (($p['version'] ?? null)!==1 || array_diff(array_keys($p),['version','trigger','effects']) || !is_array($p['effects'] ?? null) || !array_is_list($p['effects']) || !$p['effects']) throw new DomainException('Profilo strumento non supportato.');
    static $contracts;
    $contracts ??= json_decode(file_get_contents(__DIR__.'/item-trigger-contracts.json'),true,512,JSON_THROW_ON_ERROR);
    $seen=[];
    foreach ($p['effects'] as $e) {
        if (!is_array($e)) throw new DomainException('Effetto strumento non valido.');
        $identity=$e;ksort($identity);$token=json_encode($identity,JSON_THROW_ON_ERROR);
        if (isset($seen[$token])) throw new DomainException('Effetto strumento duplicato.');$seen[$token]=true;
        $valid=false;
        foreach ($contracts[$trigger][$e['kind'] ?? ''] ?? [] as $template) {
            if (pokelar_item_contract_matches($e,$template)) {$valid=true;break;}
        }
        if (!$valid) throw new DomainException('Contratto dello strumento non supportato.');
    }
    return $p;
}

function pokelar_item_capture_seal(?array $profile,array $target,int $round,array $context=[]): array
{
    $pool=0;$result=['guaranteed'=>false,'happinessBonus'=>0];
    foreach ($profile['effects'] ?? [] as $e) {
        switch ($e['kind']) {
            case 'guaranteedSeal': $result['guaranteed']=true;break;
            case 'sealDice': $pool+=$e['amount'];break;
            case 'sealDiceFromTargetStat':
                $value=$target['stats'][$e['stat']] ?? null;
                if (!is_int($value)) throw new DomainException('Destrezza del bersaglio non disponibile.');
                $pool+=min($e['maxDice'],max(0,$value));break;
            case 'sealDiceByWeight':
                $kg=$target['weightKg'] ?? $context['weightKg'] ?? null;
                if (!is_numeric($kg) || $kg<0) throw new DomainException('Il Master deve indicare il peso del bersaglio.');
                $pool+=min($e['maxBonus'],(int)floor($kg/$e['per'])*$e['amount']);break;
            case 'sealDiceIfContext': if (($context[$e['context']] ?? false)===true) $pool+=$e['amount'];break;
            case 'sealDiceByRound': $pool+=max(0,$e['firstRound']+max(0,$round-1)*$e['step']);break;
            case 'captureHappiness': $result['happinessBonus']+=$e['amount'];break;
        }
    }
    return $result+['pool'=>max(0,$pool)];
}

function pokelar_item_teach_allowed(?array $profile,array $move,string $medium): bool
{
    if (!$profile) return true; // Existing Master associations remain the exclusive legacy fallback.
    if (count($profile['effects'])!==1) return false;
    $e=$profile['effects'][0];
    if ($e['kind']!=='teachMove' || ($e['medium']==='tm' ? 'MT' : 'TR')!==$medium || !in_array(pokelar_item_move_category($move),$e['moveCategories'],true)) return false;
    if (isset($e['minPower']) && (!ctype_digit((string)($move['power'] ?? '')) || (int)$move['power']<$e['minPower'])) return false;
    return !isset($e['maxPower']) || (int)$move['power']<=$e['maxPower'];
}

function pokelar_item_move_category(array $move): ?string
{
    return match(pokelar_slug((string)($move['category'] ?? ''))) {
        'physical','fisico','fisica'=>'physical','special','speciale'=>'special','support','supporto'=>'support',default=>null,
    };
}


function pokelar_item_capture_pending_profile(PDO $pdo,array $action): ?array
{
    $q=$pdo->prepare('SELECT item_id FROM trainer_inventory WHERE id=? AND trainer_id=?');
    $q->execute([$action['inventoryId'],$action['trainerId']]);
    $id=$q->fetchColumn();
    return $id ? pokelar_item_trigger_profile($pdo,(int)$id,'capture') : null;
}

function pokelar_item_validate_definition(mixed $profile): ?array
{
    if ($profile===null) return null;
    if (!is_array($profile) || !in_array($profile['trigger'] ?? '',['held','capture','teach'],true)) throw new DomainException('Profilo strumento non supportato.');
    if ($profile['trigger']==='held') {
        $valid=pokelar_item_held_profile(json_encode($profile,JSON_THROW_ON_ERROR));
        if (!$valid) throw new DomainException('Effetto tenuto non implementato o non valido.');
        return $valid;
    }
    $templates=json_decode(file_get_contents(__DIR__.'/item-trigger-contracts.json'),true,512,JSON_THROW_ON_ERROR);
    if (($profile['version'] ?? null)!==1 || array_diff(array_keys($profile),['version','trigger','effects']) || !is_array($profile['effects'] ?? null) || !array_is_list($profile['effects']) || !$profile['effects']) throw new DomainException('Profilo strumento non valido.');
    foreach ($profile['effects'] as $e) {
        if (!is_array($e)) throw new DomainException('Effetto strumento non valido.');
        $valid=false;foreach ($templates[$profile['trigger']][$e['kind'] ?? ''] ?? [] as $template) if (pokelar_item_contract_matches($e,$template)) {$valid=true;break;}
        if (!$valid) throw new DomainException('Contratto strumento non supportato.');
    }
    return $profile;
}

function pokelar_item_contract_matches(array $effect,array $template): bool
{
    if (array_diff_key($effect,$template) || array_diff_key($template,$effect)) return false;
    foreach ($template as $key=>$expected) {
        $value=$effect[$key];
        if (is_array($expected)) {
            if (!is_array($value) || !array_is_list($value) || count($value)!==count($expected) || count(array_unique($value,SORT_REGULAR))!==count($value)) return false;
            foreach ($value as $v) if (!in_array($v,$expected,true)) return false;
        } elseif ($value!==$expected) return false;
    }
    return true;
}
