<?php
declare(strict_types=1);
namespace Pokelar\Prototype\DistributionV03;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

/** Pure mapping for cutover; association only, no duplicate stock source. Input normalized by PDO adapter.
 * Refuse ambiguous prices/IDs. Master reconciliation is required, not silent conversion. */
final class LegacyNormalize {
    public static function row(string $source,array $r,?int $resolvedItemId,?int $confirmedBuyPrice,?int $confirmedSellPrice):array {
        if(!in_array($source,['warehouse','mensa'],true)||!is_int($r['id']??null)||$r['id']<=0||!array_key_exists('stock_qty',$r)||!array_key_exists('item_id',$r)||!array_key_exists('price',$r)||!array_key_exists($source==='mensa'?'daily_limit':'max_limit_per_trainer',$r))throw new \DomainException('incomplete_source');
        $stock=$r['stock_qty'];if(($stock===null&&$source!=='mensa')||($stock!==null&&(!is_int($stock)||$stock<0||$stock>2147483647)))throw new \DomainException('stock_reconcile');
        if($resolvedItemId===null||$resolvedItemId<=0||($r['item_id']!==null&&$r['item_id']!==$resolvedItemId))throw new \DomainException('item_reconcile');
        foreach([$confirmedBuyPrice,$confirmedSellPrice] as $v)if($v!==null&&$v<0)throw new \DomainException('price_reconcile');
        $availability=$r[$source==='mensa'?'available':'is_available']??null;
        if(!in_array($availability,[0,1,false,true],true))throw new \DomainException('availability_reconcile');
        // Never derive price by stripping punctuation or invent a sell price. null means operation not configured.
        return ['origin'=>['source'=>$source,'id'=>$r['id']],'itemId'=>$resolvedItemId,'stock'=>$stock,'available'=>(bool)$availability,'buyPrice'=>$confirmedBuyPrice,'sellPrice'=>$confirmedSellPrice,'legacyLimit'=>$r[$source==='mensa'?'daily_limit':'max_limit_per_trainer'],'legacyPrice'=>$r['price'],'enforceLegacyLimit'=>false];
    }
}
