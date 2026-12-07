<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

/** Only room/location and area discovery, with verified server inputs; caller
 * validates actual entry, publication, actor and complete area ACL in the shared
 * mutation. No automatic discovery from map consultation or Pokémon. */
final class DiscoveryMutation {
    private const TARGET=['location'=>['locations','location_id','is_secret'],'area'=>['location_map_areas','area_id','default_visible']];
    public function __construct(private WriteDatabase $db){}
    private function target(string $kind):array{return self::TARGET[$kind]??throw new \InvalidArgumentException('INVALID_DISCOVERY_TARGET');}
    public function enter(string $kind,int $targetId,int $viewer,bool $authorizedEntry,bool $isPhysicalPgEntry,bool $published):bool{
        [$table,$column]=$this->target($kind);ArchiveInput::id($targetId);ArchiveInput::id($viewer);
        $r=$this->db->rows("SELECT discovery_blocked FROM {$table} WHERE id=?",[$targetId])[0]??null;
        if(!$r)throw new ApiProblem(409,'INVALID_DISCOVERY_TARGET');
        $acl=$this->db->rows("SELECT discovery_blocked_override FROM location_visibility WHERE {$column}=? AND viewer_trainer_id=?",[$targetId,$viewer])[0]??null;
        $override=$acl['discovery_blocked_override']??null;
        if(!DiscoveryRules::onEntry($authorizedEntry,$isPhysicalPgEntry,$published,(bool)$r['discovery_blocked'],$override===null?null:(bool)$override))return false;
        $this->db->execute("INSERT INTO location_visibility (viewer_trainer_id,{$column},visibility) VALUES (?,?,'identified') ON DUPLICATE KEY UPDATE visibility='identified'",[$viewer,$targetId]);
        // Bump belongs to caller's atomic position/discovery plan.
        return true;
    }
    /** Explicit hide/reveal (not an editor initial visibility change). */
    public function masterVisibility(string $kind,int $targetId,?int $viewer,bool $visible):void{
        [$table,$column,$default]=$this->target($kind);ArchiveInput::id($targetId);if($viewer!==null)ArchiveInput::id($viewer);
        if(!$this->db->rows("SELECT id FROM {$table} WHERE id=?",[$targetId]))throw new ApiProblem(404,'NOT_FOUND');
        $visibility=$visible?'identified':'hidden';$block=(int)!$visible;
        if($viewer===null){
            $value=$kind==='location'?(int)!$visible:(int)$visible;
            $this->db->execute("UPDATE {$table} SET {$default}=?,discovery_blocked=? WHERE id=?",[$value,$block,$targetId]);
            // G2: reset current audience override, not identity records.
            $this->db->execute("UPDATE location_visibility SET visibility=NULL,discovery_blocked_override=NULL WHERE {$column}=?",[$targetId]);
        }else{
            $this->db->execute("INSERT INTO location_visibility (viewer_trainer_id,{$column},visibility,discovery_blocked_override) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE visibility=VALUES(visibility),discovery_blocked_override=VALUES(discovery_blocked_override)",[$viewer,$targetId,$visibility,$block]);
        }
        (new LocationMutation($this->db))->bump();
    }
}
