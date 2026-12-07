<?php
declare(strict_types=1);
namespace Pokelar\Prototype\Distribution;
/** Isolated route adapter; no registration in production router. $actor resolved by caller. */
final class Routes {
    public function __construct(private Service $service){}
    public function submit(array $actor,array $body): array {return $this->dispatch(fn()=>$this->service->submit($actor,$body));}
    public function resolve(array $actor,int $trainerId,string $key,array $body): array {
        return $this->dispatch(function()use($actor,$trainerId,$key,$body){
            if (array_keys($body)!==['decision']||!is_string($body['decision'])) throw new Denied('invalid_input');
            return $this->service->resolve($actor,$trainerId,$key,$body['decision']);
        });
    }
    private function dispatch(callable $action): array {
        try {$result=$action(); return ['http'=>$result['status']==='pending'?202:200,'body'=>['ok'=>true]+$result];}
        catch(Denied $e){$code=$e->getMessage();$http=match($code){'forbidden'=>403,'invalid_input','invalid_key'=>400,'unavailable'=>404,default=>409};return ['http'=>$http,'body'=>['ok'=>false,'error'=>$code]];}
        // Unexpected exceptions must be handled by the existing API exception handler; never echo SQL.
    }
}
