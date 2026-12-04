<?php
declare(strict_types=1);

$package='completamento';
require __DIR__.'/move_catalog_fixture.php';

$s=fresh();
action($s,'taunt');
expect($s['closeout'][22]['supportUntil']===4,'Taunt: four rounds');
refuses(fn()=>pokelar_battle_closeout_usage($pdo,$s,$s['participants']['a'],[],rules('block'),move('block')),'Taunt blocks support');
pokelar_battle_closeout_usage($pdo,$s,$s['participants']['a'],[],rules('high-jump-kick'),move('high-jump-kick'));
$s['round']=5;
pokelar_battle_closeout_usage($pdo,$s,$s['participants']['a'],[],rules('block'),move('block'));

$s=fresh();
action($s,'torment');
$s['round']=2;
$s['closeout'][22]['attempted']['block']=1;
refuses(fn()=>pokelar_battle_closeout_usage($pdo,$s,$s['participants']['a'],[],rules('block'),move('block')),'Torment blocks previous round');
pokelar_battle_closeout_usage($pdo,$s,$s['participants']['a'],[],rules('high-jump-kick'),move('high-jump-kick'));

$s=fresh();
action($s,'spite');
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['willCurrent']===1,'Spite removes Will');
action($s,'worry-seed');
expect(pokelar_battle_has_ability(card($s,'a'),'insomnia'),'Worry Seed sets Insomnia');
$s['participants']['a']['active']=false;
expect(pokelar_battle_has_ability(card($s,'a'),'insomnia'),'Ability change persists out of field');
$s['participants']['a']['active']=true;
action($s,'gastro-acid');
expect(pokelar_battle_copyable_ability(card($s,'a'))===null,'Gastro Acid suppresses ability');

$s=fresh();
patch('types',22,'Flying/Steel');
action($s,'smack-down');
expect(!empty(card($s,'a')['_battleGrounded']),'Smack Down grounds Flying types');
$immunity=null;
expect(pokelar_battle_attack_effect(['type'=>'ground','category'=>'Fisica'],card($s,'a'),[], $immunity)===1,'Grounding keeps Steel weakness');

$s=fresh();
action($s,'growth','u');
expect(effect_stat($s,'u','str')===1 && effect_stat($s,'u','spe')===1,'Growth in clear weather');
pokelar_battle_set_weather($s,'sole-cocente',4,'u');
action($s,'growth','u');
expect(effect_stat($s,'u','str')===2 && effect_stat($s,'u','spe')===2,'Growth in sun');

$s=fresh();
action($s,'heart-swap');
$s['statEffects']['a']['str']['up']=['amount'=>2,'source'=>'Test'];
action($s,'psych-up');
expect(effect_stat($s,'u','str')===2,'Psych Up copies modifiers');
action($s,'topsy-turvy');
expect(effect_stat($s,'a','str','down')===-2 && effect_stat($s,'a','str')===0,'Topsy Turvy reverses direction');

$s=fresh();
patch('types',22,'Water');
action($s,'reflect-type');
expect(pokelar_battle_has_type(card($s),'water'),'Reflect Type copies battle type');
patch('types',11,'Fire');
unset($s['moveTypeChanges'][11]);
action($s,'burn-up');
expect(card($s)['types']==='' && $s['closeout'][11]['powerZero']['fire'],'Burn Up removes only remaining type');

$s=fresh();
$base=damage($s,'bolt-beak')['details']['poolModifiers']['Effetto del profilo'];
$s['closeout'][11]['actionRound']=1;
expect($base===2 && damage($s,'bolt-beak')['details']['poolModifiers']['Effetto del profilo']===0,'First action bonus');
$s['closeout'][11]['lastMiss']=true;
expect(damage($s,'temper-flare')['details']['poolModifiers']['Effetto del profilo']===2,'Previous accuracy miss');
$s['closeout'][33]['attempted']['fusion-bolt']=1;
expect(damage($s,'fusion-flare')['details']['poolModifiers']['Effetto del profilo']===4,'Fusion partner in the same round');

