<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never { throw new ErrorException($message,0,$severity,$file,$line); });
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Isolated MariaDB only');
$records=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v5/02_profili_v5.json'),true);
$bySlug=array_column($records,null,'slug');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG'),(2,'T2','Test 2','PG')");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5}';
foreach ([11,22,33,44,55,66] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,?,?,3,9,4,?)')->execute([$id,in_array($id,[11,55],true)?1:2,'Mon '.$id,$stats]);
foreach ($pdo->query('SELECT id,slug FROM moves ORDER BY id')->fetchAll() as $i=>$r) {
    if(!isset($bySlug[$r['slug']]) && !in_array($r['slug'],['tackle','thunder','earthquake','surf'],true)) continue;
    $bySlug[$r['slug']] ??= $r;
    foreach ([11=>1000,22=>2000] as $pokemon=>$offset) $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared) SELECT ?,?,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([$offset+$r['id'],$pokemon,$i,$r['id']]);
}
function member(string $key,int $id,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>in_array($id,[11,55],true)?1:2,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];}
$base=['round'=>1,'participants'=>['u'=>member('u',11,'A'),'a'=>member('a',22,'B'),'b'=>member('b',33,'B'),'c'=>member('c',44,'B')],
    'pending'=>[],'effects'=>[],'activeKey'=>null,'abilitySelections'=>[]];
