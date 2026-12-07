<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;
/** Isolated route adapter. Actor must come from pokelar_require_auth/master,
 * never from HTTP body. Caller provides verified JSON and exact normalized path.
 * No HTTP server registration, headers, PDO or global runtime changes. */
final class ActionRoutes {
    public function __construct(private ActionService $service) {}
    public function dispatch(string $method,string $path,?array $actor,array $body): ?array {
        $submit=$method==='POST'&&$path==='/locations/me/actions';
        $resolve=$method==='PATCH'&&preg_match('~^/admin/locations/live/requests/([1-9][0-9]{0,15})$~D',$path,$m);
        if(!$submit&&!$resolve)return null;
        try {
            if($actor===null)throw new ApiProblem(401,'UNAUTHENTICATED');
            if(($actor['status']??null)!=='active')throw new ApiProblem(403,'FORBIDDEN');
            if($submit){
                if(($actor['role']??null)!=='trainer'||!is_int($actor['trainer_id']??null))throw new ApiProblem(403,'FORBIDDEN');
                $out=$this->service->submit($actor['trainer_id'],$body);
            }else{
                if(($actor['role']??null)!=='master'||!is_int($actor['id']??null))throw new ApiProblem(403,'FORBIDDEN');
                if(array_diff(array_keys($body),['decision'])||!is_string($body['decision']??null))throw new ApiProblem(422,'INVALID_INPUT');
                $id=(int)$m[1];if($id>9007199254740991)throw new ApiProblem(422,'INVALID_ID');
                $out=$this->service->resolve($actor['id'],$id,$body['decision']);
            }
            return ['http'=>$out['status']==='pending'?202:200,'body'=>$out];
        }catch(ApiProblem $e){return self::failure($e->http,$e->problem);}
        catch(\InvalidArgumentException $e){return self::failure(422,'INVALID_INPUT');}
        // Real adapter must log exception server-side with no confidential payload.
        catch(\Throwable $e){return self::failure(503,'LOCATION_UNAVAILABLE');}
    }
    private static function failure(int $http,string $code):array {
        return ['http'=>$http,'body'=>['ok'=>false,'code'=>$code,'error'=>match($http){401=>'Sessione non valida.',403=>'Azione non consentita.',404=>'Risorsa non disponibile.',409=>'Richiesta non applicabile.',422=>'Dati non validi.',default=>'Servizio non disponibile.'}]];
    }
}
