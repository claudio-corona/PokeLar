<?php
declare(strict_types=1);

set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);

function expect(bool $value,string $label): void
{
    if (!$value) throw new RuntimeException($label);
}

function refuses(callable $action,string $message): void
{
    try { $action(); } catch (DomainException $error) {
        expect(str_contains($error->getMessage(),$message),$error->getMessage().' (expected '.$message.')');
        return;
    }
    throw new RuntimeException('Expected refusal: '.$message);
}

expect((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'PG','PG','PG'),(2,'P2','P2','PG')");
$pdo->exec("INSERT INTO app_users(id,email,role,status,trainer_id) VALUES(1,'master@example.test','master','active',1)");
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Azioni','active','{}')");
$members = [];
foreach (['u'=>11,'a'=>22,'ally'=>33,'b'=>44,'reserve'=>55] as $key=>$id) {
    $trainer = in_array($key,['u','ally','reserve'],true) ? 1 : 2;
    $pdo->prepare("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty)
        VALUES(?,?,?,14,14,7,'Standard',?,4)")->execute([$id,$trainer,$key,'{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}']);
    $members[$key] = ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$trainer,'sourceId'=>$id,'isPlayer'=>true,'active'=>$key!=='reserve',
        'team'=>$trainer===1 ? 'A' : 'B','name'=>$key,'kind'=>'pokemon','modifiers'=>[]];
}
$ids = array_map('intval',$pdo->query("SELECT slug,id FROM moves WHERE slug IN ('tackle','quick-attack','extreme-speed','feint','outrage')")->fetchAll(PDO::FETCH_KEY_PAIR));
foreach ($members as $member) foreach ($ids as $id) {
    $pokemonId = $member['pokemonId'];
    $pdo->exec("INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
        SELECT $pokemonId*1000+id,$pokemonId,id,id,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=$id");
}
function fresh(): array
{
    global $pdo,$members;
    $pdo->exec("DELETE FROM battle_events; UPDATE trainer_pokemon SET hp_current=14,will_current=7,status_condition='Sano',battle_conditions_json=NULL");
    return ['round'=>1,'turnSequence'=>0,'activeKey'=>'u','participants'=>$members,'pending'=>[],'effects'=>[],'healing'=>[],
        'abilitySelections'=>array_fill_keys([11,22,33,44,55],['ability'=>['nameEn'=>'Pressure']])];
}
function submit(array &$s,string $actor,string $kind,array $targets=[],?string $slug=null,array $body=[]): string
{
    global $pdo,$ids;
    $source=$s['participants'][$actor];
    $request=bin2hex(random_bytes(12));
    pokelar_battle_submit($pdo,1,$s,$source,['trainer_id'=>$source['trainerId']],true,$body+[
        'kind'=>$kind,'targets'=>$targets,'moveId'=>$slug ? $source['pokemonId']*1000+$ids[$slug] : null,
        'roll'=>['mode'=>'successes','successes'=>10]],$request);
    return $request;
}
function stage(array &$s,string $id): void
{
    global $pdo;
    pokelar_battle_stage_move_roll($pdo,1,$s,['pendingId'=>$id,'targetKey'=>$s['pending'][$id]['targets'][0],
        'roll'=>['mode'=>'successes','successes'=>1]],'roll_damage');
}
function log_action(array $s,array $event): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO battle_events(battle_id,round_number,request_id,actor_user_id,data_json) VALUES(1,?,?,1,?)')
        ->execute([$s['round'],bin2hex(random_bytes(12)),json_encode($event)]);
}
function finish(array &$s,string $id,array $body=[]): array
{
    global $pdo;
    $snapshot=$s;
    $pdo->beginTransaction();
    try {
        $event=pokelar_battle_resolve($pdo,$s,$body+['pendingId'=>$id,'decision'=>'confirm'],'active',1);
        log_action($s,$event);
        $pdo->commit();
        return $event;
    } catch (Throwable $error) {
        $pdo->rollBack();
        $s=$snapshot;
        throw $error;
    }
}
function attack(array &$s,string $target='a'): void
{
    $id=submit($s,'u','move',[],'outrage',['tableTarget'=>$target]);
    stage($s,$id);
    finish($s,$id);
}
function incoming(array &$s): string
{
    $active=$s['activeKey'];
    $s['activeKey']='b';
    $id=submit($s,'b','move',['u'],'tackle');
    $s['activeKey']=$active;
    return $id;
}
function confused(array $s): bool
{
    global $pdo;
    return str_contains(pokelar_battle_card($pdo,$s,11)['statusCondition'],'Confus');
}

$s=fresh();
log_action($s,['kind'=>'resolve','key'=>'ally','decision'=>'confirm','countsAction'=>true,'actionKind'=>'skill']);
$cover=submit($s,'ally','cover-an-ally',['u'],null,['maneuverAction'=>incoming($s),'roll'=>['mode'=>'successes','successes'=>1]]);
expect($s['pending'][$cover]['roll']['difficulty']===2,'BUG-14 Cover uses the next progressive difficulty');
expect(finish($s,$cover)['decision']==='fail','BUG-14 One success does not meet the second-action difficulty');
$s=fresh();
$root=submit($s,'u','move',['a'],'tackle',['deferAccuracy'=>true]);
log_action($s,['kind'=>'resolve','key'=>'ally','decision'=>'confirm','countsAction'=>true,'actionKind'=>'skill']);
$card=pokelar_battle_maneuver_card($pdo,$s,$s['participants']['ally']);
$pool=pokelar_battle_formula_pool($s['pending'][$root]['move']['accuracyFormula'],$card);
$help=submit($s,'ally','help-another',[],null,['maneuverAction'=>$root,'roll'=>['mode'=>'physical','faces'=>array_fill(0,$pool,6)]]);
expect($s['pending'][$help]['roll']['difficulty']===1,'BUG-14 Help retains difficulty one');
echo "PASS BUG-14 Cover follows round difficulty and Help keeps its exception\n";

$s=fresh();
$root=submit($s,'u','move',['a'],'tackle');
$early=submit($s,'a','move',['u'],'quick-attack',['reactionTo'=>$root]);
refuses(function() use (&$s,$early) { submit($s,'u','move',['a'],'quick-attack',['reactionTo'=>$early]); },'numero di Reazione più alto');
$late=submit($s,'u','move',['a'],'feint',['reactionTo'=>$early]);
expect($s['pending'][$late]['reactionRoot']===$root,'BUG-16 Nested late action retains the main action');
refuses(function() use (&$s,$late) { submit($s,'a','move',['u'],'extreme-speed',['reactionTo'=>$late]); },'non può rispondere');
refuses(function() use (&$s,$root) { stage($s,$root); },'Risolvi prima le Reazioni');
refuses(function() use (&$s,$late) { stage($s,$late); },'Risolvi prima l’azione');
stage($s,$early);
finish($s,$early);
refuses(function() use (&$s,$late) { finish($s,$late,['decision'=>'fail']); },'Risolvi prima l’azione');
stage($s,$root);
finish($s,$root);
stage($s,$late);
$event=finish($s,$late);
expect($event['countsAction'] && $event['actionReaction']===$early,'BUG-16 late reaction after the root counts as an action');
$s=fresh();
$root=submit($s,'u','move',['a'],'tackle');
$late=submit($s,'a','move',['u'],'feint',['reactionTo'=>$root]);
stage($s,$root);
finish($s,$root);
stage($s,$late);
finish($s,$late);
echo "PASS BUG-16 mixed/nested phases, precedence and direct late reactions\n";

$s=fresh();
$id=submit($s,'u','move',[],'outrage',['tableTarget'=>'a','roll'=>['mode'=>'successes','successes'=>0]]);
$failed=finish($s,$id,['decision'=>'fail']);
expect($failed['countsAction'] && $s['closeout'][11]['furyAttempts']===1 && empty($s['closeout'][11]['fury']) && !confused($s),
    'BUG-17 first miss counts without activating Fury');
finish($s,submit($s,'u','pass'));
expect(!confused($s),'BUG-17 stopping after the first failed roll does not confuse');
$s=fresh();
$root=submit($s,'u','move',[],'outrage',['tableTarget'=>'a']);
$evade=submit($s,'a','evade',[],null,['reactionTo'=>$root]);
finish($s,$evade);
finish($s,$root);
expect(($s['closeout'][11]['fury'] ?? null)==='outrage','BUG-17 opposing dodge does not negate successful accuracy');
foreach (['pass','evade','otherMove','round','ko','switch','immune'] as $ending) {
    $s=fresh();
    attack($s);
    expect(($s['closeout'][11]['fury'] ?? null)==='outrage','BUG-17 successful accuracy activates Fury');
    if ($ending==='pass' || $ending==='immune') {
        if ($ending==='immune') $s['abilitySelections'][11]['ability']=['nameEn'=>'Own Tempo'];
        finish($s,submit($s,'u','pass'));
    } elseif (in_array($ending,['evade','otherMove'],true)) {
        $root=incoming($s);
        finish($s,submit($s,'u',$ending==='evade' ? 'evade' : 'clash',[], $ending==='evade' ? null : 'tackle',['reactionTo'=>$root]));
    } elseif ($ending==='round') {
        pokelar_battle_closeout_round($pdo,$s);
    } elseif ($ending==='ko') {
        pokelar_battle_apply_hp($pdo,11,-99,$s);
    } else {
        expect(pokelar_battle_escape_replacement($pdo,$s,$s['participants']['u'],'55')==='reserve','Replacement goes through the battle switch');
    }
    expect(empty($s['closeout'][11]['fury']) && confused($s)===($ending!=='immune'),'BUG-17 end on '.$ending);
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Sano' WHERE id=11");
    pokelar_battle_closeout_end_fury($pdo,$s,$s['participants']['u']);
    expect(!confused($s),'BUG-17 does not reapply confusion on '.$ending);
}
echo "PASS BUG-17 successful attack, initial miss, interruption, immunity, KO and switch\n";

$s=fresh();
$root=incoming($s);
finish($s,submit($s,'u','clash',[],'outrage',['reactionTo'=>$root]));
expect(empty($s['closeout'][11]['fury']) && !confused($s),'BUG-18 an isolated Clash does not activate Fury');
$s=fresh();
attack($s);
$root=incoming($s);
$clash=finish($s,submit($s,'u','clash',[],'outrage',['reactionTo'=>$root]));
expect($clash['countsAction'] && $s['closeout'][11]['furyAttempts']===2,'BUG-18 Clash is the second use');
expect(pokelar_battle_accuracy_minimum($pdo,1,$s,'u')===3,'BUG-18 Clash advances the round action counter');
refuses(function() use ($pdo,&$s,$root) {
    pokelar_battle_check_move_usage($pdo,1,$s,'u','move',null,$root);
},'ha già reagito in questo turno');
attack($s,'b');
expect(confused($s) && empty($s['closeout'][11]['fury']),'BUG-18 third use, with different target, ends Fury');
refuses(function() use (&$s) { submit($s,'u','move',[],'outrage',['tableTarget'=>'a']); },'sequenza di Furia');
$s=fresh();
attack($s);
attack($s,'b');
$root=incoming($s);
finish($s,submit($s,'u','clash',[],'outrage',['reactionTo'=>$root]));
expect(confused($s) && empty($s['closeout'][11]['fury']),'BUG-18 Clash can also close the chain as its third use');
$s=fresh();
for ($i=0;$i<4;$i++) log_action($s,['kind'=>'resolve','key'=>'u','decision'=>'confirm','countsAction'=>true,'actionKind'=>'skill']);
attack($s);
$root=incoming($s);
refuses(function() use (&$s,$root) {submit($s,'u','clash',[],'outrage',['reactionTo'=>$root]);},'cinque azioni');
echo "PASS BUG-18 Clash counts inside Fury, no initiation, target change and action limits\n";

$s=fresh();
$s['combatEffects']['a']['charge']=['rule'=>['outOfRange'=>['allowedMoves'=>['earthquake'],'vulnerable'=>true]]];
refuses(function() use (&$s) { submit($s,'u','grapple',['a']); },'fuori portata durante la carica');
expect(pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'earthquake']),
    'BUG-19 explicit move exception remains available');
