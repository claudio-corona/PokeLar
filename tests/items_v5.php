<?php
declare(strict_types=1);

set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
]);
if (!(int)$pdo->query('SELECT @@skip_networking')->fetchColumn()) exit(2);

function expect(bool $value,string $label): void
{
    if (!$value) throw new RuntimeException($label);
}
function refuses(callable $action,string $label): void
{
    try { $action(); } catch (DomainException) { return; }
    throw new RuntimeException($label);
}
function fresh(): array
{
    global $members;
    return ['round'=>1,'turnSequence'=>0,'activeKey'=>'p','participants'=>$members,
        'pending'=>[],'effects'=>[],'moduleRules'=>[],'healing'=>[]];
}
function submit_item(array &$state,int $inventory,int $quantity=1,int $successes=10): string
{
    global $pdo;
    $request = bin2hex(random_bytes(16));
    pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],['trainer_id'=>1],true,
        ['kind'=>'item','inventoryId'=>$inventory,'quantity'=>$quantity,'targets'=>['p'],
            'roll'=>['mode'=>'successes','successes'=>$successes]],$request);
    return $request;
}
function event_log(array $state,array $event): void
{
    global $pdo;
    $pdo->prepare('INSERT INTO battle_events(battle_id,round_number,request_id,actor_user_id,data_json) VALUES(1,?,?,1,?)')
        ->execute([$state['round'],bin2hex(random_bytes(16)),json_encode($event,JSON_THROW_ON_ERROR)]);
}
function finish(array &$state,string $id,array $body=[]): array
{
    global $pdo;
    $snapshot = $state;
    $pdo->beginTransaction();
    try {
        $event = pokelar_battle_resolve($pdo,$state,$body+['pendingId'=>$id],'active',1);
        event_log($state,$event);
        $pdo->commit();
        return $event;
    } catch (Throwable $e) {
        $pdo->rollBack();
        $state = $snapshot;
        throw $e;
    }
}
function equip(int $pokemon,int $item,?int $row=null): void
{
    global $pdo;
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=(SELECT name FROM items WHERE id=?),held_inventory_id=? WHERE id=?')
        ->execute([$item,$item,$row,$pokemon]);
}
function hp(int $id,int $value): void
{
    global $pdo;
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?')->execute([$value,$id]);
}
function status_keys(PDO $pdo,int $id): array
{
    $q = $pdo->prepare('SELECT status_condition FROM trainer_pokemon WHERE id=?');
    $q->execute([$id]);
    return array_map('pokelar_battle_status_key',pokelar_battle_statuses($q->fetchColumn()));
}
function stock(int $id): int
{
    global $pdo;
    $q = $pdo->prepare('SELECT quantity FROM trainer_inventory WHERE id=?');
    $q->execute([$id]);
    return (int)$q->fetchColumn();
}

$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type,rank_label,hp_current,insight) VALUES
    (1,'PG','Giocatore','PG','Rookie',5,4),(2,'P2','Secondo','PG','Rookie',5,4)");
$pdo->exec("INSERT INTO app_users(id,email,role,status,trainer_id) VALUES(1,'master@example.test','master','active',1)");
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Strumenti v5','active','{}')");
$members = [];
foreach (['t'=>null,'p'=>11,'a'=>22,'b'=>33] as $key=>$id) {
    $trainer = in_array($key,['p','t'],true) ? 1 : 2;
    if ($id) {
        $pdo->prepare("INSERT INTO trainer_pokemon(id,trainer_id,name,types,hp_current,hp_base,will_current,rank_label,stats_json,loyalty)
            VALUES(?,?,?,'Normale',8,8,7,'Rookie',?,4)")
            ->execute([$id,$trainer,$key,'{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}']);
    }
    $members[$key] = ['key'=>$key,'name'=>$key,'publicName'=>$key,'pokemonId'=>$id,'trainerId'=>$trainer,
        'team'=>$trainer===1 ? 'A' : 'B','active'=>true,'isPokemon'=>$id!==null,'isPlayer'=>true,'modifiers'=>[]];
}
$fixture = json_decode(file_get_contents(__DIR__.'/fixtures/items_v5.json'),true,512,JSON_THROW_ON_ERROR);
foreach ($fixture as $record) {
    expect(pokelar_item_validate_definition($record['profile'])===$record['profile'],'Contratto SQL '.$record['id']);
    $pdo->prepare("INSERT INTO items(id,slug,name,category,is_consumable,effect_definitions_json) VALUES(?,?,?,'Strumenti',?,?)")
        ->execute([$record['id'],$record['slug'],ucfirst($record['slug']),$record['isConsumable'],json_encode($record['profile'])]);
}
$invalid = $fixture[2]['profile'];
$invalid['effects'][0]['remainingHp'] = 2;
refuses(fn()=>pokelar_item_validate_definition($invalid),'Valore Focalnastro alterato');
$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,section,slot_index,item_name,quantity) VALUES
    (301,1,'TASCA',1,'Iperpozione',4),(302,1,'TASCA',2,'Pozione Max',2),
    (303,1,'TASCA',3,'Ricarica Totale',2),(304,1,'TASCA',4,'Cura Totale',2)");

