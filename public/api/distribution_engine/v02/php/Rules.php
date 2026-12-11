<?php
declare(strict_types=1);
namespace Pokelar\Prototype\DistributionV02;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Pure candidate. All context arguments except $raw come from the authoritative server. */
final class Denied extends \RuntimeException {}
final class Rules {
    // Storage bound, not a per-player or per-day game limit; confirm against real schema.
    public const MAX_QTY = 2147483647;
    public const OPS = ['withdraw','deposit','purchase','sell'];
    private static function require(bool $valid, string $reason='invalid_input'): void {
        if (!$valid) throw new Denied($reason);
    }
    private static function integer(mixed $n, int $min=0, int $max=self::MAX_QTY): bool {
        return is_int($n) && $n >= $min && $n <= $max;
    }
    public static function input(array $raw): array {
        $op=$raw['operation']??null;
        self::require(in_array($op,self::OPS,true));
        $incoming=in_array($op,['withdraw','purchase'],true);
        $fields=['requestKey','stationId','operation','quantity','expectedUnitPrice', $incoming?'rowId':'inventoryId'];
        if($incoming) $fields[]='delivery';
        self::require(!array_diff(array_keys($raw),$fields)&&!array_diff($fields,array_keys($raw)));
        self::require(is_string($raw['requestKey'])&&preg_match('/\A[A-Za-z0-9_-]{16,64}\z/D',$raw['requestKey'])===1);
        foreach(['stationId',$incoming?'rowId':'inventoryId'] as $k) self::require(self::integer($raw[$k],1,PHP_INT_MAX));
        self::require(self::integer($raw['quantity'],1));
        self::require(self::integer($raw['expectedUnitPrice'],0,PHP_INT_MAX));
        if($incoming) self::require(in_array($raw['delivery'],['bag','consume'],true));
        $out=[]; foreach($fields as $f) $out[$f]=$raw[$f]; return $out;
    }
    public static function hash(array $raw): string {return hash('sha256',json_encode(self::input($raw),JSON_THROW_ON_ERROR));}
    private static function master(array $actor): void {
        self::require(($actor['role']??null)==='master'&&($actor['active']??false)===true&&self::integer($actor['userId']??null,1,PHP_INT_MAX),'forbidden');
    }
    private static function access(array $trainer,array $station): void {
        self::require(($trainer['active']??false)===true&&($trainer['type']??null)==='PG'&&($trainer['inBattle']??true)===false,'unavailable');
        self::require(self::integer($trainer['id']??null,1,PHP_INT_MAX)&&self::integer($trainer['locationId']??null,1,PHP_INT_MAX),'unavailable');
        self::require(($station['kind']??null)==='distribution'&&($station['available']??false)===true&&($station['authorized']??false)===true&&($station['locationId']??null)===$trainer['locationId']&&self::integer($station['id']??null,1,PHP_INT_MAX)&&self::integer($station['policyRevision']??null,0,PHP_INT_MAX),'unavailable');
    }
    private static function stock(array $row): ?int {
        self::require(array_key_exists('stock',$row)&&($row['stock']===null||self::integer($row['stock'])),'invalid_stock');
        return $row['stock']; // explicit null means unlimited only after adapter normalization
    }
    private static function row(array $station,array $row): void {
        self::require(($row['stationId']??null)===$station['id']&&($row['available']??false)===true&&self::integer($row['id']??null,1,PHP_INT_MAX)&&self::integer($row['itemId']??null,1,PHP_INT_MAX),'unavailable');
        self::stock($row);
    }
    /** Return plan, never mutate. Pending is not a reservation. The adapter resolves inventory/ACL and effects. */
    public static function plan(array $raw,array $trainer,array $station,?array $row,?array $owned=null): array {
        $i=self::input($raw); self::access($trainer,$station);
        self::require($i['stationId']===$station['id'],'unavailable');
        $op=$i['operation']; $q=$i['quantity']; $mode=$station['operations'][$op]??null;
        self::require(in_array($mode,['free','request'],true),'operation_disabled');
        $in=in_array($op,['withdraw','purchase'],true); $create=false; $delivery=null; $inventoryId=null;
        if($in){
            self::require($row!==null,'unavailable'); self::row($station,$row);
            self::require($row['id']===$i['rowId'],'unavailable');
            $itemId=$row['itemId']; $stock=self::stock($row);
            self::require($stock===null||$stock>=$q,'insufficient_stock');
            $delivery=$i['delivery'];
            self::require(in_array($delivery,$row['deliveries']??[],true),'delivery_disabled');
            if($delivery==='consume') self::require(($row['consumeSupported']??false)===true,'effect_unavailable');
            $after=$stock===null?null:$stock-$q;
        }else{
            self::require($owned!==null&&($owned['id']??null)===$i['inventoryId']&&($owned['trainerId']??null)===$trainer['id']&&self::integer($owned['itemId']??null,1,PHP_INT_MAX),'unavailable');
            // Canonical inventory adapter selects exactly q transferable, unreserved units, retaining dose metadata.
            self::require(self::integer($owned['transferableQty']??null)&&$owned['transferableQty']>=$q&&($owned['selectedQty']??null)===$q&&($owned['transferAllowed']??false)===true,'insufficient_inventory');
            // H11 mandates intact deposits; extending the same guard to sale is a conservative candidate.
            self::require(($owned['selectedIntact']??false)===true,'used_units');
            $itemId=$owned['itemId']; $inventoryId=$owned['id'];
            if($row===null){
                // A missing stock row is not a hidden/disabled row. Adapter must establish absence under lock.
                self::require($op==='deposit'&&($station['acceptUnlisted']??false)===true&&($owned['catalogVerified']??false)===true,'unlisted_item');
                $create=true; $stock=0;
            }else{
                self::row($station,$row); self::require($row['itemId']===$itemId,'unavailable'); $stock=self::stock($row);
            }
            self::require($stock===null||$q<=self::MAX_QTY-$stock,'stock_overflow');
            $after=$stock===null?null:$stock+$q;
        }
        $unit=match($op){'purchase'=>$row['buyPrice']??null,'sell'=>$row['sellPrice']??null,default=>0};
        self::require(self::integer($unit,0,PHP_INT_MAX)&&$unit===$i['expectedUnitPrice']&&$unit<=intdiv(PHP_INT_MAX,$q),'price_changed');
        $total=$unit*$q; $money=$trainer['money']??null;
        self::require(self::integer($money,0,PHP_INT_MAX),'invalid_money');
        self::require($op!=='purchase'||$money>=$total,'insufficient_funds');
        self::require($op!=='sell'||$total<=PHP_INT_MAX-$money,'money_overflow');
        // H6: no remainingLimit, no daily/overall allowance; H15: full quantity only.
        return ['input'=>$i,'hash'=>self::hash($i),'trainerId'=>$trainer['id'],'stationId'=>$station['id'],'policyRevision'=>$station['policyRevision'],'status'=>$mode==='free'?'ready':'pending','itemId'=>$itemId,'rowId'=>$row['id']??null,'createStockRow'=>$create,'stockAfter'=>$after,'quantity'=>$q,'inventoryId'=>$inventoryId,'inventoryDelta'=>$in&&$delivery==='bag'?$q:($in?0:-$q),'consumeQty'=>$delivery==='consume'?$q:0,'moneyDelta'=>match($op){'purchase'=>-$total,'sell'=>$total,default=>0}];
    }
    /** No partial grant; no new quote accepted by Master. Replan in the same transaction as application. */
    public static function approve(array $actor,array $pending,array $trainer,array $station,?array $row,?array $owned=null): array {
        self::master($actor);
        self::require(($pending['status']??null)==='pending'&&($pending['trainerId']??null)===$trainer['id']&&is_array($pending['input']??null)&&($pending['hash']??null)===self::hash($pending['input']),'invalid_receipt');
        self::require(($pending['policyRevision']??null)===($station['policyRevision']??null),'policy_changed');
        $new=self::plan($pending['input'],$trainer,$station,$row,$owned);
        self::require($new['status']==='pending'&&$new['itemId']===$pending['itemId']&&$new['rowId']===$pending['rowId'],'stale_request');
        $new['status']='ready'; return $new;
    }
    /** H5: explicit Master operation; no clock-triggered restock. Null explicitly switches to unlimited. */
    public static function restock(array $actor,array $row,mixed $quantity): array {
        self::master($actor); self::stock($row);
        self::require(self::integer($row['id']??null,1,PHP_INT_MAX),'invalid_stock');
        self::require($quantity===null||self::integer($quantity),'invalid_stock');
        return ['rowId'=>$row['id'],'before'=>$row['stock'],'after'=>$quantity];
    }
    /** H14: copy CURRENT stock/config only, not IDs, log, grants, pending or location. */
    public static function duplicateRows(array $actor,array $rows): array {
        self::master($actor); $out=[];
        foreach($rows as $row){
            self::stock($row); self::require(self::integer($row['itemId']??null,1,PHP_INT_MAX));
            $out[]=array_intersect_key($row,array_flip(['itemId','stock','available','buyPrice','sellPrice','deliveries']));
        } return $out;
    }
    /** H7: exact stock only for authorized viewer. No internal fields or legacy limits. */
    public static function catalog(array $trainer,array $station,array $rows): array {
        self::access($trainer,$station); $out=[];
        foreach($rows as $row){
            try{self::row($station,$row);}catch(Denied){continue;}
            $safe=['id'=>$row['id'],'itemId'=>$row['itemId'],'stock'=>$row['stock']];
            foreach(['buyPrice','sellPrice'] as $k) if(self::integer($row[$k]??null,0,PHP_INT_MAX)) $safe[$k]=$row[$k];
            foreach(['name','category','description','effect','imageUrl'] as $k) if(is_string($row[$k]??null)) $safe[$k]=$row[$k];
            $safe['deliveries']=array_values(array_intersect(['bag','consume'],is_array($row['deliveries']??null)?$row['deliveries']:[]));
            if(($row['consumeSupported']??false)!==true) $safe['deliveries']=array_values(array_diff($safe['deliveries'],['consume']));
            $out[]=$safe;
        }
        $ops=[]; foreach(self::OPS as $op){ $mode=$station['operations'][$op]??'disabled'; $ops[$op]=in_array($mode,['free','request','disabled'],true)?$mode:'disabled'; }
        return ['stationId'=>$station['id'],'operations'=>$ops,'items'=>$out];
    }
}