$s=fresh();
action($s,'charge','u');
expect(damage($s,'bolt-beak')['details']['poolModifiers']['Effetto del profilo']===2,'Charge is added if the user already acted');
action($s,'bolt-beak');
expect(empty($s['closeout'][11]['electricCharge']),'Electric attack consumes charge');

$s=fresh();
$event=action($s,'explosion');
expect(pokelar_battle_vitals($pdo,$s['participants']['u'])['hpCurrent']===0 && $event['applied']['delta']===-2,'Explosion damages target and sacrifices user');

$s=fresh();
action($s,'perish-song');
for ($round=1;$round<=3;$round++) {
    $s['round']=$round;
    pokelar_battle_closeout_round($pdo,$s);
}
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['hpCurrent']===0,'Perish Song expires after three rounds');

$s=fresh();
patch('hp_current',22,4);
action($s,'present','a',0,static fn(int $pool): array=>array_fill(0,$pool,6));
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['hpCurrent']===6,'Present healing half');
action($s,'present','a',0,static fn(int $pool): array=>array_fill(0,$pool,1));
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['hpCurrent']===4,'Present damage half');

echo "PASS runtime profiles and focused integration cases\n";

$s=fresh();
action($s,'future-sight');
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['hpCurrent']===12,'Future Sight defers damage');
$s['participants']['a']['active']=false;
$s['round']=2;
$result=pokelar_battle_closeout_start_round($pdo,$s);
expect($result[0]['key']==='b' && $result[0]['applied']['delta']===-2,'Future Sight reaches an active ally after a switch');
expect(!pokelar_battle_closeout_start_round($pdo,$s),'Future Sight resolves once');

$s=fresh();
action($s,'mind-reader');
$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>0],1,$s,$s['participants']['u'],
    card($s),rules('bolt-beak'),move('bolt-beak')+['closeoutTargetId'=>22]);
expect($roll['passed'] && $roll['automatic']===2 && !isset($s['closeout'][11]['mindReader'][22]),'Mind Reader grants and consumes the targeted bonus');

$s=fresh();
patch('status_condition',22,'Sonno');
action($s,'nightmare');
$s['activeKey']='a';
pokelar_battle_recover_status($pdo,1,$s,$s['participants']['a'],['condition'=>'sleep','roll'=>['mode'=>'successes','successes'=>0]]);
expect(pokelar_battle_vitals($pdo,$s['participants']['a'])['hpCurrent']===11,'Nightmare after a failed recovery');
$s['turnSequence']=1;
pokelar_battle_recover_status($pdo,1,$s,$s['participants']['a'],['condition'=>'sleep','roll'=>['mode'=>'successes','successes'=>5]]);
expect(empty($s['closeout'][22]['nightmare']),'Nightmare ends on waking');

$s=fresh();
$base=damage($s,'echoed-voice')['details']['poolModifiers']['Effetto del profilo'];
action($s,'echoed-voice');
expect($base===1 && damage($s,'echoed-voice')['details']['poolModifiers']['Effetto del profilo']===2,'Echoed Voice increases the pool');
action($s,'bolt-beak');
expect(damage($s,'echoed-voice')['details']['poolModifiers']['Effetto del profilo']===1,'Another move breaks the chain');

$s=fresh();
$known=move('assist');
$s['pending']['master']=['id'=>'master','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>'Assist','move'=>$known,
    'targets'=>['a'],'roll'=>['mode'=>'successes','automatic'=>0,'successes'=>4,'difficulty'=>1,'passed'=>true]];
refuses(fn()=>pokelar_battle_resolve($pdo,$s,['pendingId'=>'master'],'active',1),'Guided move requires a Master note');
$resolved=pokelar_battle_resolve($pdo,$s,['pendingId'=>'master','note'=>'Mossa scelta dalla riserva.'],'active',1);
expect(isset($resolved['details']['masterMove']) && $resolved['note']==='Mossa scelta dalla riserva.','Master guidance recorded');
echo "PASS delayed damage, targeted bonuses, recovery effects, repeat chains and Master notes\n";

