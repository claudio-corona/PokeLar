<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

final class ApiProblem extends \RuntimeException {
    public function __construct(public readonly int $http, public readonly string $problem) {parent::__construct($problem);}
}
/** Server-only port. All calls inside atomic() use the SAME transaction. Adapter must
 * enforce ownership, current context, battle exclusion, ACL, link direction and revisions.
 * No waiting for Master in a transaction. No integration lock order is prescribed here. */
interface ActionStore {
    public function atomic(callable $work): mixed;
    public function find(int $trainerId,string $key): ?array;
    public function byId(int $id): ?array;
    /** Resolve canonical subject and facts, NEVER from client flags. Return subjectId,
     * revision, disposition (apply/pending/denied), internal plan. During resolution
     * re-check all facts; approved=true only after authenticated Master decision.
     * collect_loot may only return apply on approval with inventory adapter ready. */
    public function evaluate(int $trainerId,array $payload,bool $approved): array;
    public function insert(int $trainerId,array $input,array $evaluation): array;
    /** All effects (including followers, discovery, revision, loot receipt) or none. */
    public function apply(array $request,array $evaluation,?int $masterUserId): void;
    public function finish(int $requestId,string $status,?int $masterUserId): array;
}
final class ActionService {
    public function __construct(private ActionStore $store) {}
    private static function receipt(array $r): array {
        return ['ok'=>true,'status'=>$r['status'],'requestId'=>$r['id']];
    }
    public function submit(int $trainerId,array $body): array {
        if($trainerId<1)throw new ApiProblem(403,'FORBIDDEN');
        $input=ActionInput::parse($body);
        return $this->store->atomic(function()use($trainerId,$input){
            // Replay BEFORE reading mutable state, scoped to authenticated trainer.
            $old=$this->store->find($trainerId,$input['requestKey']);
            if($old!==null){
                if(!hash_equals($old['payloadHash'],$input['payloadHash']))throw new ApiProblem(409,'REQUEST_CONFLICT');
                return self::receipt($old);
            }
            $e=$this->store->evaluate($trainerId,$input['payload'],false);
            if($e['disposition']==='denied')throw new ApiProblem(403,'ACTION_DENIED');
            if(!LocationRules::revisionMatches($input['payload']['expectedPositionRevision'],$e['revision']))throw new ApiProblem(409,'STALE_POSITION');
            if(!in_array($e['disposition'],['apply','pending'],true))throw new \LogicException('INVALID_PLAN');
            $r=$this->store->insert($trainerId,$input,$e);
            if(($r['status']??null)!=='pending')throw new \LogicException('INVALID_INSERT_STATUS');
            // Defense in depth: E18 cannot be bypassed even by mistaken evaluator.
            if($e['disposition']==='pending'||$input['payload']['type']==='collect_loot')return self::receipt($r);
            $this->store->apply($r,$e,null);
            return self::receipt($this->store->finish($r['id'],'applied',null));
        });
    }
    public function resolve(int $masterUserId,int $id,string $decision): array {
        if($masterUserId<1)throw new ApiProblem(403,'FORBIDDEN');
        if(!in_array($decision,['approve','reject','cancel'],true))throw new ApiProblem(422,'INVALID_DECISION');
        return $this->store->atomic(function()use($masterUserId,$id,$decision){
            $r=$this->store->byId($id);
            if($r===null)throw new ApiProblem(404,'NOT_FOUND');
            if($r['status']!=='pending')return self::receipt($r);
            if($decision!=='approve')return self::receipt($this->store->finish($id,$decision==='reject'?'rejected':'cancelled',$masterUserId));
            $e=$this->store->evaluate($r['trainerId'],$r['payload'],true);
            if($e['subjectId']!==$r['subjectId']||!LocationRules::revisionMatches($r['payload']['expectedPositionRevision'],$e['revision'])||$e['disposition']==='denied')
                return self::receipt($this->store->finish($id,'cancelled',$masterUserId));
            // Incomplete integration or another pending prerequisite: do not fake success.
            if($e['disposition']!=='apply')throw new ApiProblem(409,'ACTION_NOT_READY');
            $this->store->apply($r,$e,$masterUserId);
            return self::receipt($this->store->finish($id,'applied',$masterUserId));
        });
    }
}