$state = fresh();
$id = submit_item($state,301,1,0);
expect($state['pending'][$id]['key']==='t' && $state['pending'][$id]['actionKey']==='p','Identità e costo separati');
expect($state['pending'][$id]['roll']['formula']==='Acume + Medicina','Medicina invariata');
expect($state['pending'][$id]['actionCharges']===[['key'=>'t','cost'=>1],['key'=>'p','cost'=>1]],'R01.2 doppio pagatore');
expect(pokelar_battle_accuracy_minimum($pdo,1,$state,'p')===2 && pokelar_battle_accuracy_minimum($pdo,1,$state,'t')===2,'Costo pendente su entrambi');
refuses(fn()=>pokelar_battle_check_move_usage($pdo,1,$state,'p','move',null),'Attacco dopo prenotazione strumento');
pokelar_battle_check_move_usage($pdo,1,$state,'p','evade',null,'incoming-fixture');
$failure = finish($state,$id,['decision'=>'fail']);
expect($failure['countsAction'] && $failure['actionKey']==='p' && $failure['actionCharges']===[['key'=>'t','cost'=>1],['key'=>'p','cost'=>1]] && stock(301)===4,'Fallimento consuma entrambe le azioni, non la dose');
refuses(fn()=>submit_item($state,301),'Seconda azione nello stesso turno');
refuses(fn()=>pokelar_battle_check_move_usage($pdo,1,$state,'p','grapple',null),'Manovra dopo lo strumento');
$state['turnSequence']++;
$id = submit_item($state,301);
expect($state['pending'][$id]['roll']['difficulty']===2,'Difficoltà progressiva dell’Allenatore');
$cancel=finish($state,$id,['decision'=>'cancel']);
expect(!$cancel['countsAction']&&$cancel['actionCharges']===[],'Annullamento gratuito');
expect(pokelar_battle_accuracy_minimum($pdo,1,$state,'t')===2&&pokelar_battle_accuracy_minimum($pdo,1,$state,'p')===2,'Annullamento libera entrambe le prenotazioni');
$state['participants']['t']['inArena'] = true;
$state['activeKey'] = 't';
$id = submit_item($state,301);
expect($state['pending'][$id]['actionKey']==='t' && $state['pending'][$id]['actionCharges']===[['key'=>'t','cost'=>1]] && $state['pending'][$id]['roll']['difficulty']===2,'Costo in campo all’Allenatore');
finish($state,$id,['decision'=>'cancel']);
$state['activeKey'] = 'p';
$state['participants']['t']['inArena'] = false;
for ($i=0;$i<4;$i++) event_log($state,['kind'=>'resolve','key'=>'p','decision'=>'confirm','countsAction'=>true,'actionTurn'=>-1]);
refuses(fn()=>submit_item($state,301),'Limite cinque azioni Pokémon');
$pdo->exec('DELETE FROM battle_events');
$state=fresh();
for($i=0;$i<5;$i++)event_log($state,['kind'=>'resolve','key'=>'t','decision'=>'confirm','countsAction'=>true,'actionTurn'=>-1]);
refuses(fn()=>submit_item($state,301),'Limite cinque azioni Allenatore');
$counts=[];
pokelar_battle_count_resolution($counts,['kind'=>'resolve','key'=>'t','decision'=>'confirm','countsAction'=>true,'actionCharges'=>[]]);
expect($counts===[],'Evento esplicitamente gratuito non usa fallback');
pokelar_battle_count_resolution($counts,['kind'=>'resolve','key'=>'t','decision'=>'confirm','countsAction'=>true,'actionCost'=>2]);
expect($counts===['t'=>2],'Evento legacy preservato');
expect(pokelar_battle_count_pending_actions(['pending'=>[['kind'=>'held','key'=>'p']]],[])===[],'Bacca tenuta gratuita');
echo "PASS costo, azione pendente e risolta, annullamento, Medicina, manovre e limite\n";

