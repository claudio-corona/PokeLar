<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never { throw new ErrorException($message,0,$severity,$file,$line); });
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Isolated MariaDB only');
$records=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v3/02_profili_meccaniche_v3.json'),true)['records'];
$bySlug=array_column($records,null,'slug');
$cases=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v3/04_test_accettazione.json'),true);
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG')");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5}';
foreach ([11,22,33,44] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,1,?,3,9,4,?)')->execute([$id,'Mon '.$id,$stats]);
foreach ($records as $i=>$r) {
    $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared) SELECT ?,11,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([1000+$r['id'],$i,$r['id']]);
}
function member(string $key,int $id,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];}
$base=['round'=>1,'participants'=>['u'=>member('u',11,'A'),'a'=>member('a',22,'B'),'b'=>member('b',33,'B'),'c'=>member('c',44,'B')],
    'pending'=>[],'effects'=>[],'activeKey'=>null,'abilitySelections'=>[]];
foreach ([11,22,33,44] as $id) $base['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'V3','active','{}')");
function fresh(): array {
    global $pdo,$base,$stats;
    $pdo->prepare("UPDATE trainer_pokemon SET species_id=NULL,hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=11');
    $pdo->exec('DELETE FROM battle_events');
    $state=$base;$state['activeKey']='u';$state['turnSequence']=0;
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=12');
    return $state;
}
function rules(string $slug): array {global $pdo,$bySlug;return pokelar_battle_move_rules($pdo,['moveId'=>$bySlug[$slug]['id']]);}
function queue(array &$state,string $slug,int $damage=4,array $targets=['a']): void {
    global $pdo,$bySlug;
    $id=1000+$bySlug[$slug]['id'];$card=pokelar_battle_card($pdo,$state,11);
    $move=array_values(array_filter($card['moves'],static fn(array $m): bool => $m['id']===$id))[0];
    if ($slug==='dream-eater') $move['category']='Speciale'; // same runtime normalization as submit
    $state['pending']['action']=['id'=>'action','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$slug,'move'=>$move,
        'targets'=>$targets,'originalTargets'=>$targets,'roll'=>['passed'=>true,'successes'=>1,'automatic'=>0,'difficulty'=>1],
        'damageByTarget'=>array_fill_keys($targets,['damage'=>$damage,'details'=>['effect'=>0]])];
}
function resolve(array &$state,array $body=[],?callable $roller=null): array {
    global $pdo;
    $snapshot=$state;$pdo->beginTransaction();
    try { $entry=pokelar_battle_resolve($pdo,$state,$body+['pendingId'=>'action','decision'=>'confirm'],'active',1,$roller);$pdo->commit();return $entry; }
    catch(Throwable $e) {$pdo->rollBack();$state=$snapshot;throw $e;}
}
function refused(callable $f,string $label): void {try {$f();} catch (DomainException $e) {return;} throw new RuntimeException($label);}
function hp(array $state,int $id=11): int {global $pdo;return pokelar_battle_card($pdo,$state,$id)['hpCurrent'];}
function ability(array &$state,int $id,string $name): void {$state['abilitySelections'][$id]['ability']=['nameEn'=>$name];}
function deterministic(array $faces): callable {return static function(int $dice) use ($faces): array {check(count($faces)===$dice,'Expected effect dice');return $faces;};}


function log_event(array $state,array $event): void {
    global $pdo;
    $pdo->prepare('INSERT INTO battle_events(battle_id,round_number,request_id,actor_user_id,data_json) VALUES(1,?,?,1,?)')->execute([$state['round'],bin2hex(random_bytes(12)),json_encode($event)]);
}
function submit(array &$state,string $slug,array $body=[]): string {
    global $pdo,$bySlug;
    $id=bin2hex(random_bytes(12));
    pokelar_battle_submit($pdo,1,$state,$state['participants']['u'],['trainer_id'=>1],true,$body+['kind'=>'move','moveId'=>1000+$bySlug[$slug]['id'],'targets'=>['a'],'roll'=>['mode'=>'successes','successes'=>10]],$id);
    return $id;
}
function finish(array &$state,string $id,array $body=[],?callable $roller=null): array {
    global $pdo;
    $snapshot=$state;$pdo->beginTransaction();
    try {
        $e=pokelar_battle_resolve($pdo,$state,$body+['pendingId'=>$id,'decision'=>'confirm'],'active',1,$roller);
        log_event($state,$e);$pdo->commit();return $e;
    } catch (Throwable $e) {$pdo->rollBack();$state=$snapshot;throw $e;}
}
function hit(array &$state,string $slug,array $body=[],?callable $roller=null): array {
    $id=submit($state,$slug,$body);
    $target=$state['pending'][$id]['targets'][0];
    $state['pending'][$id]['damageByTarget'][$target]=['damage'=>1,'details'=>['effect'=>0]];
    return finish($state,$id,($body['decision'] ?? '')==='fail' ? ['decision'=>'fail'] : [],$roller);
}
function passcase(string $id): void {echo 'PASS '.$id."\n";}

if (in_array($argv[2],['multiple','all'],true)) {
    foreach ($records as $r) if ($r['family']==='azioni multiple' && $r['state']==='proposto') check(rules($r['slug'])['mechanicsProfile']===$r['profile'],'Approved multiple contract '.$r['slug']);
    $state=fresh();hit($state,'double-kick');$id=submit($state,'double-kick');check($state['pending'][$id]['roll']['difficulty']===2,'Second action difficulty');$state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>0]];finish($state,$id);
    refused(function() use (&$state) {submit($state,'double-kick');},'Third Double Kick rejected');passcase('A01');
    $state=fresh();
    for ($i=1;$i<=3;$i++) {
        $id=submit($state,'triple-axel',['roll'=>['mode'=>'successes','successes'=>$i===2 ? 0 : 10]]);$p=$state['pending'][$id];
        check(($p['roll']['accuracyPenalty'] ?? 0)===$i-1,'Axel ordinal penalty');
        check(pokelar_battle_repeat_modifier(rules('triple-axel'),$p['move'])['damageDice']===$i-1,'Axel ordinal dice');
        $state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>0]];
        finish($state,$id,['decision'=>$i===2 ? 'fail' : 'confirm']);
    }passcase('A02');
    $state=fresh();for($i=1;$i<=3;$i++) {$id=submit($state,'triple-kick');check(pokelar_battle_repeat_modifier(rules('triple-kick'),$state['pending'][$id]['move'])['damageDice']===($i===3 ? 1 : 0),'Third kick only');$state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>0]];finish($state,$id);}passcase('A03');
    $state=fresh();for($i=0;$i<5;$i++) hit($state,'fury-swipes');refused(function() use (&$state){submit($state,'fury-swipes');},'Sixth attempt rejected');passcase('A04');
    $state=fresh();for($i=0;$i<2;$i++) log_event($state,['kind'=>'resolve','key'=>'u','countsAction'=>true,'decision'=>'confirm','actionKind'=>'skill']);for($i=0;$i<3;$i++) hit($state,'fury-swipes');refused(function() use (&$state){submit($state,'fury-swipes');},'Global five actions includes other costs');passcase('A05');
    $state=fresh();hit($state,'fury-swipes');refused(function() use (&$state){submit($state,'fury-swipes',['targets'=>['b']]);},'No target change');$state['turnSequence']=1;refused(function() use (&$state){submit($state,'fury-swipes');},'No new-turn continuation');passcase('A06');
    $state=fresh();$rolls=0;$roller=static function(int $dice) use (&$rolls): array {check($dice===2,'Twineedle chance dice');return ++$rolls===1 ? [6,1] : [1,1];};hit($state,'twineedle',[],$roller);hit($state,'twineedle',[],$roller);check($rolls===2,'Independent effects per action');passcase('A07');
    $state=fresh();$rolls=0;$roller=static function(int $dice) use (&$rolls): array {check($dice===3,'Iron Bash chance dice');$rolls++;return [6,1,1];};$one=hit($state,'double-iron-bash',[],$roller);$two=hit($state,'double-iron-bash',[],$roller);check($rolls===2 && $one['details']['chain'][0]['applied'] && !$two['details']['chain'][0]['applied'],'At most one flinch');passcase('A08');
    foreach ([true,false] as $miss) {$state=fresh();for($i=0;$i<5;$i++) hit($state,'scale-shot',$miss && $i===2 ? ['decision'=>'fail','roll'=>['mode'=>'successes','successes'=>0]] : []);check(isset($state['statEffects']['u']['dex'])===!$miss,'Scale Shot needs five actual hits');}passcase('A09');
    $state=fresh();hit($state,'triple-arrows');hit($state,'triple-arrows');check(empty($state['combatEffects']['u']['highCriticalScene']),'No early reward');hit($state,'triple-arrows');check($state['combatEffects']['u']['highCriticalScene'] && $state['statEffects']['a']['defense']['down']['amount']===-1,'Triple Arrows reward and v1 defense');$state['round']++;check(pokelar_battle_damage_bonuses(['category'=>'Fisica'],[],pokelar_battle_card($pdo,$state,11),['successes'=>3,'automatic'=>0,'difficulty'=>1])['critical']===2,'Scene critical property survives round');passcase('A10');
    foreach ([true,false] as $miss) {$state=fresh();for($i=0;$i<4;$i++) hit($state,'rollout',$miss && $i===1 ? ['decision'=>'fail','roll'=>['mode'=>'successes','successes'=>0]] : []);$id=submit($state,'rollout');check(pokelar_battle_repeat_modifier(rules('rollout'),$state['pending'][$id]['move'])['damageDice']===($miss ? 0 : 1),'Fifth bonus requires four hits');}passcase('A11');
    $state=fresh();hit($state,'defense-curl',['targets'=>['u']]);$card=pokelar_battle_card($pdo,$state,11);$move=['damageFormula'=>'Forza + 1'];check(pokelar_battle_damage_base($state,$move,rules('ice-ball'),$card)===6,'Defense Curl sets power 2 without altering catalogue');$state['round']++;check(pokelar_battle_damage_base($state,$move,rules('ice-ball'),$card)===5 && isset($state['statEffects']['u']['defense']),'Power expires, v1 defense remains');passcase('A12');
    $state=fresh();ability($state,11,'Sniper');for($i=0;$i<3;$i++) {$id=submit($state,'surging-strikes');$m=$state['pending'][$id]['move'];$d=pokelar_battle_damage($pdo,$state['participants']['a'],$m,['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],$state['pending'][$id]['roll']);check($d['details']['poolModifiers']['critical']===3,'Sniper per hit');$state['pending'][$id]['damageByTarget']['a']=$d;finish($state,$id);}passcase('A13');
    $state=fresh();$card=pokelar_battle_card($pdo,$state,11);$plain=pokelar_battle_accuracy_effect_dice($state,'u',rules('fury-swipes'),$card);$card['abilities']=[['nameEn'=>'Skill Link','isActive'=>true]];check(pokelar_battle_accuracy_effect_dice($state,'u',rules('fury-swipes'),$card)===$plain+2,'Existing Skill Link applied once');
    $profiles=json_decode(file_get_contents(__DIR__.'/fixtures/items_v3/held_profiles_v3.json'),true);$metronome=array_values(array_filter($profiles,static fn(array $p): bool=>$p['slug']==='metronomo'))[0];
    $pdo->prepare('INSERT INTO items(id,slug,name,effect_definitions_json) VALUES(9900,?,?,?)')->execute([$metronome['slug'],$metronome['name'],json_encode($metronome['profile'])]);
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=9900,held_item_name='Metronomo' WHERE id=11");$card=pokelar_battle_card($pdo,$state,11);
    check(pokelar_item_held_damage_dice($pdo,$card,['category'=>'Fisica'],rules('fury-swipes'))===1,'Existing Metronome once');
    check(pokelar_battle_repeat_modifier(rules('fury-swipes'),[])['damageDice']===0,'No duplicate generic successive-action bonus');passcase('A14');
}