$s=fresh();
learned($s,'bide',['a']);
$prepared=pokelar_battle_resolve($pdo,$s,['pendingId'=>'declared','targetKey'=>'a'],'active',1);
expect(isset($s['closeout'][11]['heldMove']) && $prepared['countsAction'],'Bide reserves one action');
action($s,'bolt-beak','u',2,null,'a');
expect(!isset($s['pending']['declared-rilascio']) && $s['closeout'][11]['heldMove']['hits']===1,'Bide waits for the second attack');
action($s,'bolt-beak','u',1,null,'a');
$release=$s['pending']['declared-rilascio'];
expect($release['move']['closeoutBidePool']===6 && $release['counted'],'Bide releases twice the lost HP without spending an extra action');

$s=fresh();
learned($s,'shell-trap',['a']);
pokelar_battle_resolve($pdo,$s,['pendingId'=>'declared','targetKey'=>'a'],'active',1);
action($s,'bolt-beak','u',1,null,'a');
expect(isset($s['pending']['declared-rilascio']) && $s['pending']['declared-rilascio']['move']['closeoutRelease'],'Shell Trap reacts to close physical damage');

$s=fresh();
$roundMove=move('round');
expect(pokelar_battle_closeout_dice($s,$s['participants']['u'],rules('round'),$roundMove)===0,'Round alone');
$s['pending']['duet']=['key'=>'ally','move'=>$roundMove+['closeoutRound'=>true]];
expect(pokelar_battle_closeout_partner($s,$s['participants']['u'])==='duet','Round accepts a pending ally');
expect(pokelar_battle_closeout_dice($s,$s['participants']['u'],rules('round'),$roundMove+['closeoutSynchronized'=>true])===3,'Round linked bonus');

$s=fresh();
$s['round']=2;
$past=['key'=>'a','actionKind'=>'move','actionMoveId'=>move('spite')['id'],'decision'=>'confirm','countsAction'=>true];
$pdo->prepare("INSERT INTO battle_events(battle_id,round_number,request_id,actor_user_id,data_json) VALUES(1,1,'closeout-test-encore',1,?)")->execute([json_encode($past)]);
action($s,'encore');
expect(pokelar_battle_closeout_enforce_encore($s,$s['participants']['a'],'move',move('spite')['id'],null,false),'Encore accepts replayed action');
refuses(fn()=>pokelar_battle_closeout_enforce_encore($s,$s['participants']['a'],'move',move('taunt')['id'],null,false),'Encore rejects another action');

$s=fresh();
patch('status_condition',11,'Sonno');
learned($s,'sleep-talk',['u']);
$choice=$s['pending']['declared']['sleepTalkChoice'];
expect($choice['move']!==$records['sleep-talk']['name'] && in_array($choice['target'],['a','b'],true),
    'Sleep Talk draws a different learned move and an enemy');
echo "PASS prepared attacks, synchronization, previous actions and guided random selection\n";

