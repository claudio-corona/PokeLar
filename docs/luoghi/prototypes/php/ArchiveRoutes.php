<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

/** Isolated Master archive dispatcher. Paths are candidates; use existing router/auth.
 * PUT is full replacement of NEW editable fields; PATCH merges inside transaction.
 * Legacy columns are preserved. No media upload, live command or inventory route. */
final class ArchiveRoutes {
    private const KINDS=['locations'=>'location','location-maps'=>'map','location-areas'=>'area','location-pois'=>'poi','location-links'=>'link'];
    public function __construct(private LocationArchiveRepository $archive){}
    public function dispatch(string $method,string $path,?array $actor,array $body):?array{
        $scope=null;$id=null;$scopeField=null;
        if(preg_match('~^/admin/locations/([1-9][0-9]{0,15})/(maps|pois)$~D',$path,$m)){$scope=(int)$m[1];$kind=$m[2]==='maps'?'map':'poi';$scopeField='locationId';}
        elseif(preg_match('~^/admin/location-maps/([1-9][0-9]{0,15})/areas$~D',$path,$m)){$scope=(int)$m[1];$kind='area';$scopeField='mapId';}
        elseif(preg_match('~^/admin/(locations|location-maps|location-areas|location-pois|location-links)(?:/([1-9][0-9]{0,15}))?$~D',$path,$m)){$id=isset($m[2])?(int)$m[2]:null;$kind=self::KINDS[$m[1]];}
        else return null;
        if(!($method==='GET'||$method==='POST'&&$id===null||in_array($method,['PUT','PATCH','DELETE'],true)&&$id!==null))return null;
        try{
            if($actor===null)throw new ApiProblem(401,'UNAUTHENTICATED');
            if(($actor['role']??null)!=='master'||($actor['status']??null)!=='active')throw new ApiProblem(403,'FORBIDDEN');
            if($id!==null)ArchiveInput::id($id);if($scope!==null)ArchiveInput::id($scope);
            if($method==='GET')return ['http'=>200,'body'=>['ok'=>true]+($id===null?$this->archive->list($kind,$scope):$this->archive->detail($kind,$id))];
            $rev=$body['expectedRevision']??null;if(!is_int($rev)||$rev<0)throw new \InvalidArgumentException('INVALID_REVISION');unset($body['expectedRevision']);
            if($scopeField!==null){if(array_key_exists($scopeField,$body)&&$body[$scopeField]!==$scope)throw new \InvalidArgumentException('SCOPE_MISMATCH');$body[$scopeField]=$scope;}
            if($method==='DELETE') {if($body)throw new \InvalidArgumentException('UNEXPECTED_FIELD');$out=$this->archive->delete($kind,$id,$rev);}else $out=$this->archive->save($kind,$id,$body,$rev,$method==='PATCH');
            return ['http'=>$method==='POST'?201:200,'body'=>['ok'=>true]+$out];
        }catch(ApiProblem $e){return ['http'=>$e->http,'body'=>['ok'=>false,'code'=>$e->problem]];}
        catch(\InvalidArgumentException $e){return ['http'=>422,'body'=>['ok'=>false,'code'=>'INVALID_INPUT']];}
        catch(\PDOException $e){return ['http'=>$e->getCode()==='23000'?409:503,'body'=>['ok'=>false,'code'=>$e->getCode()==='23000'?'REFERENCED_RESOURCE':'LOCATION_UNAVAILABLE']];}
        catch(\Throwable $e){return ['http'=>503,'body'=>['ok'=>false,'code'=>'LOCATION_UNAVAILABLE']];}
    }
}
