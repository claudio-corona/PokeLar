<?php
declare(strict_types=1);

set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);

function expect(bool $ok,string $label): void
{
    if (!$ok) throw new RuntimeException($label);
}
function refuses(callable $attempt,string $label): void
{
    try {$attempt();} catch (DomainException) {return;}
    throw new RuntimeException($label);
}
function member(string $key,int $id,string $team,int $owner): array
{
    return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$owner,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,
        'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];
}
function fresh(): array
{
    global $pdo;
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=12,will_current=5,types='Normal',status_condition='Sano',happiness=4,loyalty=3");
    $pdo->exec('DELETE FROM battle_shadow_wounds; DELETE FROM battle_stabilizations; DELETE FROM battle_events');
    $pdo->exec("UPDATE campaign_config SET campaign_hour=100 WHERE id='master'");
    $state=['round'=>1,'participants'=>['u'=>member('u',11,'A',1),'ally'=>member('ally',33,'A',1),
        'a'=>member('a',22,'B',2),'b'=>member('b',44,'B',2),'c'=>member('c',55,'A',1)],
        'pending'=>[],'effects'=>[],'activeKey'=>'u','turnSequence'=>0,'healing'=>[]];
    foreach ([11,22,33,44,55] as $id) $state['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
    return $state;
}
function hp(int $id,int $value): void
{
    global $pdo;
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?')->execute([$value,$id]);
}
function card(array $state,int $id=11): array
{
    global $pdo;
    return pokelar_battle_card($pdo,$state,$id);
}
function rules(string $slug): array
{
    global $pdo,$records;
    return pokelar_battle_move_rules($pdo,['moveId'=>$records[$slug]['id']]);
}
function result(int $successes=4): array
{
    return ['mode'=>'successes','automatic'=>0,'successes'=>$successes,'difficulty'=>1,'passed'=>$successes>0];
}
function move(string $slug): array
{
    global $pdo,$records;
    $id=$records[$slug]['id'];
    $row=$pdo->query("SELECT * FROM moves WHERE id=$id")->fetch();
    return ['id'=>1000+$id,'moveId'=>$id,'name'=>$row['name_it'],'type'=>$row['move_type'],'category'=>$row['category'],
        'accuracyFormula'=>$row['accuracy_formula'],'damageFormula'=>$row['damage_formula'],'isLearned'=>true];
}
function enqueue(array &$state,string $slug,string $target='a',int $damage=3,array $extra=[],string $key='u',string $id='pending'): void
{
    $catalog=move($slug);
    $state['pending'][$id]=$extra+['id'=>$id,'key'=>$key,'trainerId'=>$state['participants'][$key]['trainerId'],'kind'=>'move','label'=>$slug,
        'move'=>$catalog,'targets'=>[$target],'originalTargets'=>[$target],'roll'=>result(),
        'damageByTarget'=>pokelar_battle_is_support($catalog) ? [] : [$target=>['damage'=>$damage,'details'=>['effect'=>0]]]];
}
function resolve(array &$state,array $input=[],string $status='active'): array
{
    global $pdo;
    $snapshot=$state;
    $pdo->beginTransaction();
    try {
        $event=pokelar_battle_resolve($pdo,$state,$input+['pendingId'=>'pending','decision'=>'confirm'],$status,1,
            static fn(int $pool): array=>array_fill(0,$pool,6));
        $pdo->commit();
        return $event;
    } catch (Throwable $e) {
        $pdo->rollBack();
        $state=$snapshot;
        throw $e;
    }
}
function useMove(array &$state,string $slug,string $target='a',array $input=[],int $damage=3,array $extra=[]): array
{
    enqueue($state,$slug,$target,$damage,$extra+['id'=>bin2hex(random_bytes(6))]);
    return resolve($state,['targetKey'=>$target]+$input);
}
function submit(array &$state,string $key,string $kind,array $targets=[],array $input=[]): array
{
    global $pdo;
    return pokelar_battle_submit($pdo,1,$state,$state['participants'][$key],['trainer_id'=>1],true,
        $input+['kind'=>$kind,'targets'=>$targets,'roll'=>result()],'pending');
}
function activate(): array {return ['activateHealing'=>true];}

expect((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
$package=__DIR__.'/../packages/mosse-v2-v3/v6/';
$records=array_column(json_decode(file_get_contents($package.'01_manifest_mosse.json'),true)['records'],null,'slug');
foreach (json_decode(file_get_contents($package.'04_profili_runtime.json'),true) as $profile) {
    $loaded=rules($profile['slug']);
    expect($loaded['mechanicsProfile']===$profile['mechanics'],'SQL and PHP contract '.$profile['slug']);
    if (isset($profile['effects'])) expect($loaded['addedProfile']===$profile['effects'],'V1 groups '.$profile['slug']);
}
expect(count(json_decode(file_get_contents($package.'02_casi_accettazione.json'),true))===110,'Approval vectors present');
$pdo->exec("INSERT INTO campaign_config (id,campaign_hour) VALUES ('master',100) ON DUPLICATE KEY UPDATE campaign_hour=100");
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type,hp_current,will_current) VALUES(1,'T','Test','PG',10,5),(2,'T2','Test 2','PG',10,5)");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5,"cle":3}';
foreach ([11,22,33,44,55] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,?,?,12,9,5,?)')
    ->execute([$id,in_array($id,[11,33,55],true)?1:2,'Mon '.$id,$stats]);
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'V6','active','{}')");

$s=fresh();
submit($s,'u','ambush',['a']);
$loss=resolve($s,['opposition'=>['a'=>result()]],'draft');
expect($loss['decision']==='fail' && empty($s['ambush']),'V6-001');
$s=fresh();
submit($s,'u','ambush',['a']);
resolve($s,['opposition'=>['a'=>result(2)]],'draft');
expect($s['ambush']===['source'=>'u','target'=>'a'],'V6-002');
refuses(function() use (&$s) {submit($s,'a','grapple',['u']);},'V6-002 blocker');
$s=fresh();$s['participants']['u']['initiative']=8;
refuses(function() use (&$s) {submit($s,'u','ambush',['a']);},'V6-003');
$s=fresh();$s['activeKey']='u';$pdo->exec('UPDATE trainer_pokemon SET loyalty=2 WHERE id=11');
refuses(function() use (&$s) {submit($s,'u','cover-an-ally',['ally']);},'V6-004');
$pdo->exec('UPDATE trainer_pokemon SET loyalty=3 WHERE id=11');
enqueue($s,'buzzy-buzz','ally',3,['damageByTarget'=>[]],'a','attack');
submit($s,'u','cover-an-ally',['ally'],['maneuverAction'=>'attack']);
resolve($s);
expect($s['pending']['attack']['targets']===['u'] && $s['combatEffects']['ally']['maneuverCover']==='u','V6-005 redirect');
$s=fresh();
submit($s,'u','grapple',['a']);
expect(resolve($s,['opposition'=>['a'=>result()+['attribute'=>'str']]])['decision']==='fail','V6-007');
$s=fresh();
submit($s,'u','grapple',['a']);
resolve($s,['opposition'=>['a'=>result(1)+['attribute'=>'dex']]]);
expect(pokelar_battle_cannot_switch($pdo,$s,$s['participants']['a'])==='Lotta in presa','V6-008 target blocked');
expect(pokelar_battle_maneuver_guard($pdo,$s,$s['participants']['u'])==='Lotta in presa','V6-008 source held');
$s['participants']['u']['active']=false;pokelar_battle_timing_cleanup($pdo,$s);
expect(!isset($s['effects']['grapple:u']),'V6-009');
$s=fresh();$helper=$s['participants']['ally'];
$catalog=move('buzzy-buzz');$catalog['accuracyFormula']='Destrezza';$actor=card($s,33);
enqueue($s,'buzzy-buzz','a',0,['move'=>$catalog,'roll'=>null],'u','parent');
submit($s,'ally','help-another',[],['maneuverAction'=>'parent','roll'=>['mode'=>'physical','faces'=>[6,6,5]]]);
expect(resolve($s)['details']['helpDice']===2,'V6-010');
$s['pending']['parent']['maneuverHelp']=['h1'=>4,'h2'=>2,'h3'=>0];
refuses(function() use (&$s) {submit($s,'c','help-another',[],['maneuverAction'=>'parent']);},'V6-011');
$s=fresh();$s['combatEffects']['ally']['lethalHp']=2;hp(33,8);
submit($s,'u','stabilize-an-ally',['ally']);
$stable=resolve($s);
expect($stable['roll']['accuracyPenalty']===2 && card($s,33)['hpCurrent']===8 && pokelar_battle_wounds($pdo,$s,$s['participants']['ally'])['lethal']===2,'V6-013/014');
expect($s['combatEffects']['ally']['stabilized']['campaignHour']===100,'V6-014/015 timestamp');
$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET types='Ghost' WHERE id=22");
submit($s,'u','struggle',['a'],['struggleCategory'=>'Speciale','struggleSkill'=>'Lotta']);
$attack=$s['pending']['pending']['move'];
$immunity=null;
expect(pokelar_battle_attack_effect($attack,card($s,22),card($s),$immunity)===0 &&
    pokelar_battle_damage_base($s,$attack,rules('struggle'),card($s))===4 &&
    pokelar_battle_defense_options($pdo,$attack)===['evade'],'V6-016/017/018');
$s=fresh();
submit($s,'u','flee');
expect(resolve($s,['opposition'=>['a'=>result(),'b'=>'pass']])['decision']==='fail','V6-019');
$s=fresh();
pokelar_battle_v6_block($s,'blocked',$s['participants']['u'],'Blocco',4);
refuses(function() use (&$s) {submit($s,'u','flee');},'V6-020');
$s=fresh();
submit($s,'u','flee');
resolve($s,['opposition'=>['a'=>'pass','b'=>'pass'],'fleeOutcome'=>'withdraw']);
expect(!$s['participants']['u']['active'] && $s['participants']['ally']['active'],'V6-021');

$s=fresh();$s['environment']['v6Night']=true;
expect(pokelar_battle_move_healing($s,rules('moonlight'))===5,'V6-023 night');
pokelar_battle_set_weather($s,'Pioggia',3,null);
expect(pokelar_battle_move_healing($s,rules('moonlight'))===1,'V6-022');
$s=fresh();expect(pokelar_battle_move_healing($s,rules('moonlight'))===3,'V6-023 day');
hp(11,5);useMove($s,'moonlight','u');
expect(card($s)['willCurrent']===5 && card($s)['hpCurrent']===5,'V6-024');
useMove($s,'wish','u',activate());
expect(card($s)['willCurrent']===4 && count($s['v6Wishes'])===1,'V6-025 cost');
$s['participants']['u']['active']=false;hp(33,5);pokelar_battle_v6_inherit_wish($s,'u','ally');$s['round']++;
expect(pokelar_battle_v6_wishes($pdo,$s)[0]['healing']['delta']===3 && !pokelar_battle_v6_wishes($pdo,$s),'V6-025/027');
$s=fresh();useMove($s,'wish','ally',activate());
pokelar_battle_v6_inherit_wish($s,'ally','c');
expect(array_values($s['v6Wishes'])[0]['target']==='ally','V6-026');
$s=fresh();hp(11,4);useMove($s,'strength-sap');
expect($s['statEffects']['a']['str']['down']['amount']===-1 && card($s)['willCurrent']===5,'V6-028');
$s['abilitySelections'][22]['ability']['nameEn']='Liquid Ooze';useMove($s,'strength-sap','a',activate());
expect(card($s)['willCurrent']===4 && card($s)['hpCurrent']===3,'V6-029');
$s=fresh();hp(11,7);hp(22,2);
expect(useMove($s,'pain-split','a',activate()+['v6Amount'=>3])['decision']==='fail','V6-030 wrong side of threshold');
hp(11,5);
$event=useMove($s,'pain-split','a',activate()+['v6Amount'=>3]);
expect(card($s,22)['hpCurrent']===1 && card($s)['hpCurrent']===6 && card($s)['willCurrent']===4,'V6-030/031');
$s=fresh();hp(11,5);$s['combatEffects']['u']['healBlockedUntil']=2;
useMove($s,'pain-split','a',activate()+['v6Amount'=>2]);
expect(card($s)['hpCurrent']===5,'V6-032');
$s=fresh();
refuses(fn()=>pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move('spit-up'),rules('spit-up'),['a'],[],true,false),'V6-035');
useMove($s,'stockpile','u');useMove($s,'stockpile','u');
expect($s['combatEffects']['u']['stockpile'] && $s['statEffects']['u']['defense']['up']['amount']===1,'V6-033/034');
useMove($s,'spit-up');
expect(empty($s['combatEffects']['u']['stockpile']) && $s['statEffects']['u']['defense']['down']['amount']===-1,'V6-036');
$s=fresh();
refuses(fn()=>pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move('swallow'),rules('swallow'),['u'],[],true,false),'V6-037');
hp(11,3);useMove($s,'stockpile','u');useMove($s,'swallow','u',activate());
expect(card($s)['hpCurrent']===8 && !isset($s['combatEffects']['u']['stockpile']) && card($s)['willCurrent']===4,'V6-038');
foreach (['aqua-ring','ingrain'] as $slug) {
    $s=fresh();hp(11,5);
    useMove($s,$slug,'u',activate());useMove($s,$slug,'u',activate());
    pokelar_battle_v6_round($pdo,$s);
    expect(card($s)['willCurrent']===4 && card($s)['hpCurrent']===6,'V6-039/041 '.$slug);
    if ($slug==='ingrain') expect(pokelar_battle_cannot_switch($pdo,$s,$s['participants']['u'])!==null,'V6-042');
    $s['participants']['u']['active']=false;pokelar_battle_v6_round($pdo,$s);
    expect(card($s)['hpCurrent']===6,'V6-040');
    $s['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$s);
    expect(!isset($s['combatEffects']['u']['v6Regeneration']),'V6-040/042 cleanup');
}
$s=fresh();hp(33,5);$pdo->exec("UPDATE trainer_pokemon SET status_condition='Paralisi, Confusione' WHERE id=33");
useMove($s,'jungle-healing','ally',activate());
$status=card($s,33)['statusCondition'];
expect(card($s,33)['hpCurrent']===6 && $status==='Confusione' && card($s)['willCurrent']===4,'V6-043/044');
$s=fresh();hp(33,5);useMove($s,'lunar-blessing','a',activate()+['v6Target'=>'ally']);
expect(card($s,33)['hpCurrent']===10 && !empty($s['combatEffects']['a']['v6LunarPenalty']),'V6-045/046');
$s=fresh();hp(11,5);useMove($s,'purify','a',activate());
expect(card($s)['willCurrent']===5 && card($s)['hpCurrent']===5,'V6-047');
$pdo->exec("UPDATE trainer_pokemon SET status_condition='Paralisi' WHERE id=22");
useMove($s,'purify','a',activate());
expect(card($s)['willCurrent']===4 && card($s)['hpCurrent']===7 && card($s,22)['statusCondition']==='Sano','V6-048');

foreach (['heal-block'=>4,'psychic-noise'=>2] as $slug=>$duration) {
    $s=fresh();hp(22,6);useMove($s,$slug);
    $until=$s['combatEffects']['a']['healBlockedUntil'];
    expect($until===$duration && pokelar_battle_apply_hp($pdo,22,2,$s)['delta']===0,'V6 heal blocked '.$slug);
    $s['round']++;useMove($s,$slug);expect($s['combatEffects']['a']['healBlockedUntil']===$until,'V6 duration '.$slug);
    $s['round']=$until+1;expect(pokelar_battle_apply_hp($pdo,22,1,$s)['delta']===1,'V6 expiration '.$slug);
}
$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET types='Flying' WHERE id=22");
refuses(fn()=>pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move('sky-drop'),rules('sky-drop'),['a'],['carryAllowed'=>true],true,false),'V6-053 flying');
$s=fresh();enqueue($s,'sky-drop','a',0,['chargePreparation'=>true,'chargeActions'=>1]);
resolve($s);
expect(($s['combatEffects']['u']['charge']['slug'] ?? null)==='sky-drop','V6-054 charge');
refuses(function() use (&$s) {submit($s,'a','grapple',['u']);},'V6-054 carried');
expect(pokelar_battle_charge_access($s,$s['participants']['a'],['slug'=>'thunder']),'V6-055 vulnerability');
$s['participants']['u']['active']=false;pokelar_battle_timing_cleanup($pdo,$s);
expect(!pokelar_battle_charge_access($s,$s['participants']['a'],[]),'V6-054 release on interruption');
$s=fresh();enqueue($s,'electro-shot','a',0,['chargePreparation'=>true,'chargeActions'=>1]);resolve($s);
expect($s['statEffects']['u']['spe']['up']['amount']===1,'V6-056');
pokelar_battle_set_weather($s,'Pioggia',3,null);
expect(pokelar_battle_charge_actions(rules('electro-shot'),$s)===0,'V6-057');
$s=fresh();
$s['combatEffects']['a']['ongoingDamage']=['remaining'=>4];
useMove($s,'magma-storm');
$s['effects']['magma-storm:a']['rounds']=3;useMove($s,'magma-storm');
expect($s['effects']['magma-storm:a']['rounds']===3 && isset($s['combatEffects']['a']['ongoingDamage']),'V6-058/059');
$s=fresh();hp(22,7);
useMove($s,'shadow-force','a',[],3,['chargeRelease'=>true]);
expect(pokelar_battle_locked_wounds($pdo,22)===3 && pokelar_battle_wounds($pdo,$s,$s['participants']['a'])['lethal']===3,'V6-060');
$hp=card($s,22)['hpMax'];
expect(pokelar_battle_apply_hp($pdo,22,100,$s)['after']===$hp-3,'V6-060 cure cap');
$pdo->exec("UPDATE campaign_config SET campaign_hour=124 WHERE id='master'");
expect(pokelar_battle_locked_wounds($pdo,22)===0 && card($s,22)['hpCurrent']===$hp-3,'V6-062 expiration');
$s=fresh();useMove($s,'lucky-chant','u');
$roll=pokelar_battle_combat_roll(['mode'=>'physical','faces'=>[1,2,4],'pool'=>3,'luckyRerollFace'=>6],$s,$s['participants']['u'],card($s));
expect($roll['faces']===[6,2,4] && $roll['successes']===2,'V6-064');
$roll=pokelar_battle_combat_roll(result(),$s,$s['participants']['u'],card($s));
expect(!isset($roll['luckyReroll']),'V6-066');
$s=fresh();$secret=move('secret-power')+['v6Environment'=>'water'];
useMove($s,'secret-power','a',[],1,['move'=>$secret]);
expect($s['statEffects']['a']['str']['down']['amount']===-2,'V6-067/068');
$nature=move('nature-s-power')+['v6Environment'=>'city-steel'];
expect(pokelar_battle_effective_move($s,$nature,rules('nature-s-power'))['type']==='steel' &&
    pokelar_battle_effective_move($s,array_replace($nature,['v6Environment'=>'city']),rules('nature-s-power'))['type']==='electric','V6-069/070');
