<?php
declare(strict_types=1);

/** Observational only. Called at the real chart lookup, never recompute a past event. */
function pokelar_battle_log_type_trace(string $attack, string $defense, array $overrides, bool $ignoreImmunities, ?int $chartResult): array
{
    $key = pokelar_type_key($attack);
    if ($key === null) return [];
    $chart = pokelar_type_chart();
    $trace = ['attackLabel'=>$chart[$key]['name'], 'chartResult'=>$chartResult];
    if (array_key_exists($key,$overrides) && ($overrides[$key] === 'immune' || (is_int($overrides[$key]) && abs($overrides[$key]) <= 2))) {
        $trace['note']='Modificatore personalizzato del profilo difensivo.';
        return $trace;
    }
    $types = array_values(array_unique(array_filter(array_map('pokelar_type_key',preg_split('/[\s\/,;|]+/u',$defense,-1,PREG_SPLIT_NO_EMPTY)))));
    if (!$types) return $trace;
    $contributions=[];
    $ignored=false;
    foreach ($types as $type) {
        $native = pokelar_type_modifier($key,$type);
        $value = pokelar_type_modifier($key,$type,[],true,$ignoreImmunities);
        if ($native === null && $ignoreImmunities) $ignored=true;
        $contributions[]=['label'=>$chart[$type]['name'],'modifier'=>$value];
    }
    $values=array_column($contributions,'modifier');
    $sum=in_array(null,$values,true)?null:array_sum($values);
    if ($sum !== $chartResult) return $trace+['note'=>'Calcolo della tabella non scomponibile.'];
    $trace['contributions']=$contributions;
    $trace['note']=$ignored?'Contributi della tabella effettiva; immunità di tipo ignorata.':'Contributi della tabella difensiva prima di eventuali eccezioni.';
    return $trace;
}

/** Final result is supplied by the existing resolver, not derived here. */
function pokelar_battle_log_type_snapshot(array $trace, ?int $final, bool $masterOverride, ?string $immunity, bool $special=false): array
{
    $out=array_intersect_key($trace,array_flip(['attackLabel','contributions','note']));
    if ($masterOverride) {
        unset($out['contributions']);
        $out['note']='Efficacia impostata dal Master; eventuali regole successive restano applicate.';
        return $out;
    }
    if (!array_key_exists('chartResult',$trace)) {
        $out['note']='Calcolo speciale o senza tabella dei tipi; si riporta il risultato effettivo.';
        return $out;
    }
    if ($special) $out['note']=trim(($out['note'] ?? '').' Mossa a doppio tipo offensivo: i contributi mostrati riguardano il primo tipo, non la somma finale.');
    if ($trace['chartResult'] !== $final || $special || $immunity !== null) {
        $out['note']=trim(($out['note'] ?? '').' Regole o eccezioni della mossa, abilità, strumenti o campo possono modificare il risultato finale.');
    }
    return $out;
}

/** Recognise only an unambiguous single attribute + power expression. Values must match the actual base. */
function pokelar_battle_log_simple_base(?string $formula, array $attacker, mixed $power, ?int $base): array
{
    if (!$formula || $base === null || !preg_match('/^\s*(Forza|Strength|Speciale|Special|Destrezza|Dexterity|Vitalità|Vitality|Intuito|Insight)\s*\+\s*(\d+|Potenza|Power)\s*$/iu',$formula,$m)) return [];
    $key=pokelar_slug($m[1]);
    [$stat,$label]=match($key) {
        'forza','strength'=>['str','Forza'], 'speciale','special'=>['spe','Speciale'],
        'destrezza','dexterity'=>['dex','Destrezza'], 'vitalita','vitality'=>['vit','Vitalità'],
        'intuito','insight'=>['ins','Intuito'], default=>[null,null],
    };
    if ($stat===null || !isset($attacker['stats'][$stat]) || !is_numeric($attacker['stats'][$stat])) return [];
    $attribute=(int)$attacker['stats'][$stat];
    $p=ctype_digit($m[2])?(int)$m[2]:(ctype_digit((string)$power)?(int)$power:null);
    if ($p===null || $attribute+$p!==$base) return [];
    return [['label'=>$label,'value'=>$attribute],['label'=>'Potenza effettiva','value'=>$p]];
}

/** A provided reserve can differ from the calculated base. Don't attribute its value to stats. */
function pokelar_battle_log_base_snapshot(array $trace, ?int $computed, mixed $used, bool $special, bool $manual): array
{
    if ($special) return ['baseNote'=>'Riserva speciale o progressiva: valore registrato, senza scomposizione presunta.'];
    if (!is_int($used) || $computed===null || $computed!==$used) return ['baseNote'=>'Riserva indicata dal Master o non scomponibile automaticamente.'];
    if (!$trace || array_sum(array_column($trace,'value'))!==$used) return ['baseNote'=>'Riserva aggregata registrata; formula non scomponibile con certezza.'];
    return ['baseBreakdown'=>$trace]+($manual?['baseNote'=>'Riserva indicata coincidente con la formula calcolata.']:[]);
}

/** Per-rule trace from the existing mechanic resolver, not another weight formula. */
function pokelar_battle_log_scaled_detail(string $source, mixed $amount): ?array
{
    if (!in_array($source,['targetWeight50kg','userWeightAboveTarget50kg'],true) || !is_int($amount) || $amount===0) return null;
    return ['label'=>$source==='targetWeight50kg'?'Peso del bersaglio':'Differenza di peso','value'=>$amount];
}
