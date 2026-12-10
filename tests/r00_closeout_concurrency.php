<?php
declare(strict_types=1);
// Only the synthetic R00 fixture. Never connect to a configured/remote DB.
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-r00-[\w-]+/maria\.sock$~D',$argv[1]??'')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_r00_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if ((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1 || $pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_r00_test') exit(2);
$state=['participants'=>[
    'a'=>['pokemonId'=>10,'trainerId'=>1,'kind'=>'pokemon'],
    'b'=>['pokemonId'=>20,'trainerId'=>2,'kind'=>'pokemon']],
    'heldOverrides'=>[10=>['heldInventoryId'=>20,'heldItemId'=>null,'heldItemName'=>'Fixture held','originalHolder'=>20,'inventoryOwner'=>2],20=>[]]];
function ck(bool $b,string $label): void {if(!$b)throw new RuntimeException($label);}
if (($argv[2]??'')==='worker') {
    echo (int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn()."\n";flush();
    $pdo->beginTransaction();
    try {
        pokelar_battle_lock_closeout_owners($pdo,$state);
        pokelar_battle_finalize_held_transfers($pdo,$state);
        $pdo->commit();
        echo "TRANSFERRED\n";
    } catch (DomainException $e) {
        if($pdo->inTransaction())$pdo->rollBack();
        if($e->getCode()!==409)throw $e;
        echo "STALE\n";
    }
    exit;
}
$pdo->exec("INSERT INTO trainer_inventory(id,trainer_id,section,slot_index,item_name,quantity) VALUES(20,2,'BORSA',99,'Fixture held',1)");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,held_item_name,held_inventory_id) VALUES(10,1,'Fixture A',1,NULL,NULL),(20,2,'Fixture B',1,'Fixture held',20)");
function runRace(PDO $pdo,string $sock,bool $changeOwner): string {
    $pdo->beginTransaction();
    pokelar_lock_trainer_inventory($pdo,1);
    $me=(int)$pdo->query('SELECT CONNECTION_ID()')->fetchColumn();
    $proc=proc_open([PHP_BINARY,__FILE__,$sock,'worker'],[0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']],$pipes);
    if(!is_resource($proc))throw new RuntimeException('worker unavailable');
    try {
        fclose($pipes[0]);stream_set_timeout($pipes[1],10);
        $worker=(int)trim((string)fgets($pipes[1]));
        ck($worker>0,'worker ID');
        // Inspect from an independent autocommit connection: the parent
        // transaction must not observe its own earlier metadata snapshot.
        $observer=new PDO('mysql:unix_socket='.$sock.';dbname=pokelar_r00_test;charset=utf8mb4','root','',
            [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
        $q=$observer->prepare('SELECT trx_state,trx_query FROM information_schema.INNODB_TRX WHERE trx_mysql_thread_id=?');
        $waiting=false;
        $last=[];
        for($i=0;$i<100;$i++){
            $q->execute([$worker]);$last=$q->fetch() ?: [];
            if(($last['trx_state']??'')==='LOCK WAIT' && str_contains($last['trx_query']??'','FROM trainers WHERE id')){$waiting=true;break;}
            if(!proc_get_status($proc)['running']){
                $err=stream_get_contents($pipes[2]);$out=stream_get_contents($pipes[1]);
                throw new RuntimeException('worker exited before owner lock: '.$err.' '.$out);
            }
            usleep(100000);
        }
        ck($waiting,'worker must wait on owner; observed '.json_encode($last));
        // If the worker locked this Pokemon first, this would create a cycle.
        $pdo->query('SELECT id FROM trainer_pokemon WHERE id=10 FOR UPDATE')->fetchColumn();
        if($changeOwner)$pdo->exec('UPDATE trainer_pokemon SET trainer_id=2 WHERE id=10');
        $pdo->commit();
        $out=trim(stream_get_contents($pipes[1]));
        $err=stream_get_contents($pipes[2]);
        fclose($pipes[1]);fclose($pipes[2]);
        ck(proc_close($proc)===0,'worker failed: '.$err);
        $proc=null;
        return $out;
    } finally {
        if($pdo->inTransaction())$pdo->rollBack();
        if(is_resource($proc)){proc_terminate($proc);proc_close($proc);}
    }
}
// First deliberately move the recipient while closeout waits. No transfer or
// late parent acquisition is allowed from a stale owner snapshot.
ck(runRace($pdo,$argv[1],true)==='STALE','owner change rejected');
ck((int)$pdo->query('SELECT quantity FROM trainer_inventory WHERE id=20')->fetchColumn()===1,'stale closeout did not consume stock');
ck($pdo->query('SELECT held_item_name FROM trainer_pokemon WHERE id=10')->fetchColumn()===null,'stale closeout did not equip recipient');
$pdo->exec('UPDATE trainer_pokemon SET trainer_id=1 WHERE id=10');
ck(runRace($pdo,$argv[1],false)==='TRANSFERRED','closeout succeeds after competing owner releases lock');
ck((int)$pdo->query('SELECT quantity FROM trainer_inventory WHERE id=20')->fetchColumn()===0,'original stock consumed once');
ck((int)$pdo->query("SELECT COUNT(*) FROM trainer_pokemon p JOIN trainer_inventory i ON i.id=p.held_inventory_id AND i.trainer_id=p.trainer_id WHERE p.id=10 AND i.item_name='Fixture held' AND i.quantity=1")->fetchColumn()===1,'one correctly owned equipped item');
ck($pdo->query('SELECT held_item_name FROM trainer_pokemon WHERE id=20')->fetchColumn()===null,'original holder cleared');
echo "R00 T10: two connections, trainer-before-child, stale owner rollback and single held transfer\n";