$s=fresh();
$s['participants']['u']['outOfRange']=['a'];
refuses(function() use (&$s) { submit($s,'u','grapple',['a']); },'fuori portata');
$s=fresh();
$root=submit($s,'u','move',['a'],'tackle',['deferAccuracy'=>true]);
$s['participants']['ally']['outOfRange']=['u'];
refuses(function() use (&$s,$root) { submit($s,'ally','help-another',[],null,['maneuverAction'=>$root]); },'fuori portata');
$s=fresh();
$grapple=submit($s,'u','grapple',['a']);
$s['participants']['u']['outOfRange']=['a'];
refuses(function() use (&$s,$grapple) { finish($s,$grapple); },'fuori portata');
echo "PASS BUG-19 charge, Master range, indirect help and resolution recheck\n";


$s=fresh();
$s['participants']['a']['manualOutOfRange']=true;
$rules=pokelar_battle_move_rules($pdo,['id'=>11*1000+$ids['tackle']]);
expect(!in_array('a',pokelar_battle_target_candidates($pdo,$s,$s['participants']['u'],$rules,'single'),true),'B14 general exclusion');
expect(in_array('a',pokelar_battle_target_candidates($pdo,$s,$s['participants']['u'],$rules,'single',false,true),true),'Master preview eligible grant');
refuses(fn()=>pokelar_battle_target_access($s,$s['participants']['b'],$s['participants']['a']),'fuori portata');
pokelar_battle_target_access($s,$s['participants']['a'],$s['participants']['a']);
$s['combatEffects']['a']['charge']=['rule'=>['outOfRange'=>['allowedMoves'=>['thunder'],'vulnerable'=>true]]];
refuses(fn()=>pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'thunder']),'fuori portata');
expect(pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'thunder'],'a'),'Q2 grant preserves existing vulnerability');
refuses(fn()=>pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'tackle'],'a'),'fuori portata durante la carica');
$s['participants']['a']['manualOutOfRange']=false;
refuses(fn()=>pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'tackle']),'fuori portata durante la carica');
expect(pokelar_battle_target_access($s,$s['participants']['u'],$s['participants']['a'],['slug'=>'thunder']),'B15-16 clearing manual flag retains charge');
$s=fresh();$s['participants']['a']['manualOutOfRange']=true;
refuses(function()use(&$s){submit($s,'u','move',['a'],'tackle');},'fuori portata');
refuses(function()use(&$s,$pdo,$ids){pokelar_battle_submit($pdo,1,$s,$s['participants']['u'],['trainer_id'=>1],false,
    ['kind'=>'move','targets'=>['a'],'moveId'=>11*1000+$ids['tackle'],'manualRangeGrant'=>'a','roll'=>['mode'=>'successes','successes'=>10]],'unauthorized-grant');},'non autorizzata');
