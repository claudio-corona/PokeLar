<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;
/** Candidate internal PDO reads only; no constructor connection, no write or SQL execution
 * in test runner. NOT a public API, these rows contain private data. Caller must use
 * consistent snapshot, authorization and projection. Verify schema before integration. */
final class LocationReadRepository {
    public function __construct(private \PDO $pdo) {}
    private function rows(string $sql,array $args):array {
        $s=$this->pdo->prepare($sql);$s->execute($args);return $s->fetchAll(\PDO::FETCH_ASSOC);
    }
    public function positionForTrainer(int $id):?array {
        return $this->rows('SELECT id,trainer_id,pokemon_id,location_id,map_id,x,y,pokemon_mode,movement_mode_override,revision,public_key,default_visibility,anonymous_kind FROM location_positions WHERE trainer_id=?',[$id])[0]??null;
    }
    public function activeSquad(int $id):array {
        return $this->rows('SELECT p.id AS pokemon_id, p.trainer_id, lp.id AS position_id, lp.location_id,lp.map_id,lp.x,lp.y,lp.pokemon_mode,lp.revision FROM trainer_pokemon p LEFT JOIN location_positions lp ON lp.pokemon_id=p.id WHERE p.trainer_id=? AND p.is_reserve=0 ORDER BY p.slot_number,p.id',[$id]);
    }
    public function mapAreas(int $mapId):array {
        return $this->rows('SELECT id,map_id,location_id,polygon_json,default_visible FROM location_map_areas WHERE map_id=? ORDER BY id',[$mapId]);
    }
    public function presenceAcl(int $viewer,int $mapId):array {
        return $this->rows('SELECT p.id,p.public_key,p.trainer_id,p.pokemon_id,p.location_id,p.map_id,p.x,p.y,p.pokemon_mode,p.default_visibility,p.anonymous_kind,v.visibility,v.identity_known,v.identity_masked,v.anonymous_kind_override FROM location_positions p LEFT JOIN location_visibility v ON v.position_id=p.id AND v.viewer_trainer_id=? WHERE p.map_id=? AND p.location_id IS NOT NULL AND (p.pokemon_mode IS NULL OR p.pokemon_mode<>\'ball\') ORDER BY p.id',[$viewer,$mapId]);
    }
    public function requestsForTrainer(int $id):array {
        return $this->rows('SELECT id,action_type,status FROM location_action_requests WHERE requester_trainer_id=? ORDER BY id DESC LIMIT 100',[$id]);
    }
    public function partyMode():?string {
        $r=$this->rows('SELECT default_movement_mode FROM location_runtime WHERE campaign_id=?',['master']);return $r[0]['default_movement_mode']??null;
    }
}