$pdo->exec('DELETE FROM battle_events');
$state=fresh();
$command=['kind'=>'command','targets'=>[],'note'=>'Ordine al Pokémon'];
for($i=0;$i<5;$i++)event_log($state,['kind'=>'resolve','key'=>'t','decision'=>'confirm','countsAction'=>true]);
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],['trainer_id'=>1],true,$command,'free-command');
expect($state['pending']['free-command']['actionCharges']===[]&&pokelar_battle_accuracy_minimum($pdo,1,$state,'t')===6,'E01 comando gratuito a budget esaurito');
$ev=finish($state,'free-command',['countsAction'=>true]);
expect(!$ev['countsAction']&&$ev['actionCharges']===[],'Il client non può addebitare un comando gratuito');
$state['participants']['t']['inArena']=true;$state['activeKey']='t';
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],['trainer_id'=>1],true,$command,'full-command'),'E03 budget esaurito');
$pdo->exec('DELETE FROM battle_events');
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],['trainer_id'=>1],true,$command,'paid-command');
expect(pokelar_battle_accuracy_minimum($pdo,1,$state,'t')===2,'Prenotazione comando in mischia');
$ev=finish($state,'paid-command',['countsAction'=>false]);
expect($ev['countsAction']&&$ev['actionCharges']===[['key'=>'t','cost'=>1]],'E02 comando pagato anche con checkbox falsa');
$state['activeKey']='p';
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],['trainer_id'=>1],true,$command,'wrong-turn-command'),'Comando in mischia fuori turno');
$pdo->exec('DELETE FROM battle_events');
$state=fresh();
expect(pokelar_battle_deploy_quote($state,$state['participants']['t'])===[],'Prima operazione gratuita');
$state['lineupChanges'][1]=1;
$state['pending']['first']=['id'=>'first','kind'=>'deploy','trainerId'=>1,'key'=>'t','lineupOperations'=>1,'actionCharges'=>[]];
$charges=pokelar_battle_deploy_quote($state,$state['participants']['t']);
expect($charges===[['key'=>'t','cost'=>1]],'E19 ultima operazione gratuita prenotata una volta');
expect(pokelar_battle_deploy_quote($state,$state['participants']['t'],false)===[],'Quota dopo risoluzione o cancellazione da ricalcolare');
$state['pending']['first']['lineupOperations']=null;
refuses(fn()=>pokelar_battle_deploy_quote($state,$state['participants']['t']),'Formazione legacy in attesa non combinabile');
$state['pending']=[];
$state['participants']['t']['inArena']=true;$state['activeKey']='t';
expect(pokelar_battle_deploy_quote($state,$state['participants']['t'])===[['key'=>'t','cost'=>1]],'Schieramento in mischia paga anche a quota inutilizzata');
echo "PASS R01.2b comandi E01-E03 e quotazione schieramento E19 (pura)\n";