// Four scoped corrections: use real catalogue rows without rewriting their profiles.
foreach (['sonic-boom','dragon-rage','flare-blitz','heat-wave','electro-shot','temper-flare'] as $slug) {
    $records[$slug]=['id'=>(int)$pdo->query("SELECT id FROM moves WHERE slug='$slug'")->fetchColumn()];
}
function audited_attack(array &$s,string $slug,array $details=[],string $target='a'): array {
    global $pdo;
    $m=move($slug);
    $hit=pokelar_battle_damage($pdo,$s['participants'][$target],$m,['mode'=>'successes','successes'=>6],[],
        $s,$s['participants']['u'],['successes'=>1,'automatic'=>0,'difficulty'=>1]);
    $hit['details']=array_replace($hit['details'],$details);
    $s['pending']['bug-test']=['id'=>'bug-test','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$slug,'move'=>$m,
        'targets'=>[$target],'originalTargets'=>[$target],'roll'=>['passed'=>true,'mode'=>'successes','successes'=>1,'automatic'=>0,'difficulty'=>1],
        'damageByTarget'=>[$target=>$hit]];
    return pokelar_battle_resolve($pdo,$s,['pendingId'=>'bug-test','decision'=>'confirm','targetKey'=>$target],'active',1,
        static fn(int $pool): array=>array_fill(0,$pool,1));
}
foreach (['Wonder Guard','Shadow Shield','Telepathy','Disguise','Sturdy'] as $ability) {
    $s=fresh();$s['abilitySelections'][22]['ability']=['nameEn'=>$ability];
    patch('types',22,'Ghost');patch('hp_current',22,1);
    $s['combatEffects']['a']['charge']=['rule'=>['outOfRange'=>['allowedMoves'=>[],'vulnerable'=>true]]];
    $s['effects']['cover']=['kind'=>'Copertura','name'=>'Copertura','team'=>'B','protectionStage'=>'damage'];
    $s['effects']['barrier']=['kind'=>'Barriera','name'=>'Barriera','team'=>'B','protectionStage'=>'damage'];
    $s['effects']['shield']=['kind'=>'Sostituto','name'=>'Sostituto','team'=>'B','protectedKey'=>'a','hp'=>5,'protectionStage'=>'damage'];
    expect(pokelar_battle_field_protection($s,$s['participants']['a'],card($s),move('sonic-boom'),rules('sonic-boom'),'damage')===null,'Sonic Boom bypasses cover and barriers');
    $event=audited_attack($s,'sonic-boom');
    expect($event['applied']['delta']===-1 && $event['details']['damage']===1,'Sonic Boom fixed untyped damage through '.$ability);
    expect($s['effects']['shield']['hp']===5,'Sonic Boom bypasses substitute');
}
$s=fresh();$s['abilitySelections'][33]['ability']=['nameEn'=>'Telepathy'];
expect(audited_attack($s,'sonic-boom',[],'ally')['applied']['delta']===-1,'Sonic Boom bypasses allied Telepathy');
$s=fresh();patch('types',22,'Fairy');expect(damage($s,'dragon-rage')['damage']===0,'Other fixed moves retain type immunity');
echo "PASS BUG-02 Sonic Boom abilities, cover, barriers, substitute, charge reach, ally and fixed-damage isolation\n";

foreach ([['normal',12,0,null],['grass',1,0,null],['water',12,0,null],['normal',12,3,null],['normal',12,9,null],['normal',1,0,'Sturdy'],
    ['normal',12,0,'Rock Head'],['normal',12,0,'Magic Guard'],['normal',12,0,'Wonder Guard']] as [$type,$hp,$shield,$ability]) {
    $s=fresh();patch('types',22,$type);patch('hp_current',22,$hp);
    if ($ability==='Sturdy') $s['abilitySelections'][22]['ability']=['nameEn'=>$ability];
    elseif ($ability) $s['abilitySelections'][11]['ability']=['nameEn'=>$ability];
    if ($shield) $s['combatEffects']['a']['shield']=['round'=>1,'name'=>'Protezione'];
    $event=audited_attack($s,'flare-blitz',['shieldReduction'=>$shield]);
    if ($shield===9) expect($event['applied']['delta']===0,'Full shield reduction removes HP loss but not recoil dice');
    if ($ability==='Sturdy') expect($event['applied']['delta']===0,'Sturdy at one HP removes HP loss but not recoil dice');
    if ($type==='grass') expect($event['details']['damage']===7 && $event['applied']['delta']===-1,'Type-adjusted damage and actual loss stay distinct');
    if ($ability && $ability!=='Sturdy') expect(empty($event['details']['recoil']),'Recoil immunity '.$ability);
    else expect($event['details']['recoil']['pool']===$event['details']['damageRoll']['successes'] &&
        $event['details']['recoil']['pool']===6,'Recoil uses roll successes independently of type, shield, overkill and Sturdy');
}
echo "PASS BUG-04 recoil successes, overkill, type effectiveness, shield, Sturdy and recoil immunities\n";
