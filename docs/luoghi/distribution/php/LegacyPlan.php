<?php
declare(strict_types=1);
namespace Pokelar\Prototype\Distribution;
/** Pure preflight/reconciliation planner. No SQL, no mapping inferred from names. */
final class LegacyPlan {
    /**
     * $sources = ['warehouse'=>rows,'mensa'=>rows] with original rows, including nullable columns.
     * $bindings = [source => ['stationId'=>positive int, 'locationId'=>positive int, 'verified'=>true]].
     * $already = list of ['source'=>..., 'legacyId'=>..., 'stationId'=>..., 'fingerprint'=>...]
     * representing verified associations, not copied stock rows. Never rewrite a migrated row.
     */
    public static function plan(array $sources,array $bindings,array $already=[]):array {
        $expected=['warehouse','mensa'];
        if(array_diff($expected,array_keys($sources))||array_diff(array_keys($sources),$expected))throw new Denied('invalid_sources');
        $stationIds=[];$existing=[];$seen=[];$result=[];
        foreach($expected as $source){$b=$bindings[$source]??null;
            if(($b['verified']??false)!==true||!is_int($b['stationId']??null)||$b['stationId']<=0||!is_int($b['locationId']??null)||$b['locationId']<=0||isset($stationIds[$b['stationId']]))throw new Denied('binding_required');
            $stationIds[$b['stationId']]=true;
        }
        foreach($already as $a){$source=$a['source']??null;$id=$a['legacyId']??null;
            if(!in_array($source,$expected,true)||!is_int($id)||$id<=0||!is_int($a['stationId']??null)||!is_string($a['fingerprint']??null)||!preg_match('/\A[0-9a-f]{64}\z/',$a['fingerprint']))throw new Denied('invalid_existing');
            $k=$source.':'.$id;if(isset($existing[$k]))throw new Denied('duplicate_origin');$existing[$k]=$a;
        }
        foreach($expected as $source){foreach($sources[$source] as $row){
            if(!is_array($row)||!is_int($row['id']??null)||$row['id']<=0||!array_key_exists('stock_qty',$row)||!array_key_exists('item_id',$row)||!array_key_exists('price',$row)||!array_key_exists($source==='mensa'?'daily_limit':'max_limit_per_trainer',$row))throw new Denied('incomplete_legacy_row');
            $id=$row['id'];$k=$source.':'.$id;if(isset($seen[$k]))throw new Denied('duplicate_origin');$seen[$k]=true;
            $station=$bindings[$source]['stationId'];ksort($row,SORT_STRING);
            $fingerprint=hash('sha256',json_encode($row,JSON_THROW_ON_ERROR|JSON_PRESERVE_ZERO_FRACTION));
            $a=$existing[$k]??null;
            if($a!==null){if($a['stationId']!==$station)throw new Denied('binding_conflict');
                // A changed source is a reconciliation issue; never overwrite active destination stock.
                if(!hash_equals($a['fingerprint'],$fingerprint))throw new Denied('source_changed');
            }
            $result[]=['source'=>$source,'legacyId'=>$id,'stationId'=>$station,'fingerprint'=>$fingerprint,'action'=>$a===null?'associate':'skip'];
        }}
        if(array_diff_key($existing,$seen))throw new Denied('missing_source');
        return $result;
    }
}
