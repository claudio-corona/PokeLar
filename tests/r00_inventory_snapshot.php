<?php
declare(strict_types=1);
// Pure checks of the actual snapshot helper; no PDO/SQL or HTTP tests.
require __DIR__.'/../public/api/db_ops.php';
$count=0;
function check(bool $ok,string $label): void {global $count;if(!$ok)throw new RuntimeException($label);++$count;echo "PASS $label\n";}
function reject(callable $fn,string $label): void {try{$fn();}catch(DomainException $e){check($e->getCode()===409,$label);return;}throw new RuntimeException("Expected 409: $label");}
$old=[['dbId'=>7,'name'=>'Fixture A','quantity'=>3,'section'=>'BORSA','slotIndex'=>1,'maxUses'=>null,'usedCount'=>0,'units'=>[],'equippedTo'=>[]],['dbId'=>8,'name'=>'Fixture B','quantity'=>1,'section'=>'HEALING','slotIndex'=>1,'maxUses'=>3,'usedCount'=>1,'units'=>[['unitIndex'=>1,'usedCount'=>1]],'equippedTo'=>[]]];
$token=pokelar_inventory_snapshot_token(1,$old);
check(strlen($token)===64&&ctype_xdigit($token),'SHA256 token');
check($token===pokelar_inventory_snapshot_token(1,$old),'deterministic exact projection');
pokelar_require_inventory_snapshot(1,$old,$token);check(true,'current base accepted');
foreach(['quantity'=>4,'section'=>'TASCA','slotIndex'=>2,'name'=>'Fixture changed','dbId'=>99,'equippedTo'=>[['pokemonId'=>4,'name'=>'Fixture Pokemon']]] as $key=>$value){$changed=$old;$changed[0][$key]=$value;reject(fn()=>pokelar_require_inventory_snapshot(1,$changed,$token),"reject changed $key");}
$changed=$old;$changed[1]['units'][0]['usedCount']=2;reject(fn()=>pokelar_require_inventory_snapshot(1,$changed,$token),'reject dose change');
$changed=$old;$changed[1]['usedCount']=2;reject(fn()=>pokelar_require_inventory_snapshot(1,$changed,$token),'reject uses change');
$changed=$old;$changed[]=['dbId'=>9,'name'=>'Master assignment','quantity'=>1];reject(fn()=>pokelar_require_inventory_snapshot(1,$changed,$token),'reject new assignment');
reject(fn()=>pokelar_require_inventory_snapshot(1,[$old[0]],$token),'reject deleted row');
reject(fn()=>pokelar_require_inventory_snapshot(2,$old,$token),'token tied to trainer');
foreach([null,'',str_repeat('a',64),['token'=>$token],42] as $i=>$bad)reject(fn()=>pokelar_require_inventory_snapshot(1,$old,$bad),"reject invalid/missing token $i");
$new=pokelar_inventory_snapshot_token(1,$changed);pokelar_require_inventory_snapshot(1,$changed,$new);check(true,'refreshed base accepted');
check(pokelar_inventory_snapshot_token(1,[])!==pokelar_inventory_snapshot_token(2,[]),'empty inventory isolated by trainer');
echo "OK $count checks (real PHP snapshot helper, no SQL/HTTP)\n";
