<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name) VALUES(1,'T','Test')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,attr_limits_json) VALUES
 (11,1,'User',3,4,2,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}','{\"str\":4,\"dex\":4,\"vit\":4,\"spe\":4,\"ins\":4}'),
 (22,1,'Target',7,4,2,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}',NULL)");
$types=json_decode(file_get_contents(__DIR__.'/fixtures/items_v2/02_potenziatori_tipo_18.json'),true);
$card=['heldItemId'=>null,'heldItemName'=>'Test','abilities'=>[]];
foreach ($types as $record) {
    check(pokelar_item_held_profile(json_encode($record['profile']))===$record['profile'],'Held contract');
    $card['heldItemId']=$record['id'];
    $type=$record['profile']['effects'][0]['moveType'];
    check(pokelar_item_held_damage_dice($pdo,$card,['type'=>$type,'category'=>'physical'])===1,'Matching type');
    check(pokelar_item_held_damage_dice($pdo,$card,['type'=>$type,'category'=>'Supporto'])===0,'No support bonus');
    check(pokelar_item_held_damage_dice($pdo,$card,['type'=>$type==='fire' ? 'water' : 'fire','category'=>'physical'])===0,'No other type');
}
$card['abilities']=[['nameEn'=>'Klutz','isActive'=>true]];
check(pokelar_item_held_damage_dice($pdo,$card,['type'=>$type,'category'=>'physical'])===0,'Klutz');
$source=['key'=>'u','pokemonId'=>11,'trainerId'=>1,'team'=>'A','active'=>true,'name'=>'User'];
$target=['key'=>'v','pokemonId'=>22,'trainerId'=>1,'team'=>'B','active'=>true,'name'=>'Target'];
$state=['round'=>1,'participants'=>['u'=>$source,'v'=>$target],'effects'=>[],'pending'=>[]];
$pdo->exec("UPDATE trainer_pokemon SET held_item_id=154,held_item_name='Carbonella' WHERE id=11");
check(pokelar_battle_card($pdo,$state,11)['heldItemId']===154,'Current held ID');
$state['heldOverrides'][11]=['heldItemId'=>155,'heldItemName'=>'Acquamagica'];
$live=pokelar_battle_card($pdo,$state,11);
check(pokelar_item_held_damage_dice($pdo,$live,['type'=>'water','category'=>'special'])===1,'Swap effective held');
check(pokelar_item_held_damage_dice($pdo,$live,['type'=>'fire','category'=>'special'])===0,'No old held bonus');
$pdo->exec("INSERT INTO moves(id,slug,name_it,move_type,category,power) VALUES(1,'fixture','Test','Acqua','Speciale','2')");
$move=['id'=>1,'moveId'=>1,'type'=>'Acqua','category'=>'Speciale','damageFormula'=>'Speciale + 2'];
$damage=pokelar_battle_damage($pdo,$target,$move,['mode'=>'successes','successes'=>1],[],$state,$source);
check(($damage['details']['poolModifiers']['Strumento tenuto'] ?? 0)===1,'Damage pipeline one bonus');
$immune=pokelar_battle_damage($pdo,$target,$move,['mode'=>'successes','successes'=>1],['effectOverride'=>'immune'],$state,$source);
check($immune['damage']===0 && empty($immune['details']['poolModifiers']['Strumento tenuto']),'No bonus on immunity');
$pdo->exec("UPDATE moves SET slug='sonic-boom' WHERE id=1");
$fixed=pokelar_battle_damage($pdo,$target,$move,['mode'=>'successes','successes'=>1],[],$state,$source);
check($fixed['damage']===1 && !isset($fixed['details']['poolModifiers']),'No fixed damage bonus');
check((int)$pdo->query('SELECT held_item_id FROM trainer_pokemon WHERE id=11')->fetchColumn()===154,'No consumption or equip mutation');

pokelar_campaign_change($pdo,['day'=>0,'phase'=>0,'expectedRevision'=>0]);
$actor=['trainer_id'=>1];
function consume(PDO $pdo,int $item,array $actor): void {
    $q=$pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) SELECT 1,id,'BORSA',id,name,2 FROM items WHERE id=?");
    $q->execute([$item]); $id=(int)$pdo->lastInsertId();
    $pdo->beginTransaction();$row=pokelar_locked_use_item($pdo,1,$id);$pdo->rollBack();
    $raw=bin2hex(random_bytes(16));$key=substr($raw,0,8).'-'.substr($raw,8,4).'-'.substr($raw,12,4).'-'.substr($raw,16,4).'-'.substr($raw,20);
    pokelar_use_item($pdo,$actor,['inventoryId'=>$id,'pokemonId'=>11,'revision'=>pokelar_item_revision($row),'requestId'=>$key]);
}
foreach ([65,66,67,68,69,70,71] as $item) consume($pdo,$item,$actor);
$card=pokelar_admin_fetch_single_pokemon($pdo,11);
check($card['stats']['str']===4 && $card['stats']['spe']===4 && $card['stats']['dex']===4,'Attribute vitamins');
check($card['derived']['defense']===4 && $card['derived']['specialDefense']===4,'Defense vitamins');
check($card['hpMax']===9 && $card['hpCurrent']===3,'PS Su no free healing');
check($card['willMax']===8 && $card['willCurrent']===2,'PP Su no free recharge');
$pdo->exec("UPDATE trainer_pokemon SET stats_json='{\"str\":4,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}' WHERE id=11");
check(pokelar_admin_fetch_single_pokemon($pdo,11)['stats']['str']===4,'Dynamic attribute cap');
$pdo->exec('UPDATE trainer_pokemon SET hp_current=9,will_current=8 WHERE id=11');
$revision=(int)$pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn();
pokelar_campaign_change($pdo,['day'=>30,'phase'=>0,'expectedRevision'=>$revision]);
$card=pokelar_admin_fetch_single_pokemon($pdo,11);
check($card['hpMax']===7 && $card['willMax']===6,'Vitamin expiry capacities');
check($card['hpCurrent']===7 && $card['willCurrent']===6,'Current values clamped at expiry');
check($card['stats']['str']===4 && $card['stats']['dex']===3,'No base subtraction');
$record=json_decode(file_get_contents(__DIR__.'/fixtures/items_v2/03_integratori_proposta.json'),true)[7];
$profile=pokelar_item_profile($record['profile']);
check($profile===$record['profile'],'Rare candy contract');
$pdo->prepare('UPDATE items SET use_profile_json=? WHERE id=72')->execute([json_encode($profile)]);
$pdo->exec("INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) VALUES(1,72,'BORSA',72,'Caramella Rara',3)");
$id=(int)$pdo->lastInsertId();
function candyBody(PDO $pdo,int $id,string $stat): array {
    $pdo->beginTransaction();$r=pokelar_locked_use_item($pdo,1,$id);$pdo->rollBack();
    $x=bin2hex(random_bytes(16));$key=substr($x,0,8).'-'.substr($x,8,4).'-'.substr($x,12,4).'-'.substr($x,16,4).'-'.substr($x,20);
    return ['inventoryId'=>$id,'pokemonId'=>11,'revision'=>pokelar_item_revision($r),'requestId'=>$key,'rareStat'=>$stat];
}
$points=$pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn();
$body=candyBody($pdo,$id,'str');
pokelar_use_item($pdo,$actor,$body);
pokelar_use_item($pdo,$actor,$body);
check(pokelar_admin_fetch_single_pokemon($pdo,11)['stats']['str']===5,'Candy beyond limit');
check((int)$pdo->query("SELECT JSON_EXTRACT(stats_json,'$.str') FROM trainer_pokemon WHERE id=11")->fetchColumn()===4,'Candy does not change base');
pokelar_use_item($pdo,$actor,candyBody($pdo,$id,'dex'));
$card=pokelar_admin_fetch_single_pokemon($pdo,11);
check($card['stats']['str']===4 && $card['stats']['dex']===4,'Candy replacement');
check((int)$pdo->query("SELECT COUNT(*) FROM campaign_item_effects WHERE state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='rareCandy'")->fetchColumn()===1,'One active candy');
check($pdo->query('SELECT progression_json FROM trainer_pokemon WHERE id=11')->fetchColumn()===$points,'No progression cost');
$vitaminId=(int)$pdo->query('SELECT id FROM trainer_inventory WHERE item_id=70')->fetchColumn();
pokelar_use_item($pdo,$actor,candyBody($pdo,$vitaminId,'dex'));
check(pokelar_admin_fetch_single_pokemon($pdo,11)['stats']['dex']===5,'Candy stacks beyond limit with capped vitamin');
$pdo->prepare('UPDATE trainer_inventory SET quantity=quantity+1 WHERE id=?')->execute([$vitaminId]);
try {
    pokelar_use_item($pdo,$actor,candyBody($pdo,$vitaminId,'dex'));
    throw new RuntimeException('Overlapping vitamin accepted');
} catch(DomainException $e) {check(str_contains($e->getMessage(),'stessa fonte'),'Vitamin overlap guard');}
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$vitaminId")->fetchColumn()===1,'No lost overlapping dose');
echo "18 passives, swap, immunity, fixed damage, seven vitamins, limits, expiry, Rare Candy replacement and replay OK\n";
