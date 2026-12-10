<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** A host adapter must resolve a complete ACL snapshot and immutable private asset
 * reference; F19: current context OR known map with equipped MAP. Never accept
 * map ACLs, viewer or asset path supplied by PG. No actual storage implementation. */
interface MapMediaSource
{
    /** Null for absent or unauthorized map; otherwise trusted width,height,coverage,
     * areas and immutable asset reference, all from the same authorized snapshot. */
    public function authorizedPlan(int $viewerTrainerId,int $mapId):?array;
    /** Private bytes of exactly the immutable reference returned by authorizedPlan. */
    public function originalBytes(array $plan):string;
}
final class ProtectedMapMedia
{
    private \Closure $render;
    public function __construct(private MapMediaSource $source,?\Closure $renderer=null){$this->render=$renderer??MapPngRenderer::render(...);}
    /** Host passes SERVER-authenticated actor; route not registered. Master preview
     * uses an explicit master-only route with viewer authorization, not this route.
     * Host must prevent auth changes during response by revalidating plan/version
     * per chosen snapshot contract; no cache or public storage endpoint. */
    public function dispatch(string $method,string $path,?array $actor):?array
    {
        if($method!=='GET'||!preg_match('~^/locations/maps/([1-9][0-9]{0,15})/image$~D',$path,$m))return null;
        if($actor===null)return self::error(401);
        if(($actor['status']??null)!=='active'||($actor['role']??null)!=='trainer'||!is_int($actor['trainer_id']??null)||$actor['trainer_id']<1)return self::error(403);
        $id=(int)$m[1];if($id>9007199254740991)return self::error(404);
        try{
            $plan=$this->source->authorizedPlan($actor['trainer_id'],$id);
            if($plan===null)return self::error(404);
            if(!is_int($plan['width']??null)||!is_int($plan['height']??null)||!is_string($plan['coverage']??null)||!is_array($plan['areas']??null))throw new \RuntimeException('INVALID_PLAN');
            // Validate policy before reading any original, even if injected renderer used.
            new MapRedaction($plan['width'],$plan['height'],$plan['coverage'],$plan['areas']);
            $bytes=($this->render)($this->source->originalBytes($plan),$plan['width'],$plan['height'],$plan['coverage'],$plan['areas']);
            if(!is_string($bytes)||!str_starts_with($bytes,"\x89PNG\r\n\x1a\n")||!str_ends_with($bytes,"\x00\x00\x00\x00IEND\xaeB`\x82"))throw new \RuntimeException('INVALID_RENDER');
            return ['http'=>200,'headers'=>self::headers()+['Content-Type'=>'image/png'],'body'=>$bytes];
        }catch(\Throwable){return self::error(503);}
    }
    private static function headers():array{return ['Cache-Control'=>'private, no-store','Vary'=>'Authorization','X-Content-Type-Options'=>'nosniff'];}
    private static function error(int $status):array{return ['http'=>$status,'headers'=>self::headers()+['Content-Type'=>'application/json; charset=utf-8'],'body'=>json_encode(['ok'=>false,'error'=>$status===503?'Servizio non disponibile.':'Risorsa non disponibile.'],JSON_THROW_ON_ERROR)];}
}
