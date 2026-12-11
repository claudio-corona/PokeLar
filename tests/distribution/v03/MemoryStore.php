<?php
declare(strict_types=1);
namespace Pokelar\Prototype\DistributionV03;
require_once __DIR__.'/../../../public/api/distribution_engine/v03/php/Service.php';
final class MemoryStore implements Store {
    public array $trainers=[1=>['id'=>1,'active'=>true,'type'=>'PG','locationId'=>10,'inBattle'=>false,'money'=>1000],2=>['id'=>2,'active'=>true,'type'=>'PG','locationId'=>10,'inBattle'=>false,'money'=>1000]];
    public array $accounts=[101=>['role'=>'trainer','trainerId'=>1],102=>['role'=>'trainer','trainerId'=>2],900=>['role'=>'master']];
    public array $stations=[20=>['id'=>20,'kind'=>'distribution','available'=>true,'authorized'=>true,'locationId'=>10,'policyRevision'=>1,'operations'=>['withdraw'=>'free','purchase'=>'free','deposit'=>'free','sell'=>'free'],'acceptUnlisted'=>true]];
    public array $rows=[20=>[30=>['id'=>30,'stationId'=>20,'itemId'=>40,'name'=>'Articolo demo','stock'=>5,'available'=>true,'buyPrice'=>20,'sellPrice'=>10,'deliveries'=>['bag','consume'],'consumeSupported'=>true,'profileRevision'=>1,'notes'=>'PRIVATE']]];
    public array $inventory=[50=>['id'=>50,'trainerId'=>1,'itemId'=>40,'qty'=>4,'reserved'=>1,'intact'=>true,'revision'=>1],51=>['id'=>51,'trainerId'=>1,'itemId'=>41,'qty'=>2,'reserved'=>0,'intact'=>true,'revision'=>1]];
    public array $receipts=[],$history=[],$effects=[];
    public ?int $hour=49; public ?string $fail=null; private bool $inside=false;
    public function transaction(callable $work):mixed{if($this->inside)throw new \LogicException('nested');$snap=serialize([$this->trainers,$this->rows,$this->inventory,$this->receipts,$this->history,$this->effects]);$this->inside=true;try{return $work();}catch(\Throwable $e){[$this->trainers,$this->rows,$this->inventory,$this->receipts,$this->history,$this->effects]=unserialize($snap);throw $e;}finally{$this->inside=false;}}
    private function check(string $step):void{if(!$this->inside)throw new \LogicException('outside transaction');if($this->fail===$step)throw new \RuntimeException('simulated '.$step);}
    public function actorAuthorized(array $a):bool{$x=$this->accounts[$a['userId']]??null;return $x!==null&&($x['role']??null)===$a['role']&&($a['role']==='master'||($x['trainerId']??null)===($a['trainerId']??null));}
    public function trainer(int $id):?array{return $this->trainers[$id]??null;}
    public function station(int $id,int $trainer):?array{return $this->stations[$id]??null;}
    public function selection(int $trainer,array $i):array{$row=null;$owned=null;$s=$i['stationId'];$bind=[];
        if(isset($i['rowId'])){$row=$this->rows[$s][$i['rowId']]??null;$bind=[$row['itemId']??null,$row['profileRevision']??null,$row['deliveries']??null,$row['consumeSupported']??null];}
        else{$x=$this->inventory[$i['inventoryId']]??null;if($x!==null){$owned=['id'=>$x['id'],'trainerId'=>$x['trainerId'],'itemId'=>$x['itemId'],'transferableQty'=>$x['qty']-$x['reserved'],'selectedQty'=>$i['quantity'],'transferAllowed'=>true,'selectedIntact'=>$x['intact'],'catalogVerified'=>true];foreach($this->rows[$s]??[] as $r)if($r['itemId']===$x['itemId']){$row=$r;break;}$bind=[$x['id'],$x['itemId'],$x['revision'],$x['intact']];}}
        return ['row'=>$row,'owned'=>$owned,'binding'=>hash('sha256',json_encode($bind,JSON_THROW_ON_ERROR))];}
    public function catalogRows(int $station,int $trainer):array{return array_values($this->rows[$station]??[]);}
    public function receipt(int $trainer,string $key):?array{return $this->receipts[$trainer][$key]??null;}
    public function saveReceipt(array $r):void{$this->check('receipt');$this->receipts[$r['trainerId']][$r['input']['requestKey']]=$r;}
    public function writeStock(array $p):int{$this->check('stock');$s=$p['stationId'];$id=$p['rowId'];if($p['createStockRow']){$id=max(array_keys($this->rows[$s]??[0=>0]))+1;$this->rows[$s][$id]=['id'=>$id,'stationId'=>$s,'itemId'=>$p['itemId'],'stock'=>0,'available'=>true,'deliveries'=>['bag']];}if($id===null)throw new \LogicException('missing row');$this->rows[$s][$id]['stock']=$p['stockAfter'];return $id;}
    public function changeMoney(int $id,int $delta):void{$this->check('money');$this->trainers[$id]['money']+=$delta;}
    public function changeInventory(array $p):void{$this->check('inventory');if($p['inventoryDelta']>0){$id=max(array_keys($this->inventory))+1;$this->inventory[$id]=['id'=>$id,'trainerId'=>$p['trainerId'],'itemId'=>$p['itemId'],'qty'=>$p['quantity'],'reserved'=>0,'intact'=>true,'revision'=>1];}else{$this->inventory[$p['inventoryId']]['qty']+=$p['inventoryDelta'];$this->inventory[$p['inventoryId']]['revision']++;}}
    public function consume(array $p):void{$this->check('consume');$this->effects[]=['itemId'=>$p['itemId'],'quantity'=>$p['consumeQty'],'trainerId'=>$p['trainerId']];}
    public function campaignHour():?int{return $this->hour;}
    public function appendHistory(array $event):void{$this->check('history');$this->history[]=$event;}
}
