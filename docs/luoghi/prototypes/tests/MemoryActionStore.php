<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations\Tests;
use Pokelar\Docs\Locations\{ActionStore,LocationRules};
/** Synthetic fixture only, NOT persistence or a production authorization adapter. */
final class MemoryActionStore implements ActionStore {
    public array $requests=[];
    public array $actors=[1=>['revision'=>8,'mode'=>'free','battle'=>false],2=>['revision'=>8,'mode'=>'request','battle'=>false]];
    public int $effects=0;
    public bool $lootReady=false;
    public bool $failAfterEffect=false;
    public function atomic(callable $work):mixed {
        $snapshot=[$this->requests,$this->actors,$this->effects];
        try{return $work();}catch(\Throwable $e){[$this->requests,$this->actors,$this->effects]=$snapshot;throw $e;}
    }
    public function find(int $trainerId,string $key):?array {
        foreach($this->requests as $r)if($r['trainerId']===$trainerId&&$r['key']===$key)return $r;return null;
    }
    public function byId(int $id):?array{return $this->requests[$id]??null;}
    public function evaluate(int $trainerId,array $payload,bool $approved):array {
        $a=$this->actors[$trainerId]??['revision'=>0,'mode'=>'locked','battle'=>true];
        $eligible=isset($this->actors[$trainerId])&&($payload['type']==='move'&&$payload['target']['mapId']===31||$payload['type']==='collect_loot'&&$payload['lootId']===41);
        $d=LocationRules::disposition($payload['type'],$a['mode'],$eligible,$a['battle']);
        if($approved&&$d==='pending'&&($payload['type']!=='collect_loot'||$this->lootReady))$d='apply';
        return ['subjectId'=>$trainerId+100,'revision'=>$a['revision'],'disposition'=>$d];
    }
    public function insert(int $trainerId,array $input,array $evaluation):array {
        $id=count($this->requests)+1;
        return $this->requests[$id]=['id'=>$id,'trainerId'=>$trainerId,'key'=>$input['requestKey'],'payloadHash'=>$input['payloadHash'],'payload'=>$input['payload'],'subjectId'=>$evaluation['subjectId'],'status'=>'pending'];
    }
    public function apply(array $request,array $evaluation,?int $masterUserId):void {
        if($request['payload']['type']==='collect_loot'&&(!$masterUserId||!$this->lootReady))throw new \LogicException('LOOT_GATE');
        $this->effects++;
        if($request['payload']['type']==='move')$this->actors[$request['trainerId']]['revision']++;
        if($this->failAfterEffect)throw new \RuntimeException('synthetic failure');
    }
    public function finish(int $requestId,string $status,?int $masterUserId):array {
        $this->requests[$requestId]['status']=$status;return $this->requests[$requestId];
    }
}
