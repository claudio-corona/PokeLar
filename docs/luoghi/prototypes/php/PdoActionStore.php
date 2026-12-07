<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

/** Candidate durable request adapter. The supplied evaluator/effect ports must
 * use this SAME transaction and server-derived facts, never HTTP approval flags.
 * No inventory mutation, battle hook, global lock order or implicit commit here. */
final class PdoActionStore implements ActionStore {
    private \Closure $evaluator;
    private \Closure $effects;
    public function __construct(private WriteDatabase $db, callable $evaluator, callable $effects){
        $this->evaluator=\Closure::fromCallable($evaluator);$this->effects=\Closure::fromCallable($effects);
    }
    public function atomic(callable $work):mixed{return $this->db->atomic($work);}
    private const SELECT='SELECT r.id,r.request_key,r.payload_hash,r.requester_trainer_id,r.subject_position_id,r.action_type,r.command,r.target_map_id,r.target_x,r.target_y,r.link_id,r.loot_id,r.expected_position_revision,r.status,p.pokemon_id FROM location_action_requests r JOIN location_positions p ON p.id=r.subject_position_id ';
    private static function hydrate(array $row):array {
        $body=['requestKey'=>$row['request_key'],'type'=>$row['action_type'],'expectedPositionRevision'=>(int)$row['expected_position_revision']];
        switch($row['action_type']){
            case 'move':break;
            case 'transfer':$body['linkId']=(int)$row['link_id'];break;
            case 'collect_loot':$body['lootId']=(int)$row['loot_id'];break;
            case 'pokemon_command':$body['command']=$row['command'];$body['pokemonId']=(int)$row['pokemon_id'];break;
            default:throw new \LogicException('CORRUPT_REQUEST');
        }
        if($body['type']==='move'||($body['command']??null)==='goto'){
            if($row['target_map_id']===null||$row['target_x']===null||$row['target_y']===null)throw new \LogicException('CORRUPT_TARGET');
            $body['target']=['mapId'=>(int)$row['target_map_id'],'x'=>(float)$row['target_x'],'y'=>(float)$row['target_y']];
        }
        $parsed=ActionInput::parse($body);
        if(!hash_equals($row['payload_hash'],$parsed['payloadHash']))throw new \LogicException('REQUEST_HASH_MISMATCH');
        return ['id'=>(int)$row['id'],'key'=>$parsed['requestKey'],'payloadHash'=>$parsed['payloadHash'],'payload'=>$parsed['payload'],'trainerId'=>(int)$row['requester_trainer_id'],'subjectId'=>(int)$row['subject_position_id'],'status'=>$row['status']];
    }
    private function read(string $where,array $args):?array {
        // Transaction boundary is responsible for serializing relevant actors/requests;
        // do not introduce a SELECT FOR UPDATE order independently of CF-INT-03.
        $r=$this->db->rows(self::SELECT.$where,$args)[0]??null;
        return $r===null?null:self::hydrate($r);
    }
    public function find(int $trainerId,string $key):?array{return $this->read('WHERE r.requester_trainer_id=? AND r.request_key=?',[$trainerId,$key]);}
    public function byId(int $id):?array{return $this->read('WHERE r.id=?',[$id]);}
    public function evaluate(int $trainerId,array $payload,bool $approved):array {
        return ($this->evaluator)($this->db,$trainerId,$payload,$approved);
    }
    public function insert(int $trainerId,array $input,array $evaluation):array {
        $p=$input['payload'];$target=$p['target']??[];
        // Persist original normalized target, NOT a resolved transfer destination.
        $this->db->execute('INSERT INTO location_action_requests (request_key,payload_hash,requester_trainer_id,subject_position_id,action_type,command,target_map_id,target_x,target_y,link_id,loot_id,expected_position_revision) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[
            $input['requestKey'],$input['payloadHash'],$trainerId,$evaluation['subjectId'],$p['type'],$p['command']??null,$target['mapId']??null,$target['x']??null,$target['y']??null,$p['linkId']??null,$p['lootId']??null,$p['expectedPositionRevision']]);
        $id=$this->db->insertId();(new LocationMutation($this->db))->bump();return $this->byId($id)??throw new \LogicException('REQUEST_NOT_PERSISTED');
    }
    public function apply(array $request,array $evaluation,?int $masterUserId):void {
        if($request['status']!=='pending'||$evaluation['disposition']!=='apply'||$request['subjectId']!==$evaluation['subjectId'])throw new \LogicException('INVALID_EFFECT');
        if($request['payload']['type']==='collect_loot'&&($masterUserId===null||$masterUserId<1))throw new ApiProblem(403,'MASTER_REQUIRED');
        // Must throw if ANY effect cannot be persisted. No default fake success.
        ($this->effects)($this->db,$request,$evaluation,$masterUserId);
    }
    public function finish(int $requestId,string $status,?int $masterUserId):array {
        if(!in_array($status,['applied','rejected','cancelled'],true))throw new \LogicException('INVALID_TERMINAL_STATUS');
        if($this->db->execute("UPDATE location_action_requests SET status=?,resolved_by_user_id=?,resolved_at=CURRENT_TIMESTAMP(6) WHERE id=? AND status='pending'",[$status,$masterUserId,$requestId])!==1)throw new ApiProblem(409,'REQUEST_CONFLICT');
        (new LocationMutation($this->db))->bump();return $this->byId($requestId)??throw new \LogicException('REQUEST_NOT_PERSISTED');
    }
}
