<?php
declare(strict_types=1);
require_once __DIR__.'/activity_will.php';
// R05.2 rules. Inputs other than dice/ingredient selections are canonical
// server data. No HTTP, DB mutation, arbitrary recipe override or client cost.
require_once __DIR__.'/campaign_cf_catalog.php';

function pokelar_cf_recipe(array $data,string $key):array{
    foreach($data['RICETTE.json']['recipes'] as $r)if($r['recipe_id']===$key&&$r['visibility']==='normal')return $r;
    throw new DomainException('Ricetta non disponibile.',404);
}
function pokelar_cf_add_qty(array &$totals,string $slug,int $quantity):void{
    if($quantity<1||$quantity>2147483647-($totals[$slug]??0))throw new DomainException('Quantità non valida.',400);
    $totals[$slug]=($totals[$slug]??0)+$quantity;
}
function pokelar_cf_ingredients(array $recipe,array $groups):array{
    $out=[];$used=[];
    foreach($recipe['ingredients'] as $index=>$ingredient){
        if(!isset($ingredient['group'])){
            pokelar_cf_add_qty($out,$ingredient['slug'],$ingredient['quantity']);continue;
        }
        $choice=$groups[$index]??null;
        if(!is_array($choice)||!$choice||array_is_list($choice))throw new DomainException('Seleziona gli ingredienti del gruppo.',400);
        $allowed=array_column($ingredient['allowed_items'],'slug');$total=0;
        foreach($choice as $slug=>$qty){
            if(!is_string($slug)||!in_array($slug,$allowed,true)||!is_int($qty)||$qty<1||$qty>$ingredient['quantity']||($ingredient['distinct_items']&&$qty!==1))
                throw new DomainException('Ingrediente del gruppo non valido.',400);
            $total+=$qty;pokelar_cf_add_qty($out,$slug,$qty);
        }
        if($total!==$ingredient['quantity'])throw new DomainException('Quantità del gruppo non valida.',400);
        $used[]=$index;
    }
    if(array_diff(array_keys($groups),$used))throw new DomainException('Gruppo non previsto.',400);
    ksort($out,SORT_STRING);return $out;
}
/** Station state is derived from canonical authorized Entity or portable
 * inventory by the eventual domain adapter; no client-supplied privilege. */
function pokelar_cf_require_station(array $recipe,?array $station):void{
    $r=$recipe['station'];
    if($r['min_level']===0&&!$r['extra_capabilities'])return;
    if(!$station||($station['available']??null)!==true||($station['specialization']??null)!==$r['specialization']||
        !is_int($station['level']??null)||$station['level']<$r['min_level']||$station['level']>3||
        !is_array($station['capabilities']??null)||array_diff($r['extra_capabilities'],$station['capabilities']))
        throw new DomainException('Postazione o capacità non disponibile.',409);
}
function pokelar_cf_draw(int $max,?callable $random=null):int{
    if($max<1)throw new LogicException('Empty random range');
    $n=$random?$random(1,$max):random_int(1,$max);
    if(!is_int($n)||$n<1||$n>$max)throw new LogicException('Invalid random source');
    return $n;
}
function pokelar_cf_roll(int $pool,string $mode,mixed $evidence=null,?callable $random=null):array{
    if($pool<0||$pool>1000)throw new DomainException('Pool non valida.',400);
    if($mode==='successes'){
        if(!is_int($evidence)||$evidence<0||$evidence>$pool)throw new DomainException('Successi non validi.',400);
        return ['mode'=>$mode,'dice'=>null,'successes'=>$evidence];
    }
    if($mode==='digital'){
        if($evidence!==null)throw new DomainException('Lancio digitale non valido.',400);
        $dice=[];for($i=0;$i<$pool;$i++)$dice[]=pokelar_cf_draw(6,$random);
    }elseif($mode==='manual'){
        if(!is_array($evidence)||!array_is_list($evidence)||count($evidence)!==$pool)throw new DomainException('Numero di dadi non valido.',400);
        $dice=$evidence;foreach($dice as $n)if(!is_int($n)||$n<1||$n>6)throw new DomainException('Dado non valido.',400);
    }else throw new DomainException('Modalità di prova non valida.',400);
    return ['mode'=>$mode,'dice'=>$dice,'successes'=>count(array_filter($dice,static fn($n)=>$n>=4))];
}
function pokelar_cf_craft_outcome(array $recipe,array $inputs,string $mode,int $pool,mixed $evidence,bool $safeApproved=false,int $skill=0,?callable $random=null,?array $will=null):array{
    $policy=$recipe['roll_policy'];$threshold=null;$critical=false;
    if($mode==='no_roll'){
        if($evidence!==null||!in_array($policy['mode'],['automatic','situational'],true)||
            ($policy['mode']==='situational'&&(!$safeApproved||$skill<($policy['automatic_min_skill']??1))))
            throw new DomainException('Prova obbligatoria.',403);
        $roll=['mode'=>'no_roll','dice'=>null,'successes'=>null];$threshold=$policy['automatic_outcome_threshold'];
    }else{
        if($policy['mode']==='automatic')throw new DomainException('Ricetta automatica: nessun tiro.',400);
        $roll=pokelar_activity_fate_roll(pokelar_cf_roll($pool,$mode,$evidence,$random),$will);
        $threshold=$roll['successes'];$critical=$recipe['difficulty']-$threshold>=3;
    }
    $outputs=[];
    if(!$critical&&$threshold>0){
        foreach($recipe['outcomes'] as $tier)if($tier['min_successes']<=$threshold){
            $outputs=[];foreach($tier['outputs'] as $o)pokelar_cf_add_qty($outputs,$o['slug'],$o['quantity']);
        }
    }
    $loss=$outputs||$recipe['is_recycling']?['mode'=>'all_inputs']:($critical?$recipe['consume_on_critical_failure']:$recipe['consume_on_failure']);
    $consumed=[];
    if($loss['mode']==='all_inputs')$consumed=$inputs;
    elseif($loss['mode']==='specified'){
        foreach($loss['items'] as $i)pokelar_cf_add_qty($consumed,$i['slug'],$i['quantity']);
    }elseif($loss['mode']!=='none')throw new LogicException('Unknown CF failure policy');
    foreach($consumed as $slug=>$qty)if($qty>($inputs[$slug]??0))throw new LogicException('CF failure policy exceeds inputs');
    return ['roll'=>$roll,'automaticThreshold'=>$mode==='no_roll'?$threshold:null,'critical'=>$critical,'consumed'=>$consumed,'outputs'=>$outputs,'status'=>$outputs?'succeeded':'failed'];
}
/** Filter before any draw, preserving original slot weights. Only pinned
 * catalogue entries can occur; unknown additions require a future approved
 * explicit classification, not a bypass through override. */
