<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Strict syntactic validation and retry fingerprint. No authorization and no database operations. */
final class ActionInput
{
    private static function id(mixed $v): int
    {
        // Matches current JSON numeric IDs; reject unsafe JS integers, never truncate.
        if(!is_int($v)||$v<1||$v>9007199254740991)throw new \InvalidArgumentException('INVALID_ID');
        return $v;
    }
    private static function fields(array $a,array $allowed): void
    {
        if(array_diff(array_keys($a),$allowed))throw new \InvalidArgumentException('UNEXPECTED_FIELD');
    }
    private static function target(mixed $v): array
    {
        if(!is_array($v))throw new \InvalidArgumentException('INVALID_TARGET');
        self::fields($v,['mapId','x','y']);
        return ['mapId'=>self::id($v['mapId']??null),'x'=>Geometry::coordinate($v['x']??null),'y'=>Geometry::coordinate($v['y']??null)];
    }
    public static function parse(array $body): array
    {
        $key=$body['requestKey']??null;$type=$body['type']??null;$rev=$body['expectedPositionRevision']??null;
        if(!is_string($key)||!preg_match('/^[A-Za-z0-9._:-]{1,64}$/D',$key))throw new \InvalidArgumentException('INVALID_REQUEST_KEY');
        if(!is_int($rev)||$rev<0||$rev>9007199254740991)throw new \InvalidArgumentException('INVALID_REVISION');
        if(!is_string($type)||!in_array($type,['move','transfer','collect_loot','pokemon_command'],true))throw new \InvalidArgumentException('INVALID_ACTION');
        $base=['requestKey','type','expectedPositionRevision'];$out=['type'=>$type,'expectedPositionRevision'=>$rev];
        switch($type){
            case 'move': self::fields($body,[...$base,'target']);$out['target']=self::target($body['target']??null);break;
            case 'transfer': self::fields($body,[...$base,'linkId']);$out['linkId']=self::id($body['linkId']??null);break;
            case 'collect_loot': self::fields($body,[...$base,'lootId']);$out['lootId']=self::id($body['lootId']??null);break;
            case 'pokemon_command':
                $cmd=$body['command']??null;
                if(!in_array($cmd,['release','recall','follow','stay','goto'],true))throw new \InvalidArgumentException('INVALID_COMMAND');
                self::fields($body,[...$base,'pokemonId','command',...($cmd==='goto'?['target']:[])]);
                $out['pokemonId']=self::id($body['pokemonId']??null);$out['command']=$cmd;
                if($cmd==='goto')$out['target']=self::target($body['target']??null);
                break;
            default: throw new \InvalidArgumentException('INVALID_ACTION');
        }
        // Ordered canonical fields; normalization to DB precision; requester scopes key in DB.
        return ['requestKey'=>$key,'payload'=>$out,'payloadHash'=>hash('sha256',json_encode($out,JSON_THROW_ON_ERROR|JSON_PRESERVE_ZERO_FRACTION))];
    }
}