$pdo->exec('DELETE FROM battle_events');
$state=fresh();
$state['participants']['t']['kind']='trainer';
$state['participants']['p']['kind']='pokemon';
// A second owned Pokémon, absent from the battle roster.
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,types,hp_current,hp_base,will_current,rank_label,stats_json,loyalty) VALUES(44,1,'Reserve fixture','Normale',8,8,7,'Rookie','{\"str\":4,\"dex\":4,\"vit\":4,\"spe\":4,\"ins\":4}',4)");
$state['abilitySelections'][44]=['ability'=>['id'=>444,'name'=>'Fixture ability','isActive'=>true]];
$actor=['trainer_id'=>1];
$swap=['kind'=>'switch','recallKey'=>'p','deployPokemonId'=>44];
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,['kind'=>'withdraw','recallKey'=>'a'],'foreign-recall'),'E18 richiamo altrui');
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,['kind'=>'withdraw'],'missing-recall'),'Richiamo esplicito obbligatorio');
$state['lineupChanges'][1]=1;
$state['participants']['t']['inArena']=true;$state['activeKey']='t';
for($i=0;$i<4;$i++)event_log($state,['kind'=>'resolve','key'=>'t','decision'=>'confirm','countsAction'=>true]);
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$swap,'too-expensive'),'E15 costo cambio oltre cinque');
expect($state['pending']===[]&&$state['participants']['p']['active'],'Nessuna modifica alla formazione rifiutata');
$pdo->exec('DELETE FROM battle_events');
$state['participants']['t']['inArena']=false;$state['activeKey']='p';
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$swap,'paid-swap');
expect($state['pending']['paid-swap']['actionCharges']===[['key'=>'t','cost'=>1]],'E13 cambio dopo prima operazione');
finish($state,'paid-swap',['decision'=>'cancel']);
expect($state['lineupChanges'][1]===1&&$state['participants']['p']['active'],'Cancellazione preserva quota e Pokémon');
$state['lineupChanges'][1]=0;
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$swap,'free-swap');
expect($state['pending']['free-swap']['actionCharges']===[],'E12 cambio gratuito due operazioni');
$event=finish($state,'free-swap',['withdraw'=>false,'activate'=>false]);
$entered=$event['details']['enteringKey'];
expect($state['participants']['t']['active']&&!$state['participants']['p']['active']&&$state['participants']['a']['active'],'E16 disattivato solo il Pokémon scelto');
expect($state['participants'][$entered]['pokemonId']===44&&$state['participants'][$entered]['readyRound']===2&&$state['participants'][$entered]['active'],'E17 ingresso dal roster, pronto round successivo');
expect($state['lineupChanges'][1]===2&&$event['actionCharges']===[],'Quota consumata una sola volta');
$pdo->exec('DELETE FROM battle_events');
$pdo->exec('DELETE FROM trainer_pokemon WHERE id=44');
echo "PASS R01.2c richiamo esplicito, costo, cancellazione e sostituzione DB reale\n";

$pdo->exec('DELETE FROM battle_events');
$state=fresh();
$state['participants']['t']['inArena']=true;
$state['activeKey']='t';
$actor=['trainer_id'=>1];
$cover=['kind'=>'search_cover','targets'=>[]];
$reach=['kind'=>'reach_cover','targets'=>[]];
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$reach,'cover-missing'),'C03 riparo non individuato');
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$cover,'cover-fail');
$ev=finish($state,'cover-fail',['coverRoll'=>['mode'=>'successes','difficulty'=>2,'successes'=>0]]);
expect($ev['decision']==='fail'&&$ev['countsAction']&&!isset($state['participants']['t']['coverLocated']),'C02 ricerca fallita costa 1');
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$cover,'cover-find');
$ev=finish($state,'cover-find',['coverRef'=>'Roccia A','coverRoll'=>['mode'=>'successes','difficulty'=>1,'successes'=>1]]);
expect($ev['decision']==='confirm'&&$ev['countsAction']&&$state['participants']['t']['inArena']&&$state['participants']['t']['coverLocated']==='Roccia A','C01 ricerca riuscita ancora in mischia');
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$reach,'cover-reach');
$ev=finish($state,'cover-reach');
expect($ev['countsAction']&&!$state['participants']['t']['inArena']&&$state['participants']['t']['coverRef']==='Roccia A'&&!isset($state['participants']['t']['coverLocated']),'C04 raggiungimento protetto');
expect($state['activeKey']!=='t'&&!pokelar_battle_has_ordinary_turn($state['participants']['t']),'Nessun turno ordinario protetto');
$state['participants']['t']['pendingArena']=true;
pokelar_battle_apply_zone_boundary($state);
expect($state['participants']['t']['inArena']&&!isset($state['participants']['t']['coverRef']),'C05 abbandono al confine');
$state['participants']['t']['inArena']=false;
$state['participants']['t']['coverRef']='Roccia B';
$state['participants']['t']['pendingArena']=true;
pokelar_battle_invalidate_integral_cover($state,'Roccia B');
expect($state['participants']['t']['inArena']&&!isset($state['participants']['t']['coverRef'],$state['participants']['t']['pendingArena'])&&!pokelar_battle_has_ordinary_turn($state['participants']['t']),'C06/Q1 esposizione immediata, turno differito');
pokelar_battle_apply_zone_boundary($state);
expect(pokelar_battle_has_ordinary_turn($state['participants']['t']),'Q1 turno disponibile dal round successivo');
$pdo->exec('DELETE FROM battle_events');
echo "PASS R01.3 copertura integrale C01-C06 e Q1\n";

