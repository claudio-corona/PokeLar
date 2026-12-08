<?php
declare(strict_types=1);
require __DIR__.'/../public/api/db_ops.php';
final class R00NeroStatement extends PDOStatement {
    public array $params = [];
    public function __construct(private bool $allowed) {}
    public function execute(?array $params=null): bool {$this->params=$params??[];return true;}
    public function fetchColumn(int $column=0): mixed {return $this->allowed?1:false;}
}
final class R00NeroPDO extends PDO {
    public string $sql=''; public ?R00NeroStatement $statement=null;
    public function __construct(private bool $allowed,private bool $transaction) {}
    public function inTransaction(): bool {return $this->transaction;}
    public function prepare(string $query,array $options=[]): PDOStatement|false {$this->sql=$query;return $this->statement=new R00NeroStatement($this->allowed);}
}
$n=0;function ck(bool $b,string $label): void {global $n;if(!$b)throw new RuntimeException($label);$n++;}
foreach([false,true] as $lock){
    $p=new R00NeroPDO(true,$lock);ck(pokelar_can_access_rocket($p,2,$lock),'discovery allowed');
    ck(!str_contains($p->sql,'equipped_slot'),'discovery does not require slot');
    ck(!str_contains($p->sql,'JOIN module_definitions owned'),'discovery keeps legacy definition');
    ck($p->statement->params===[2],'discovery bound trainer');
    $p=new R00NeroPDO(true,$lock);ck(pokelar_can_use_rocket($p,2,$lock),'operation allowed');
    foreach(["md.module_id = 'ROCKET' AND md.is_enabled = 1","tm.module_id IN ('ROCKET', 'NERO')",'tm.is_unlocked = 1','t.is_archived = 0','tm.equipped_slot BETWEEN 1 AND 3','owned.module_id = tm.module_id AND owned.is_enabled = 1'] as $required)ck(str_contains($p->sql,$required),'operation predicate '.$required);
    ck(str_ends_with($p->sql,' LOCK IN SHARE MODE')===$lock,'locking query only when requested');
    ck($p->statement->params===[2],'operation bound trainer');
    $p=new R00NeroPDO(false,$lock);ck(!pokelar_can_use_rocket($p,2,$lock),'missing authorization denied');
}
$p=new R00NeroPDO(true,true);ck(!pokelar_can_use_rocket($p,0,true)&&$p->sql==='','invalid actor no query');
try{pokelar_can_use_rocket(new R00NeroPDO(true,false),2,true);throw new RuntimeException('missing transaction accepted');}catch(LogicException){ck(true,'locking requires transaction');}
$router=file_get_contents(__DIR__.'/../public/api/index.php');
$shared=file_get_contents(__DIR__.'/../public/api/campaign_modules.php');
$start=strpos($shared,'function pokelar_rocket_service(');$end=strpos($shared,'function pokelar_module_overlay(',$start);
ck($start!==false&&$end!==false,'shared terminal service exists');
$route=substr($shared,$start,$end-$start);
ck(str_contains($router,'pokelar_rocket_service($pdo,$user,$method,$body)'),'legacy routes delegate to shared terminal');
$lock=strpos($route,'pokelar_lock_trainer_inventory(');$check=strpos($route,'pokelar_can_use_rocket(');$folder=strpos($route,'pokelar_rocket_folder(');$branch=strpos($route,"if(\$method==='GET')");
ck($lock!==false&&$check!==false&&$folder!==false&&$branch!==false&&$lock<$check&&$check<$folder&&$folder<$branch,'both branches lock owner and verify hardware/folder before reading');
ck(!str_contains($route,'pokelar_can_access_rocket('),'discovery not used for operation');
ck(str_contains($route,'pokelar_can_use_rocket($pdo,$tid,true,$scope)'),'operation check under lock');
ck(str_contains($route,'pokelar_rocket_folder($pdo,true,$scope)'),'folder read under lock');
ck(!str_contains($route,'$accessSql'),'undefined variable removed');
echo "OK $n checks (query shape and PDO probe; no SQL or HTTP)\n";