$s=fresh();enqueue($s,'heal-block','u',0,[],'a','parent');
enqueue($s,'magic-coat','u',0,['reactionTo'=>'parent','reactionRule'=>['timing'=>'early','number'=>4]]);
resolve($s);
resolve($s,['pendingId'=>'parent']);
expect(!isset($s['combatEffects']['u']['healBlockedUntil']) && $s['combatEffects']['a']['healBlockedUntil']===4,'V6-071 reflection');
$s=fresh();$s['statEffects']['a']['str']['up']=['amount'=>2,'source'=>'Test'];
useMove($s,'snatch');
expect($s['statEffects']['u']['str']['up']['amount']===2 && !isset($s['statEffects']['a']),'V6-073');
$s['combatEffects']['a']['v6SnatchRound']=1;
refuses(function() use (&$s) {useMove($s,'snatch');},'V6-076');
$s=fresh();hp(11,5);useMove($s,'bouncy-bubble');
expect(card($s)['hpCurrent']===6,'V6-077');
foreach (POKELAR_V6_EVOLUTION as $slug) {
    $s=fresh();
    refuses(fn()=>pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move($slug),rules($slug),['a'],[],false,false),$slug.' missing stage');
    refuses(fn()=>pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move($slug),rules($slug),['a'],['evolutionStage'=>'final'],true,false),$slug.' final');
    expect((bool)pokelar_battle_v6_prepare($pdo,$s,$s['participants']['u'],card($s),move($slug),rules($slug),['a'],['evolutionStage'=>'not-final'],true,false),$slug.' eligible');
}
$s=fresh();hp(11,5);
useMove($s,'sappy-seed','a',activate());$tick=pokelar_battle_v6_round($pdo,$s,static fn(int $n): int=>$n);
expect($tick[0]['healing']['delta']===2 && card($s)['willCurrent']===4 && !pokelar_battle_v6_round($pdo,$s),'V6-081');
foreach (['baddy-bad'=>'Fisica','glitzy-glow'=>'Speciale'] as $slug=>$category) {
    $s=fresh();useMove($s,$slug);
    expect(pokelar_battle_screen_reduction($s,['category'=>$category],$s['participants']['u'])===1,'V6-083/085');
}
$s=fresh();useMove($s,'buzzy-buzz');expect(card($s,22)['statusCondition']==='Paralisi','V6-087');
foreach (['pika-papow','veevee-volley'] as $slug) {
    $s=fresh();
    expect(array_sum(pokelar_battle_mechanic_damage_dice(rules($slug),$s,card($s),card($s,22)))===4,'V6-089/091');
}
$s=fresh();useMove($s,'sizzly-slide');expect(in_array('burn',array_map('pokelar_battle_status_key',pokelar_battle_statuses(card($s,22)['statusCondition'])),true),'V6-093');
$s=fresh();useMove($s,'floaty-fall');expect(in_array('flinch',array_map('pokelar_battle_status_key',pokelar_battle_statuses(card($s,22)['statusCondition'])),true),'V6-095');
$s=fresh();$s['statEffects']['a']=['dex'=>['up'=>['amount'=>2]],'defense'=>['down'=>['amount'=>-1]]];useMove($s,'freezy-frost');
expect(!$s['statEffects']['a'],'V6-097');
$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Paralisi, Confusione' WHERE id=33");
useMove($s,'sparkly-swirl','a',['v6Allies'=>['ally']]);expect(card($s,33)['statusCondition']==='Confusione','V6-099');
$s=fresh();useMove($s,'splishy-splash','a');useMove($s,'splishy-splash','b');
expect(card($s,22)['statusCondition']==='Paralisi' && card($s,44)['statusCondition']==='Paralisi','V6-101');
$s=fresh();hp(33,3);
useMove($s,'healing-wish','u',activate()+['v6Target'=>'ally']);
expect(card($s)['hpCurrent']===0 && card($s,33)['hpCurrent']===card($s,33)['hpMax'],'V6-103');
$s=fresh();hp(11,4);hp(33,0);
$event=useMove($s,'lunar-dance','u',activate()+['v6Target'=>'ally','v6SacrificeRoll'=>['mode'=>'physical','faces'=>[1,2,3,4]]]);
expect($event['details']['v6']['sacrificeRoll']['pool']===4 && card($s)['hpCurrent']===3 && card($s,33)['hpCurrent']>0 &&
    card($s,33)['willCurrent']===5,'V6-105/106');