$pdo->exec('DELETE FROM battle_events');
$state = fresh();
hp(11,0);
$card = pokelar_battle_card($pdo,$state,11);
$state['combatEffects']['p']['lethalHp'] = $card['hpMax']-1;
$id = submit_item($state,301,3);
$entry = finish($state,$id);
expect($entry['applied']['after']===0 && $entry['details']['woundTreatment']===['normal'=>1,'lethal'=>1],'KO: dosi normali e letali');
expect(isset($state['combatEffects']['p']['stabilized']) && $state['healing']['p']===2,'Stabilizzato, rimane KO');
expect((int)$pdo->query('SELECT used_count FROM trainer_inventory WHERE id=301')->fetchColumn()===3,'Dosi registrate');
expect((int)$pdo->query("SELECT JSON_CONTAINS_PATH(battle_profile_json,'one','$.potionStabilization') FROM trainer_pokemon WHERE id=11")->fetchColumn()===1,'Trattamento persistito');
refuses(fn()=>finish($state,$id),'Replay della risoluzione già rimossa');
expect((int)$pdo->query('SELECT used_count FROM trainer_inventory WHERE id=301')->fetchColumn()===3,'Nessuna dose aggiuntiva');
echo "PASS pozione su KO, due tipi di ferite, stabilizzazione persistente e replay\n";

$pdo->exec('DELETE FROM battle_events');
$pdo->exec("INSERT INTO campaign_config(id,campaign_hour) VALUES('master',NULL) ON DUPLICATE KEY UPDATE campaign_hour=NULL");
$state = fresh();
hp(11,1);
$id = submit_item($state,302);
refuses(fn()=>finish($state,$id),'Tempo obbligatorio per Pozione Max');
expect(stock(302)===2,'Nessun consumo senza tempo');
$pdo->exec("UPDATE campaign_config SET campaign_hour=16 WHERE id='master'");
$entry = finish($state,$id);
expect($entry['applied']['after']>1 && pokelar_campaign_heal_block($pdo,11)===24,'Cura prima del blocco');
pokelar_battle_finish_encounter($pdo,$state,1,['outcome'=>'Verifica fine lotta']);
$pdo->exec("UPDATE battle_encounters SET status='ended' WHERE id=1");
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(2,'Nuova lotta','active','{}')");
$state = fresh();
hp(11,1);
expect(pokelar_battle_apply_hp($pdo,11,4,$state)['after']===1,'Nuova lotta, cura bloccata');
expect(pokelar_battle_v6_heal($pdo,$state,$members['p'],2)['delta']===0,'Blocco sulla mossa curativa');
$pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento, Confusione' WHERE id=11");
$row = $pdo->query('SELECT * FROM trainer_pokemon WHERE id=11')->fetch();
$medicine = $pdo->query('SELECT * FROM trainer_inventory WHERE id=303')->fetch();
$pdo->beginTransaction();
pokelar_use_medicine($pdo,$medicine,pokelar_item_medicine('Ricarica Totale'),$row,true,1,false);
$pdo->commit();
expect(in_array('confusion',status_keys($pdo,11),true) && !in_array('poison',status_keys($pdo,11),true),'Ricarica Totale cura lo stato senza togliere la Confusione');
expect((int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn()===1,'Ricarica non scavalca il blocco');
$pdo->exec("UPDATE battle_encounters SET status='ended' WHERE id=2");
$rev = (int)$pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn();
pokelar_campaign_change($pdo,['day'=>1,'phase'=>0,'expectedRevision'=>$rev]);
expect(pokelar_campaign_heal_block($pdo,11)===null && pokelar_battle_apply_hp($pdo,11,1,$state)['after']===2,'Sblocco al confine del giorno');
$pdo->exec('DELETE FROM battle_events');
$pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento, Confusione' WHERE id=11");
finish($state,submit_item($state,304));
expect(in_array('confusion',status_keys($pdo,11),true) && !in_array('poison',status_keys($pdo,11),true),'Cura Totale in lotta');
expect(pokelar_battle_berry_rule('Baccakaki')['conditions']===['confusion'] &&
    pokelar_battle_berry_rule('Baccalum')['conditions']===POKELAR_V6_AILMENTS,'Contratti Bacche immutati');
echo "PASS blocco persistente, inizio giorno, cure di stato in Borsa e in lotta\n";

$pdo->exec("UPDATE trainer_pokemon SET hp_current=5,status_condition='Sano'");
$state = fresh();
equip(11,108);
equip(22,109);
pokelar_battle_entry_abilities($pdo,$state,[]);
expect(in_array('burn',status_keys($pdo,11),true) && in_array('poison',status_keys($pdo,22),true),'Sfere al primo ingresso');
pokelar_battle_entry_abilities($pdo,$state,$state['participants']);
expect(!in_array('majorBurn',status_keys($pdo,11),true) && !in_array('toxic',status_keys($pdo,22),true),'Nessuna escalation a ogni elaborazione');
$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sano',types='Fuoco' WHERE id=11");
pokelar_battle_entry_abilities($pdo,$state,[]);
expect(!in_array('burn',status_keys($pdo,11),true),'Immunità Fuoco');
$pdo->exec("UPDATE trainer_pokemon SET types='Normale' WHERE id=11");
$state['itemEmbargo']['pokemon'][11] = true;
pokelar_battle_entry_abilities($pdo,$state,[]);
expect(!in_array('burn',status_keys($pdo,11),true),'Divieto sopprime l’ingresso');
unset($state['itemEmbargo']);
pokelar_battle_entry_abilities($pdo,$state,[]);
expect(in_array('burn',status_keys($pdo,11),true),'Ingresso successivo riapplica');
echo "PASS sfere, immunità, rientro e soppressione\n";

$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity) VALUES
    (310,1,110,'TASCA',10,'Focalnastro',1),(311,1,110,'TASCA',11,'Focalnastro',1),
    (312,1,135,'TASCA',12,'Golaspray',1),(313,2,137,'TASCA',13,'Vulneropolizza',1)");
