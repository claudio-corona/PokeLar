<?php
declare(strict_types=1);
require_once __DIR__.'/../public/api/campaign_cf_rules.php';
function cfr(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function denied(callable $fn):void{try{$fn();}catch(DomainException){return;}throw new RuntimeException('Expected denial');}
$data=pokelar_cf_seed_catalog();
$recipes=$data['RICETTE.json']['recipes'];
$checked=0;
foreach($recipes as $r){
    $groups=[];
    foreach($r['ingredients'] as $i=>$in)if(isset($in['group'])){
        $choices=array_column($in['allowed_items'],'slug');
        $groups[$i]=$in['distinct_items']?array_fill_keys(array_slice($choices,0,$in['quantity']),1):[$choices[0]=>$in['quantity']];
    }
    $inputs=pokelar_cf_ingredients($r,$groups);
    pokelar_cf_require_station($r,['available'=>true,'specialization'=>$r['station']['specialization'],'level'=>3,'capabilities'=>$r['station']['extra_capabilities']]);
    if($r['station']['min_level']>0)denied(fn()=>pokelar_cf_require_station($r,null));
    if($r['roll_policy']['mode']==='automatic'){
        $out=pokelar_cf_craft_outcome($r,$inputs,'no_roll',0,null);
        cfr($out['status']==='succeeded'&&$out['roll']['successes']===null&&$out['consumed']===$inputs,'automatic '.$r['recipe_id']);
        denied(fn()=>pokelar_cf_craft_outcome($r,$inputs,'successes',3,3));
    }else{
        for($n=0;$n<=8;$n++){
            $out=pokelar_cf_craft_outcome($r,$inputs,'successes',8,$n);
            cfr($out['critical']===($r['difficulty']-$n>=3),'critical margin '.$r['recipe_id']);
            if($n===0||$out['critical'])cfr($out['outputs']===[],'no zero or critical reward');
            foreach($out['consumed'] as $slug=>$qty)cfr($qty<=$inputs[$slug],'loss bounded');
            if($out['outputs']||$r['is_recycling'])cfr($out['consumed']===$inputs,'all inputs consumed');
            $checked++;
        }
        if($r['roll_policy']['mode']==='situational'){
            denied(fn()=>pokelar_cf_craft_outcome($r,$inputs,'no_roll',0,null,false,1));
            cfr(pokelar_cf_craft_outcome($r,$inputs,'no_roll',0,null,true,1)['roll']['successes']===null,'situational no invented successes');
        }
    }
}
$med=pokelar_cf_recipe($data,'MED-002');
cfr(pokelar_cf_craft_outcome($med,pokelar_cf_ingredients($med,[]),'manual',3,[4,5,1])['outputs']===['pozione'=>5],'fixed medicine yield');
denied(fn()=>pokelar_cf_recipe($data,'MED-008'));
denied(fn()=>pokelar_cf_roll(2,'manual',[6]));
denied(fn()=>pokelar_cf_roll(2,'manual',[6,7]));
denied(fn()=>pokelar_cf_roll(2,'successes',3));
cfr(pokelar_cf_roll(4,'digital',null,static fn($min,$max)=>4)['successes']===4,'server D6');
$first=static fn($min,$max)=>$min;
$f=$data['FORAGING_TABLES.json'];
foreach($f['profiles'] as $id=>$p){
    $plan=pokelar_cf_forage_plan($data,$id,$p['activity'],2,null,[],[],8);
    cfr($plan['remainingAfter']===6&&$plan['timeBonus']===1,'capacity and time');
    for($n=0;$n<=8;$n++){
        $out=pokelar_cf_forage_outcome($plan,8,'successes',$n,$first);
        cfr(count($out['draws'])===($n?2:0),'one draw per UT');
        cfr(!array_intersect(array_keys($out['outputs']),$f['rare_policy']['never_random_slugs']),'never random nucleus');
        if($n===0)cfr($out['outputs']===[]&&$out['remainingAfter']===6,'zero success still costs capacity');
        $checked++;
    }
}
$rare='pietralunare';
denied(fn()=>pokelar_cf_forage_plan($data,'cave_extract','extraction',2,$rare,[],[],8));
$target=pokelar_cf_forage_plan($data,'cave_extract','extraction',2,$rare,['evolution_stones'],[],8);
cfr($target['targetMinimum']>=1,'target threshold');
cfr(pokelar_cf_forage_outcome($target,8,'successes',$target['targetMinimum']-1,$first)['outputs']===[],'below threshold');
cfr(pokelar_cf_forage_outcome($target,8,'successes',8,$first)['outputs']===[$rare=>2],'target fixed group member');
denied(fn()=>pokelar_cf_forage_plan($data,'cave_extract','extraction',2,$rare,['evolution_stones'],[$rare],8));
denied(fn()=>pokelar_cf_forage_plan($data,'forest_collect','collection',4,null,[],[],8));
denied(fn()=>pokelar_cf_forage_plan($data,'forest_collect','collection',2,null,[],[],1));
echo "R05.2 crafting/foraging rules PASS: $checked outcome cases, all recipes and profiles\n";
$will=['spent'=>1,'automatic'=>1,'protected'=>true];
$withFate=pokelar_cf_forage_outcome($target,8,'successes',$target['targetMinimum']-1,$first,$will);
cfr($withFate['roll']['successes']===$target['targetMinimum']&&$withFate['roll']['willFate'],'Pushing Fate reaches forage threshold');
cfr($withFate['outputs']===[$rare=>2],'protected success changes actual forage result');
foreach($recipes as $recipe){
    if($recipe['roll_policy']['mode']!=='required')continue;
    $groups=[];
    foreach($recipe['ingredients'] as $index=>$ingredient)if(isset($ingredient['group'])){
        $choices=array_column($ingredient['allowed_items'],'slug');
        $groups[$index]=!empty($ingredient['distinct_items'])?array_fill_keys(array_slice($choices,0,$ingredient['quantity']),1):[$choices[0]=>$ingredient['quantity']];
    }
    $inputs=pokelar_cf_ingredients($recipe,$groups);
    $out=pokelar_cf_craft_outcome($recipe,$inputs,'successes',3,0,false,0,$first,$will);
    cfr($out['roll']['successes']===1&&$out['roll']['willFate'],'craft protected success participates in outcome');
    break;
}
echo "PASS crafting/cooking and foraging Pushing Fate threshold evaluation\n";
