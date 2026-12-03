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
foreach ($pdo->query('SELECT id,slug FROM moves ORDER BY id')->fetchAll() as $i=>$r) {
    if(!isset($bySlug[$r['slug']]) && !in_array($r['slug'],['tackle','thunder','earthquake','surf'],true)) continue;
    $bySlug[$r['slug']] ??= $r;
    foreach ([11=>1000,22=>2000] as $pokemon=>$offset) $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared) SELECT ?,?,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([$offset+$r['id'],$pokemon,$i,$r['id']]);
}
function member(string $key,int $id,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];}
$base=['round'=>1,'participants'=>['u'=>member('u',11,'A'),'a'=>member('a',22,'B'),'b'=>member('b',33,'B'),'c'=>member('c',44,'B')],
    'pending'=>[],'effects'=>[],'activeKey'=>null,'abilitySelections'=>[]];
foreach ([11,22,33,44] as $id) $base['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'V3','active','{}')");
function fresh(): array {
    global $pdo,$base,$stats;
    $pdo->prepare("UPDATE trainer_pokemon SET species_id=NULL,hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,held_item_id=NULL,held_inventory_id=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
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
        pokelar_battle_timing_cleanup($pdo,$state);
        log_event($state,$e);$pdo->prepare('UPDATE battle_encounters SET state_json=? WHERE id=1')->execute([json_encode($state)]);$pdo->commit();return $e;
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
    $state=fresh();$rolls=0;$roller=static function(int $dice) use (&$rolls): array {check($dice===2,'Twineedle chance dice');return ++$rolls===1 ? [6,1] : [1,1];};hit($state,'twineedle',[],$roller);hit($state,'twineedle',[],$roller);check($rolls===2,'Independent effects per action');
    $state=fresh();ability($state,11,'Serene Grace');$e=hit($state,'twineedle');check(count($e['details']['addedEffects'][0]['opportunity'])===4,'Serene Grace modifies new per-hit v1 profile');
    $state=fresh();ability($state,22,'Shield Dust');hit($state,'twineedle');check(pokelar_battle_card($pdo,$state,22)['statusCondition']==='Sano','Shield Dust still blocks added condition');passcase('A07');
    $state=fresh();$rolls=0;$roller=static function(int $dice) use (&$rolls): array {check($dice===3,'Iron Bash chance dice');$rolls++;return [6,1,1];};$one=hit($state,'double-iron-bash',[],$roller);$two=hit($state,'double-iron-bash',[],$roller);check($rolls===2 && $one['details']['chain'][0]['applied'] && !$two['details']['chain'][0]['applied'],'At most one flinch');
    $state=fresh();$id=submit($state,'double-iron-bash');$state['pending'][$id]['move']['sheerForce']=true;$state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>0]];
    finish($state,$id,[],static function(): array {throw new RuntimeException('Waived target effect must not roll');});check(empty($state['flinchRound']['a']),'Sheer Force waives Iron Bash target effect');passcase('A08');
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
    check(pokelar_battle_repeat_modifier(rules('fury-swipes'),[])['damageDice']===0,'No duplicate generic successive-action bonus');
    $id=submit($state,'fury-swipes');$m=$state['pending'][$id]['move'];$d=pokelar_battle_damage($pdo,$state['participants']['a'],$m,['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],['successes'=>1,'automatic'=>0,'difficulty'=>1]);
    check($d['details']['poolModifiers']['Strumento tenuto']===1 && $d['details']['damageRoll']['pool']===4,'Metronome adds one die to live damage pool');passcase('A14');
}

function next_opportunity(array &$state): void {$state['turnSequence']=($state['turnSequence'] ?? 0)+1;$state['activeKey']='u';}
function prepare(array &$state,string $slug): string {$target=rules($slug)['target']==='Chi la usa' ? ['u'] : ['a'];$id=submit($state,$slug,['targets'=>$target]);check($state['pending'][$id]['chargePreparation'],'Preparation marked');finish($state,$id);return $id;}
function stage_id(array &$state,string $id,array $body=[]): array {global $pdo;return pokelar_battle_stage_move_roll($pdo,1,$state,$body+['pendingId'=>$id,'targetKey'=>$state['pending'][$id]['targets'][0],'roll'=>['mode'=>'successes','successes'=>1]],'roll_damage');}
function submit_as(array &$state,string $key,string $slug,array $body=[]): string {
    global $pdo,$bySlug;
    $id=bin2hex(random_bytes(12));$catalog=$bySlug[$slug]['id'];$moves=pokelar_battle_card($pdo,$state,$state['participants'][$key]['pokemonId'])['moves'];
    $move=array_values(array_filter($moves,static fn(array $m): bool=>$m['moveId']===$catalog))[0];
    pokelar_battle_submit($pdo,1,$state,$state['participants'][$key],['trainer_id'=>1],true,$body+['kind'=>'move','moveId'=>$move['id'],'targets'=>[$key==='u' ? 'a' : 'u'],'roll'=>['mode'=>'successes','successes'=>10]],$id);return $id;
}
function herb(array &$state,string $slug): int {
    global $pdo,$bySlug;
    $profiles=json_decode(file_get_contents(__DIR__.'/fixtures/items_v4/02_profili_v4.json'),true)['items'];$r=array_values(array_filter($profiles,static fn(array $r): bool=>$r['id']===123))[0];
    $pdo->prepare('INSERT INTO items(id,slug,name,effect_definitions_json) VALUES(123,?,?,?) ON DUPLICATE KEY UPDATE effect_definitions_json=VALUES(effect_definitions_json)')->execute([$r['slug'],$r['name'],json_encode($r['profile'])]);
    $pdo->exec('DELETE FROM trainer_inventory WHERE trainer_id=1');
    $pdo->exec("INSERT INTO trainer_inventory(trainer_id,item_id,item_name,quantity,section) VALUES(1,123,'Vigorerba',1,'TASCA')");$inventory=(int)$pdo->lastInsertId();
    $pdo->prepare("UPDATE trainer_pokemon SET held_item_id=123,held_item_name='Vigorerba',held_inventory_id=? WHERE id=11")->execute([$inventory]);
    $card=pokelar_battle_card($pdo,$state,11);$state['heldChoices'][11][pokelar_item_held_identity($card)]['chargeMove']=1000+$bySlug[$slug]['id'];return $inventory;
}
if (in_array($argv[2],['charge','all'],true)) {
    $checked=0;foreach($records as $r) if($r['family']==='carica' && $r['state']==='proposto') {
        $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET types='Erba' WHERE id=22");prepare($state,$r['slug']);next_opportunity($state);
        $targets=$r['target']==='Chi la usa' ? ['u'] : ['a'];$id=submit($state,$r['slug'],['targets'=>$targets]);
        if($r['category']!=='Supporto') stage_id($state,$id);
        finish($state,$id,[],static fn(int $dice): array=>array_fill(0,$dice,1));
        check(empty($state['combatEffects']['u']['charge']),'Charge family release '.$r['slug']);$checked++;
    }check($checked===16,'All sixteen charge profiles executed');

    foreach($records as $r) if($r['family']==='carica' && $r['state']==='proposto') check(rules($r['slug'])['mechanicsProfile']===$r['profile'],'Approved charge '.$r['slug']);
    $state=fresh();$id=submit($state,'sky-attack',['roll'=>['mode'=>'successes','successes'=>0]]);finish($state,$id,['decision'=>'fail']);check(empty($state['combatEffects']['u']['charge']) && pokelar_battle_accuracy_minimum($pdo,1,$state,'u')===2,'Failed charge costs one action');passcase('C01');
    $state=fresh();prepare($state,'sky-attack');check(hp($state,22)===12,'No preparation damage');refused(function() use (&$state){submit($state,'sky-attack');},'Cannot release in same opportunity');next_opportunity($state);$id=submit($state,'sky-attack');check($state['pending'][$id]['chargeRelease'] && $state['pending'][$id]['roll']['successes']===10,'Saved accuracy on next own turn');stage_id($state,$id);finish($state,$id);check(!isset($state['combatEffects']['u']['charge']) && hp($state,22)<12 && pokelar_battle_accuracy_minimum($pdo,1,$state,'u')===3,'Release is another action');passcase('C02');
    $state=fresh();$id=submit($state,'sky-attack');refused(function() use (&$state,$id){submit_as($state,'a','tackle',['kind'=>'evade','reactionTo'=>$id]);},'No evasion of preparation');finish($state,$id);passcase('C03');
    $state=fresh();$state['activeKey']='a';$attack=submit_as($state,'a','tackle');$response=submit_as($state,'u','sky-attack',['kind'=>'clash','reactionTo'=>$attack]);finish($state,$response);check(empty($state['combatEffects']['u']['charge']),'Clash requires no charge');passcase('C04');
    $state=fresh();prepare($state,'solar-beam');$state['activeKey']='a';$attack=submit_as($state,'a','thunder');refused(function() use (&$state,$attack){submit_as($state,'u','freeze-shock',['kind'=>'specialClash','reactionTo'=>$attack]);},'Only charged move can clash');$response=submit_as($state,'u','solar-beam',['kind'=>'specialClash','reactionTo'=>$attack]);finish($state,$response);check(empty($state['combatEffects']['u']['charge']),'Clash consumes active charge');passcase('C05');
    foreach(['Sole cocente'=>0,'Pioggia'=>2,''=>1] as $weather=>$actions) {$state=fresh();if($weather)$state['effects'][]=['kind'=>'Meteo','name'=>$weather];$id=submit($state,'solar-beam');check($state['pending'][$id]['chargePreparation']===($actions>0),'Weather preparation');if(!$actions){stage_id($state,$id);finish($state,$id);}else{finish($state,$id);for($i=1;$i<$actions;$i++){next_opportunity($state);prepare($state,'solar-beam');}next_opportunity($state);$id=submit($state,'solar-beam');check($state['pending'][$id]['chargeRelease'],'Release after weather preparations');stage_id($state,$id);finish($state,$id);}check(hp($state,22)<12,'Solar release damage');}passcase('C06');
    $state=fresh();$state['effects'][]=['kind'=>'Meteo','name'=>'Sole cocente'];$inventory=herb($state,'solar-beam');$id=submit($state,'solar-beam');check(!$state['pending'][$id]['skipCharge'],'No herb for free preparation');stage_id($state,$id);finish($state,$id);check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===1,'Herb not consumed in sun');passcase('C07');
    $state=fresh();$inventory=herb($state,'sky-attack');$id=submit($state,'sky-attack');finish($state,$id,['decision'=>'cancel']);check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===1,'Cancelled herb kept');$id=submit($state,'sky-attack');check(!$state['pending'][$id]['chargePreparation'],'Herb skips one preparation');stage_id($state,$id);finish($state,$id);check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===0,'Herb consumed once');refused(function() use (&$state,$id){finish($state,$id);},'No double consumption');passcase('C08');
    $state=fresh();prepare($state,'fly');$state['activeKey']='a';refused(function() use (&$state){submit_as($state,'a','tackle');},'Out of range excludes non-whitelist');refused(function() use (&$state){submit_as($state,'a','tackle',['kind'=>'react']);},'Generic maneuvers cannot bypass out of range');passcase('C09');
    $state=fresh();prepare($state,'fly');$state['activeKey']='a';$attack=submit_as($state,'a','thunder');refused(function() use (&$state,$attack){submit_as($state,'u','fly',['kind'=>'evade','reactionTo'=>$attack]);},'Vulnerability disallows reaction');stage_id($state,$attack);$d=$state['pending'][$attack]['damageByTarget']['u']['details'];check(($d['abilityDamageAdjustments']['Vulnerabilità carica'] ?? 0)===2 && $d['screenReduction']===0,'Two flat damage, not dice');finish($state,$attack);passcase('C10');
    foreach(['dig'=>'earthquake','dive'=>'surf'] as $charged=>$allowed) {$state=fresh();prepare($state,$charged);$state['activeKey']='a';refused(function() use (&$state){submit_as($state,'a','tackle');},'Non-whitelist blocked');$r=rules($allowed);check(pokelar_battle_charge_access($state,$state['participants']['u'],$r),'Ground/water whitelist');}passcase('C11');
    $state=fresh();$card=pokelar_battle_card($pdo,$state,11);$before=pokelar_battle_live_pokemon($pdo,$state,$state['participants']['u'],$card)['derived']['defense'];prepare($state,'skull-bash');$card=pokelar_battle_card($pdo,$state,11);check(pokelar_battle_live_pokemon($pdo,$state,$state['participants']['u'],$card)['derived']['defense']===$before+1,'Defense only while charging');next_opportunity($state);$id=submit($state,'skull-bash');stage_id($state,$id);finish($state,$id);check(pokelar_battle_live_pokemon($pdo,$state,$state['participants']['u'],pokelar_battle_card($pdo,$state,11))['derived']['defense']===$before,'Temporary defense removed');passcase('C12');
    $state=fresh();prepare($state,'beak-blast');$result=pokelar_battle_charge_on_hit($pdo,$state,$state['participants']['a'],$state['participants']['u'],['category'=>'Fisica'],[]);check(!empty($result['applied']),'Contact burn II');$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sano' WHERE id=22");check(pokelar_battle_charge_on_hit($pdo,$state,$state['participants']['a'],$state['participants']['u'],['category'=>'Fisica'],['properties_text'=>'A distanza'])===[],'No retaliation at range');passcase('C13');
    $state=fresh();prepare($state,'focus-punch');$result=pokelar_battle_charge_on_hit($pdo,$state,$state['participants']['a'],$state['participants']['u'],['category'=>'Fisica'],[]);check(!empty($result['applied']) && isset($state['flinchRound']['u']),'Existing flinch pipeline');passcase('C14');
    $state=fresh();prepare($state,'meteor-beam');check($state['statEffects']['u']['spe']['up']['amount']===1,'Special at charge start');next_opportunity($state);$id=submit($state,'meteor-beam');stage_id($state,$id);finish($state,$id);check($state['statEffects']['u']['spe']['up']['amount']===1,'No repeated release bonus');passcase('C15');
    $state=fresh();prepare($state,'geomancy');check(empty($state['statEffects']['u']),'No Geomancy bonus while preparing');next_opportunity($state);$id=submit($state,'geomancy',['targets'=>['u']]);finish($state,$id);check(count($state['statEffects']['u'])===3 && $state['statEffects']['u']['dex']['up']['amount']===2,'Geomancy release profile');passcase('C16');
    $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET types='Erba' WHERE id=22");prepare($state,'phantom-force');next_opportunity($state);$id=submit($state,'phantom-force');$state['combatEffects']['a']['shield']=['name'=>'Protezione','round'=>1];$state['effects']['cover']=['kind'=>'Copertura','name'=>'Copertura','team'=>'B','protectionStage'=>'effect'];stage_id($state,$id);$d=$state['pending'][$id]['damageByTarget']['a']['details'];check($d['shieldReduction']===0 && $d['defense']>0,'Phantom release ignores shield, keeps ordinary defense');finish($state,$id);check(hp($state,22)<12,'Phantom release passes cover');passcase('C17');
    $state=fresh();$id=prepare($state,'sky-attack');$state=json_decode($pdo->query('SELECT state_json FROM battle_encounters WHERE id=1')->fetchColumn(),true);check($state['combatEffects']['u']['charge']['roll']['successes']===10,'Charge saved in MariaDB');refused(function() use (&$state,$id){finish($state,$id);},'Duplicate preparation rejected');$state['participants']['u']['active']=false;pokelar_battle_timing_cleanup($pdo,$state);check(empty($state['combatEffects']['u']['charge']),'Recall clears charge');passcase('C18');
    $state=fresh();prepare($state,'fly');next_opportunity($state);$attack=submit($state,'fly');
    $response=submit_as($state,'a','tackle',['kind'=>'clash','reactionTo'=>$attack]);finish($state,$response);finish($state,$attack);
    check(empty($state['combatEffects']['u']['charge']),'Out-of-range attacker is reachable for Clash at release');
}

