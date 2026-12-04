<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
function rejected(callable $call,string $label): void {try {$call();} catch (DomainException) {return;} throw new RuntimeException($label);}
function uuid(): string {$x=bin2hex(random_bytes(16));return substr($x,0,8).'-'.substr($x,8,4).'-'.substr($x,12,4).'-'.substr($x,16,4).'-'.substr($x,20);}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,strength,vitality,rank_label,trainer_type) VALUES
    (1,'PG','PG',3,3,'Rookie','PG'),(2,'PNG','PNG',3,3,'Rookie','PNG')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,stats_json,social_stats_json,hunger_percent) VALUES
    (11,1,'Pokemon',1,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}','{\"cool\":2}',100),
    (22,2,'PNG Pokemon',1,4,'{\"vit\":2}',NULL,100),(33,NULL,'Wild',1,4,'{\"vit\":2}',NULL,100)");
$actor=['trainer_id'=>1];
function clock_row(PDO $pdo): array {return $pdo->query("SELECT * FROM campaign_config WHERE id='master'")->fetch();}
function move_clock(PDO $pdo,int $hour): void {$r=clock_row($pdo);pokelar_campaign_change($pdo,['day'=>intdiv($hour,24),'phase'=>intdiv($hour%24,8),'expectedRevision'=>(int)$r['campaign_time_revision']]);}
function grant(PDO $pdo,string $name,array $effects): int {
    $q=$pdo->prepare("INSERT INTO items(slug,name,category,is_consumable,use_profile_json) VALUES(?,?,'Dolci',1,?)");
    $q->execute([pokelar_slug($name),$name,json_encode(pokelar_item_profile(['target'=>'either','effects'=>$effects]))]);
    $id=(int)$pdo->lastInsertId();
    $pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) VALUES(1,?,'BORSA',?,?,10)")->execute([$id,$id,$name]);
    return (int)$pdo->lastInsertId();
}
function use_body(PDO $pdo,int $id,?int $pokemon): array {$pdo->beginTransaction();$r=pokelar_locked_use_item($pdo,1,$id);$pdo->rollBack();return ['inventoryId'=>$id,'pokemonId'=>$pokemon,'revision'=>pokelar_item_revision($r),'requestId'=>uuid()];}
$giratina=grant($pdo,'Giratina',[['type'=>'campaignTrait','stat'=>'str','amount'=>1,'delayHours'=>0,'durationHours'=>24]]);
rejected(fn()=>pokelar_use_item($pdo,$actor,use_body($pdo,$giratina,null)),'Temporal use before initialization');
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$giratina")->fetchColumn()===10,'No lost snack');
pokelar_campaign_change($pdo,['day'=>2,'phase'=>1,'expectedRevision'=>0]);
check((int)clock_row($pdo)['campaign_hour']===56,'Day 2 afternoon');
$body=use_body($pdo,$giratina,null);
pokelar_use_item($pdo,$actor,$body);
pokelar_use_item($pdo,$actor,$body);
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$giratina")->fetchColumn()===9,'Idempotent consumption');
$r=$pdo->query('SELECT * FROM trainers WHERE id=1')->fetch();
check($r['strength']===3,'Base unchanged');
check(pokelar_campaign_project($pdo,$r,false)['strength']===4,'Trainer effective +1');
check(pokelar_battle_trainer_traits($pdo,1)['attributes']['str']===4,'Trainer trial and combat');
rejected(fn()=>pokelar_use_item($pdo,$actor,use_body($pdo,$giratina,null)),'Overlap same source');
pokelar_use_item($pdo,$actor,use_body($pdo,$giratina,11));
$card=pokelar_admin_fetch_single_pokemon($pdo,11);
check($card['stats']['str']===4 && $card['baseStats']['str']===3,'Pokemon projected');
check(pokelar_battle_formula_pool('Forza + Rissa',$card)===4,'Pokemon formula includes bonus');
$bundle=pokelar_fetch_trainer_bundle($pdo,1);
check($bundle['trainerStatus']['stats']['strength']===4,'Reload projection');
$delayed=grant($pdo,'Effetto ritardato',[['type'=>'hunger','amount'=>10,'delayHours'=>8]]);
$pdo->exec('UPDATE trainers SET hunger_percent=30 WHERE id=1');
pokelar_use_item($pdo,$actor,use_body($pdo,$delayed,null));
move_clock($pdo,64);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===10,'Delayed satiety recovery runs after the phase decrease');
$stale=(int)clock_row($pdo)['campaign_time_revision']-1;
rejected(fn()=>pokelar_campaign_change($pdo,['day'=>3,'phase'=>0,'expectedRevision'=>$stale]),'Stale clock rejected');
rejected(fn()=>move_clock($pdo,56),'No rewind');
move_clock($pdo,72);
move_clock($pdo,80);
check(pokelar_battle_trainer_traits($pdo,1)['attributes']['str']===3,'Expires after three steps');
check(pokelar_admin_fetch_single_pokemon($pdo,11)['stats']['str']===3,'Pokemon expires');
check((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE state='expired'")->fetchColumn()===2,'Exact expiry');
check((int)$pdo->query("SELECT processed_hour FROM campaign_item_effects WHERE item_name='Effetto ritardato'")->fetchColumn()===64,'Logical activation hour');
check((int)$pdo->query("SELECT ended_hour FROM campaign_item_effects WHERE item_name='Giratina' LIMIT 1")->fetchColumn()===80,'Logical expiry hour');

$pdo->exec('UPDATE trainers SET hunger_percent=100; UPDATE trainer_pokemon SET hunger_percent=100');
$r=clock_row($pdo);
pokelar_campaign_change($pdo,['expectedRevision'=>(int)$r['campaign_time_revision']],true);
move_clock($pdo,88); // First phase boundary at the exact end of protection.
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===100,'Protected PG at exact expiry');
check((int)$pdo->query('SELECT hunger_percent FROM trainer_pokemon WHERE id=11')->fetchColumn()===100,'Protected Pokemon at exact expiry');
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=2')->fetchColumn()===67,'PNG excluded from collective');
check((int)$pdo->query('SELECT hunger_percent FROM trainer_pokemon WHERE id=33')->fetchColumn()===67,'Wild excluded');
check((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='satiety'")->fetchColumn()===0,'Protection expires after phase decrease');
move_clock($pdo,96);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===67,'First phase after protection expires');
check((int)$pdo->query('SELECT hunger_percent FROM trainer_pokemon WHERE id=11')->fetchColumn()===67,'Pokemon first unprotected phase');
move_clock($pdo,112);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===1,'Three unprotected phases subtract exactly 99 points');
move_clock($pdo,144);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===0,'Multiple phase and day jump floors at zero');
check((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE state='active'")->fetchColumn()===0,'No stale active effects');
$delayedProtection=grant($pdo,'Protezione ritardata',[['type'=>'satiety','durationHours'=>8,'delayHours'=>8]]);
$pdo->exec('UPDATE trainers SET hunger_percent=100 WHERE id=1');
pokelar_use_item($pdo,$actor,use_body($pdo,$delayedProtection,null));
move_clock($pdo,152);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===67,'Activation at the boundary is not retroactive');
move_clock($pdo,160);
check((int)$pdo->query('SELECT hunger_percent FROM trainers WHERE id=1')->fetchColumn()===67,'Following phase is protected through expiry');
$long=grant($pdo,'Pasto',[['type'=>'satiety','durationHours'=>48]]);
pokelar_use_item($pdo,$actor,use_body($pdo,$long,null));
$short=grant($pdo,'Spuntino',[['type'=>'satiety','durationHours'=>8]]);
pokelar_use_item($pdo,$actor,use_body($pdo,$short,null));
$active=pokelar_campaign_effects($pdo,1,null);
check(count($active)===1 && $active[0]['expires']===208,'Satiety nonstacking no shortening');
$pdo->exec("INSERT INTO battle_encounters(name,status,state_json) VALUES('Fixture','active','{}')");
rejected(fn()=>move_clock($pdo,168),'No advancing during combat');
$pdo->exec("DELETE FROM battle_encounters");
rejected(fn()=>pokelar_item_profile(['target'=>'either','effects'=>[['type'=>'healing','amount'=>1,'durationHours'=>24]]]),'Invalid healing duration');

$pdo->exec("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity,max_uses) VALUES(1,'HEALING',100,'Pozione',1,2)");
$potion=(int)$pdo->lastInsertId();
$pdo->exec('UPDATE trainer_pokemon SET hp_current=1 WHERE id=11');
pokelar_use_item($pdo,$actor,use_body($pdo,$potion,11));
check((int)$pdo->query('SELECT hp_current FROM trainer_pokemon WHERE id=11')->fetchColumn()===2,'Potions still heal');
$pdo->exec("CREATE TRIGGER reject_campaign_log BEFORE INSERT ON operation_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'");
$before=(int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects")->fetchColumn();
try {pokelar_use_item($pdo,$actor,use_body($pdo,$giratina,null));throw new RuntimeException('Expected SQL failure');} catch(PDOException) {}
$pdo->exec('DROP TRIGGER reject_campaign_log');
check((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects")->fetchColumn()===$before,'Technical failure rolls back effect');
$social=grant($pdo,'Gusciotti',[['type'=>'campaignTrait','stat'=>'cool','amount'=>1,'durationHours'=>24]]);
pokelar_use_item($pdo,$actor,use_body($pdo,$social,11));
$card=pokelar_admin_fetch_single_pokemon($pdo,11);
check($card['socialStats']['cool']===3 && $card['baseSocialStats']['cool']===2,'Social overlay');
$live=pokelar_battle_effective_pokemon($card);
check(pokelar_battle_formula_pool('Classe + Fascino',$live)===3,'Social trial');
$permanent=grant($pdo,'Incremento controllato',[['type'=>'permanentTrait','stat'=>'str','amount'=>1]]);
rejected(fn()=>pokelar_use_item($pdo,$actor,use_body($pdo,$permanent,null)),'No free progression points');
$pdo->prepare('UPDATE trainers SET progression_json=? WHERE id=1')->execute([json_encode(['pending'=>['attributes'=>1,'social'=>0,'skills'=>0]])]);
pokelar_use_item($pdo,$actor,use_body($pdo,$permanent,null));
check((int)$pdo->query('SELECT strength FROM trainers WHERE id=1')->fetchColumn()===4,'Permanent via progression');
rejected(fn()=>pokelar_use_item($pdo,$actor,use_body($pdo,$permanent,null)),'Progression points consumed');
$delay=grant($pdo,'Attivazione da verificare',[['type'=>'hunger','amount'=>1,'delayHours'=>8]]);
pokelar_use_item($pdo,$actor,use_body($pdo,$delay,null));
$pdo->exec("CREATE TRIGGER reject_campaign_update BEFORE UPDATE ON campaign_item_effects FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'");
$hour=(int)clock_row($pdo)['campaign_hour'];
try {move_clock($pdo,$hour+8);throw new RuntimeException('Expected clock failure');} catch(PDOException) {}
$pdo->exec('DROP TRIGGER reject_campaign_update');
check((int)clock_row($pdo)['campaign_hour']===$hour,'Clock rollback');
check($pdo->query("SELECT state FROM campaign_item_effects WHERE item_name='Attivazione da verificare'")->fetchColumn()==='pending','Pending survives rollback');
move_clock($pdo,$hour+8);
move_clock($pdo,$hour+32);
check(pokelar_admin_fetch_single_pokemon($pdo,11)['socialStats']['cool']===2,'Social expiry base intact');
echo "Giratina trainer/Pokemon, effective rolls, expiry, delay, reload, idempotency, hunger/satiety, collective PG, rollback and potions OK\n";
