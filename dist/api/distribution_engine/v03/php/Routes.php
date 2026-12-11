<?php
declare(strict_types=1);
namespace Pokelar\Prototype\DistributionV03;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/Service.php';
use Pokelar\Prototype\DistributionV02\Denied;
/** Host authenticates before invoking. No router registration. */
final class Routes {
    public function __construct(private Service $service){}
    public function catalog(array $actor,int $id):array{return $this->run(fn()=>$this->service->catalog($actor,$id));}
    public function submit(array $actor,array $body):array{return $this->run(fn()=>$this->service->submit($actor,$body));}
    public function resolve(array $actor,int $id,string $key,array $body):array{return $this->run(function()use($actor,$id,$key,$body){if(array_keys($body)!==['decision']||!is_string($body['decision']))throw new Denied('invalid_input');return $this->service->resolve($actor,$id,$key,$body['decision']);});}
    private function run(callable $f):array{try{$r=$f();return ['http'=>($r['status']??null)==='pending'?202:200,'body'=>['ok'=>true]+$r];}catch(Denied $e){$c=$e->getMessage();return ['http'=>match($c){'forbidden'=>403,'invalid_input'=>400,'unavailable'=>404,default=>409},'body'=>['ok'=>false,'error'=>$c]];}}
}