if (in_array($argv[2],['recharge','all'],true)) {
    $checked=0;foreach($records as $r) if($r['family']==='ricarica' && $r['state']==='proposto') {
        check(rules($r['slug'])['mechanicsProfile']===$r['profile'],'Approved recharge contract');$state=fresh();hit($state,$r['slug']);
        check(($state['rechargeDebts'][11][2] ?? 0)===1,'Next-round recharge '.$r['slug']);$checked++;
    }check($checked===10,'All ten recharge profiles');
    $state=fresh();hit($state,'hyper-beam');check(pokelar_battle_recharge_due($state,$state['participants']['u'])===0,'Debt not due immediately');$state['round']=2;$state['turnSequence']=0;
    refused(function() use (&$state){submit($state,'double-kick');},'Required recharge blocks attacks');$id=submit($state,'double-kick',['kind'=>'pass']);check($state['pending'][$id]['kind']==='recharge' && $state['pending'][$id]['roll']===null,'Pass becomes recharge without roll');$before=hp($state);$e=finish($state,$id);check($e['countsAction'] && hp($state)===$before && pokelar_battle_accuracy_minimum($pdo,1,$state,'u')===2,'Recharge is one non-damage action');passcase('R01');
    foreach(['fail','evade','clash'] as $outcome) {
        $state=fresh();$id=submit($state,'hyper-beam',['roll'=>['mode'=>'successes','successes'=>$outcome==='fail' ? 0 : 10]]);
        $state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>0]];
        if($outcome!=='fail')$state['pending'][$id]['responsesByTarget']['a']=['kind'=>$outcome,'passed'=>true];
        finish($state,$id,['decision'=>$outcome==='fail' ? 'fail' : 'confirm']);check(empty($state['rechargeDebts']),'No debt on '.$outcome);
    }
    $state=fresh();$state['activeKey']='a';$incoming=submit_as($state,'a','thunder');$response=submit_as($state,'u','hyper-beam',['kind'=>'specialClash','reactionTo'=>$incoming]);finish($state,$response);check(empty($state['rechargeDebts']),'Recharge move used as Clash has no debt');passcase('R02');
    $state=fresh();foreach(['hyper-beam','hydro-cannon','giga-impact'] as $slug){hit($state,$slug);next_opportunity($state);}check($state['rechargeDebts'][11][2]===3,'Debts accumulate');$state['round']=2;$state['turnSequence']=0;
    for($i=0;$i<3;$i++) {$id=submit($state,'double-kick',['kind'=>'pass']);finish($state,$id);if($i<2)refused(function() use (&$state){submit($state,'double-kick',['kind'=>'pass']);},'No two ordinary recharge actions in same opportunity');next_opportunity($state);}check(pokelar_battle_recharge_due($state,$state['participants']['u'])===0 && pokelar_battle_accuracy_minimum($pdo,1,$state,'u')===4,'Three compulsory actions counted');passcase('R03');
    $state=fresh();hit($state,'hyper-beam');$state['participants']['u']['active']=false;pokelar_battle_timing_cleanup($pdo,$state);$state=json_decode(json_encode($state),true);$state['participants']['again']=$state['participants']['u'];$state['participants']['again']['key']='again';$state['participants']['again']['active']=true;$state['activeKey']='again';$state['round']=2;
    check(pokelar_battle_recharge_due($state,$state['participants']['again'])===1,'Debt follows Pokémon ID across participant keys');refused(function() use (&$state){submit_as($state,'again','double-kick',['targets'=>['a'],'kind'=>'withdraw']);},'Cannot bypass debt with recall action');$id=submit_as($state,'again','double-kick',['targets'=>['a'],'kind'=>'pass']);finish($state,$id);check(pokelar_battle_recharge_due($state,$state['participants']['again'])===0,'Returned Pokémon pays original debt');passcase('R04');
    $state=fresh();hit($state,'roar-of-time');$pdo->exec('UPDATE trainer_pokemon SET will_current=2 WHERE id=22');$state['activeKey']='a';
    for($i=0;$i<2;$i++) {$id=submit_as($state,'a','tackle',['kind'=>'skill','roll'=>['mode'=>'successes','successes'=>0]]);finish($state,$id,['decision'=>'fail','countsAction'=>true]);}
    check(pokelar_battle_card($pdo,$state,22)['willCurrent']===0,'Failed attempts still pay Will');refused(function() use (&$state){submit_as($state,'a','tackle',['kind'=>'skill']);},'Third attempt blocked without Will');
    $state['round']=2;$id=submit_as($state,'a','tackle',['kind'=>'skill']);finish($state,$id,['decision'=>'fail']);check(pokelar_battle_card($pdo,$state,22)['willCurrent']===0,'Will cost expires without changing maximum');passcase('R05');
    $state=fresh();$id=submit($state,'hyper-beam');$state['pending'][$id]['damageByTarget']['a']=['damage'=>0,'details'=>['effect'=>0]];finish($state,$id);check($state['rechargeDebts'][11][2]===1,'Connected zero-damage hit still incurs recharge');
    $state=fresh();$id=submit($state,'hyper-beam');$state['pending'][$id]['damageByTarget']['a']=['damage'=>0,'details'=>['effect'=>null]];finish($state,$id);check(empty($state['rechargeDebts']),'Type immunity is not a connected hit');
}

