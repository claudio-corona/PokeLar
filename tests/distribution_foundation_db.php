<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','entity_operations','locations/Runtime','campaign_distribution'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_dist(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_distribution_install($pdo,true);
check_dist(pokelar_distribution_install($pdo,true)===[],'repeat installation');
$pdo->beginTransaction();
try{
    $master=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'1002'];
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(99401,'master','r04-dist-room','Room',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99401,'master',99401,'Mensa',1)");
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,is_consumable,campaign_id,scope_kind,scope_namespace) VALUES(99401,'r04-dist-item','Fixture item','Materiale',1,1,'master','campaign','C:master')");
    $pdo->exec("INSERT INTO mensa_items(id,campaign_id,slug,item_name,item_id,stock_qty,price,daily_limit) VALUES(99401,'master','r04-dist-mensa','Fixture item',99401,NULL,'Gratis? 12',2)");
    $e=pokelar_entity_master($pdo,$master,['action'=>'instance_create','newModel'=>['category'=>'distribution','config'=>['name'=>'Mensa']],'poiId'=>99401],true)['id'];
    pokelar_distribution_bind($pdo,$master,$e,'mensa',0);
    check_dist(pokelar_distribution_bind($pdo,$master,$e,'mensa',0)['duplicate']===true,'binding replay');
    $rows=pokelar_distribution_preflight($pdo,$master)['mensa']['rows'];$r=array_values(array_filter($rows,fn($r)=>$r['legacy']['id']===99401))[0];
    check_dist(in_array('confirm_unlimited',$r['issues'],true)&&in_array('confirm_price',$r['issues'],true),'ambiguous legacy data flagged');
    $b=['legacyId'=>99401,'fingerprint'=>$r['fingerprint'],'itemId'=>99401,'buyPrice'=>0,'sellPrice'=>null,'confirmUnlimited'=>false];
    try{pokelar_distribution_associate_row($pdo,$master,$e,$b);throw new RuntimeException('unconfirmed unlimited accepted');}catch(DomainException $x){check_dist($x->getCode()===409,'confirm null stock');}
    $b['confirmUnlimited']=true;$m=pokelar_distribution_associate_row($pdo,$master,$e,$b);
    check_dist(pokelar_distribution_associate_row($pdo,$master,$e,$b)['id']===$m['id'],'association replay');
    $s=$pdo->query("SELECT * FROM distribution_stock WHERE id=".(int)$m['id'])->fetch();
    check_dist($s['stock_qty']===null&&(int)$s['buy_price']===0&&$s['sell_price']===null,'no duplicate balance, zero distinct from null');
    $legacy=$pdo->query("SELECT stock_qty,price,daily_limit FROM mensa_items WHERE id=99401")->fetch();
    check_dist($legacy['stock_qty']===null&&$legacy['price']==='Gratis? 12'&&(int)$legacy['daily_limit']===2,'legacy unchanged');
    $pdo->exec("UPDATE mensa_items SET stock_qty=200 WHERE id=99401");
    try{pokelar_distribution_associate_row($pdo,$master,$e,$b);throw new RuntimeException('stale stock accepted');}catch(DomainException $x){check_dist($x->getCode()===409,'changed legacy fingerprint');}
    $rows=pokelar_distribution_preflight($pdo,$master)['mensa']['rows'];$r=array_values(array_filter($rows,fn($r)=>$r['legacy']['id']===99401))[0];
    check_dist($r['association']['stale']===true&&$r['legacy']['stock_qty']===200,'stale mapping visible');
    $b['previousFingerprint']=$b['fingerprint'];$b['fingerprint']=$r['fingerprint'];$b['confirmUnlimited']=false;
    check_dist(pokelar_distribution_associate_row($pdo,$master,$e,$b)['id']===$m['id'],'explicit re-reconciliation keeps stable mapping');
    check_dist((int)$pdo->query("SELECT stock_qty FROM mensa_items WHERE id=99401")->fetchColumn()===200,'reconciliation never rewrites physical stock');
    echo "PASS R04-D foundation: repeatable DDL, explicit binding, no double stock, legacy preservation and stale fingerprint\n";
}finally{$pdo->rollBack();}
