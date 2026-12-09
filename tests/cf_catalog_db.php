<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/campaign_cf_catalog.php';
function cf_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'CF fixture A','db_only',0),(?,'CF fixture B','db_only',0)")->execute([$scope,$other]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $before=(int)$pdo->query('SELECT COUNT(*) FROM items')->fetchColumn();
    $report=pokelar_cf_catalog_preflight($pdo,$m);
    cf_check(count($report['rows'])===147&&array_sum($report['counts'])===147&&!$report['ready'],'complete report, unresolved seed definitions');
    cf_check((int)$pdo->query('SELECT COUNT(*) FROM items')->fetchColumn()===$before,'preflight no item writes');
    try{pokelar_cf_catalog_preflight($pdo,$p);throw new RuntimeException('Player preflight permitted');}catch(DomainException $e){cf_check($e->getCode()===403,'role guard');}
    $q=$pdo->prepare("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES(99501,'cf-fixture-official','CF Official','Materiale',0,NULL,'official','G'),(99502,'cf-fixture-custom','CF Custom','Materiale',1,?,'campaign',?),(99503,'cf-fixture-foreign','CF Foreign','Materiale',1,?,'campaign',?)");
    $q->execute([$scope,'C:'.$scope,$other,'C:'.$other]);
    $ref=['slug'=>'cf-fixture-official','name'=>'CF Official','category'=>'Materiale','item_id'=>99501];
    cf_check(pokelar_cf_catalog_ref($pdo,$scope,$ref)['itemId']==='99501','official exact reference');
    cf_check(pokelar_cf_catalog_ref($pdo,$scope,array_replace($ref,['item_id'=>99502]))['status']==='diagnostic_id_mismatch','diagnostic ID mismatch blocked');
    cf_check(pokelar_cf_catalog_ref($pdo,$scope,array_replace($ref,['name'=>'Other']))['status']==='metadata_mismatch','name mismatch blocked');
    $custom=['slug'=>'cf-fixture-custom','name'=>'CF Custom','category'=>'Materiale','item_id'=>null];
    cf_check(pokelar_cf_catalog_ref($pdo,$scope,$custom)['status']==='proposed_match_review','existing proposal requires review');
    cf_check(pokelar_cf_catalog_ref($pdo,$other,$custom)['status']==='proposed_missing','foreign custom not visible');
    $foreign=['slug'=>'cf-fixture-foreign','name'=>'CF Foreign','category'=>'Materiale','item_id'=>99503];
    cf_check(pokelar_cf_catalog_ref($pdo,$scope,$foreign)['status']==='missing','foreign id not bound');
    cf_check(pokelar_cf_catalog_ref($pdo,$other,$foreign)['status']==='diagnostic_id_mismatch','custom not official diagnostic match');
    echo "R05.2 read-only catalogue preflight, exact slug, collision policy and campaign isolation PASS\n";
}finally{$pdo->rollBack();}