function end_round(array &$state,?callable $roller=null): array {global $pdo;return pokelar_battle_end_round_effects($pdo,$state,$roller);}
if(in_array($argv[2],['ongoing','all'],true)) {
    $checked=0;foreach($records as $r) if($r['state']==='proposto' && in_array($r['family'],['danno periodico','collegamento azioni multiple'],true)) {
        check(rules($r['slug'])['mechanicsProfile']===$r['profile'],'Approved ongoing contract');$state=fresh();hit($state,$r['slug'],$r['slug']==='defense-curl' ? ['targets'=>['u']] : []);
        if($r['slug']!=='defense-curl') check($state['combatEffects']['a']['ongoingDamage']['remaining']===4,'Ongoing installed '.$r['slug']);
        else check($state['combatEffects']['u']['recordedMoves']['defense-curl']===1 && $state['statEffects']['u']['defense']['up']['amount']===1,'Defense Curl records success and v1 once');$checked++;
    }check($checked===11,'Ten ongoing profiles and Defense Curl');
    $state=fresh();hit($state,'fire-spin');$before=hp($state,22);$ticks=0;
    for($i=0;$i<4;$i++) {$results=end_round($state,static function(int $dice) use (&$ticks): array {check($dice===2,'Exactly two typeless dice');$ticks++;return [6,6];});$state['round']++;pokelar_battle_timing_cleanup($pdo,$state);}
    check($ticks===4 && hp($state,22)===$before-8 && empty($state['combatEffects']['a']['ongoingDamage']) && pokelar_battle_cannot_switch($pdo,$state,$state['participants']['a'])===null,'Four ticks then damage and block expire');passcase('D01');
    $state=fresh();hit($state,'stone-axe');end_round($state,static fn(int $dice): array=>[1,1]);$record=$state['combatEffects']['a']['ongoingDamage'];next_opportunity($state);hit($state,'fire-spin');check($state['combatEffects']['a']['ongoingDamage']===$record,'First source neither replaced nor renewed');check(pokelar_battle_cannot_switch($pdo,$state,$state['participants']['a'])!==null,'Second source independently applies block');passcase('D02');
    $state=fresh();hit($state,'stone-axe');check(isset($state['combatEffects']['a']['ongoingDamage']) && pokelar_battle_cannot_switch($pdo,$state,$state['participants']['a'])===null,'Stone Axe has no block');passcase('D03');
    $state=fresh();hit($state,'clamp');check(pokelar_battle_cannot_switch($pdo,$state,$state['participants']['u'])!==null && pokelar_battle_cannot_switch($pdo,$state,$state['participants']['a'])!==null,'Clamp blocks both');check(empty($state['combatEffects']['a']['evadeDifficulty']),'No invented evasion penalty');passcase('D04');
    $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET types='Acqua/Acciaio' WHERE id=22");$immunity=null;$effect=pokelar_battle_attack_effect(['type'=>'Roccia','category'=>'Fisica'],pokelar_battle_card($pdo,$state,22),pokelar_battle_card($pdo,$state,11),$immunity,rules('salt-cure'));check($effect===1,'Salt Cure directly super-effective once');hit($state,'salt-cure');$before=hp($state,22);$result=end_round($state,static fn(int $dice): array=>[6,6]);check(hp($state,22)===$before-3 && $result[0]['ongoingRoll']['pool']===2,'Salt Cure adds one damage, not one die, for dual type');passcase('D05');
    $state=fresh();hit($state,'fire-spin');pokelar_battle_apply_hp($pdo,22,-99,$state);$calls=0;end_round($state,static function(int $dice) use (&$calls): array {$calls++;return [6,6];});check($calls===0 && empty($state['combatEffects']['a']['ongoingDamage']) && empty($state['effects']),'KO removes ongoing and linked blocks');
    $state=fresh();hit($state,'fire-spin');$state['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$state);$calls=0;end_round($state,static function(int $dice) use (&$calls): array {$calls++;return [6,6];});check($calls===0 && empty($state['effects']),'No ticks after scene');passcase('D06');
    $state=fresh();ability($state,22,'Magic Guard');hit($state,'fire-spin');$before=hp($state,22);end_round($state,static fn(int $dice): array=>[6,6]);check(hp($state,22)===$before-2,'Magic Guard permits ongoing damage');passcase('D07');
    $state=fresh();hit($state,'fire-spin');$calls=0;$roller=static function(int $dice) use (&$calls): array {$calls++;return [6,6];};end_round($state,$roller);$after=hp($state,22);$remaining=$state['combatEffects']['a']['ongoingDamage']['remaining'];$state=json_decode(json_encode($state),true);end_round($state,$roller);check($calls===1 && hp($state,22)===$after && $state['combatEffects']['a']['ongoingDamage']['remaining']===$remaining,'Duplicate end-round does not tick or expire twice');passcase('D08');
    $state=fresh();ability($state,22,'Wonder Guard');$id=submit($state,'fire-spin');$state['pending'][$id]['damageByTarget']['a']=['damage'=>1,'details'=>['effect'=>1]];finish($state,$id);$before=hp($state,22);end_round($state,static fn(int $dice): array=>[6,6]);check(hp($state,22)===$before,'Typeless ongoing preserves existing Wonder Guard restriction');
    $state=fresh();hit($state,'clamp');$state['participants']['a']['active']=false;pokelar_battle_timing_cleanup($pdo,$state);check(empty($state['combatEffects']['a']['ongoingDamage']) && empty($state['effects']),'Recall invalidates target and both linked Clamp blocks');
}
