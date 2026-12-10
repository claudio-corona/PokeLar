<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

/** Projection of presence rows with SERVER-resolved context authorization and labels.
 * Does not decide whether a room/map/POI is authorized or serve images. The caller must
 * supply only a consistent authenticated snapshot. Unknown markers cannot reveal IDs. */
final class SceneProjection {
    public static function presences(array $rows,int $currentMapId):array {
        $out=[];
        foreach($rows as $r){
            if(($r['mapId']??null)!==$currentMapId)continue;
            $v=LocationRules::visibility($r['defaultVisibility'],$r['override']??null,$r['known']??false,$r['masked']??false,($r['contextAllowed']??false)===true);
            $marker=LocationRules::marker($r,$v,$r['anonymousKind']??'presence',$r['authorizedLabel']??null,$r['authorizedAvatar']??null);
            if($marker!==null)$out[]=$marker;
        }
        return $out;
    }
    /** Pass ONLY the completed allowlisted player DTO, including media revision if relevant.
     * Stable token on changes to invisible state. Secret is supplied by server, not committed. */
    public static function version(int $viewer,array $authorizedDto,string $secret):string {
        if($viewer<1||strlen($secret)<32)throw new \InvalidArgumentException('INVALID_VERSION_CONTEXT');
        unset($authorizedDto['version']);
        return hash_hmac('sha256',json_encode([$viewer,$authorizedDto],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$secret);
    }
}
