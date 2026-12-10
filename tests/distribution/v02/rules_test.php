<?php
declare(strict_types=1);
require __DIR__.'/../../../public/api/distribution_engine/v02/php/Rules.php';
use Pokelar\Prototype\DistributionV02\Rules as R;
use Pokelar\Prototype\DistributionV02\Denied;
$n=0;
function eq($a,$b,string $label):void {global $n; if($a!==$b)throw new RuntimeException($label.': '.var_export([$a,$b],true));++$n;}
function fails(callable $f,string $reason):void {try{$f();}catch(Denied $e){eq($e->getMessage(),$reason,$reason);return;}throw new RuntimeException('Expected '.$reason);}
$t=['id'=>1,'active'=>true,'type'=>'PG','locationId'=>10,'inBattle'=>false,'money'=>100];
$s=['id'=>2,'kind'=>'distribution','available'=>true,'authorized'=>true,'locationId'=>10,'policyRevision'=>1,'operations'=>['withdraw'=>'free','deposit'=>'free','purchase'=>'request','sell'=>'free'],'acceptUnlisted'=>true];
$r=['id'=>3,'stationId'=>2,'itemId'=>4,'available'=>true,'stock'=>200,'remainingLimit'=>0,'buyPrice'=>5,'sellPrice'=>2,'deliveries'=>['bag','consume'],'consumeSupported'=>true,'masterNotes'=>'private','name'=>'Demo'];
$o=['id'=>5,'trainerId'=>1,'itemId'=>4,'transferableQty'=>5,'selectedQty'=>3,'transferAllowed'=>true,'selectedIntact'=>true,'catalogVerified'=>true];
$m=['role'=>'master','active'=>true,'userId'=>6];
$pg=['role'=>'trainer','active'=>true,'userId'=>7];
$w=['requestKey'=>'synthetic_key_00001','stationId'=>2,'operation'=>'withdraw','rowId'=>3,'quantity'=>150,'expectedUnitPrice'=>0,'delivery'=>'bag'];
$d=['requestKey'=>'synthetic_key_00002','stationId'=>2,'operation'=>'deposit','inventoryId'=>5,'quantity'=>3,'expectedUnitPrice'=>0];
$p=array_replace($w,['operation'=>'purchase','quantity'=>3,'expectedUnitPrice'=>5]);
$v=array_replace($d,['operation'=>'sell','expectedUnitPrice'=>2]);
$a=R::plan($w,$t,$s,$r);eq($a['stockAfter'],50,'H4 finite');eq($a['quantity'],150,'H6 no player limit');eq($a['inventoryDelta'],150,'bag');eq($a['moneyDelta'],0,'free');eq($a['status'],'ready','free policy');
eq(R::plan($w,$t,$s,array_replace($r,['stock'=>null]))['stockAfter'],null,'H4 unlimited');
fails(fn()=>R::plan($w,$t,$s,array_replace($r,['stock'=>149])),'insufficient_stock');
fails(fn()=>R::plan($w,$t,$s,array_diff_key($r,['stock'=>true])),'invalid_stock');
fails(fn()=>R::plan($w,array_replace($t,['locationId'=>11]),$s,$r),'unavailable');
fails(fn()=>R::plan($w,array_replace($t,['inBattle'=>true]),$s,$r),'unavailable');
fails(fn()=>R::plan($w,$t,array_replace($s,['authorized'=>false]),$r),'unavailable');
fails(fn()=>R::plan($w,$t,array_replace($s,['kind'=>'loot']),$r),'unavailable');
fails(fn()=>R::plan($w,$t,$s,array_replace($r,['stationId'=>99])),'unavailable');
foreach([0,-1,1.2,'2',R::MAX_QTY+1] as $qty)fails(fn()=>R::input(array_replace($w,['quantity'=>$qty])),'invalid_input');
fails(fn()=>R::input($w+['role'=>'master']),'invalid_input');
fails(fn()=>R::input($w+['approvedQuantity'=>1]),'invalid_input');
$cat=R::catalog($t,$s,[$r,array_replace($r,['id'=>7,'available'=>false]),array_replace($r,['id'=>8,'stationId'=>99])]);
eq(count($cat['items']),1,'only authorized rows');eq($cat['items'][0]['stock'],200,'H7 exact');eq(isset($cat['items'][0]['masterNotes']),false,'private');eq(array_key_exists('remainingLimit',$cat['items'][0]),false,'H6 no limit projection');
fails(fn()=>R::catalog(array_replace($t,['locationId'=>9]),$s,[$r]),'unavailable');
$b=R::plan($p,$t,$s,$r);eq($b['status'],'pending','H9 per op');eq($b['moneyDelta'],-15,'H12 buy');eq($b['stockAfter'],197,'planned only');
$c=R::approve($m,$b,$t,$s,$r);eq($c['status'],'ready','Master grants entire request');eq($c['quantity'],3,'H15 full');eq($c['hash'],$b['hash'],'same payload');
fails(fn()=>R::approve($pg,$b,$t,$s,$r),'forbidden');
fails(fn()=>R::approve($m,$b,$t,array_replace($s,['policyRevision'=>2]),$r),'policy_changed');
fails(fn()=>R::approve($m,$b,$t,$s,array_replace($r,['stock'=>2])),'insufficient_stock');
fails(fn()=>R::approve($m,$b,$t,$s,array_replace($r,['buyPrice'=>6])),'price_changed');
fails(fn()=>R::approve($m,array_replace($b,['input'=>array_replace($p,['quantity'=>1])]),$t,$s,$r),'invalid_receipt');
fails(fn()=>R::plan($p,array_replace($t,['money'=>14]),$s,$r),'insufficient_funds');
foreach(R::OPS as $op){$req=match($op){'withdraw'=>$w,'purchase'=>$p,'deposit'=>$d,'sell'=>$v};$ss=array_replace($s,['operations'=>array_replace($s['operations'],[$op=>'disabled'])]);fails(fn()=>R::plan($req,$t,$ss,$r,$o),'operation_disabled');}
$dep=R::plan($d,$t,$s,$r,$o);eq($dep['inventoryDelta'],-3,'H8 deposit');eq($dep['stockAfter'],203,'deposit stock');eq($dep['moneyDelta'],0,'deposit no payout');
$new=R::plan($d,$t,$s,null,$o);eq($new['createStockRow'],true,'H10 allowed new');eq($new['stockAfter'],3,'new finite stock');
fails(fn()=>R::plan($d,$t,array_replace($s,['acceptUnlisted'=>false]),null,$o),'unlisted_item');
fails(fn()=>R::plan($d,$t,$s,null,array_replace($o,['catalogVerified'=>false])),'unlisted_item');
fails(fn()=>R::plan($d,$t,$s,$r,array_replace($o,['selectedIntact'=>false])),'used_units');
fails(fn()=>R::plan($d,$t,$s,$r,array_replace($o,['transferableQty'=>2])),'insufficient_inventory');
fails(fn()=>R::plan($d,$t,$s,$r,array_replace($o,['trainerId'=>8])),'unavailable');
fails(fn()=>R::plan($d,$t,$s,array_replace($r,['stock'=>R::MAX_QTY]),$o),'stock_overflow');
$sale=R::plan($v,$t,$s,$r,$o);eq($sale['moneyDelta'],6,'H12 sell separate');eq($sale['inventoryDelta'],-3,'H8 sale');eq($sale['stockAfter'],203,'sale stock');fails(fn()=>R::plan($v,$t,$s,null,$o),'unlisted_item');
$con=R::plan(array_replace($p,['delivery'=>'consume']),$t,$s,$r);eq($con['inventoryDelta'],0,'H13 no bag duplication');eq($con['consumeQty'],3,'delegate effects');eq($con['moneyDelta'],-15,'consume payment');
fails(fn()=>R::plan(array_replace($p,['delivery'=>'consume']),$t,$s,array_replace($r,['consumeSupported'=>false])),'effect_unavailable');
fails(fn()=>R::plan(array_replace($p,['delivery'=>'consume']),$t,$s,array_replace($r,['deliveries'=>['bag']])),'delivery_disabled');
eq(R::restock($m,$r,5),['rowId'=>3,'before'=>200,'after'=>5],'H5 manual');eq(R::restock($m,$r,null)['after'],null,'manual unlimited');fails(fn()=>R::restock($pg,$r,5),'forbidden');fails(fn()=>R::restock($m,$r,-1),'invalid_stock');
$dup=R::duplicateRows($m,[$r,array_replace($r,['id'=>4,'stock'=>null])]);eq($dup[0]['stock'],200,'H14 current');eq($dup[1]['stock'],null,'H14 unlimited');foreach(['id','stationId','masterNotes','remainingLimit'] as $k)eq(array_key_exists($k,$dup[0]),false,'no duplicate '.$k);fails(fn()=>R::duplicateRows($pg,[$r]),'forbidden');
// H16 ledger adapter remains a gate: these plans contain actor, operation, item, quantity and payment, but no clock is invented.
eq($sale['trainerId'],1,'ledger trainer');eq($sale['input']['operation'],'sell','ledger operation');eq($sale['itemId'],4,'ledger item');eq($sale['quantity'],3,'ledger quantity');eq(array_key_exists('gameDay',$sale),false,'day from server adapter only');
echo "$n asserzioni PHP superate\n";