foreach ([11,22,33,44,55,66] as $id) $base['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'V3','active','{}')");
function fresh(): array {
    global $pdo,$base,$stats;
    $pdo->prepare("UPDATE trainer_pokemon SET is_reserve=0,species_id=NULL,hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,held_item_id=NULL,held_inventory_id=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=11');
    $pdo->exec('DELETE FROM battle_events');
    $pdo->exec('DELETE FROM trainer_inventory');
    $state=$base;$state['activeKey']='u';$state['turnSequence']=0;
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=12');
    return $state;
}
function rules(string $slug): array {global $pdo,$bySlug;return pokelar_battle_move_rules($pdo,['moveId'=>$bySlug[$slug]['id']]);}
function queue(array &$state,string $slug,int $damage=4,array $targets=['a']): void {
    global $pdo,$bySlug;
    $id=1000+$bySlug[$slug]['id'];$card=pokelar_battle_card($pdo,$state,11);
    $move=array_values(array_filter($card['moves'],static fn(array $m): bool => $m['id']===$id))[0];
    $actionId=bin2hex(random_bytes(6));
    $state['pending']['action']=['id'=>$actionId,'key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$slug,'move'=>$move,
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


function use_move(array &$s,string $slug,string $target='a',array $body=[]): array {
    queue($s,$slug,2,[$target]);return resolve($s,['targetKey'=>$target]+$body,static fn(int $n): array=>array_fill(0,$n,6));
}
if ($argv[2]==='switcher') {
    foreach ($records as $record) if ($record['family']==='switcher') check(rules($record['slug'])['mechanicsProfile']===$record['profile'],$record['slug']);
    $s=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=66');
    use_move($s,'roar','a',['switcherChoice'=>'66']);check($s['participants']['a']['active'],'No reserve');
    use_move($s,'dragon-tail','a',['switcherChoice'=>'66']);check(hp($s,22)===10 && $s['participants']['a']['active'],'Damage independent of switch');
    $s=fresh();$s['participants']['u']['initiative']=9;$s['rechargeDebts'][11]=[2=>1];
    $event=use_move($s,'u-turn','a',['switcherChoice'=>'55']);$new=$event['details']['switcher']['in'];
    check($event['details']['locationEntries']===[['key'=>$new]]&&$event['details']['locationExits']===[['key'=>'u','outcome'=>'recalled']],'D15 switch emits exact entry and exit');
    check(!$s['participants']['u']['active'] && $s['participants'][$new]['initiative']===9 && $s['activeKey']===$new,'Switch initiative');
    $counts=['u'=>2];pokelar_battle_count_resolution($counts,$event);
    check(pokelar_battle_count_pending_actions($s,$counts)[$new]===3 && $s['rechargeDebts'][11][2]===1,'Remaining action count and debt');
    refused(fn()=>resolve($s),'Replay refused');
    $s=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=55');
    use_move($s,'chilly-reception','u');check(pokelar_battle_weather($s)==='neve' && $s['participants']['u']['active'],'Snow without replacement');
    use_move($s,'parting-shot');check(($s['statEffects']['a']['str']['down']['amount'] ?? null)===-1,'Independent stat');
    $s=fresh();$event=use_move($s,'ally-switch','u',['switcherChoice'=>'55']);check(isset($event['details']['switcher']) && !$event['countsAction'],'Refund only after replacement');
    $s=fresh();$event=use_move($s,'shed-tail','u',['switcherChoice'=>'55']);$key=$event['details']['switcher']['in'];
    check(hp($s)===10 && $s['effects']['substitute:'.$key]['hp']===2,'Shared decoy');
    $s=fresh();use_move($s,'pursuit');$before=hp($s,22);
    pokelar_battle_pursuit_event($pdo,$s,$s['participants']['a'],'first');pokelar_battle_pursuit_event($pdo,$s,$s['participants']['a'],'first');
    check(hp($s,22)===$before-2,'One tick per event');
    echo "PASS switcher contracts and targeted battle resolutions\n";
}

function give_item(int $pokemon,int $owner,string $name='Pietra di prova'): int {
    global $pdo;
    $pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_name,quantity,section) VALUES(?,?,1,'BORSA')")->execute([$owner,$name]);
    $id=(int)$pdo->lastInsertId();
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_name=?,held_inventory_id=? WHERE id=?')->execute([$name,$id,$pokemon]);
    return $id;
}
function item_on(array $state,int $id): ?array {
    global $pdo;
    return pokelar_battle_held_item(pokelar_battle_card($pdo,$state+['participants'=>[]],$id));
}
if ($argv[2]==='transfer') {
    $s=fresh();$id=give_item(22,2);use_move($s,'thief');
    check(item_on($s,11)['heldInventoryId']===$id && !item_on($s,22),'Thief moves single identity');
    pokelar_battle_finalize_held_transfers($pdo,$s);
    check(!item_on([],22) && item_on([],11)['heldItemName']==='Pietra di prova','Finalized transfer');
    $s=fresh();$a=give_item(11,1,'Primo');$b=give_item(22,2,'Secondo');use_move($s,'trick');
    check(item_on($s,11)['heldInventoryId']===$b && item_on($s,22)['heldInventoryId']===$a,'Swap both identities');
    $s=fresh();$id=give_item(11,1);use_move($s,'bestow');
    check(item_on($s,22)['heldInventoryId']===$id && !item_on($s,11),'Bestow empty recipient');
    $s=fresh();give_item(11,1);$id=give_item(22,2);use_move($s,'bestow');check(item_on($s,22)['heldInventoryId']===$id,'Bestow occupied recipient');
    ability($s,22,'Sticky Hold');use_move($s,'knock-off');check(item_on($s,22)['heldInventoryId']===$id,'Sticky Hold');
    check(pokelar_battle_held_move_dice(rules('knock-off'),pokelar_battle_card($pdo,$s,22))===2,'Knock Off dice');
    $s=fresh();$id=give_item(22,2);use_move($s,'knock-off');check(!item_on($s,22),'Knock Off unequips');
    check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'Lost object remains intact');
    $s=fresh();$id=give_item(22,2);use_move($s,'incinerate');
    check(!item_on($s,22) && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0,'Incinerate destroys one unit');
    echo "PASS held transfer, protection, loss and destruction\n";
}

if ($argv[2]==='berry') {
    $s=fresh();$id=give_item(22,2,'Baccarancia');$pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id=11');
    use_move($s,'bug-bite');check(hp($s)===7 && !item_on($s,22),'Bug Bite works without an ability');
    check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0,'Berry consumed exactly once');
    $s=fresh();$id=give_item(11,1,'Baccarancia');use_move($s,'stuff-cheeks','u');
    check(item_on($s,11)['heldInventoryId']===$id && ($s['statEffects']['u']['defense']['up']['amount'] ?? 0)===2,'Stuff Cheeks preserves berry');
    $s=fresh();$id=give_item(11,1,'Baccarancia');
    $card=pokelar_battle_card($pdo,$s,11);
    refused(fn()=>pokelar_battle_prepare_item_move([],rules('natural-gift'),$card,[]),'Natural Gift requires flavor');
    $m=pokelar_battle_prepare_item_move([],rules('natural-gift'),$card,['flavor'=>'spicy']);
    check($m['naturalGiftType']==='fire','Natural Gift explicit type');
    foreach (['commonBerry'=>1,'uncommonBerry'=>2,'rareBerry'=>3] as $class=>$dice) {
        check(pokelar_battle_prepare_item_move([],rules('fling'),$card,['berryClass'=>$class])['throwDice']===$dice,'Fling class');
    }
    queue($s,'fling',2);$s['pending']['action']['move'] += pokelar_battle_prepare_item_move([],rules('fling'),$card,['berryClass'=>'commonBerry']);
    resolve($s);check(!item_on($s,11) && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0,'Fling item off inventory');
    $field=array_key_first($s['displacedHeld']);
    check(pokelar_battle_recover_field_item($pdo,$s,$field)==='Baccarancia' && pokelar_battle_recover_field_item($pdo,$s,$field)===null,'Recover once');
    check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'Unit recovered');
    echo "PASS ordinary berry effects, Stuff Cheeks, Natural Gift choices, Fling classes and recovery\n";
}