$s=fresh();
$trainer=['key'=>'t','pokemonId'=>null,'trainerId'=>1,'sourceId'=>1,'active'=>true,'team'=>'A','name'=>'Allenatore','inArena'=>true];
$s['participants']['t']=$trainer;$s['activeKey']='t';
submit($s,'t','struggle',['a'],['struggleCategory'=>'Speciale','struggleSkill'=>'Canalizzare']);
expect($s['pending']['pending']['move']['id']===-722 && pokelar_battle_damage_base(
    $s,$s['pending']['pending']['move'],rules('struggle'),pokelar_battle_maneuver_card($pdo,$s,$trainer))===1,'V6-018 trainer without learned move');
$s=fresh();$s['combatEffects']['ally']['maneuverCover']='u';
pokelar_battle_cover_turn($s,'a');
expect(isset($s['combatEffects']['ally']['maneuverCover']),'V6-005 unrelated turn');
pokelar_battle_cover_turn($s,'u');
expect(!isset($s['combatEffects']['ally']['maneuverCover']),'V6-005 protector turn');
expect(pokelar_battle_is_close_physical(['category'=>'Fisica'],[],[]) &&
    !pokelar_battle_is_close_physical(['category'=>'Fisica'],['properties_text'=>'A distanza'],[]),'V6-006 physical range classification');
