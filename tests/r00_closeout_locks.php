<?php
declare(strict_types=1);
// Query-order probe. No database or gameplay simulation.
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/battle_held_abilities.php';
final class R00CloseoutStatement extends PDOStatement {
    public function __construct(private R00CloseoutPDO $p,private string $sql) {}
    private array $params=[];
    public function execute(?array $params=null): bool {
        $this->params=$params??[];
        $this->p->events[]=[$this->sql,$this->params[0]];
        return true;
    }
    public function fetch(int $mode=PDO::FETCH_DEFAULT,int $cursorOrientation=PDO::FETCH_ORI_NEXT,int $cursorOffset=0): mixed {
        $id=$this->params[0];
        $owners=str_contains($this->sql,'FOR UPDATE')?$this->p->lockedOwners:$this->p->owners;
        return array_key_exists($id,$owners)?['trainer_id'=>$owners[$id]]:false;
    }
    public function fetchColumn(int $column=0): mixed {return $this->params[0];}
}
final class R00CloseoutPDO extends PDO {
    public array $events=[];
    public function __construct(public array $owners,public array $lockedOwners) {}
    public function inTransaction(): bool {return true;}
    public function prepare(string $query,array $options=[]): PDOStatement|false {return new R00CloseoutStatement($this,$query);}
}
$state=['participants'=>['p'=>['pokemonId'=>20,'trainerId'=>9],'q'=>['pokemonId'=>10,'trainerId'=>3]],
    'heldOverrides'=>[20=>['originalHolder'=>30,'inventoryOwner'=>7]],'recoverableBalls'=>[['trainer_id'=>2]],
    'pending'=>['x'=>['trainerId'=>4,'deployPokemonId'=>40]]];
$owners=[10=>3,20=>9,30=>7,40=>4];
$p=new R00CloseoutPDO($owners,$owners);pokelar_battle_lock_closeout_owners($p,$state);
$locks=array_values(array_filter($p->events,fn($e)=>str_contains($e[0],'FOR UPDATE')));
$expected=[2,3,4,7,9,10,20,30,40];
if(array_column($locks,1)!==$expected)throw new RuntimeException('Closeout lock order');
foreach(array_slice($locks,0,5) as $e)if(!str_contains($e[0],'FROM trainers '))throw new RuntimeException('Trainer first');
foreach(array_slice($locks,5) as $e)if(!str_contains($e[0],'FROM trainer_pokemon '))throw new RuntimeException('Pokemon second');
$changed=$owners;$changed[20]=12;
$p=new R00CloseoutPDO($owners,$changed);$rejected=false;
try{pokelar_battle_lock_closeout_owners($p,$state);}catch(DomainException $e){$rejected=$e->getCode()===409;}
if(!$rejected)throw new RuntimeException('Stale owner accepted');
if(in_array(12,array_column($p->events,1),true))throw new RuntimeException('Late owner lock acquired');
echo "OK closeout owner order and stale-owner rejection (PDO probe)\n";
