<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

/** Only server-authorized plans, within the shared transaction. Not an ACL evaluator. */
final class LocationMutation {
    public function __construct(private WriteDatabase $db){}
    public function bump():void {
        if($this->db->execute("UPDATE location_runtime SET revision=revision+1 WHERE campaign_id='master'")!==1)throw new \LogicException('RUNTIME_NOT_READY');
    }
    /** Compare-and-swap all positions; any failure rolls back the entire plan.
     * Keep the currently applied request pending until ActionService::finish. */
    public function positions(array $plan,?int $currentRequestId=null):void {
        if(!$plan)throw new \InvalidArgumentException('EMPTY_PLAN');
        $seen=[];
        foreach($plan as $p){
            $id=$p['positionId'];$rev=$p['revision'];$mode=$p['pokemonMode'];
            if(!is_int($id)||$id<1||isset($seen[$id])||!is_int($rev)||$rev<0||!in_array($mode,[null,'ball','follow','stay'],true))throw new \InvalidArgumentException('INVALID_PLAN');
            $seen[$id]=true;$pos=LocationRules::position($p['position']);
            if($mode==='ball'&&$pos['locationId']!==null)throw new \InvalidArgumentException('BALL_HAS_POSITION');
            if($this->db->execute('UPDATE location_positions SET location_id=?,map_id=?,x=?,y=?,pokemon_mode=?,revision=revision+1 WHERE id=? AND revision=?',[$pos['locationId'],$pos['mapId'],$pos['x'],$pos['y'],$mode,$id,$rev])!==1)throw new ApiProblem(409,'STALE_POSITION');
            $sql="UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE subject_position_id=? AND status='pending' AND expected_position_revision<>?";
            $params=[$id,$rev+1];if($currentRequestId!==null){$sql.=' AND id<>?';$params[]=$currentRequestId;}
            $this->db->execute($sql,$params);
        }
        $this->bump();
    }
    /** A1. Locked cancels only movement/transfer/Pokémon orders, not E18 loot. */
    public function partyMode(string $mode):void {
        LocationRules::effectiveMode($mode,null);
        $this->db->execute("UPDATE location_runtime SET default_movement_mode=? WHERE campaign_id='master'",[$mode]);
        $this->db->execute("UPDATE location_positions p JOIN trainers t ON t.id=p.trainer_id SET p.movement_mode_override=NULL WHERE t.trainer_type='PG'");
        if($mode==='locked')$this->db->execute("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE status='pending' AND action_type IN ('move','transfer','pokemon_command')");
        $this->bump();
    }
    /** Individual override; null inherits. Only PGs with a position row. */
    public function individualMode(int $trainerId,?string $mode):void {
        ArchiveInput::id($trainerId);if($mode!==null)LocationRules::effectiveMode($mode,null);
        $r=$this->db->rows("SELECT p.id FROM location_positions p JOIN trainers t ON t.id=p.trainer_id WHERE t.id=? AND t.trainer_type='PG'",[$trainerId])[0]??null;
        if(!$r)throw new ApiProblem(404,'NOT_FOUND');
        $party=$this->db->rows("SELECT default_movement_mode FROM location_runtime WHERE campaign_id='master'")[0]??null;
        if(!$party)throw new ApiProblem(503,'RUNTIME_NOT_READY');
        $effective=LocationRules::effectiveMode($party['default_movement_mode'],$mode);
        $this->db->execute('UPDATE location_positions SET movement_mode_override=? WHERE id=?',[$mode,(int)$r['id']]);
        if($effective==='locked')$this->db->execute("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE requester_trainer_id=? AND status='pending' AND action_type IN ('move','transfer','pokemon_command')",[$trainerId]);
        $this->bump();
    }
    /** F20: Master places an existing sheet for the first time. Caller resolves
     * subject ownership, allowed map/location, battle, and follower setup. */
    public function createPosition(string $kind,int $subjectId,array $position,?string $pokemonMode):int {
        ArchiveInput::id($subjectId);if(!in_array($kind,['trainer','pokemon'],true))throw new \InvalidArgumentException('INVALID_SUBJECT');
        $pos=LocationRules::position($position);
        if($kind==='trainer'&&$pokemonMode!==null||$kind==='pokemon'&&!in_array($pokemonMode,['ball','follow','stay'],true)||$pokemonMode==='ball'&&$pos['locationId']!==null||in_array($pokemonMode,['follow','stay'],true)&&$pos['locationId']===null)throw new \InvalidArgumentException('INVALID_INITIAL_POSITION');
        $source=$kind==='trainer'?'trainers':'trainer_pokemon';$column=$kind==='trainer'?'trainer_id':'pokemon_id';
        if(!$this->db->rows('SELECT id FROM '.$source.' WHERE id=?',[$subjectId]))throw new ApiProblem(404,'NOT_FOUND');
        if($this->db->rows('SELECT id FROM location_positions WHERE '.$column.'=?',[$subjectId]))throw new ApiProblem(409,'POSITION_EXISTS');
        $bytes=random_bytes(16);$bytes[6]=chr((ord($bytes[6])&15)|64);$bytes[8]=chr((ord($bytes[8])&63)|128);$hex=bin2hex($bytes);$uuid=substr($hex,0,8).'-'.substr($hex,8,4).'-'.substr($hex,12,4).'-'.substr($hex,16,4).'-'.substr($hex,20);
        $this->db->execute('INSERT INTO location_positions (public_key,'.$column.',location_id,map_id,x,y,pokemon_mode) VALUES (?,?,?,?,?,?,?)',[$uuid,$subjectId,$pos['locationId'],$pos['mapId'],$pos['x'],$pos['y'],$pokemonMode]);
        $id=$this->db->insertId();$this->bump();return $id;
    }
}
