<?php
declare(strict_types=1);
if (!function_exists('mb_strtolower')) {function mb_strtolower($s){return strtolower($s);}}
require $argv[1].'/public/api/type_effectiveness.php';
require __DIR__.'/battle_log_details.php';
// Only slug stub for the plain formula helper, not a mock of the chart or damage resolver.
function pokelar_slug(string $s):string{return strtr(strtolower($s),['à'=>'a','À'=>'a']);}
$n=0;
function eq($a,$b,$label){global $n;$n++;if($a!==$b)throw new RuntimeException($label.' '.json_encode([$a,$b]));}
$types=array_keys(pokelar_type_chart());
foreach($types as $a)foreach($types as $d1)foreach(['',...$types] as $d2){
    $def=trim($d1.'/'.$d2,'/');
    foreach([false,true] as $ignore){
        $expected=pokelar_type_modifier($a,$def,[],true,$ignore);
        $t=pokelar_battle_log_type_trace($a,$def,[],$ignore,$expected);
        $mods=array_column($t['contributions'],'modifier');
        eq(in_array(null,$mods,true)?null:array_sum($mods),$expected,'chart trace');
        eq(count($mods),($d2===''||$d1===$d2)?1:2,'unique defense');
        $final=pokelar_battle_log_type_snapshot($t,$expected,false,null);
        eq($final['contributions'],$t['contributions'],'normal snapshot');
        eq(isset($final['chartResult']),false,'internal key not public');
    }
}
$t=pokelar_battle_log_type_trace('fighting','bug/flying',[],false,-2);
eq($t['contributions'],[['label'=>'Coleottero','modifier'=>-1],['label'=>'Volante','modifier'=>-1]],'double resistance');
eq(isset(pokelar_battle_log_type_snapshot($t,1,true,null)['contributions']),false,'override hides contributions');
eq(str_contains(pokelar_battle_log_type_snapshot($t,-1,false,null)['note'],'eccezioni'),true,'modified result');
foreach([-2,-1,0,1,2,'immune'] as $ov){$t=pokelar_battle_log_type_trace('fighting','bug/flying',['fighting'=>$ov],false,$ov==='immune'?null:$ov);eq(isset($t['contributions']),false,'profile override');}
eq(isset(pokelar_battle_log_type_snapshot([],null,false,'Levitazione')['contributions']),false,'early immunity');
$t=pokelar_battle_log_type_trace('ground','flying/steel',[],true,1);eq(str_contains($t['note'],'ignorata'),true,'ignored immunity');
eq(pokelar_battle_log_type_trace('bad','bug',[],false,0),[],'unknown type');
foreach([0,1,2,3,4,5,6,7,8,9,10] as $str)foreach(range(0,7) as $p){
 $trace=pokelar_battle_log_simple_base('Forza + '.$p,['stats'=>['str'=>$str]],$p,$str+$p);
 eq($trace,[['label'=>'Forza','value'=>$str],['label'=>'Potenza effettiva','value'=>$p]],'simple formula');
 eq(pokelar_battle_log_base_snapshot($trace,$str+$p,$str+$p,false,false),['baseBreakdown'=>$trace],'base');
 eq(isset(pokelar_battle_log_base_snapshot($trace,$str+$p,$str+$p+1,false,true)['baseBreakdown']),false,'manual different');
 eq(isset(pokelar_battle_log_base_snapshot($trace,$str+$p,$str+$p,true,false)['baseBreakdown']),false,'special');
}
eq(pokelar_battle_log_simple_base('Forza + 1',['stats'=>['str'=>3]],1,5),[],'adjustment mismatch');
eq(pokelar_battle_log_simple_base('(Forza o Speciale) + 1',['stats'=>['str'=>3]],1,4),[],'complex');
eq(pokelar_battle_log_simple_base('Speciale + Potenza',['stats'=>['spe'=>3]],2,5)[1]['value'],2,'power token');
eq(pokelar_battle_log_scaled_detail('targetWeight50kg',1),['label'=>'Peso del bersaglio','value'=>1],'real weight contribution');
eq(pokelar_battle_log_scaled_detail('targetWeight50kg',0),null,'zero omitted');
eq(pokelar_battle_log_scaled_detail('userMissingHp',3),null,'not weight');
eq(isset(pokelar_battle_log_base_snapshot([],null,null,false,true)['baseBreakdown']),false,'null legacy base');
eq(pokelar_battle_log_scaled_detail('userMissingHp',3.5),null,'other numeric source');
$t=pokelar_battle_log_type_trace('fighting','steel',[],false,1);
eq(str_contains(pokelar_battle_log_type_snapshot($t,1,false,null,true)['note'],'doppio tipo offensivo'),true,'double offensive');
echo "PHP: $n assertions PASS\n";