function pokelar_cf_forage_plan(array $data,string $profile,string $activity,int $ut,?string $target,array $enabledRare,array $excluded,?int $remaining):array{
    $f=$data['FORAGING_TABLES.json'];$p=$f['profiles'][$profile]??null;$rule=$f['activity_rules'][$activity]??null;
    if(!$p||!$rule||$p['activity']!==$activity||$ut<1||$ut>$rule['max_ut']||
        ($target!==null&&($ut<$f['targeted']['min_ut']||$ut>$f['targeted']['max_ut'])))
        throw new DomainException('Ricerca non disponibile.',400);
    if($remaining!==null&&($remaining<0||$ut>$remaining))throw new DomainException('Risorse del luogo esaurite.',409);
    if(array_diff($enabledRare,array_keys($f['rare_families'])))throw new DomainException('Famiglia rara non valida.',400);
    $blocked=array_fill_keys(array_merge($excluded,$f['rare_policy']['never_random_slugs']),true);
    $rare=[];
    foreach($f['rare_families'] as $family=>$def){
        $members=$def['slugs'];
        foreach($def['groups'] as $g)$members=array_merge($members,$f['groups'][$g]);
        foreach($members as $slug)$rare[$slug][]=$family;
    }
    $tiers=[];$targetMinimum=null;$any=false;
    foreach($p['tiers'] as $tier=>$rows){
        $eligible=[];
        foreach($rows as $slot){
            $members=isset($slot['group'])?$f['groups'][$slot['group']]:[$slot['slug']];
            $members=array_values(array_filter($members,static fn($slug)=>!isset($blocked[$slug])&&!array_diff($rare[$slug]??[],$enabledRare)));
            if($target!==null)$members=in_array($target,$members,true)?[$target]:[];
            if($members)$eligible[]=['slot'=>$slot['d10'],'quantity'=>$slot['quantity'],'members'=>$members];
        }
        $tiers[(int)$tier]=$eligible;
        if($eligible){$any=true;if($target!==null&&$targetMinimum===null)$targetMinimum=(int)$tier;}
    }
    if(!$any)throw new DomainException('Nessuna risorsa disponibile per la ricerca.',409);
    return ['profile'=>$profile,'activity'=>$activity,'costUT'=>$ut,'target'=>$target,'targetMinimum'=>$targetMinimum,
        'attribute'=>$rule['attribute'],'skill'=>$rule['skill'],'timeBonus'=>$f['time_bonus_by_ut'][$ut],
        'remainingAfter'=>$remaining===null?null:$remaining-$ut,'tiers'=>$tiers];
}
function pokelar_cf_forage_outcome(array $plan,int $pool,string $mode,mixed $evidence,?callable $random=null,?array $will=null):array{
    $roll=pokelar_activity_fate_roll(pokelar_cf_roll($pool,$mode,$evidence,$random),$will);$successes=$roll['successes'];$tier=min(6,$successes);
    $loot=[];$draws=[];
    if($tier>0){
        if($plan['target']!==null)while($tier>0&&!$plan['tiers'][$tier])$tier--;
        $rows=$tier>0?$plan['tiers'][$tier]:[];
        for($i=0;$i<$plan['costUT'];$i++){
            if(!$rows){$draws[]=['tier'=>$tier,'slot'=>null,'slug'=>null,'quantity'=>0];continue;}
            $row=$rows[pokelar_cf_draw(count($rows),$random)-1];
            $slug=$row['members'][count($row['members'])===1?0:pokelar_cf_draw(count($row['members']),$random)-1];
            pokelar_cf_add_qty($loot,$slug,$row['quantity']);
            $draws[]=['tier'=>$tier,'slot'=>$row['slot'],'slug'=>$slug,'quantity'=>$row['quantity']];
        }
    }
    return ['roll'=>$roll,'draws'=>$draws,'outputs'=>$loot,'remainingAfter'=>$plan['remainingAfter'],'status'=>$loot?'succeeded':'failed'];
}
