<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\\w-]+/maria\\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';if(!in_array($db,['pokelar_cam_fresh','pokelar_r03_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','entity_operations','locations/Runtime','distribution_store'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function check_dist(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
pokelar_distribution_install($pdo,true);
check_dist(pokelar_distribution_install($pdo,true)===[],'repeat installation');
$pdo->beginTransaction();
try{
    $master=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'1002'];
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(99401,'master','r04-dist-room','Room',1,0)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99401,'master',99401,'Mensa',1)");
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,is_consumable) VALUES(99401,'r04-dist-item','Fixture item','Materiale',1,1)");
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
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,pokedollars) VALUES(99401,'master','R04-D-PG','Fixture PG','PG',100)");
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES(99401,'r04-dist-pg@fixture.invalid','trainer','active'),(99402,'r04-dist-master@fixture.invalid','master','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES('master',99401,'trainer','active',99401),('master',99402,'master','active',NULL)");
    $master['userId']='99402';$tid=99401;pokelar_device_initialize_trainer($pdo,$tid,'master');
    $actor=pokelar_entity_op_actor($pdo,'master',$tid,'99401');
    $pdo->exec("UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('active','paused')");
    $pdo->exec("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000099401',99401,99401)");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(99402,'master',99401,'New store',1)");
    $station=pokelar_entity_master($pdo,$master,['action'=>'instance_create','newModel'=>['category'=>'distribution','config'=>['name'=>'Store'],'initialState'=>['power'=>'on','access'=>'free']],'poiId'=>99402],true)['id'];
    pokelar_distribution_configure($pdo,$master,['action'=>'policy','stationId'=>$station,'expectedRevision'=>null,'operations'=>['withdraw'=>'free','deposit'=>'free','purchase'=>'request','sell'=>'free'],'acceptUnlisted'=>true]);
    pokelar_distribution_configure($pdo,$master,['action'=>'add_row','stationId'=>$station,'itemId'=>99401,'stock'=>5,'buyPrice'=>10,'sellPrice'=>4,'delivery'=>'bag']);
    $pdo->exec("UPDATE items SET description='Descrizione fixture',effect='Effetto fixture',image_url='/fixture-item.png' WHERE id=99401");
    $cat=pokelar_distribution_service($pdo,$actor,['action'=>'catalog','stationId'=>$station]);$row=$cat['items'][0]['id'];
    check_dist($cat['items'][0]['description']==='Descrizione fixture'&&$cat['items'][0]['effect']==='Effetto fixture'&&$cat['items'][0]['category']==='Materiale'&&$cat['items'][0]['imageUrl']==='/fixture-item.png','authorized item presentation');
    $stock=fn()=>(int)$pdo->query("SELECT stock_qty FROM distribution_stock WHERE id=$row")->fetchColumn();
    $money=fn()=>(int)$pdo->query("SELECT pokedollars FROM trainers WHERE id=$tid")->fetchColumn();
    $bag=fn()=>(int)$pdo->query("SELECT COALESCE(SUM(quantity),0) FROM trainer_inventory WHERE trainer_id=$tid AND item_id=99401")->fetchColumn();
    $req=['action'=>'submit','requestKey'=>'r04-dist-withdraw-01','stationId'=>$station,'operation'=>'withdraw','quantity'=>2,'expectedUnitPrice'=>0,'rowId'=>$row,'delivery'=>'bag'];
    check_dist(pokelar_distribution_service($pdo,$actor,$req)['status']==='applied'&&$stock()===3&&$bag()===2,'withdraw actual stock and bag');
    check_dist(pokelar_distribution_service($pdo,$actor,$req)['status']==='applied'&&$stock()===3&&$bag()===2,'withdraw replay');
    $owned=pokelar_distribution_service($pdo,$actor,['action'=>'owned','stationId'=>$station])['owned'];
    check_dist(count($owned)===1&&$owned[0]['transferableQty']===2&&$owned[0]['intact'],'safe owned projection');
    check_dist($owned[0]['description']==='Descrizione fixture'&&$owned[0]['imageUrl']==='/fixture-item.png','owned item presentation');
    check_dist(pokelar_distribution_service($pdo,$actor,['action'=>'receipt','requestKey'=>$req['requestKey']])['status']==='applied','receipt query');
    $buy=array_replace($req,['requestKey'=>'r04-dist-purchase-01','operation'=>'purchase','quantity'=>1,'expectedUnitPrice'=>10]);
    check_dist(pokelar_distribution_service($pdo,$actor,$buy)['status']==='pending'&&$stock()===3&&$money()===100,'pending no mutations');
    $op=(int)$pdo->query("SELECT id FROM entity_operations WHERE campaign_id='master' AND trainer_id=$tid AND request_key='r04-dist-purchase-01'")->fetchColumn();
    $decision=['action'=>'resolve','id'=>$op,'decision'=>'approve'];
    pokelar_entity_operation($pdo,$master,$decision,true);pokelar_entity_operation($pdo,$master,$decision,true);
    check_dist($stock()===2&&$money()===90&&$bag()===3,'purchase applied once');
    $inv=(int)$pdo->query("SELECT MIN(id) FROM trainer_inventory WHERE trainer_id=$tid AND item_id=99401")->fetchColumn();
    $out=['action'=>'submit','requestKey'=>'r04-dist-deposit-01','stationId'=>$station,'operation'=>'deposit','quantity'=>1,'expectedUnitPrice'=>0,'inventoryId'=>$inv];
    pokelar_distribution_service($pdo,$actor,$out);check_dist($stock()===3&&$bag()===2,'deposit intact unit');
    pokelar_distribution_service($pdo,$actor,array_replace($out,['requestKey'=>'r04-dist-sell-00001','operation'=>'sell','expectedUnitPrice'=>4]));
    check_dist($stock()===4&&$bag()===1&&$money()===94,'sale exact configured price');
    $pdo->exec("UPDATE location_positions SET location_id=NULL,revision=revision+1 WHERE campaign_id='master' AND trainer_id=$tid");
    try{pokelar_distribution_service($pdo,$actor,array_replace($req,['requestKey'=>'r04-dist-remote-001']));throw new RuntimeException('remote prelievo accepted');}catch(DomainException $x){check_dist($x->getCode()===404,'remote denied');}
    check_dist($stock()===4&&$bag()===1,'remote no mutation');
    echo "PASS R04-D real stock, balance, bag, pending decision, replay and presence\n";
    $view=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$station]);
    check_dist(count($view['history'])===4,'one applied history row per operation');
    $revision=(int)$view['rows'][0]['revision'];
    $restock=['action'=>'restock','stationId'=>$station,'rowId'=>$row,'expectedRevision'=>$revision,'stock'=>9,'requestKey'=>'r04-dist-restock-001'];
    check_dist(pokelar_distribution_configure($pdo,$master,$restock)['stock']===9&&$stock()===9,'manual restock');
    check_dist(pokelar_distribution_configure($pdo,$master,$restock)['duplicate']===true,'restock receipt');
    try{pokelar_distribution_configure($pdo,$master,array_replace($restock,['requestKey'=>'r04-dist-stale-0001','stock'=>2]));throw new RuntimeException('stale restock accepted');}catch(DomainException $x){check_dist($x->getCode()===409,'stale stock revision');}
    $copy=pokelar_entity_master($pdo,$master,['action'=>'instance_duplicate','id'=>$station,'expectedRevision'=>0,'name'=>'Store copy'],true)['id'];
    $v=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$copy]);
    check_dist(count($v['rows'])===1&&(int)$v['rows'][0]['stock_qty']===9&&(int)$v['rows'][0]['id']!==$row&&$v['history']===[],'duplicate current stock independent, no history');
    $restock['requestKey']='r04-dist-unlimited-01';$restock['expectedRevision']=$revision+1;$restock['stock']=null;
    pokelar_distribution_configure($pdo,$master,$restock);
    $view=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$station]);
    check_dist($view['rows'][0]['stock_qty']===null&&count($view['history'])===6,'unlimited explicit and audited');
    $v=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$copy]);
    check_dist((int)$v['rows'][0]['stock_qty']===9,'independent copy');
    echo "PASS R04-D manual restock, unlimited, stale revision, independent duplicate and audit history\n";

    // Removing a row never deletes its canonical item, existing PG stock or a copy.
    $view=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$station]);
    $remove=['action'=>'remove_row','stationId'=>$station,'rowId'=>$row,'expectedRevision'=>(int)$view['rows'][0]['revision']];
    try{pokelar_distribution_configure($pdo,$actor,$remove);throw new RuntimeException('trainer removal accepted');}catch(DomainException $x){check_dist($x->getCode()===403,'master-only removal');}
    try{pokelar_distribution_configure($pdo,$master,array_replace($remove,['expectedRevision'=>$remove['expectedRevision']-1]));throw new RuntimeException('stale removal accepted');}catch(DomainException $x){check_dist($x->getCode()===409,'stale removal revision');}
    try{pokelar_distribution_configure($pdo,$master,array_replace($remove,['stationId'=>$copy]));throw new RuntimeException('foreign station removal accepted');}catch(DomainException $x){check_dist($x->getCode()===404,'station scoped removal');}
    try{pokelar_distribution_configure($pdo,$master,array_replace($remove,['stationId'=>$e,'rowId'=>(int)$m['id']]));throw new RuntimeException('legacy removal accepted');}catch(DomainException $x){check_dist($x->getCode()===404,'legacy protected');}
    $pdo->exec("UPDATE location_positions SET location_id=99401,revision=revision+1 WHERE campaign_id='master' AND trainer_id=$tid");
    $pendingBuy=array_replace($buy,['requestKey'=>'r04-dist-remove-pending']);
    check_dist(pokelar_distribution_service($pdo,$actor,$pendingBuy)['status']==='pending','pending request before removal');
    try{pokelar_distribution_configure($pdo,$master,$remove);throw new RuntimeException('pending removal accepted');}catch(DomainException $x){check_dist($x->getCode()===409,'pending request protected');}
    $pendingId=(int)$pdo->query("SELECT id FROM entity_operations WHERE campaign_id='master' AND trainer_id=$tid AND request_key='r04-dist-remove-pending'")->fetchColumn();
    pokelar_entity_operation($pdo,$master,['action'=>'resolve','id'=>$pendingId,'decision'=>'cancel'],true);
    $beforeBag=$bag();$beforeMoney=$money();
    check_dist(pokelar_distribution_configure($pdo,$master,$remove)['ok']===true,'remove stock row');
    $view=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$station]);
    check_dist($view['rows']===[]&&count($view['history'])===7&&$view['history'][0]['action']==='distribution.remove_row','removed row and preserved history');
    check_dist($view['history'][0]['event']['before']===null&&$view['history'][0]['event']['after']===0,'unlimited removal audit');
    check_dist($bag()===$beforeBag&&$money()===$beforeMoney&&(int)$pdo->query("SELECT COUNT(*) FROM items WHERE id=99401")->fetchColumn()===1,'inventory money and catalog unchanged');
    check_dist(pokelar_distribution_service($pdo,$actor,['action'=>'catalog','stationId'=>$station])['items']===[],'removed row no longer offered');
    $v=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$copy]);
    check_dist(count($v['rows'])===1&&(int)$v['rows'][0]['stock_qty']===9,'copy unaffected by removal');
    pokelar_distribution_configure($pdo,$master,['action'=>'add_row','stationId'=>$station,'itemId'=>99401,'stock'=>2,'buyPrice'=>10,'sellPrice'=>4,'delivery'=>'bag']);
    $view=pokelar_distribution_configure($pdo,$master,['action'=>'inspect','stationId'=>$station]);
    check_dist(count($view['rows'])===1&&(int)$view['rows'][0]['id']!==$row&&(int)$view['rows'][0]['stock_qty']===2,'removed article can be added again');
    echo "PASS distribution removal: permissions, revision, scope, legacy, pending, audit and re-add\\n";
}finally{$pdo->rollBack();}
