<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\\w-]+/maria\\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
function uuid(): string {$x=bin2hex(random_bytes(16));return substr($x,0,8).'-'.substr($x,8,4).'-'.substr($x,12,4).'-'.substr($x,16,4).'-'.substr($x,20);}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Only isolated MariaDB');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,strength,vitality,rank_label,trainer_type) VALUES(1,'PG','PG',3,3,'Rookie','PG')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,rank_label,stats_json,social_stats_json,hunger_percent,will_current) VALUES(11,1,'Pokemon',1,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}','{\"tough\":2,\"cool\":2,\"beauty\":2,\"cute\":2,\"clever\":2}',34,1)");
pokelar_campaign_change($pdo,['day'=>2,'phase'=>1,'expectedRevision'=>0]);
$profiles=json_decode(file_get_contents(__DIR__.'/fixtures/food_profiles_8h.json'),true,512,JSON_THROW_ON_ERROR);
check(count($profiles)===25,'25 profiles');
foreach ($profiles as $record) {
    $id=$record['id'];$profile=$record['profile'];$name=$record['name'];
    pokelar_item_profile($profile);
    $pdo->exec("DELETE FROM campaign_item_effects");
    $pdo->exec("UPDATE trainer_pokemon SET hunger_percent=34,hp_current=1,will_current=1,status_condition='Sano' WHERE id=11");
    $pdo->exec("UPDATE trainers SET hunger_percent=34 WHERE id=1");
    $pdo->prepare("INSERT INTO items(id,slug,name,category,is_consumable,use_profile_json) VALUES(?,?,?,?,1,?)")->execute([$id,$record['slug'],$name,$record['category'],json_encode($profile,JSON_THROW_ON_ERROR)]);
    $pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_id,item_name,quantity,section,slot_index) VALUES(1,?,?,3,'BORSA',?)")->execute([$id,$name,$id]);
    $inventory=(int)$pdo->lastInsertId();
    $pokemon=$profile['target']==='pokemon' ? 11 : null;
    $table=$pokemon ? 'trainer_pokemon' : 'trainers';$recipient=$pokemon ?? 1;
    $pdo->beginTransaction();$stock=pokelar_locked_use_item($pdo,1,$inventory);$pdo->rollBack();
    $body=['inventoryId'=>$inventory,'pokemonId'=>$pokemon,'revision'=>pokelar_item_revision($stock),'requestId'=>uuid()];
    $actor=['trainer_id'=>1];
    pokelar_use_item($pdo,$actor,$body);
    $expected=min(100,34+$profile['effects'][0]['amount']);
    check((int)$pdo->query("SELECT hunger_percent FROM $table WHERE id=$recipient")->fetchColumn()===$expected,$name.' nutrition');
    pokelar_use_item($pdo,$actor,$body);
    check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===2,$name.' exactly one consumption');
    $protection=array_values(array_filter($profile['effects'],fn($e)=>$e['type']==='satiety'));
    if ($protection) {
        $effects=pokelar_campaign_effects($pdo,1,$pokemon);
        check(count($effects)===1 && $effects[0]['expires']===56+$protection[0]['durationHours'],$name.' protection');
        $pdo->beginTransaction();$stock=pokelar_locked_use_item($pdo,1,$inventory);$pdo->rollBack();
        pokelar_use_item($pdo,$actor,['inventoryId'=>$inventory,'pokemonId'=>$pokemon,'revision'=>pokelar_item_revision($stock),'requestId'=>uuid()]);
        check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===1,$name.' full satiety meal accepted');
    }
    echo "PASS ".$id." ".$name."\n";
}
echo "PASS all 25 nutritional profiles, consumption/replay and full meal protection\n";