if ($argv[2]==='history') {
    foreach ($records as $record) check(rules($record['slug'])['mechanicsProfile']===$record['profile'],$record['slug']);
    $s=fresh();$u=$s['participants']['u'];$a=$s['participants']['a'];
    $berry=['hp'=>1];
    pokelar_battle_item_event($s,$a,$a,'Baccarancia','eaten',1,['berryRule'=>$berry]);
    check(pokelar_battle_food_event($s,$u)===null,'Belch requires own food');
    pokelar_battle_item_event($s,$u,$u,'Baccarancia','eaten',1,['berryRule'=>$berry]);
    queue($s,'belch',2);resolve($s,['decision'=>'cancel']);
    check(pokelar_battle_food_event($s,$u)===1,'Cancellation does not spend food');
    use_move($s,'belch');check(pokelar_battle_food_event($s,$u)===null,'Belch consumes authorization once');
    $s['round']++;check(pokelar_battle_food_event($s,$a)===null,'Food expires for Belch');
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=5 WHERE id=11');
    use_move($s,'recycle','u',['recycleEvent'=>'0']);
    check(hp($s)===6 && $s['recycleUses'][11]===1,'Recycle from opposing side');
    use_move($s,'recycle','u',['recycleEvent'=>'0']);check(hp($s)===6,'Repeat episode requires decision');
    use_move($s,'recycle','u',['recycleEvent'=>'0','repeatRecycle'=>true]);check(hp($s)===7,'Confirmed repeat');
    pokelar_battle_item_event($s,$a,$a,'Pozione','used',2,['potionUnits'=>2]);
    $id=(string)array_key_last($s['itemHistory']);
    use_move($s,'recycle','u',['recycleEvent'=>$id]);
    check(hp($s)===8 && pokelar_battle_recycle_options($s,$u)===[],'Potion keeps shared cap, three uses');
    $s=fresh();check(!pokelar_battle_item_presence($s,$a,pokelar_battle_card($pdo,$s,22)),'Poltergeist without presence');
    pokelar_battle_item_event($s,$a,$a,'Pozione','used',1);check(pokelar_battle_item_presence($s,$a,pokelar_battle_card($pdo,$s,22)),'Poltergeist with side history');
    use_move($s,'embargo');check(pokelar_battle_item_restricted($s,$a) && !pokelar_battle_item_restricted($s,$s['participants']['b']),'Embargo without held item');
    use_move($s,'magic-room','u');$s['effects']['magic-room']['rounds']=1;use_move($s,'magic-room','u');
    check(pokelar_battle_item_restricted($s,$u) && $s['effects']['magic-room']['rounds']===1,'Magic Room does not renew');
    unset($s['effects']['magic-room']);check(!pokelar_battle_item_restricted($s,$u),'Magic Room expires');
    $s=fresh();$id=give_item(22,2,'Baccarancia');$pdo->exec("UPDATE trainer_inventory SET quantity=3 WHERE id=$id");
    $preview=pokelar_battle_tea_preview($pdo,$s,['a','b']);
    check(count($preview['held'])===1 && $preview['bag'][$id]['quantity']===2,'Tea Time preview does not count a trainer or held unit twice');
    use_move($s,'teatime','a');check(item_on($s,22)!==null,'Tea Time requires confirmation');
    use_move($s,'teatime','a',['teaToken'=>pokelar_battle_tea_token($preview),'teaQuantities'=>[$id=>2]]);
    check(!item_on($s,22) && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0,'Tea Time confirmed');
    check(pokelar_battle_food_event($s,$a)===null,'Tea Time is not eaten food');
    echo "PASS item history, Belch, Recycle, Poltergeist, Embargo, Magic Room and Tea Time\n";
}

