<?php
declare(strict_types=1);
require __DIR__.'/module_core.php';
$count = 0;
function check(bool $ok, string $label): void {
    global $count;
    if (!$ok) throw new RuntimeException('FAIL '.$label);
    ++$count;
    echo "PASS $label\n";
}
function rejects(callable $fn, string $label): void {
    try { $fn(); } catch (DomainException) { check(true, $label); return; }
    check(false, $label);
}
$trial = ['method'=>'roll','pool'=>5,'difficulty'=>3,'formula'=>'Acume + Scienza','automatic'=>0];
$prepare = fn($input, $t = null) => pokelar_module_prepare_roll($t ?? $trial, $input);
// Deliberate deterministic test double: no claim of testing the real evaluator.
$calls = 0;
$fake = function(array $p) use (&$calls): array {
    ++$calls;
    $faces = $p['mode'] === 'digital' ? [1,2,4,5,6] : ($p['faces'] ?? []);
    $successes = $p['successes'] ?? count(array_filter($faces, fn($f)=>$f >= 4));
    return ['faces'=>$faces,'successes'=>$successes,'passed'=>$successes+$p['automatic'] >= $p['difficulty']];
};
$resolve = fn($input,$t=null) => pokelar_module_resolve_roll($t ?? $trial,$input,$fake);
$d = $resolve(['mode'=>'digital']);
check($d['successes']===3 && $d['passed'] && $d['source']==='server_rng','digital delegates to shared resolver');
$p = $resolve(['mode'=>'physical','faces'=>[1,2,4,5,6]]);
check($p['successes']===3 && $p['passed'] && $p['source']==='declared','physical faces');
$s = $resolve(['mode'=>'successes','successes'=>3]);
check($s['successes']===3 && $s['passed'] && $s['faces']===[],'manual no invented faces');
check(!$resolve(['mode'=>'successes','successes'=>0])['passed'],'explicit zero valid');
check(!$resolve(['mode'=>'successes','successes'=>2])['passed'],'difficulty separate');
check($resolve(['mode'=>'successes','successes'=>2],array_replace($trial,['automatic'=>1]))['passed'],'authorized automatic success');
$unknown = array_replace($trial,['pool'=>null]);
check($resolve(['mode'=>'successes','successes'=>7],$unknown)['pool']===null,'unknown pool remains unknown');
check($calls===7,'one shared evaluation per valid call');
rejects(fn()=>$prepare(['mode'=>'successes']),'missing successes');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>null]),'null successes');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>'3']),'string successes');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>-1]),'negative successes');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>6]),'successes above pool');
rejects(fn()=>$prepare(['mode'=>'physical','faces'=>[1,2,4,5]]),'wrong face count');
rejects(fn()=>$prepare(['mode'=>'physical','faces'=>[1,2,4,5,7]]),'invalid face');
rejects(fn()=>$prepare(['mode'=>'physical','faces'=>[1,2,4,5,'6']]),'string face');
rejects(fn()=>$prepare(['mode'=>'physical','faces'=>[1=>1,2=>2,3=>3,4=>4,5=>5]]),'not list');
rejects(fn()=>$prepare(['mode'=>'digital','pool'=>20]),'client pool injection');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>3,'difficulty'=>1]),'client difficulty injection');
rejects(fn()=>$prepare(['mode'=>'successes','successes'=>3,'faces'=>[6]]),'mixed mode');
rejects(fn()=>$prepare(['mode'=>'bogus']),'invalid mode');
rejects(fn()=>$prepare(['mode'=>'digital'],$unknown),'digital unknown pool');
rejects(fn()=>$prepare(['mode'=>'physical','faces'=>[]],$unknown),'physical unknown pool');
rejects(fn()=>$prepare(['mode'=>'digital'],array_replace($trial,['method'=>'minigame'])),'no extra minigame roll');
rejects(fn()=>$prepare(['mode'=>'digital'],array_replace($trial,['method'=>'simple'])),'simple no roll');
rejects(fn()=>$prepare(['mode'=>'digital'],array_replace($trial,['difficulty'=>0])),'invalid trial difficulty');
rejects(fn()=>$resolve(['mode'=>'successes']),'invalid input not resolved');
check($calls===7,'invalid request never invokes resolver');
check(pokelar_module_response_tier([0,1,2,3,4],7,true)===4,'4+ fallback');
check(pokelar_module_response_tier([0,4,5,8],6,true)===5,'custom higher tier');
check(pokelar_module_response_tier([0,1,4,5],5,false)===0,'failure uses zero');
check(pokelar_module_response_tier([2,4],1,true)===null,'no eligible tier');
check(pokelar_module_response_tier([2,4],2,false)===null,'failure without zero');
check(pokelar_module_response_tier([],4,true)===null,'empty templates');
check(pokelar_module_response_tier([4,1,3],3,true)===3,'unsorted tiers');
rejects(fn()=>pokelar_module_response_tier([0,'4'],4,true),'invalid tier type');
$a = [
 ['entityId'=>1,'actionId'=>11,'module'=>'REPAIR','method'=>'roll','masterNotes'=>'synthetic private'],
 ['entityId'=>2,'actionId'=>21,'module'=>'ACCESS','method'=>'simple'],
 ['entityId'=>2,'actionId'=>22,'module'=>'ROCKET','method'=>'minigame'],
 ['entityId'=>2,'actionId'=>23,'module'=>'RADAR','method'=>'roll'],
];
$u = ['REPAIR','ACCESS','NERO','RADAR'];
$fromPlace = pokelar_module_action_refs($a,$u,null,1);
$fromModule = pokelar_module_action_refs($a,$u,'REPAIR');
check($fromPlace===$fromModule && count($fromPlace)===1,'same reference from both entries');
check(!array_key_exists('masterNotes',$fromModule[0]),'output allowlist');
check(pokelar_module_action_refs($a,['ACCESS'],'REPAIR')===[],'missing hardware');
check(count(pokelar_module_action_refs($a,['ACCESS'],null,2))===1,'ACCESS independent of slots');
check(pokelar_module_action_refs($a,$u,'ROCKET')[0]['module']==='NERO','alias canonical');
check(pokelar_module_action_refs($a,['ACCESS'],'NERO')===[],'NERO not granted implicitly');
check(pokelar_module_action_refs($a,$u,'TRACE')===[],'no automatic TRACE');
check(pokelar_module_action_refs($a,$u,'RADAR')===[],'RADAR excluded');
check(pokelar_module_action_refs($a,$u,null,999)===[],'no other entity');
check(pokelar_module_action_refs([],$u)===[],'no authorized targets');
rejects(fn()=>pokelar_module_action_refs([$a[0],$a[0]],$u),'duplicate action');
echo "OK $count checks\n";