$id=submit($s,'u','move',['a'],'tackle',['manualRangeGrant'=>'a']);
expect($s['pending'][$id]['manualRangeGrant']==='a','B18 grant bound to one request');
stage($s,$id);$event=finish($s,$id);
expect($event['manualRangeGrant']==='a'&&$s['participants']['a']['manualOutOfRange']&&!isset($s['pending'][$id]),'B18 grant audited, flag preserved, pending consumed');
refuses(function()use(&$s){submit($s,'u','move',['a'],'tackle');},'fuori portata');
echo "PASS R01.4a B14-B19 Q2 manual range and single attack grant\n";


// R01.4b: the trainer is a distinct DB recipient, even if its numeric id
// could coincide with a Pokemon id. Reuse the ordinary accuracy/damage path.
$s=fresh();
$pdo->exec("UPDATE trainers SET hp_current=6,vitality=4,insight=3 WHERE id=2");
$s['participants']['human']=['key'=>'human','pokemonId'=>null,'trainerId'=>2,'sourceId'=>2,'isPlayer'=>true,'active'=>true,'inArena'=>false,'team'=>'B','name'=>'Allenatore esposto','kind'=>'trainer','modifiers'=>[]];
$rules=pokelar_battle_move_rules($pdo,['moveId'=>$ids['tackle']]);
expect(!in_array('human',pokelar_battle_target_candidates($pdo,$s,$s['participants']['u'],$rules,'single'),true),'B13 protected excluded');
refuses(function()use(&$s){submit($s,'u','move',['human'],'tackle');},'Bersaglio non disponibile');
$s['participants']['human']['inArena']=true;
expect(in_array('human',pokelar_battle_target_candidates($pdo,$s,$s['participants']['u'],$rules,'single'),true),'B10 exposed candidate');
expect(in_array('human',pokelar_battle_target_candidates($pdo,$s,$s['participants']['u'],$rules,'area'),true),'B12 area candidate');
$before=(int)$pdo->query('SELECT hp_current FROM trainers WHERE id=2')->fetchColumn();
$beforePokemon=(int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=22')->fetchColumn();
$id=submit($s,'u','move',['human'],'tackle');
stage($s,$id);
$staged=$s['pending'][$id]['damageByTarget']['human'];
expect($staged['details']['effect']===0,'Human is not assigned a Pokemon type');
$event=finish($s,$id);
expect(!empty($event['details']['humanTarget'])&&$event['applied']['after']===max(0,$before-$staged['damage']),'B10 human damage applied');
expect((int)$pdo->query('SELECT hp_current FROM trainers WHERE id=2')->fetchColumn()===$event['applied']['after'],'DB human HP');
expect((int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=22')->fetchColumn()===$beforePokemon,'No Pokemon HP write');
expect(empty($s['conditions']['human']),'Q3 no human condition persistence');
echo "PASS R01.4b B10/B12/B13 and Q3 ordinary human target isolation\n";


// COM31/35: independent transcription of the Corebook chart, not derived
// from the production chart. Exhaustive mono and two-type combinations.
$manual=json_decode(file_get_contents(__DIR__.'/manual-type-chart.json'),true,512,JSON_THROW_ON_ERROR);
$types=array_keys($manual);
expect(count($types)===18,'18 defensive types');
$checks=0;
foreach($types as $attack)foreach($types as $first)foreach(['',...$types] as $second){
    $expected=0;
    foreach(array_unique(array_filter([$first,$second])) as $type){
        if(in_array($attack,$manual[$type]['immune'],true)){$expected=null;break;}
        $expected+=(int)in_array($attack,$manual[$type]['weak'],true)-(int)in_array($attack,$manual[$type]['resist'],true);
    }
    expect(pokelar_type_modifier($attack,$first.'/'.$second)===$expected,'COM35 '.$attack.' vs '.$first.'/'.$second);$checks++;
}
foreach([null,-2,-1,0,1,2] as $effect)foreach(range(0,8) as $success)foreach(range(0,3) as $penalty){
    $n=max(0,$success-$penalty);
    $expected=$effect===null?0:($n===0?max(0,1+min(0,$effect)):max(0,$n+$effect));
    expect(pokelar_battle_damage_on_hit(['successes'=>$success,'conditionPenalty'=>$penalty],$effect)===$expected,'COM31 minimum precedes resistance');
}
expect(pokelar_battle_damage_on_hit(['successes'=>2,'conditionPenalty'=>1],pokelar_type_modifier('fighting','bug/flying'))===0,'Scyther case');
$trace=pokelar_battle_log_type_trace('fighting','bug/flying',[],false,-2);
$snap=pokelar_battle_log_type_snapshot($trace,-2,false,null);
expect(array_column($snap['contributions'],'modifier')===[-1,-1],'COM34 actual dual resistance snapshot');
expect(!isset(pokelar_battle_log_type_snapshot($trace,1,true,null)['contributions']),'Master override no misleading contributions');
echo "PASS COM31/35 chart ".$checks." combinations, minimum and snapshot\n";


// M6 authorization belongs to a particular trainer, encounter and subject.
$s=fresh();
$s['moduleGrants'][1]=['DEX'];
expect(!pokelar_battle_dex_granted($s,1,'a'),'Generic grant not migrated');
pokelar_battle_grant_dex($s,1,'a',22);
expect(pokelar_battle_dex_granted($s,1,'a')&&!pokelar_battle_dex_granted($s,1,'b')&&!pokelar_battle_dex_granted($s,2,'a'),'Exact target and trainer');
$s['moduleGrants']=[];$s['round']++;
expect(pokelar_battle_dex_granted($s,1,'a'),'Grant survives round');
$s['participants']['a']['active']=false;
expect(!pokelar_battle_dex_granted($s,1,'a'),'Inactive target denied');
$s['participants']['a']['active']=true;
expect(pokelar_battle_dex_granted($s,1,'a'),'Same subject returns');
$s['participants']['a']['pokemonId']=44;
expect(!pokelar_battle_dex_granted($s,1,'a'),'Replacement identity denied');
$s['participants']['a']['pokemonId']=22;$s['moduleRules']['DEX']='blocked';
expect(!pokelar_battle_dex_granted($s,1,'a'),'Blocked policy dominates');
echo "PASS M6 target/trainer/encounter DEX authorization\n";


// R01.5: projection prices use the same ledger as submit; no mutation.
$s=fresh();
$s['participants']['t']=['key'=>'t','kind'=>'trainer','active'=>true,'trainerId'=>1,'pokemonId'=>null,'inArena'=>false,'team'=>'A'];
$s['lineupChanges'][1]=1;
$before=$s;
$q=pokelar_battle_action_previews($s,$s['participants']['t'],[],42);
expect($s===$before&&$q['command']['available']&&$q['command']['actionCharges']===[],'Preview free command, read only');
expect($q['switch']['actionCharges']===[['key'=>'t','cost'=>1]]&&$q['switch']['revision']===42,'Preview partial free quota');
expect($q['medicine']['actionCharges']===[['key'=>'t','cost'=>1],['key'=>'u','cost'=>1]],'Preview double medicine payer');
expect(!pokelar_battle_action_previews($s,$s['participants']['t'],['t'=>5],42)['switch']['available'],'Preview budget denial');
$s['participants']['t']['inArena']=true;$s['activeKey']='t';
$q=pokelar_battle_action_previews($s,$s['participants']['t'],[],43);
expect($q['switch']['actionCharges']===[['key'=>'t','cost'=>2]]&&!$q['reach_cover']['available'],'Preview melee swap and missing cover');
expect(pokelar_battle_is_close_physical(['category'=>'Fisica'],[],[])===true,'Physical contact preview');
echo "PASS R01.5 canonical read-only cost preview\n";


// R01.6a: Grapple is opposed by either selected attribute; ties favor
// the defender and success holds the target without changing HP.
foreach (['str'=>'Forza','dex'=>'Destrezza'] as $attribute=>$formula) {
    $s=fresh();
    $id=submit($s,'u','grapple',['a'],null,['roll'=>['mode'=>'successes','successes'=>10]]);
    $event=finish($s,$id,['opposition'=>['a'=>['mode'=>'digital','attribute'=>$attribute]]]);
    expect($event['decision']==='confirm'&&$event['details']['opposition']['a']['formula']===$formula,'R01.6a selected digital opposition attribute');
    expect(($s['effects']['grapple:u']['protectedKey']??null)==='a','R01.6a successful Grapple blocks target');
    expect(pokelar_battle_maneuver_guard($pdo,$s,$s['participants']['u'])!==null,'R01.6a holder cannot act');
    expect((int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=22')->fetchColumn()===14,'R01.6a Grapple does not damage target');
    // Match the release operation in battle_routes; it is a free state change.
    unset($s['effects']['grapple:u']);
    expect(pokelar_battle_maneuver_guard($pdo,$s,$s['participants']['u'])===null,'R01.6a release removes action lock');
}
$s=fresh();
$id=submit($s,'u','grapple',['a'],null,['roll'=>['mode'=>'successes','successes'=>2]]);
$event=finish($s,$id,['opposition'=>['a'=>['mode'=>'successes','attribute'=>'dex','successes'=>2]]]);
expect($event['decision']==='fail'&&!isset($s['effects']['grapple:u']),'R01.6a tied Grapple resisted');
refuses(function()use(&$s){submit($s,'u','grapple',['a']);},'Manovra già utilizzata');
echo "PASS R01.6a Grapple resistance attributes, tie, lock, release and round limit\n";


// R01.6b: existing helpers have already contributed five dice;
// only one of the next helper's sixes can be granted.
$s=fresh();
$root=submit($s,'u','move',['a'],'tackle',['deferAccuracy'=>true]);
$s['pending'][$root]['maneuverHelp']=['prior-helper-1'=>3,'prior-helper-2'=>2];
$card=pokelar_battle_maneuver_card($pdo,$s,$s['participants']['ally']);
$pool=pokelar_battle_formula_pool($s['pending'][$root]['move']['accuracyFormula'],$card);
expect($pool>1,'R01.6b fixture rolls more than one die');
$help=submit($s,'ally','help-another',[],null,['maneuverAction'=>$root,'roll'=>['mode'=>'physical','faces'=>array_fill(0,$pool,6)]]);
$event=finish($s,$help);
expect($event['details']['helpDice']===1,'R01.6b log reports one actually granted die');
expect(array_sum($s['pending'][$root]['maneuverHelp'])===6&&count($s['pending'][$root]['maneuverHelp'])===3,'R01.6b state caps dice and preserves three helpers');

$s=fresh();
$root=incoming($s);
$cover=submit($s,'ally','cover-an-ally',['u'],null,['maneuverAction'=>$root]);
$event=finish($s,$cover);
expect($event['decision']==='confirm'&&$s['pending'][$root]['targets']===['ally'],'R01.6b cover redirects pending attack');
expect(($s['combatEffects']['u']['maneuverCover']??null)==='ally','R01.6b cover persists for later attacks');
pokelar_battle_cover_turn($s,'u');
expect(isset($s['combatEffects']['u']['maneuverCover']),'R01.6b covered ally turn does not remove protection');
pokelar_battle_cover_turn($s,'ally');
expect(!isset($s['combatEffects']['u']['maneuverCover']),'R01.6b protector next turn removes protection');
echo "PASS R01.6b Help Another cap and Cover an Ally duration\n";


// R01.6c: Ambush must be resolved before initiatives, not merely declared.
$s=fresh();
$id=submit($s,'u','ambush',['a']);
$setupEntry=[];
refuses(function()use(&$s,&$setupEntry,$pdo){
    pokelar_battle_configure_participant($pdo,$s,'draft',['initiative'=>9],'a',$s['participants']['a'],$setupEntry,true);
},'Imboscata');
expect(!isset($s['participants']['a']['initiative']),'R01.6c pending Ambush prevents initiative');
$s['participants']['a']['initiative']=9;
refuses(function()use(&$s,$id){
    finish($s,$id,['opposition'=>['a'=>['mode'=>'successes','successes'=>0]]]);
},'iniziativa è già stata registrata');
unset($s['participants']['a']['initiative']);
$event=finish($s,$id,['opposition'=>['a'=>['mode'=>'successes','successes'=>0]]]);
expect($event['decision']==='confirm'&&!$event['countsAction']&&$s['ambush']===['source'=>'u','target'=>'a'],'R01.6c successful Ambush is free');
$hit=submit($s,'u','move',['a'],'tackle');
refuses(function()use(&$s,$hit){submit($s,'a','evade',[],null,['reactionTo'=>$hit]);},'Imboscata');
stage($s,$hit);
expect(!finish($s,$hit)['countsAction'],'R01.6c opening attack does not spend regular round action');
refuses(function()use(&$s){submit($s,'u','move',['a'],'quick-attack');},'Imboscata');
$s=fresh();
$id=submit($s,'u','ambush',['a'],null,['roll'=>['mode'=>'successes','successes'=>2]]);
$event=finish($s,$id,['opposition'=>['a'=>['mode'=>'successes','successes'=>2]]]);
expect($event['decision']==='fail'&&!isset($s['ambush']),'R01.6c Ambush tie favors target');

// Stabilize: a queued request cannot be charged to an earlier hour.
// Use a direct resolution fixture so it works even when no campaign clock is configured.
$s=fresh();
$hour=pokelar_battle_campaign_hour($pdo);
$pending=['kind'=>'stabilize-an-ally','targets'=>['ally'],'maneuverHour'=>($hour??0)+1,
    'roll'=>['mode'=>'successes','successes'=>10,'difficulty'=>1,'automatic'=>0,'passed'=>true],'maneuverParent'=>null];
refuses(function()use(&$s,$pdo,$pending){
    pokelar_battle_maneuver_resolve($pdo,$s,$s['participants']['u'],$pending,[],['decision'=>'confirm','roll'=>$pending['roll']]);
},'Ora di campagna cambiata');
expect(!isset($s['combatEffects']['ally']['stabilized']),'R01.6c stale request does not stabilize');

// Struggle is typeless regardless of a stale or forged manual effectiveness override.
$s=fresh();
$id=submit($s,'u','struggle',['a'],null,['struggleCategory'=>'Fisica','struggleSkill'=>'Lotta']);
expect(!empty($s['pending'][$id]['move']['typelessManeuver']),'R01.6c Struggle remains a typeless maneuver');
$damage=pokelar_battle_stage_move_roll($pdo,1,$s,['pendingId'=>$id,'targetKey'=>'a',
    'effectOverride'=>'immune','roll'=>['mode'=>'successes','successes'=>1]],'roll_damage');
expect($damage['details']['effect']===0,'R01.6c no immunity override on Struggle');
finish($s,$id);
$s['turnSequence']++;
refuses(function()use(&$s){
    submit($s,'u','struggle',['a'],null,['struggleCategory'=>'Speciale','struggleSkill'=>'Canalizzare']);
},'già stata usata nel round');

// Flee: opponents may abstain, ties stop flight, and multi-participant
// withdrawal leaves other participants and the encounter in place.
$s=fresh();
$id=submit($s,'u','flee',[],null,['roll'=>['mode'=>'successes','successes'=>2]]);
$event=finish($s,$id,['opposition'=>['a'=>['mode'=>'successes','successes'=>2],'b'=>'pass'],'fleeOutcome'=>'withdraw']);
expect($event['decision']==='fail'&&$s['participants']['u']['active'],'R01.6c Flee tie prevents escape');
expect(empty($event['details']['locationExits']),'D15 failed flight emits no exit');
$s=fresh();
$id=submit($s,'u','flee');
$event=finish($s,$id,['opposition'=>['a'=>'pass','b'=>'pass'],'fleeOutcome'=>'withdraw']);
expect($event['decision']==='confirm'&&!$s['participants']['u']['active']&&$s['participants']['ally']['active']&&empty($event['details']['fleeEnd']),'R01.6c only fleeing participant withdraws');
expect($event['details']['locationExits']===[['key'=>'u','outcome'=>'fled']],'D15 successful flight emits explicit exit');
echo "PASS R01.6c Ambush order, stale stabilization, typeless Struggle and Flee opposition\n";


// R01.6d: one successful trainer flight recalls the whole deployed roster.
// No per-Pokémon turn, lineup fee or follow-up withdrawal request is needed.
function trainer_flight_fixture(): array {
    $s=fresh();
    $s['participants']['t']=['key'=>'t','kind'=>'trainer','active'=>true,'trainerId'=>1,
        'pokemonId'=>null,'inArena'=>false,'team'=>'A','name'=>'Allenatore'];
    return $s;
}
function trainer_flight(array &$s,array $opposition): array {
    global $pdo;
    $pending=['kind'=>'flee','targets'=>[],'maneuverParent'=>null,'maneuverHour'=>null,
        'roll'=>['mode'=>'successes','successes'=>3,'difficulty'=>1,'automatic'=>0,'passed'=>true]];
    return pokelar_battle_maneuver_resolve($pdo,$s,$s['participants']['t'],$pending,
        ['opposition'=>$opposition],['decision'=>'confirm','roll'=>$pending['roll'],'countsAction'=>true]);
}
$s=trainer_flight_fixture();
$input=pokelar_battle_maneuver_input($pdo,1,$s,$s['participants']['t'],
    ['stats'=>['dex'=>4],'skills'=>['athletic'=>2]],'flee',[],['roll'=>['mode'=>'successes','successes'=>3]]);
expect($input['roll']['passed'],'R01.6d trainer outside arena may flee on own Pokémon turn');
$s['activeKey']='a';
refuses(function()use(&$s,$pdo){
    pokelar_battle_maneuver_input($pdo,1,$s,$s['participants']['t'],
        ['stats'=>['dex'=>4],'skills'=>['athletic'=>2]],'flee',[],['roll'=>['mode'=>'successes','successes'=>3]]);
},'Attendi il turno');
$s=trainer_flight_fixture();
$event=trainer_flight($s,['a'=>'pass','b'=>'pass']);
expect($event['decision']==='confirm'&&$event['details']['recalledKeys']===['u','ally'],'R01.6d immediate recall of two owned Pokémon');
expect($event['details']['locationExits']===[['key'=>'u','outcome'=>'recalled'],['key'=>'ally','outcome'=>'recalled'],['key'=>'t','outcome'=>'fled']],'D15 recalls precede trainer exit');
expect(!$s['participants']['t']['active']&&!$s['participants']['u']['active']&&!$s['participants']['ally']['active']
    &&$s['participants']['a']['active']&&$s['participants']['b']['active']&&!$s['participants']['reserve']['active'],'R01.6d exact roster leaves');
expect(!empty($event['details']['fleeEnd'])&&empty($s['lineupChanges']),'R01.6d encounter ends when no opposing team remains, no lineup fees');
$s=trainer_flight_fixture();
$s['participants']['b']['team']='A';
$event=trainer_flight($s,['a'=>'pass']);
expect($event['decision']==='confirm'&&$s['participants']['b']['active']&&$s['participants']['a']['active']
    &&empty($event['details']['fleeEnd']),'R01.6d other trainers and teams continue');
$s=trainer_flight_fixture();
$event=trainer_flight($s,['a'=>['mode'=>'successes','successes'=>3],'b'=>'pass']);
expect($event['decision']==='fail'&&$s['participants']['t']['active']&&$s['participants']['u']['active']
    &&$s['participants']['ally']['active'],'R01.6d failed flight leaves whole team deployed');
echo "PASS R01.6d Trainer escape, full recall, failed escape and remaining teams\n";

// Refusals reserve one pending action without executing the requested order.
$pdo->exec("UPDATE trainers SET rank_label='Rookie' WHERE id=1; UPDATE trainer_pokemon SET rank_label='Ace',nature='Audace' WHERE id=11");
$s=fresh();$player=['role'=>'trainer','trainer_id'=>1];$master=['role'=>'master','trainer_id'=>null];
$order=['kind'=>'move','targets'=>['a'],'moveId'=>11000+$ids['tackle'],'deferAccuracy'=>true,'roll'=>['mode'=>'digital','pool'=>4]];
$before=$pdo->query('SELECT id,hp_current,will_current FROM trainer_pokemon ORDER BY id')->fetchAll();
$entry=pokelar_battle_submit($pdo,1,$s,$s['participants']['u'],$player,false,$order,'obedience-request');
expect(($s['pending']['obedience-request']['kind']??null)==='disobedience','High disobedience queued');
expect($s['pending']['obedience-request']['disobedience']['nature']==='Audace','Nature preserved');
expect(!isset($s['pending']['obedience-request']['roll'])&&!isset($s['lastMove']),'No roll or last move on refusal');
expect($before===$pdo->query('SELECT id,hp_current,will_current FROM trainer_pokemon ORDER BY id')->fetchAll(),'No resource consumption');
refuses(fn()=>pokelar_battle_decide_disobedience($pdo,1,$s,$player,['pendingId'=>'obedience-request','choice'=>'execute']),'Master');
expect(pokelar_battle_accuracy_minimum($pdo,1,$s,'u')===1,'Refusal does not count as an action');
$queued=$s;
$approved=pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'obedience-request','choice'=>'execute']);
expect($s['pending']['obedience-request']['kind']==='move'&&!isset($s['pending']['obedience-request']['roll']),'Approval reuses normal deferred move');
expect(empty($s['obedience']),'Approval does not grant round obedience');
expect(($approved['disobedienceDecision']??null)==='execute','Decision logged');
$s=$queued;
$lost=pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'obedience-request','choice'=>'lose']);
expect(!$s['pending']&&!empty($lost['countsAction']),'Lost action counted once');
log_action($s,$lost);
expect(pokelar_battle_accuracy_minimum($pdo,1,$s,'u')===2,'Lost action consumes exactly one action');
refuses(fn()=>pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'obedience-request','choice'=>'lose']),'non disponibile');
$s=fresh();
$pdo->exec("UPDATE trainer_pokemon SET rank_label='Standard' WHERE id=11");
refuses(fn()=>pokelar_battle_submit($pdo,1,$s,$s['participants']['u'],$player,false,$order,'loyalty-unrolled'),'Lealtà');
expect(!$s['pending'],'Missing loyalty roll is distinct from failure');
$s['obedience']['u']=false;
pokelar_battle_submit($pdo,1,$s,$s['participants']['u'],$player,false,$order,'loyalty-failed');
expect($s['pending']['loyalty-failed']['disobedience']['level']==='low','Failed loyalty queued');
$replacement=$order;$replacement['targets']=['b'];
pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'loyalty-failed','choice'=>'replace','replacement'=>$replacement]);
expect($s['pending']['loyalty-failed']['targets']===['b']&&$s['obedience']['u']===false,'Master retarget preserves failed loyalty');
echo "PASS disobedience queue, nature, no early rolls/resources, approval, loss, retarget and low loyalty distinction\n";
$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET rank_label='Ace' WHERE id=11");
$s['activeKey']='a';
$incoming=submit($s,'a','move',['u'],'tackle');
$react=['kind'=>'evade','reactionTo'=>$incoming,'targets'=>[],'roll'=>['mode'=>'successes','successes'=>5]];
$hp=$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn();
pokelar_battle_submit($pdo,1,$s,$s['participants']['u'],$player,false,$react,'refused-reaction');
expect($s['pending']['refused-reaction']['reactionTo']===$incoming&&!isset($s['pending'][$incoming]['responsesByTarget']['u']),'Reaction refusal does not execute defense');
$beforeDecision=$s;
pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'refused-reaction','choice'=>'execute']);
expect($s['pending']['refused-reaction']['kind']==='evade'&&$s['pending']['refused-reaction']['reactionTo']===$incoming,'Approved reaction stays attached to original attack');
expect($pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn()===$hp,'No premature reaction damage');
$s=$beforeDecision;
$lost=pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'refused-reaction','choice'=>'lose']);
expect($s['pending'][$incoming]['responsesByTarget']['u']===['kind'=>'noDefense','passed'=>false],'Lost defense resolves as no defense');
$s=$beforeDecision;unset($s['pending'][$incoming]);
refuses(fn()=>pokelar_battle_decide_disobedience($pdo,1,$s,$master,['pendingId'=>'refused-reaction','choice'=>'execute']),'non è più in attesa');
echo "PASS disobedient reactions, same-attack approval, no premature damage, loss and expired attack rejection\n";

