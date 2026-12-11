<?php
declare(strict_types=1);
set_error_handler(static function (int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
// Only started by the integration runner against its own fresh, socket-only server.
if (PHP_SAPI !== 'cli' || !isset($argv[1]) || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1])) exit(2);
foreach (['bootstrap','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC
]);
if (!(int) $pdo->query('SELECT @@skip_networking')->fetchColumn()) exit(2);
function check(bool $ok, string $reason): void { if (!$ok) throw new RuntimeException($reason); }
$actor = ['trainer_id'=>1];
$trainer = ['active'=>true,'key'=>'t','pokemonId'=>null,'trainerId'=>1,'team'=>'A'];
$target = ['active'=>true,'key'=>'p','pokemonId'=>11,'trainerId'=>1,'team'=>'A'];
$state = ['round'=>1,'activeKey'=>'p','pending'=>[],'participants'=>['t'=>$trainer,'p'=>$target],'effects'=>[]];
$pdo->beginTransaction();
try {
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=1 WHERE id=11");
    $pdo->exec("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity) VALUES(1,'TASCA',80,'Iperpozione',1)");
    $id = (int) $pdo->lastInsertId();
    $body = ['kind'=>'item','inventoryId'=>$id,'quantity'=>3,'targets'=>['p'],'roll'=>['mode'=>'successes','successes'=>3]];
    pokelar_battle_submit($pdo,1,$state,$trainer,$actor,false,$body,'first');
    check($state['pending']['first']['roll']['formula']==='Acume + Medicina','Prova Medicina');
    $entry = pokelar_battle_resolve($pdo,$state,['pendingId'=>'first'],'active',1);
    check($entry['countsAction'] && $entry['details']['healing']===3 && $state['healing']['p']===3,'Tre HP per azione');
    $state['round']++;
    $state['healing']=['p'=>2];
    $state['combatEffects']['p']['lethalHp']=3;
    $body['quantity']=2;
    pokelar_battle_submit($pdo,1,$state,$trainer,$actor,false,$body,'second');
    $entry = pokelar_battle_resolve($pdo,$state,['pendingId'=>'second'],'active',1);
    check($entry['details']['healing']===1 && $state['combatEffects']['p']['lethalHp']===2,'Due unità per un danno letale');
    check((int) $pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$id")->fetchColumn()===5,'Unità addebitate');
    check($state['healing']['p']===3,'Cure condivise con il resto del round');
    $pdo->exec("UPDATE trainer_inventory SET item_name='Acqua Fresca' WHERE id=$id");
    try {
        pokelar_battle_submit($pdo,1,$state,$trainer,$actor,false,$body,'drink');
        throw new RuntimeException('Bevanda accettata in lotta');
    } catch (DomainException $e) { check(str_contains($e->getMessage(),'alimento'),'Divieto bevande'); }
} finally { $pdo->rollBack(); }
echo "Battle Organizer: Medicina, azione, cure cumulative, ferite letali e bevande OK\n";
