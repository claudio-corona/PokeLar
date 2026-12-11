<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/schema_migrator.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/progression.php';
require_once __DIR__.'/../public/api/master_private_workspace.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB socket only');
$pdo->exec(file_get_contents(__DIR__.'/../database/migrations/2026_12_08_master_private_workspace.sql'));
$pdo->exec("INSERT IGNORE INTO campaign_config(id) VALUES ('other')");
$pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES(9101,'master-a@fixture.invalid','master','active'),(9102,'master-b@fixture.invalid','master','active')");
$run=static function(string $scope,int $user,string $method='GET',string $suffix='',array $body=[],string $role='master')use($pdo){
    $pdo->beginTransaction();try{[, $out]=pokelar_master_workspace_service($pdo,['id'=>$user,'role'=>$role],$scope,$method,'/admin/private-workspace'.$suffix,$body);$pdo->commit();return $out;}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
};
$refuse=static function(callable $fn,int $code=409){try{$fn();}catch(DomainException $e){check($e->getCode()===$code,'wrong error');return;}throw new RuntimeException('Expected refusal');};
$a=$run('master',9101);check($a['notes']===''&&$a['revision']===0&&$a['rolls']===[],'empty private read');
check((int)$pdo->query('SELECT COUNT(*) FROM master_private_workspace')->fetchColumn()===0,'GET must not write');
$a=$run('master',9101,'PUT','/notes',['notes'=>'Private synthetic note','expectedRevision'=>0]);check($a['revision']===1,'revision increment');
check($run('master',9101,'PUT','/notes',['notes'=>'Private synthetic note','expectedRevision'=>0])===$a,'idempotent note retry');
$refuse(fn()=>$run('master',9101,'PUT','/notes',['notes'=>'Stale draft','expectedRevision'=>0]));
check($run('master',9101)['notes']==='Private synthetic note','conflict preserves data');
foreach([['master',9102],['other',9101]] as [$scope,$user])check($run($scope,$user)['notes']==='','account and campaign isolation');
try{$run('master',9101,'GET','',[],'trainer');throw new RuntimeException('Player bypass');}catch(LogicException){}
$input=['requestId'=>'fixture_roll_000001','label'=>'Synthetic','mode'=>'test','base'=>4,'modifier'=>-1,'difficulty'=>3];
$result=$run('master',9101,'POST','/roll',$input);check(count($result['roll']['dice'])===3,'pool length');
check($result===$run('master',9101,'POST','/roll',$input),'retry does not reroll');
$refuse(fn()=>$run('master',9101,'POST','/roll',array_replace($input,['difficulty'=>1])));
$refuse(fn()=>$run('master',9101,'POST','/roll',array_replace($input,['modifier'=>-4])),400);
check($run('master',9102)['rolls']===[]&&$run('other',9101)['rolls']===[],'private roll isolation');
check(pokelar_master_roll_result($input,[1,2,3])['outcome']==='critical_failure','critical deficit');
check(pokelar_master_roll_result($input,[4,5,6])['outcome']==='success','ordinary successes');
check(pokelar_master_roll_result(array_replace($input,['mode'=>'chance']),[4,5,5])['outcome']==='not_triggered','chance requires six');
check(pokelar_master_roll_result(array_replace($input,['mode'=>'chance']),[6,6,6])['outcome']==='triggered','one chance activation');
check(pokelar_master_roll_result(array_replace($input,['mode'=>'damage']),[4,5,6])['outcome']==='raw_successes','damage does not resolve');
check($run('master',9101)['revision']===1,'roll cannot change note revision');
echo "PASS R02.4 private workspace isolation, notes conflict, retries, roll semantics and no game writes\n";