$state = fresh();
equip(11,110,310);
hp(11,3);
$hit = pokelar_battle_apply_hp($pdo,11,-8,$state,true,false,false,0,0);
expect($hit['after']===1 && stock(310)===0 && stock(311)===1,'Focalnastro a PS parziali: esemplare esatto');
unset($state['heldOverrides'][11]);
equip(11,110,311);
expect(pokelar_battle_apply_hp($pdo,11,-8,$state,true,false,false,0,0)['after']===0 && stock(311)===1,'Una volta per esemplare Pokémon a lotta');
$state = fresh();
hp(11,2);
expect(pokelar_battle_apply_hp($pdo,11,-2,$state)['after']===0 && stock(311)===1,'Il danno indiretto non innesca Focalnastro');
hp(11,4);
equip(11,130);
$card = pokelar_battle_card($pdo,$state,11);
$card['types'] = 'Volante/Acciaio';
$move = ['type'=>'Terra','category'=>'Fisica'];
$immune = null;
expect(pokelar_battle_attack_effect($move,$card,[],$immune)===1,'Facilsaglio: componente immune neutralizzata, debolezza conservata');
$card['abilities'] = [['name'=>'Levitazione','isActive'=>true]];
expect(pokelar_battle_attack_effect($move,$card,[],$immune)===null && $immune==='Levitazione','Facilsaglio rispetta Levitazione');

$state = fresh();
equip(22,137,313);
hp(22,6);
$hit = pokelar_battle_apply_hp($pdo,22,-1,$state,true,false,false,0,1);
expect($hit['after']===5 && stock(313)===0,'Vulneropolizza dopo danno superefficace');
expect($state['statEffects']['a']['str']['up']['amount']===1 && $state['statEffects']['a']['spe']['up']['amount']===1,'Bonus di scena, non di base');
expect(pokelar_item_v5_trigger($pdo,$state,$members['a'],pokelar_battle_card($pdo,$state,22),'onSuperEffectiveHitStats')===null,'Nessun replay/bonus duplicato');
echo "PASS Focalnastro, Facilsaglio e Vulneropolizza\n";

$pdo->exec("INSERT INTO moves(id,slug,name_it,move_type,category,power,properties_text) VALUES(59100,'fixture-sound','Sonora di prova','Normale','Supporto','--','Sonora')");
$state = fresh();
equip(11,135,312);
hp(11,6);
$make = static fn(array $targets): array => ['kind'=>'move','key'=>'p','trainerId'=>1,'id'=>'sound','targets'=>$targets,
    'originalTargets'=>$targets,'label'=>'Sonora di prova','roll'=>pokelar_battle_roll(['mode'=>'successes','difficulty'=>1,'successes'=>5]),
    'move'=>['id'=>59100,'moveId'=>59100,'name'=>'Sonora di prova','type'=>'Normale','category'=>'Supporto']];
