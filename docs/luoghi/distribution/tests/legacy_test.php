<?php
declare(strict_types=1);
use Pokelar\Prototype\Distribution\{LegacyPlan,Denied};
require __DIR__.'/../php/Distribution.php';require __DIR__.'/../php/LegacyPlan.php';
$n=0;function eq(mixed $a,mixed $b):void{global $n;++$n;if($a!==$b)throw new RuntimeException('mismatch '.var_export([$a,$b],true));}
function fail(callable $fn,string $message):void{try{$fn();}catch(Denied $e){eq($e->getMessage(),$message);return;}throw new RuntimeException('Expected '.$message);}
$src=['warehouse'=>[['id'=>1,'item_id'=>9,'stock_qty'=>0,'price'=>'free','max_limit_per_trainer'=>3,'notes'=>'demo']], 'mensa'=>[['id'=>1,'item_id'=>null,'stock_qty'=>null,'price'=>'10 P','daily_limit'=>2]]];
$b=['warehouse'=>['stationId'=>10,'locationId'=>20,'verified'=>true],'mensa'=>['stationId'=>11,'locationId'=>21,'verified'=>true]];
$orig=$src;$p=LegacyPlan::plan($src,$b);eq(count($p),2);eq($p[0]['action'],'associate');eq($p[1]['action'],'associate');eq($p[0]['legacyId'],$p[1]['legacyId']);eq($p[0]['stationId'],10);eq($p[1]['stationId'],11);eq($src,$orig);eq(array_column(LegacyPlan::plan($src,$b,$p),'action'),['skip','skip']);eq(LegacyPlan::plan(['warehouse'=>[],'mensa'=>[]],$b),[]);
$changed=$src;$changed['warehouse'][0]['stock_qty']=1;fail(fn()=>LegacyPlan::plan($changed,$b,$p),'source_changed');$changed=$src;unset($changed['mensa'][0]['stock_qty']);fail(fn()=>LegacyPlan::plan($changed,$b),'incomplete_legacy_row');$changed=$src;$changed['warehouse'][]=$changed['warehouse'][0];fail(fn()=>LegacyPlan::plan($changed,$b),'duplicate_origin');$changed=$src;$changed['mensa']=[];fail(fn()=>LegacyPlan::plan($changed,$b,$p),'missing_source');$b2=$b;$b2['warehouse']['verified']=false;fail(fn()=>LegacyPlan::plan($src,$b2),'binding_required');$b2=$b;$b2['mensa']['stationId']=10;fail(fn()=>LegacyPlan::plan($src,$b2),'binding_required');$b2=$b;$b2['warehouse']['stationId']=99;fail(fn()=>LegacyPlan::plan($src,$b2,$p),'binding_conflict');fail(fn()=>LegacyPlan::plan($src,$b,[$p[0],$p[0]]),'duplicate_origin');eq($src,$orig);
echo "Legacy plan: $n assertions passed\n";
