<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $valid,string $label): void {if (!$valid) throw new RuntimeException($label);}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Only isolated MariaDB');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type,is_archived,hunger_percent) VALUES
    (1,'P1','PG attivo','PG',0,25),(2,'N2','PNG','PNG',0,40),(3,'P3','PG archiviato','PG',1,15),(4,'P4','Altro PG','PG',0,67)");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hunger_percent) VALUES
    (11,1,'Squadra',12),(12,1,'Riserva',0),(22,2,'Del PNG',45),(33,NULL,'Selvatico',33),(44,3,'Dell’archiviato',66),(55,4,'Altro Pokémon',2)");
$pdo->exec("INSERT INTO items(id,slug,name,category,is_consumable) VALUES(1,'pasto-test','Pasto di prova','Cibo',1)");
$pdo->exec("INSERT INTO trainer_inventory(trainer_id,item_id,item_name,quantity,section) VALUES(1,1,'Pasto di prova',3,'BORSA')");
pokelar_campaign_change($pdo,['day'=>2,'phase'=>1,'expectedRevision'=>0]);
$clock=$pdo->query("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master'")->fetch();
$inventory=$pdo->query('SELECT * FROM trainer_inventory')->fetchAll();
$revision=(int)$clock['campaign_time_revision'];$hour=(int)$clock['campaign_hour'];
pokelar_campaign_change($pdo,['expectedRevision'=>$revision],true);
check($pdo->query('SELECT id,hunger_percent FROM trainers ORDER BY id')->fetchAll(PDO::FETCH_KEY_PAIR)===[1=>100,2=>40,3=>15,4=>100],'Only non-archived PG refill to 100');
check($pdo->query('SELECT id,hunger_percent FROM trainer_pokemon ORDER BY id')->fetchAll(PDO::FETCH_KEY_PAIR)===[11=>100,12=>100,22=>45,33=>33,44=>66,55=>100],'Only their owned Pokémon refill, including reserves and zero satiety');
$active="SELECT COUNT(*) FROM campaign_item_effects WHERE state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='satiety'";
check((int)$pdo->query($active)->fetchColumn()===5,'Five eligible recipients protected');
check((int)$pdo->query("SELECT MIN(expire_hour) FROM campaign_item_effects WHERE state='active'")->fetchColumn()===$hour+8,'8 hours of protection');
pokelar_campaign_change($pdo,['expectedRevision'=>$revision+1],true);
check((int)$pdo->query($active)->fetchColumn()===5,'Protection does not stack on repeated collective meal');
$after=$pdo->query("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master'")->fetch();
check((int)$after['campaign_hour']===$hour && (int)$after['campaign_time_revision']===$revision+2,'Existing clock/revision behavior');
check($pdo->query('SELECT * FROM trainer_inventory')->fetchAll()===$inventory,'No inventory resources consumed');
try {pokelar_campaign_change($pdo,['expectedRevision'=>$revision],true);throw new RuntimeException('Stale revision accepted');} catch (DomainException) {}
check(!$pdo->inTransaction(),'Transaction closed');
echo "PASS targeted collective meal: satiety below 100→100, eligible PG and owned Pokémon only, 8-hour non-stacking protection, revision and inventory preserved\n";
