<?php
declare(strict_types=1);
namespace Pokelar\Prototype\Distribution;
/** Synthetic test double only; sequential transactions simulate competing requests, not DB concurrency. */
final class MemoryStore implements Store {
    public array $trainers=[],$users=[],$stations=[],$rows=[],$receipts=[],$bags=[],$ledger=[];
    public bool $failAfterGrant=false,$failReceipt=false;
    private bool $inside=false;
    public function transaction(callable $work): mixed {
        if($this->inside) throw new \LogicException('nested');
        $snapshot=[$this->trainers,$this->users,$this->stations,$this->rows,$this->receipts,$this->bags,$this->ledger];
        $this->inside=true;
        try{return $work();}catch(\Throwable $e){[$this->trainers,$this->users,$this->stations,$this->rows,$this->receipts,$this->bags,$this->ledger]=$snapshot;throw $e;}finally{$this->inside=false;}
    }
    public function requesterAuthorized(int $userId,int $trainerId): bool {return ($this->users[$userId]??null)===$trainerId;}
    public function trainer(int $trainerId): ?array {return $this->trainers[$trainerId]??null;}
    public function station(int $stationId,int $trainerId): ?array {
        $s=$this->stations[$stationId]??null; if($s===null)return null;
        $s['authorized']=in_array($trainerId,$s['allowed'],true);return $s;
    }
    public function row(int $stationId,int $rowId,int $trainerId): ?array {
        $r=$this->rows[$stationId][$rowId]??null;if($r===null)return null;
        $used=$r['used'][$trainerId]??0;$r['remainingLimit']=$r['limit']===null?null:max(0,$r['limit']-$used);return $r;
    }
    public function receipt(int $trainerId,string $key): ?array {return $this->receipts[$trainerId][$key]??null;}
    public function saveReceipt(array $receipt): void {
        if(!$this->inside||$this->failReceipt)throw new \RuntimeException('simulated_receipt_failure');
        $this->receipts[$receipt['trainerId']][$receipt['input']['requestKey']]=$receipt;
    }
    public function grant(int $trainerId,array $station,array $row,array $input): void {
        if(!$this->inside)throw new \LogicException('transaction_required');
        $q=$input['quantity'];$s=$station['id'];$r=$row['id'];
        $this->trainers[$trainerId]['money']-=$row['unitPrice']*$q;
        if($this->rows[$s][$r]['stock']!==null)$this->rows[$s][$r]['stock']-=$q;
        $this->rows[$s][$r]['used'][$trainerId]=($this->rows[$s][$r]['used'][$trainerId]??0)+$q;
        $this->bags[$trainerId][$row['itemId']]=($this->bags[$trainerId][$row['itemId']]??0)+$q;
        $this->ledger[]=['stationId'=>$s,'rowId'=>$r,'trainerId'=>$trainerId,'quantity'=>$q];
        if($this->failAfterGrant)throw new \RuntimeException('simulated_grant_failure');
    }
}