// Run the campaign command pipeline inside the isolated database.
$pdo->exec("UPDATE trainers SET rank_label='Ace'; UPDATE trainer_pokemon SET rank_label='Standard',loyalty=5");
foreach (['average','maximum','standard'] as $mode) {
    $s=fresh();
    $s['combatRules']=['defenseMode'=>'separate','damageMode'=>$mode,'autoRoll'=>true,'autoPass'=>true,'actionLimit'=>1];
    $row=['id'=>1,'status'=>'active'];
    $user=['id'=>1,'role'=>'trainer','trainer_id'=>1];
    $pdo->beginTransaction();
    $digital=pokelar_digital_command(['action'=>'submit','key'=>'u','kind'=>'move','targets'=>['a'],'moveId'=>11000+$ids['tackle'],
        'requestId'=>bin2hex(random_bytes(12)),'roll'=>['mode'=>'successes','successes'=>100]]);
    $tmp=$s;
    pokelar_battle_record_step($pdo,$row,$tmp,$user,$digital);
    $roll=$tmp['pending'][$digital['requestId']]['roll'];
    expect($roll['mode']==='digital'&&count($roll['faces'])===$roll['pool']&&$roll['pool']>0,'Precisione digitale');
    $pdo->rollBack();
    $pdo->beginTransaction();
    $tmp=$s;
    $attackId=submit($tmp,'u','move',['a'],'tackle');
    $tmp['pending'][$attackId]['declinedFate']=true;
    $evadeId=submit($tmp,'a','evade',[],null,['reactionTo'=>$attackId,'roll'=>['mode'=>'digital']]);
    $tmp['pending'][$evadeId]['declinedFate']=true;
    pokelar_battle_continue($pdo,$row,$tmp,$user,['action'=>'submit'],[]);
    expect(!$tmp['pending']&&pokelar_round_counts($pdo,1,$tmp)['a']===1,$tmp['autoNotice']??'Reazione');
    $pdo->rollBack();
    $pdo->beginTransaction();
    $pid=submit($s,'u','move',['a'],'tackle',['roll'=>['mode'=>'successes','successes'=>3]]);
    $probe=$s['pending'][$pid];
    $probe['roll']['successes']=1;
    expect(!pokelar_auto_fate($pdo,$s,$probe),'Nessuna domanda su successo ordinario');
    $probe['roll']['difficulty']=3;
    $probe['roll']['passed']=false;
    expect(!pokelar_auto_fate($pdo,$s,$probe),'Due successi mancanti');
    $probe['roll']['difficulty']=2;
    expect(pokelar_auto_fate($pdo,$s,$probe),'Precisione recuperabile');
    $probe['kind']='evade';
    expect(pokelar_auto_fate($pdo,$s,$probe),'Reazione recuperabile');
    $probe['fatePrompt']=false;
    expect(!pokelar_auto_fate($pdo,$s,$probe),'Tiro non prenotato');
    pokelar_battle_continue($pdo,$row,$s,$user,['action'=>'submit'],[]);
    expect(!empty($s['pending'][$pid]['askFate']),'Volontà');
    foreach ([['action'=>'decline_fate','pendingId'=>$pid],['action'=>'submit','key'=>'a','kind'=>'noDefense','reactionTo'=>$pid]] as $body){
        $body['requestId']=bin2hex(random_bytes(12));
        if($body['action']==='submit')$user['trainer_id']=2;
        $event=pokelar_battle_record_step($pdo,$row,$s,$user,$body);
        pokelar_battle_continue($pdo,$row,$s,$user,$body,$event);
        expect(empty($s['autoNotice']),$s['autoNotice']??'');
    }
    expect(!$s['pending'],'Risoluzione automatica');
    $logs=$pdo->query("SELECT data_json FROM battle_events ORDER BY id")->fetchAll(PDO::FETCH_COLUMN);
    $damage=null;
    foreach($logs as $log) $damage=json_decode($log,true)['details']['damageRoll']??$damage;
    expect($damage!==null,'Registro danni');
    if($mode!=='standard')expect(!$damage['faces']&&$damage['successes']===($mode==='maximum'?$damage['pool']:intdiv($damage['pool']+1,2)),'Successi deterministici');
    foreach(['a','ally','b'] as $key){
        $body=['action'=>'finish_actions','key'=>$key,'round'=>1,'requestId'=>bin2hex(random_bytes(12))];
        $user['trainer_id']=$s['participants'][$key]['trainerId'];
        $event=pokelar_battle_record_step($pdo,$row,$s,$user,$body);
        pokelar_battle_continue($pdo,$row,$s,$user,$body,$event);
    }
    expect($s['round']===2&&empty($s['finishedActions']),$s['autoNotice']??'Nuovo round');
    $pdo->rollBack();
}
echo "PASS combat rules\n";