$state['pending']['sound'] = $make(['a']);
finish($state,'sound',['decision'=>'fail']);
expect(stock(312)===1 && empty($state['statEffects']['p']['spe']),'Golaspray non scatta sul fallimento');
$state['pending']['sound'] = $make(['a','b']);
finish($state,'sound',['targetKey'=>'a']);
finish($state,'sound',['decision'=>'cancel']);
expect(stock(312)===1 && empty($state['statEffects']['p']['spe']),'Golaspray non scatta su azione annullata');
$state['pending']['sound'] = $make(['a','b']);
finish($state,'sound',['targetKey'=>'a']);
expect(stock(312)===1 && empty($state['statEffects']['p']['spe']),'Golaspray attende l’ultimo bersaglio');
finish($state,'sound',['targetKey'=>'b']);
expect(stock(312)===0 && $state['statEffects']['p']['spe']['up']['amount']===1,'Golaspray su supporto Sonora, una sola volta');
echo "PASS Golaspray: Sonora di Supporto, fallimento e multibersaglio\n";

$pdo->exec("UPDATE trainer_pokemon SET hp_current=1,status_condition='Avvelenamento, Confusione' WHERE id=11");
$row = $pdo->query('SELECT * FROM trainer_pokemon WHERE id=11')->fetch();
$stockRow = pokelar_locked_use_item($pdo,1,303);
$request = ['inventoryId'=>303,'pokemonId'=>11,'revision'=>pokelar_item_revision($stockRow),
    'requestId'=>'11111111-1234-1234-1234-111111111111'];
$actor = $pdo->query('SELECT * FROM app_users WHERE id=1')->fetch();
$first = pokelar_use_item($pdo,$actor,$request);
$replay = pokelar_use_item($pdo,$actor,$request);
expect($first===$replay && stock(303)===0,'Replay della Borsa restituisce la ricevuta e non ricomincia l’effetto');
expect(pokelar_campaign_heal_block($pdo,11)===48,'Ricarica Totale applica il blocco dopo la propria cura');
expect((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE request_id='11111111-1234-1234-1234-111111111111'")->fetchColumn()===1,'Una sola registrazione temporale');
expect(in_array('confusion',status_keys($pdo,11),true) && !in_array('poison',status_keys($pdo,11),true),'Ricarica Totale, solo alterazioni');
$card = pokelar_battle_card($pdo,$state,11);
$card['hpCurrent'] = 1;
expect(pokelar_battle_form_restore_hp($pdo,$card,['hpMax'=>$card['hpMax']+2])===3,'Cambio forma: i PS massimi cambiano, le ferite restano');
hp(11,1);
$rest = pokelar_apply_item_effects($pdo,['effects'=>[['type'=>'healing','amount'=>3,'requiresRest'=>true,'normalDamageOnly'=>true]]],
    $pdo->query('SELECT * FROM trainer_pokemon WHERE id=11')->fetch(),true);
expect($rest!==[] && (int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn()===1,'Il riposo rispetta il blocco');
$before = pokelar_battle_card($pdo,$state,11);
pokelar_battle_apply_berry($pdo,$state,$members['p'],$before,['hp'=>3],3,'Baccacedro');
expect((int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn()===1,'La Bacca rispetta il blocco');
pokelar_battle_apply_berry($pdo,$state,$members['p'],$before,['conditions'=>['confusion']],0,'Baccakaki');
expect(!in_array('confusion',status_keys($pdo,11),true),'Baccakaki cura durante il blocco delle cure dei PS');
echo "PASS ricevuta della Borsa, Ricarica Totale, riposo, Bacche e forma\n";

$pdo->exec("INSERT INTO moves(id,slug,name_it,move_type,category,power) VALUES(59101,'fixture-direct','Danno di prova','Fuoco','Speciale','3')");
$state = fresh();
hp(11,2);
hp(22,5);
$make = static fn(): array => ['kind'=>'move','key'=>'a','trainerId'=>2,'id'=>'hit','targets'=>['p'],
    'label'=>'Danno di prova','roll'=>pokelar_battle_roll(['mode'=>'successes','difficulty'=>1,'successes'=>5]),
    'damageByTarget'=>['p'=>['damage'=>5,'details'=>['effect'=>1]]],
    'move'=>['id'=>59101,'moveId'=>59101,'name'=>'Danno di prova','type'=>'Fuoco','category'=>'Speciale']];
equip(11,110,311);
$state['pending']['hit'] = $make();
$state['pending']['hit']['responsesByTarget']['p'] = ['passed'=>true,'kind'=>'evade'];
finish($state,'hit');
expect(stock(311)===1,'Schivata non consuma il Focalnastro');
$state['pending']['hit'] = $make();
$state['effects']['magicozona'] = ['kind'=>'Campo','name'=>'Magicozona','fieldRule'=>['effect'=>'itemRestriction']];
finish($state,'hit');
expect(stock(311)===1 && pokelar_battle_card($pdo,$state,11)['hpCurrent']===0,'Magicozona sopprime Focalnastro');
unset($state['effects']['magicozona']);
hp(11,2);
$state['pending']['hit'] = $make();
expect(finish($state,'hit')['applied']['after']===1 && stock(311)===0,'Focalnastro nella risoluzione di una vera azione di danno');
echo "PASS risoluzione del colpo diretto, Schivata e Magicozona\n";

$pdo->exec('DELETE FROM battle_events');
$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,section,slot_index,item_name,quantity) VALUES(314,1,'TASCA',14,'Poké Ball',1)");
$state = fresh();
$state['participants']['b']['trainerId'] = null;
$state['participants']['t']['inArena'] = true;
$state['activeKey'] = 't';
$state['participants']['b']['isPlayer'] = false;
$trainer = $state['participants']['t'];
$actor = ['trainer_id'=>1];
$capture = ['kind'=>'capture','targets'=>['b'],'inventoryId'=>314,'quantity'=>1,'roll'=>['mode'=>'successes','successes'=>5]];
pokelar_battle_submit($pdo,1,$state,$trainer,$actor,true,$capture,'capture-test');
refuses(fn()=>submit_item($state,301),'La cattura occupa l’azione dell’Allenatore');
finish($state,'capture-test',['decision'=>'cancel']);
$state['participants']['t']['inArena'] = false;
$state['activeKey'] = 'p';
$id = submit_item($state,301);
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$capture,'capture-independent'),'La cura prenota anche l’azione dell’Allenatore');
finish($state,$id,['decision'=>'cancel']);
pokelar_battle_submit($pdo,1,$state,$state['participants']['t'],$actor,true,$capture,'capture-after-cancel');
expect($state['pending']['capture-after-cancel']['actionKey']==='t','La cattura conserva l’identità del pagatore dopo annullamento');
echo "PASS compatibilità della prenotazione azione con Cattura\n";

$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity)
    VALUES(315,1,137,'TASCA',15,'Vulneropolizza',1),(316,1,137,'TASCA',16,'Vulneropolizza',1)");