$s=fresh();
$catalog=move('buzzy-buzz');$catalog['accuracyFormula']='Destrezza';
enqueue($s,'buzzy-buzz','a',0,['move'=>$catalog,'roll'=>null],'u','parent');
submit($s,'ally','help-another',[],['maneuverAction'=>'parent','roll'=>['mode'=>'physical','faces'=>[6,6,6]]]);
resolve($s,['decision'=>'cancel']);
expect(empty($s['pending']['parent']['maneuverHelp']),'V6-012 cancellation');
submit($s,'ally','help-another',[],['maneuverAction'=>'parent','roll'=>['mode'=>'physical','faces'=>[6,6,6]]]);
resolve($s);
refuses(function() use (&$s) {resolve($s);},'V6-012 replay');
$s=fresh();$s['participants']['b']['active']=$s['participants']['c']['active']=$s['participants']['ally']['active']=false;
submit($s,'u','flee');
expect(resolve($s,['opposition'=>['a'=>'pass']])['details']['fleeEnd']===true,'V6-021 simple encounter');
$s=fresh();useMove($s,'wish','u',activate());$s['participants']['u']['active']=false;$s['round']++;
expect(!pokelar_battle_v6_wishes($pdo,$s) && !$s['v6Wishes'],'V6-027 empty slot');
$s=fresh();useMove($s,'stockpile','u');enqueue($s,'spit-up');
resolve($s,['decision'=>'fail']);
expect(!empty($s['combatEffects']['u']['stockpile']),'V6-036 failed precision preserves stockpile');
$s=fresh();hp(11,6);useMove($s,'aqua-ring','u',activate());
expect(count(pokelar_battle_v6_round($pdo,$s))===1 && !pokelar_battle_v6_round($pdo,$s),'V6-039 repeat tick');
hp(11,0);pokelar_battle_timing_cleanup($pdo,$s);
expect(!isset($s['combatEffects']['u']['v6Regeneration']),'V6-040 KO clears regeneration');
$s=fresh();
foreach ([11,33,55] as $id) hp($id,6);
enqueue($s,'jungle-healing','u',0,['targets'=>['u','ally','c'],'originalTargets'=>['u','ally','c']]);
foreach (['u','ally','c'] as $memberKey) resolve($s,['targetKey'=>$memberKey]+activate());
expect(card($s)['willCurrent']===4 && array_map(static fn(int $id): int=>card($s,$id)['hpCurrent'],[11,33,55])===[7,7,7],'V6-043 one cost for the action');
$s=fresh();$s['combatEffects']['a']['v6LunarPenalty']=true;
$roll=pokelar_battle_accuracy(result(2),1,$s,$s['participants']['a'],pokelar_battle_maneuver_card($pdo,$s,$s['participants']['a']),[],['accuracyFormula'=>'Destrezza']);
expect($roll['accuracyModifier']===-1 && $roll['pool']===3 && pokelar_battle_effective_successes($roll)===1,'V6-046 success penalty');
$s['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$s);
expect(empty($s['combatEffects']['a']['v6LunarPenalty']),'V6-046 scene cleanup');
$s=fresh();hp(22,4);
$first=useMove($s,'shadow-force','a',[],1,['chargeRelease'=>true]);
$pdo->exec("UPDATE campaign_config SET campaign_hour=101 WHERE id='master'");
$second=useMove($s,'shadow-force','a',[],99,['chargeRelease'=>true]);
expect($first['applied']['delta']===-1 && $second['applied']['delta']===-3 &&
    pokelar_battle_locked_wounds($pdo,22,123)===4 && pokelar_battle_locked_wounds($pdo,22,124)===3 &&
    pokelar_battle_locked_wounds($pdo,22,125)===0,'V6-061 individual expiry and actual wounds');
$newBattle=fresh();
$newBattle['combatEffects']['a']['v6LuckyChant']=true;
$crit=pokelar_battle_damage($pdo,$newBattle['participants']['a'],move('zippy-zap'),result(2),[],$newBattle,$newBattle['participants']['u'],result(7));
expect($crit['details']['poolModifiers']['critical']===0,'V6-065 critical precision kept without bonus dice');
unset($newBattle['combatEffects']['a']['v6LuckyChant']);
$crit=pokelar_battle_damage($pdo,$newBattle['participants']['a'],move('zippy-zap'),result(2),[],$newBattle,$newBattle['participants']['u'],result(7));
expect($crit['details']['poolModifiers']['critical']===2,'V6-079 single critical bonus');
$s=fresh();
$decoy=pokelar_battle_create_substitute($pdo,$s,$s['participants']['a'],$s['participants']['a']);
$s['effects'][$decoy]['hp']=1;
useMove($s,'snatch');
expect(!isset($s['effects'][$decoy]) && $s['effects']['substitute:u']['hp']===1 &&
    $s['effects']['substitute:u']['protectedKey']==='u','V6-074 substitute with prior HP');
$s=fresh();
useMove($s,'glitzy-glow','a');$s['effects']['light-screen:A']['rounds']=2;
enqueue($s,'snatch','u',0,[],'a');resolve($s);
expect($s['effects']['light-screen:B']['rounds']===2,'V6-075 duration preserved');
$s=fresh();hp(11,5);
refuses(function() use (&$s) {useMove($s,'healing-wish','u',activate()+['v6Target'=>'a']);},'V6-104 invalid ally');
expect(card($s)['hpCurrent']===5,'V6-104 no sacrifice');
$s=fresh();$s['official']=true;$s['participants']['u']['initiative']=9;$s['participants']['ally']['active']=false;
hp(33,0);hp(11,4);
$event=useMove($s,'lunar-dance','u',activate()+['v6Target'=>'ally','v6SacrificeRoll'=>['mode'=>'physical','faces'=>[1,2,3,4]]]);
expect($event['details']['switcher']['in']==='ally' && !$s['participants']['u']['active'] &&
    $s['participants']['ally']['initiative']===9 && $s['activeKey']==='ally' &&
    $s['switcherBudgets']['groups']['ally']===$s['switcherBudgets']['groups']['u'],'V6-107 replacement inherits the turn and action budget');

$s=fresh();$s['participants']['t']=$trainer;$s['activeKey']='t';
$skill=pokelar_battle_trainer_skills($pdo,1)['medicine'];
pokelar_battle_submit($pdo,1,$s,$trainer,['trainer_id'=>1],true,
    ['kind'=>'skill','skill'=>'medicine','deferAccuracy'=>true,'roll'=>result()],'skill');
expect(!isset($s['pending']['skill']['roll']),'Deferred Skill available to helpers');
pokelar_battle_submit($pdo,1,$s,$s['participants']['ally'],['trainer_id'=>1],true,
    ['kind'=>'help-another','maneuverAction'=>'skill','roll'=>['mode'=>'physical','faces'=>[6,5,6]]],'pending');
resolve($s);
$action=pokelar_battle_stage_move_roll($pdo,1,$s,['pendingId'=>'skill','roll'=>result()],'roll_accuracy');
expect($action['roll']['pool']===$skill['pool']+2,'Helping a Skill adds dice to precisely that roll');
echo "PASS V6 runtime profiles and targeted maneuver, healing, timing, field, evolution and sacrifice scenarios\n";


// COM22–24: natural context is independent from live terrain and its visibility.
$s=fresh();
$s['environment']=['v6'=>['mountain-rock','electric','mountain-rock','unknown'],'v6Night'=>true];
$view=pokelar_battle_v6_environment_view($s,false);
expect($view['allowedV6']===['mountain-rock']&&$view['activeTerrainV6']===null&&$view['v6Night'],'COM22 legacy terrain not activated, natural subset preserved');
expect(!isset($view['legacyTerrainV6']),'COM23 legacy data Master only');
expect(pokelar_battle_v6_environment_view($s,true)['legacyTerrainV6']===['electric'],'COM23 legacy flag retained for reconciliation');
foreach (['electric'=>'Campo Elettrico','grass'=>'Campo Erboso','fairy'=>'Campo Nebbioso','psychic'=>'Campo Psichico'] as $id=>$name) {
    pokelar_battle_set_terrain($s,$name,4,'A','u');
    expect(pokelar_battle_v6_environment_view($s,false)['allowedV6']===['mountain-rock',$id],'COM23 active terrain is sole live source');
    $s['effects']['managed-terrain']['secret']=true;
    expect(pokelar_battle_v6_environment_view($s,false)['allowedV6']===['mountain-rock'],'COM23 secret terrain not offered');
    expect(pokelar_battle_v6_environment_view($s,true)['activeTerrainV6']===$id,'COM23 Master sees secret terrain');
    $s['effects']['managed-terrain']['secret']=false;
    $s['terrainSuppressed']=true;
    expect(pokelar_battle_v6_environment_view($s,false)['activeTerrainV6']===null,'COM23 suppressed terrain unavailable');
    unset($s['terrainSuppressed']);
}
unset($s['effects']['managed-terrain']);
expect(pokelar_battle_v6_environment_view($s,false)['allowedV6']===['mountain-rock'],'COM23 removal clears live option');
$all=pokelar_battle_v6_environment_view($s,true)['variantsV6'];
expect(count($all)===15&&count(pokelar_battle_v6_natural_ids(array_keys($all)))===11,'COM22/24 all variants from canonical move rules');
$row=['name'=>'Test'];
pokelar_battle_setup_settings($row,$s,'draft',['environmentsV6'=>['forest-poison']]);
expect($s['environment']['v6']===['forest-poison']&&$s['environment']['legacyTerrainV6']===['electric'],'COM22 save preserves legacy flags without enabling them');
echo "PASS R01.7a COM22–24 canonical environments, legacy, terrain visibility and suppression\n";


// COM21 climate presets use canonical engine state, not independent text effects.
$catalog=pokelar_battle_field_preset_catalog();
expect(count($catalog)===30&&count(array_unique(array_column($catalog,'category')))===10,'COM21 approved catalog');
$s=fresh();
$weatherPresets=array_filter($catalog,static fn(array $p):bool=>$p['category']==='Meteo');
foreach ($weatherPresets as $id=>$row) {
    $s['effects']=[];
    $event=pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','presetId'=>$id,'rounds'=>3]);
    expect($event['public']&&count($s['effects'])===1&&pokelar_battle_weather($s)===$id,'COM21 weather '.$id);
}
$s['effects']=[];
pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','name'=>'Bufera','rounds'=>2]);
expect(pokelar_battle_weather($s)==='grandine','COM21 legacy hail alias');
$s['effects']=[];
$s['effects']['old']=['key'=>'old','kind'=>'Meteo','name'=>'Neve','rounds'=>5,'team'=>'','secret'=>false];
$s['effects']['new']=['key'=>'new','kind'=>'Meteo','name'=>'Pioggia','rounds'=>2,'team'=>'','secret'=>true];
$event=pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','presetId'=>'pioggia','rounds'=>9]);
expect(count($s['effects'])===1&&$s['effects']['managed-weather']['rounds']===2&&$s['effects']['managed-weather']['secret']&&!$event['public'],'COM21 identical weather retains duration and privacy, no duplicate');
expect(!pokelar_battle_remove_manual_field($s,'managed-weather')&&pokelar_battle_weather($s)==='','COM21 secret removal no old weather resurgence');
pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','presetId'=>'temporale']);
$before=$s;
refuses(function()use(&$s,$pdo){pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','presetId'=>'pioggia']);},'COM21 ordinary weather cannot replace extreme');
expect($s===$before,'COM21 rejected weather no mutation');
$s['airLock']=true;
refuses(function()use(&$s,$pdo){pokelar_battle_manual_climate($pdo,$s,['kind'=>'Meteo','presetId'=>'neve']);},'COM21 Air Lock suppresses new climate');
unset($s['airLock']);
pokelar_battle_remove_manual_field($s,'managed-weather');
foreach (['electric','grass','fairy','psychic'] as $id) {
    $event=pokelar_battle_manual_climate($pdo,$s,['kind'=>'Terreno','presetId'=>'terrain-'.$id,'rounds'=>3]);
    expect(pokelar_battle_terrain_type($s)===$id&&count($s['effects'])===1,'COM21 terrain singleton '.$id);
}
pokelar_battle_remove_manual_field($s,'managed-terrain');
refuses(function()use(&$s,$pdo){pokelar_battle_manual_climate($pdo,$s,['kind'=>'Terreno','presetId'=>'terrain-grass','terrainHealing'=>true]);},'COM21 healing requires a team');
pokelar_battle_manual_climate($pdo,$s,['kind'=>'Terreno','presetId'=>'terrain-grass','terrainHealing'=>true,'team'=>'A','secret'=>true]);
expect($s['effects']['managed-terrain']['healingActive']&&$s['effects']['managed-terrain']['team']==='A'&&$s['effects']['managed-terrain']['secret'],'COM21 explicit administrative grass healing side');
expect(pokelar_battle_v6_environment_view($s,false)['activeTerrainV6']===null,'COM21 secret terrain omitted from environment projection');
echo "PASS R01.7b canonical climate presets, removal, suppression, metadata and scope\n";


// COM21 remaining presets: one catalog, explicit scope, existing mechanics.
$catalog=pokelar_battle_field_preset_catalog();
foreach ($catalog as $id=>$row) {
    if (in_array($row['adapter'],['weather','terrain'],true)) continue;
    $s=fresh();
    $beforeHp=card($s)['hpCurrent'];$beforeWill=card($s)['willCurrent'];
    $input=['kind'=>$row['category'],'presetId'=>$id,'scope'=>$row['scopes'][0],
        'team'=>'A','protectedKey'=>'u','name'=>'Nota di prova','rounds'=>3,'penalty'=>2,'secret'=>true];
    $event=pokelar_battle_manual_preset($pdo,$s,$input,'manual-'.$id);
    expect(count($s['effects'])===1&&!$event['public'],'COM21 guided preset '.$id);
    $record=array_values($s['effects'])[0];
    expect($record['presetId']===$id&&$record['rounds']===3&&$record['secret'],'COM21 metadata '.$id);
    expect(card($s)['hpCurrent']===$beforeHp&&card($s)['willCurrent']===$beforeWill,'COM21 no implicit move cost '.$id);
    if ($row['baselineSupport']==='manual') expect($record['kind']==='Altro'&&!isset($record['fieldRule']),'COM21 manual effect remains annotation '.$id);
    if ($row['adapter']==='screen') {
        $move=['category'=>$id==='reflect'?'Fisica':'Speciale'];
        expect(pokelar_battle_screen_reduction($s,$move,$s['participants']['u'])===1&&
            pokelar_battle_screen_reduction($s,$move,$s['participants']['a'])===0,'COM21 scoped screen '.$id);
    }
    if ($row['adapter']==='hazard') expect($record['fieldRule']['hazard']===$id&&$record['team']==='A','COM21 canonical hazard '.$id);
    if ($id==='substitute') expect($record['hp']===2&&isset($record['defenses']['defense'],$record['defenses']['specialDefense']),'COM21 substitute snapshots defenses');
    if ($id==='trick-room') expect(isset($s['effects']['trick-room']),'COM21 initiative reverse canonical key');
    if ($row['adapter']==='visibility') expect($record['penalty']===2,'COM21 visibility configured');
    expect(!pokelar_battle_remove_manual_field($s,$record['key'])&&!$s['effects'],'COM21 secret preset removed '.$id);
}
$s=fresh();
refuses(function()use(&$s,$pdo){pokelar_battle_manual_preset($pdo,$s,['kind'=>'Barriera','presetId'=>'reflect','scope'=>'global'],'invalid');},'COM21 reject unsupported scope');
refuses(function()use(&$s,$pdo){pokelar_battle_manual_preset($pdo,$s,['kind'=>'Pericolo','presetId'=>'spikes','scope'=>'team','team'=>'unknown'],'invalid');},'COM21 reject unknown team');
expect(!$s['effects'],'COM21 validation does not create records');
echo "PASS R01.7c all remaining guided presets, scope, privacy, canonical rules and manual annotations\n";
