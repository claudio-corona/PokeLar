<?php
declare(strict_types=1);
namespace Pokelar\Prototype\DistributionV03;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/../../v02/php/Rules.php';
use Pokelar\Prototype\DistributionV02\{Rules,Denied};

/** All methods run in one host-owned transaction, with the shared lock order.
 * Do not use client data to implement these ports. No nested commits, external I/O or waiting for Master. */
interface Store {
    public function transaction(callable $work): mixed;
    public function actorAuthorized(array $actor): bool;
    public function trainer(int $id): ?array;
    public function station(int $id,int $trainer): ?array;
    /** Resolve canonical row + selected transferable units + effect/target eligibility.
     * row=null only for confirmed absence (never hidden). binding: stable SHA256 of item identity,
     * applicable configuration/effect/target and exact selected outgoing units/revision. Exclude stock and balance. */
    public function selection(int $trainer,array $input): array;
    public function catalogRows(int $station,int $trainer): array;
    public function receipt(int $trainer,string $key): ?array;
    /** Unique (trainer,key); collision requires transaction retry or conflict, never overwrite another hash. */
    public function saveReceipt(array $receipt): void;
    /** Set stock / create missing row, using authoritative plan and canonical entity association. Return row ID. */
    public function writeStock(array $plan): int;
    public function changeMoney(int $trainer,int $delta): void;
    /** Reuse append/remove helpers, exact unit metadata and reservation checks; no new inventory. */
    public function changeInventory(array $plan): void;
    /** Reuse canonical effect engine inside THIS transaction, never call a transaction-owning HTTP handler.
     * Unsupported target/profile fails closed; stable per-unit effect keys; no separate bag delivery. */
    public function consume(array $plan): void;
    /** Null when narrative clock not set, canonical hour otherwise; no change to clock. */
    public function campaignHour(): ?int;
    /** Append to canonical history, same transaction. Unique receipt identity for operation history. */
    public function appendHistory(array $event): void;
}
final class Service {
    public function __construct(private Store $store) {}
    private function actor(array $actor,string $role): void {
        if (($actor['role']??null)!==$role||($actor['active']??null)!==true||!is_int($actor['userId']??null)||$actor['userId']<=0||!$this->store->actorAuthorized($actor)) throw new Denied('forbidden');
    }
    private function trainer(int $id): array {
        $t=$this->store->trainer($id);
        if (($t['id']??null)!==$id||($t['active']??null)!==true||($t['type']??null)!=='PG') throw new Denied('unavailable');
        return $t;
    }
    private function pg(array $actor): int {
        $this->actor($actor,'trainer');$id=$actor['trainerId']??null;
        if (!is_int($id)||$id<1) throw new Denied('forbidden');$this->trainer($id);return $id;
    }
    private function context(int $id,array $input): array {
        $trainer=$this->trainer($id);$station=$this->store->station($input['stationId'],$id);
        if (($station['id']??null)!==$input['stationId']) throw new Denied('unavailable');
        Rules::catalog($trainer,$station,[]); // authorize context before resolving item/units
        $s=$this->store->selection($id,$input);
        // Missing keys are adapter errors, not an absent stock row. Fail closed.
        if (!array_key_exists('row',$s)||!array_key_exists('owned',$s)||!is_string($s['binding']??null)||!preg_match('/\A[0-9a-f]{64}\z/D',$s['binding'])) throw new \LogicException('Invalid canonical selection');
        return [$trainer,$station,$s['row'],$s['owned'],$s['binding']];
    }
    private function output(array $r): array {return ['requestKey'=>$r['input']['requestKey'],'status'=>$r['status']];}
    public function catalog(array $actor,int $stationId): array {
        return $this->store->transaction(function() use($actor,$stationId){$id=$this->pg($actor);$s=$this->store->station($stationId,$id);if (($s['id']??null)!==$stationId) throw new Denied('unavailable');return Rules::catalog($this->trainer($id),$s,$this->store->catalogRows($stationId,$id));});
    }
    public function submit(array $actor,array $raw): array {
        $i=Rules::input($raw);$hash=Rules::hash($i);
        return $this->store->transaction(function()use($actor,$i,$hash){
            $id=$this->pg($actor);$old=$this->store->receipt($id,$i['requestKey']);
            if($old!==null){if($old['userId']!==$actor['userId'])throw new Denied('forbidden');if(!hash_equals($old['hash'],$hash))throw new Denied('request_conflict');return $this->output($old);}
            [$t,$s,$row,$owned,$binding]=$this->context($id,$i);$plan=Rules::plan($i,$t,$s,$row,$owned);
            $r=['trainerId'=>$id,'userId'=>$actor['userId'],'input'=>$i,'hash'=>$hash,'policyRevision'=>$plan['policyRevision'],'itemId'=>$plan['itemId'],'rowId'=>$plan['rowId'],'binding'=>$binding,'status'=>'pending','resolvedBy'=>null];
            if($plan['status']==='ready'){$this->apply($plan,$r,$actor['userId']);$r['status']='applied';}
            $this->store->saveReceipt($r);return $this->output($r);
        });
    }
    public function resolve(array $actor,int $id,string $key,string $decision): array {
        if($id<1||!preg_match('/\A[A-Za-z0-9_-]{16,64}\z/D',$key)||!in_array($decision,['approve','reject','cancel'],true))throw new Denied('invalid_input');
        return $this->store->transaction(function()use($actor,$id,$key,$decision){
            $this->actor($actor,'master');$r=$this->store->receipt($id,$key);if($r===null)throw new Denied('unavailable');
            if($r['status']!=='pending')return $this->output($r);
            $r['resolvedBy']=$actor['userId'];
            if($decision!=='approve'){$r['status']=$decision==='reject'?'rejected':'cancelled';}
            else{
                try{
                    $requester=['role'=>'trainer','active'=>true,'userId'=>$r['userId'],'trainerId'=>$id];$this->pg($requester);
                    [$t,$s,$row,$owned,$binding]=$this->context($id,$r['input']);
                    if(!hash_equals($r['binding'],$binding))throw new Denied('stale_selection');
                    $plan=Rules::approve($actor,$r,$t,$s,$row,$owned);
                }catch(Denied){$r['status']='cancelled';$this->store->saveReceipt($r);return $this->output($r);}
                // Mutation/infrastructure failures MUST escape and roll back. Never turn these into cancellation.
                $this->apply($plan,$r,$actor['userId']);$r['status']='applied';
            }
            $this->store->saveReceipt($r);return $this->output($r);
        });
    }
    private function apply(array $p,array $r,int $actorId): void {
        if($p['status']!=='ready')throw new \LogicException('Plan not ready');
        $hour=$this->store->campaignHour();if($hour!==null&&$hour<0)throw new \LogicException('Invalid clock');
        // Store/host owns lock order, all locks required before writes. These are mutation calls, NOT lock acquisition order.
        $rowId=$this->store->writeStock($p);if($rowId<=0)throw new \LogicException('Invalid stock row');
        if($p['moneyDelta']!==0)$this->store->changeMoney($p['trainerId'],$p['moneyDelta']);
        if($p['inventoryDelta']!==0)$this->store->changeInventory($p);
        if($p['consumeQty']>0)$this->store->consume($p);
        $this->store->appendHistory(['stationId'=>$p['stationId'],'rowId'=>$rowId,'itemId'=>$p['itemId'],'trainerId'=>$p['trainerId'],'requestKey'=>$r['input']['requestKey'],'operation'=>$r['input']['operation'],'quantity'=>$p['quantity'],'unitPrice'=>$r['input']['expectedUnitPrice'],'moneyDelta'=>$p['moneyDelta'],'delivery'=>$r['input']['delivery']??null,'campaignHour'=>$hour,'campaignDay'=>$hour===null?null:intdiv($hour,24),'actorUserId'=>$actorId,'requesterUserId'=>$r['userId']]);
    }
}