$state = fresh();
equip(11,137,315);
hp(11,5);
hp(22,5);
$state['heldOverrides'][22] = pokelar_battle_held_item(pokelar_battle_card($pdo,$state,11));
$state['heldOverrides'][11] = [];
$state['abilityOverrides'][22] = [['name'=>'Impaccio','isActive'=>true]];
pokelar_battle_apply_hp($pdo,22,-1,$state,true,false,false,0,1);
expect(stock(315)===1 && empty($state['statEffects']['a']['str']),'Impaccio sopprime Vulneropolizza');
unset($state['abilityOverrides'][22]);
pokelar_battle_apply_hp($pdo,22,-1,$state,true,false,false,0,0);
expect(stock(315)===1,'Il colpo neutro non innesca Vulneropolizza');
pokelar_battle_apply_hp($pdo,22,-1,$state,true,false,false,0,1);
expect(stock(315)===0 && stock(316)===1,'Trasferimento temporaneo: consumo dell’esemplare di origine');
echo "PASS Impaccio, efficacia neutra ed esemplare trasferito\n";

$pdo->exec("UPDATE trainer_pokemon SET hp_current=1,status_condition='Avvelenamento, Confusione' WHERE id=22");
$state = fresh();
$state['sceneBattleId'] = 2;
$state['itemHistory'][0] = ['id'=>0,'round'=>1,'team'=>'B','name'=>'Ricarica Totale','outcome'=>'used','quantity'=>1,
    'medicineRule'=>['full'=>true,'allConditions'=>true],'usingTrainerId'=>2];
$message = pokelar_battle_recycle_event($pdo,$state,$members['a'],['recycleEvent'=>'0']);
expect(str_contains($message ?? '','Cure bloccate fino al giorno 2.') && pokelar_campaign_heal_block($pdo,22)===48,'Riciclo di cura completa registra lo stesso blocco');
expect(in_array('confusion',status_keys($pdo,22),true) && !in_array('poison',status_keys($pdo,22),true),'Ricevuta pre-v5 non rimuove condizioni volatili');
echo "PASS Riciclo di cure complete e ricevute pre-v5\n";