if ($argv[2]==='switcher') {
    $s=fresh();$pdo->exec('UPDATE trainer_pokemon SET is_reserve=1 WHERE id=55');
    use_move($s,'u-turn','a',['switcherChoice'=>'55']);check($s['participants']['u']['active'],'Excluded reserve cannot enter');
    $s=fresh();$s['effects']['blocked']=['kind'=>'Blocco','team'=>'A','name'=>'Blocco','rounds'=>1];
    use_move($s,'u-turn','a',['switcherChoice'=>'55']);check(hp($s,22)===10 && $s['participants']['u']['active'],'Blocked switch leaves hit');
    $s=fresh();ability($s,22,'Suction Cups');use_move($s,'roar','a',['switcherChoice'=>'66']);check($s['participants']['a']['active'],'Suction Cups');
    $s=fresh();queue($s,'dragon-tail',2);$s['pending']['action']['responsesByTarget']['a']=['kind'=>'evade','passed'=>true];
    resolve($s,['switcherChoice'=>'66']);check(hp($s,22)===12 && $s['participants']['a']['active'],'Evaded switcher');
    $s=fresh();queue($s,'dragon-tail',2);$s['pending']['action']['damageByTarget']['a']['details']['effect']=null;
    resolve($s,['switcherChoice'=>'66']);check($s['participants']['a']['active'],'Immune switcher');
    $s=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=1 WHERE id=22');use_move($s,'dragon-tail','a',['switcherChoice'=>'66']);
    check(hp($s,22)===0 && empty($s['switcherRound']),'KO has no extra switch');
    $s=fresh();$s['statEffects']['u']=['str'=>['up'=>['amount'=>2,'source'=>'test']],'defense'=>['down'=>['amount'=>-1,'source'=>'test']]];
    $event=use_move($s,'baton-pass','u',['switcherChoice'=>'55']);$key=$event['details']['switcher']['in'];
    check(($s['statEffects'][$key]['str']['up']['amount'] ?? 0)===2 && !isset($s['statEffects'][$key]['defense']) && $s['batonLocks'][11]===55,'Baton Pass carries only eligible buffs');
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=55');pokelar_battle_timing_cleanup($pdo,$s);check(empty($s['batonLocks']),'KO releases donor');
    $s=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=55');
    $event=use_move($s,'ally-switch','u',['switcherChoice'=>'55']);check($event['countsAction'],'No refund without a switch');
    check(empty($event['details']['locationEntries'])&&empty($event['details']['locationExits']),'D15 failed switch emits no presence event');
    use_move($s,'shed-tail','u',['switcherChoice'=>'55']);check(hp($s)===12 && !$s['effects'],'No decoy and no cost without a reserve');
    $s=fresh();$s['participants']['a']['trainerId']=null;unset($s['participants']['b'],$s['participants']['c']);
    $event=use_move($s,'roar','a',['switcherChoice'=>'end-wild']);check(!empty($event['details']['switcherEnd']) && $s['participants']['a']['active'],'Wild closure explicit, no forced withdrawal');
    echo "PASS switcher guards, Baton Pass and wild confirmation\n";
}
if ($argv[2]==='transfer') {
    $s=fresh();$id=give_item(22,2);use_move($s,'covet');use_move($s,'incinerate','u');pokelar_battle_finalize_held_transfers($pdo,$s);
    check(!item_on($s,11) && !item_on($s,22) && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0,'Transferred then destroyed exactly once');
    $s=fresh();$id=give_item(22,2);pokelar_battle_create_substitute($pdo,$s,$s['participants']['a'],$s['participants']['a']);
    use_move($s,'thief');check(item_on($s,22)['heldInventoryId']===$id,'Decoy blocks theft');
    $s=fresh();give_item(22,2);use_move($s,'switcheroo');check(item_on($s,11) && !item_on($s,22),'Swap one object');
    echo "PASS moved-then-destroyed, decoy, single-item swap\n";
}
if ($argv[2]==='history') {
    $s=fresh();$u=$s['participants']['u'];$a=$s['participants']['a'];
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=2 WHERE id=11');
    pokelar_battle_item_event($s,$a,$a,'Cura Totale','used',1,['medicineRule'=>['full'=>true]]);
    use_move($s,'recycle','u',['recycleEvent'=>'0']);check(hp($s)===12 && $s['healing']['u']===3,'Recycled full heal');
    $s=fresh();ability($s,11,'Cud Chew');
    pokelar_battle_item_event($s,$a,$a,'Baccarancia','eaten',1,['berryRule'=>['hp'=>1]]);
    use_move($s,'recycle','u',['recycleEvent'=>'0']);check(empty($s['combatEffects']['u']['cudChew']),'Reused episode cannot spawn another Ruminante');
    echo "PASS full medicine and Ruminante replay guard\n";
}
