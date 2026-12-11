<?php
declare(strict_types=1);

if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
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
    try {
        $action();
    } catch (DomainException $error) {
        expect(str_contains($error->getMessage(),$message),$error->getMessage().' (expected '.$message.')');
        return;
    }
    throw new RuntimeException('Expected refusal: '.$message);
}

function equipment(PDO $pdo,int $pokemon,?int $inventory): void
{
    $pdo->beginTransaction();
    try {
        pokelar_set_held_inventory($pdo,1,$pokemon,$inventory);
        $pdo->commit();
    } catch (Throwable $error) {
        $pdo->rollBack();
        throw $error;
    }
}

expect((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'PG','Giocatore','PG'),(2,'P2','Altro','PG')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,rank_label,stats_json,is_reserve)
    VALUES(11,1,'Squadra',4,8,'Standard','{\"str\":3}',0),(12,1,'Riserva',4,8,'Standard','{\"str\":3}',1),
        (13,1,'Riserva 2',4,8,'Standard','{\"str\":3}',1),(21,2,'Avversario',4,8,'Standard','{\"str\":3}',0)");
$pdo->exec("INSERT INTO items(id,slug,name,category,is_consumable) VALUES
    (9001,'baccarancia','Baccarancia','Berries',1),(9002,'calamita','Calamita','Type-Boosting',0),
    (9003,'pozione','Pozione','Potions',1),(9004,'megabracciale','Megabracciale','Held Items',0),
    (9005,'charizardite-x','Charizardite X','Mega Stones',0)");
$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,item_id,item_name,slot_index,section,quantity)
    VALUES(91,1,9001,'Baccarancia',1,'TASCA',2),(92,1,9002,'Calamita',2,'BORSA',1),
        (93,1,9003,'Pozione',3,'BORSA',1),(94,1,9004,'Megabracciale',4,'BORSA',1),(95,1,9005,'Charizardite X',5,'BORSA',1),
        (96,2,9001,'Baccarancia',1,'BORSA',1)");
equipment($pdo,11,91);
equipment($pdo,12,91);
$stock = array_column(pokelar_fetch_trainer_inventory($pdo,1),null,'dbId');
expect($stock[91]['quantity']===2 && $stock[91]['availableQuantity']===0 &&
    array_column($stock[91]['equippedTo'],'pokemonId')===[11,12],'quantità totale, riserve e assegnatari');
expect($stock[94]['equipmentKind']==='trainerMega' && $stock[95]['equipmentKind']==='megaStone','equipaggiamento Mega distinto');
refuses(fn()=>equipment($pdo,13,91),'esemplari liberi');
refuses(fn()=>equipment($pdo,21,91),'Pokémon non disponibile');
refuses(fn()=>equipment($pdo,13,96),'compatibile');
refuses(fn()=>equipment($pdo,13,93),'compatibile');
refuses(fn()=>equipment($pdo,13,94),'compatibile');
$pdo->beginTransaction();
refuses(fn()=>pokelar_battle_resolve_inventory($pdo,1,91,1),'Quantità libera insufficiente');
refuses(fn()=>pokelar_sync_trainer_inventory($pdo,1,array_values(array_diff_key($stock,[91=>true]))),'assegnazione');
$pdo->rollBack();
equipment($pdo,12,92);
expect(pokelar_inventory_reserved($pdo,91)===1 && pokelar_inventory_reserved($pdo,92)===1,'sostituzione libera un esemplare');
$pdo->beginTransaction();
expect(pokelar_battle_resolve_inventory($pdo,1,91,1)==='Baccarancia','consuma un esemplare libero');
$pdo->commit();
equipment($pdo,12,null);
expect(pokelar_inventory_reserved($pdo,92)===0,'rimozione libera l’esemplare');
equipment($pdo,12,95);

$participants = [];
foreach ([11=>1,12=>1,21=>2] as $id=>$trainer) {
    $key = 'p'.$id;
    $participants[$key] = ['key'=>$key,'name'=>$key,'publicName'=>$key,'pokemonId'=>$id,'trainerId'=>$trainer,
        'team'=>'t'.$trainer,'active'=>$id!==12,'isPokemon'=>true,'isPlayer'=>true,'modifiers'=>[]];
}
$state = ['round'=>1,'participants'=>$participants,'activeKey'=>'p11','pending'=>[],'effects'=>[],'moduleRules'=>[]];
$pdo->prepare("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Prova','draft',?)")->execute([json_encode($state)]);
$pdo->exec('INSERT INTO battle_memberships(battle_id,trainer_id) VALUES(1,1),(1,2)');
equipment($pdo,12,null);
equipment($pdo,12,95);
$pdo->exec("UPDATE battle_encounters SET status='active' WHERE id=1");
refuses(fn()=>equipment($pdo,11,null),'attendi la fine della lotta');
$battleRow = $pdo->query('SELECT * FROM battle_encounters WHERE id=1')->fetch();
$own = array_column(pokelar_battle_projection($pdo,$battleRow,false,1)['state']['participants'],null,'key');
$enemy = array_column(pokelar_battle_projection($pdo,$battleRow,false,2)['state']['participants'],null,'key');
expect($own['p11']['heldEquipment']['manualAvailable'] && $own['p11']['heldEquipment']['status']==='linked','Bacca visibile al proprietario');
expect(!array_key_exists('heldEquipment',$enemy['p11']) && !isset($enemy['p11']['pokemon']),'strumento privato agli avversari');
expect($own['p12']['heldEquipment']['kind']==='megaStone' && !$own['p12']['heldEquipment']['manualAvailable'],'Megapietra non attivabile');
$state['itemEmbargo']['pokemon'][11] = true;
$battleRow['state_json'] = json_encode($state);
$own = array_column(pokelar_battle_projection($pdo,$battleRow,false,1)['state']['participants'],null,'key');
expect($own['p11']['heldEquipment']['blocked'] && !$own['p11']['heldEquipment']['manualAvailable'],'Divieto visibile nella dotazione');
unset($state['itemEmbargo']);
$state['heldOverrides'][11] = ['heldItemId'=>9002,'heldItemName'=>'Calamita','heldInventoryId'=>null];
$battleRow['state_json'] = json_encode($state);
$own = array_column(pokelar_battle_projection($pdo,$battleRow,false,1)['state']['participants'],null,'key');
expect($own['p11']['heldEquipment']['name']==='Calamita' && !$own['p11']['heldEquipment']['manualAvailable'],'override passivo proiettato');
refuses(fn()=>pokelar_battle_submit($pdo,1,$state,$participants['p11'],['trainer_id'=>1],false,
    ['kind'=>'held','targets'=>[]],bin2hex(random_bytes(12))),'attivazione manuale');
$state['heldOverrides'][11] = [];
$battleRow['state_json'] = json_encode($state);
$own = array_column(pokelar_battle_projection($pdo,$battleRow,false,1)['state']['participants'],null,'key');
expect($own['p11']['heldEquipment']['status']==='removed','override di rimozione proiettato');
unset($state['heldOverrides']);
$card = pokelar_battle_card($pdo,$state,11);
$pdo->beginTransaction();
pokelar_battle_use_held_berry($pdo,$state,$participants['p11'],$card);
$pdo->commit();
expect(pokelar_inventory_reserved($pdo,91)===0,'il consumo tenuto libera l’assegnazione');
echo "PASS assegnazione, disponibilità, sostituzione, rimozione, consumo, riserve, dotazione di lotta e riservatezza\n";
