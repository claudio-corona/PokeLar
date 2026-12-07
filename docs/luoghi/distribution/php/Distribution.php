<?php
declare(strict_types=1);
namespace Pokelar\Prototype\Distribution;

/** Candidate only. Store methods MUST use one transaction and authoritative, locked data. */
interface Store {
    public function transaction(callable $work): mixed;
    /** Resolve canonical trainer, active status, location and battle participation from server. */
    public function trainer(int $trainerId): ?array;
    /** Re-check account active and still assigned to the trainer, including on approval. */
    public function requesterAuthorized(int $userId, int $trainerId): bool;
    /** Resolve instance, POI, ACL and device policy for this viewer, never from request. */
    public function station(int $stationId, int $trainerId): ?array;
    /** Resolve stock row by instance + ID; normalize legacy limits/prices before returning. */
    public function row(int $stationId, int $rowId, int $trainerId): ?array;
    public function receipt(int $trainerId, string $key): ?array;
    public function saveReceipt(array $receipt): void;
    /** Atomically debit, decrement, append to canonical inventory, and log. No commit here. */
    public function grant(int $trainerId, array $station, array $row, array $input): void;
}
final class Denied extends \RuntimeException {}
final class Input {
    public static function parse(array $raw): array {
        $fields=['requestKey','stationId','rowId','quantity','section','expectedUnitPrice'];
        if (array_diff(array_keys($raw),$fields)||array_diff($fields,array_keys($raw))) throw new Denied('invalid_input');
        if (!is_string($raw['requestKey'])||!preg_match('/\A[A-Za-z0-9_-]{16,64}\z/D',$raw['requestKey'])) throw new Denied('invalid_key');
        foreach (['stationId','rowId','quantity','expectedUnitPrice'] as $field) {
            if (!is_int($raw[$field])||$raw[$field]<($field==='expectedUnitPrice'?0:1)) throw new Denied('invalid_input');
        }
        if ($raw['quantity']>99||$raw['expectedUnitPrice']>intdiv(PHP_INT_MAX,99)||!in_array($raw['section'],['BORSA','TASCA','HEALING'],true)) throw new Denied('invalid_input');
        $out=[]; foreach($fields as $field) $out[$field]=$raw[$field]; return $out;
    }
    public static function hash(array $input): string {return hash('sha256',json_encode(self::parse($input),JSON_THROW_ON_ERROR));}
}
final class Rules {
    /** Context is server-derived. No inferred permission from movement, map, or user input. */
    public static function access(?array $trainer, ?array $station): void {
        if (($trainer['active']??false)!==true||($trainer['type']??null)!=='PG'||($trainer['inBattle']??true)!==false) throw new Denied('unavailable');
        if (($station['kind']??null)!=='distribution'||($station['available']??false)!==true||($station['authorized']??false)!==true) throw new Denied('unavailable');
        $location=$trainer['locationId']??null;
        if (!is_int($location)||$location<=0||$location!==($station['locationId']??null)) throw new Denied('unavailable');
        if (!in_array($station['mode']??null,['free','request'],true)||!is_int($station['policyRevision']??null)||$station['policyRevision']<0) throw new Denied('unavailable');
    }
    public static function stock(?array $row, array $input, array $trainer): void {
        if (($row['available']??false)!==true||($row['stationId']??null)!==$input['stationId']||($row['id']??null)!==$input['rowId']||!is_int($row['itemId']??null)||$row['itemId']<=0) throw new Denied('unavailable');
        // null has meaning only after explicit adapter normalization; unverified fields fail closed.
        if (!array_key_exists('stock',$row)||!array_key_exists('remainingLimit',$row)) throw new Denied('unavailable');
        foreach (['stock','remainingLimit'] as $field) {
            $v=$row[$field]; if ($v!==null&&(!is_int($v)||$v<$input['quantity'])) throw new Denied('insufficient_stock_or_limit');
        }
        if (!is_int($row['unitPrice']??null)||$row['unitPrice']<0||$row['unitPrice']!==$input['expectedUnitPrice']) throw new Denied('price_changed');
        if (!is_int($trainer['money']??null)||$trainer['money']<$row['unitPrice']*$input['quantity']) throw new Denied('insufficient_funds');
        if (!in_array($input['section'],$row['allowedSections']??[],true)) throw new Denied('invalid_section');
    }
    /** No raw DB rows, notes, hidden entries, or media URLs. */
    public static function catalog(?array $trainer, ?array $station, array $rows): array {
        self::access($trainer,$station); $items=[];
        foreach ($rows as $r) {
            if (($r['stationId']??null)!==$station['id']||($r['available']??false)!==true||!is_int($r['id']??null)||!is_int($r['itemId']??null)||$r['itemId']<=0||!is_string($r['name']??null)||!array_key_exists('stock',$r)||!array_key_exists('remainingLimit',$r)||!is_int($r['unitPrice']??null)||$r['unitPrice']<0) continue;
            if (($r['stock']!==null&&(!is_int($r['stock'])||$r['stock']<0))||($r['remainingLimit']!==null&&(!is_int($r['remainingLimit'])||$r['remainingLimit']<0))) continue;
            $items[]=['id'=>$r['id'],'itemId'=>$r['itemId'],'name'=>$r['name'],'stock'=>$r['stock'],'remainingLimit'=>$r['remainingLimit'],'unitPrice'=>$r['unitPrice']];
        }
        return ['stationId'=>$station['id'],'mode'=>$station['mode'],'items'=>$items];
    }
}
final class Service {
    public function __construct(private Store $store) {}
    private function publicReceipt(array $receipt): array {
        return ['requestKey'=>$receipt['input']['requestKey'],'status'=>$receipt['status']];
    }
    private function requireActor(array $actor, string $role): void {
        if (($actor['role']??null)!==$role||($actor['active']??false)!==true||!is_int($actor['userId']??null)||$actor['userId']<=0) throw new Denied('forbidden');
    }
    private function context(int $trainerId,array $input): array {
        $trainer=$this->store->trainer($trainerId); $station=$this->store->station($input['stationId'],$trainerId);
        Rules::access($trainer,$station);
        if (($station['id']??null)!==$input['stationId']) throw new Denied('unavailable');
        $row=$this->store->row($input['stationId'],$input['rowId'],$trainerId); Rules::stock($row,$input,$trainer);
        return [$trainer,$station,$row];
    }
    /** $actor is derived from the verified server session, not POST data. */
    public function submit(array $actor,array $raw): array {
        $this->requireActor($actor,'trainer'); $id=$actor['trainerId']??null;
        if (!is_int($id)||$id<=0) throw new Denied('forbidden');
        $input=Input::parse($raw); $hash=Input::hash($input);
        return $this->store->transaction(function() use($id,$input,$hash,$actor){
            $trainer=$this->store->trainer($id);
            if (!$this->store->requesterAuthorized($actor['userId'],$id)||($trainer['active']??false)!==true||($trainer['type']??null)!=='PG') throw new Denied('forbidden');
            $old=$this->store->receipt($id,$input['requestKey']);
            if ($old!==null) {
                if (($old['userId']??null)!==$actor['userId']) throw new Denied('forbidden');
                if (!hash_equals($old['hash'],$hash)) throw new Denied('request_conflict');
                return $this->publicReceipt($old);
            }
            [, $station,$row]=$this->context($id,$input);
            $receipt=['trainerId'=>$id,'userId'=>$actor['userId'],'input'=>$input,'hash'=>$hash,'policyRevision'=>$station['policyRevision'],'status'=>'pending','resolvedBy'=>null];
            if ($station['mode']==='free') {
                $this->store->grant($id,$station,$row,$input); $receipt['status']='applied';
            }
            $this->store->saveReceipt($receipt); return $this->publicReceipt($receipt);
        });
    }
    public function resolve(array $actor,int $trainerId,string $key,string $decision): array {
        $this->requireActor($actor,'master');
        if ($trainerId<=0||!preg_match('/\A[A-Za-z0-9_-]{16,64}\z/D',$key)||!in_array($decision,['approve','reject','cancel'],true)) throw new Denied('invalid_input');
        return $this->store->transaction(function()use($actor,$trainerId,$key,$decision){
            $receipt=$this->store->receipt($trainerId,$key);
            if ($receipt===null) throw new Denied('unavailable');
            if ($receipt['status']!=='pending') return $this->publicReceipt($receipt);
            if ($decision==='reject') $receipt['status']='rejected';
            elseif($decision==='cancel') $receipt['status']='cancelled';
            else {
                try {
                    if (!$this->store->requesterAuthorized($receipt['userId'],$trainerId)) throw new Denied('forbidden');
                    [, $station,$row]=$this->context($trainerId,$receipt['input']);
                    if ($station['policyRevision']!==$receipt['policyRevision']) throw new Denied('policy_changed');
                } catch(Denied $e) {
                    // Only validation failures close the request; infrastructure/grant failures roll back.
                    $receipt['status']='cancelled'; $receipt['resolvedBy']=$actor['userId']; $this->store->saveReceipt($receipt); return $this->publicReceipt($receipt);
                }
                $this->store->grant($trainerId,$station,$row,$receipt['input']); $receipt['status']='applied';
            }
            $receipt['resolvedBy']=$actor['userId']; $this->store->saveReceipt($receipt);return $this->publicReceipt($receipt);
        });
    }
}
