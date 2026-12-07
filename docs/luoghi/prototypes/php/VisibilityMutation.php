<?php
declare(strict_types=1);
namespace Pokelar\Docs\Locations;

/** G2 non-room targets; visibility and masking are separate commands.
 * Call only after verified Master authorization inside shared transaction. */
final class VisibilityMutation {
    private const TARGET=['map'=>['location_maps','map_id','default_visible'],'poi'=>['location_pois','poi_id','default_visible'],'link'=>['location_links','link_id','default_visible'],'position'=>['location_positions','position_id','default_visibility']];
    public function __construct(private WriteDatabase $db){}
    public function set(string $kind,int $target,?int $viewer,string $visibility):void{
        [$table,$column,$default]=self::TARGET[$kind]??throw new \InvalidArgumentException('INVALID_VISIBILITY_TARGET');
        ArchiveInput::id($target);if($viewer!==null)ArchiveInput::id($viewer);
        $presence=$kind==='position';if(!in_array($visibility,$presence?['hidden','unknown','identified']:['hidden','identified'],true))throw new \InvalidArgumentException('INVALID_VISIBILITY');
        if(!$this->db->rows("SELECT id FROM {$table} WHERE id=?",[$target]))throw new ApiProblem(404,'NOT_FOUND');
        if($viewer!==null&&!$this->db->rows("SELECT id FROM trainers WHERE id=? AND trainer_type='PG'",[$viewer]))throw new ApiProblem(404,'NOT_FOUND');
        if($viewer===null){
            $this->db->execute("UPDATE {$table} SET {$default}=? WHERE id=?",[$presence?$visibility:(int)($visibility==='identified'),$target]);
            $this->db->execute("UPDATE location_visibility SET visibility=NULL,anonymous_kind_override=NULL WHERE {$column}=?",[$target]);
            if($presence&&$visibility==='identified'){
                // Materialize persistent recognition for current PGs, even if masked.
                // Mask remains authoritative over current appearance until cleared.
                $this->db->execute("INSERT INTO location_visibility (viewer_trainer_id,position_id,identity_known) SELECT id,?,1 FROM trainers WHERE trainer_type='PG' ON DUPLICATE KEY UPDATE identity_known=1",[$target]);
            }
        }else{
            $known=(int)($presence&&$visibility==='identified');
            $this->db->execute("INSERT INTO location_visibility (viewer_trainer_id,{$column},visibility,identity_known) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE visibility=VALUES(visibility),identity_known=GREATEST(identity_known,VALUES(identity_known))",[$viewer,$target,$visibility,$known]);
        }
        (new LocationMutation($this->db))->bump();
    }
    public function mask(int $position,int $viewer,bool $masked):void{
        ArchiveInput::id($position);ArchiveInput::id($viewer);
        if(!$this->db->rows('SELECT id FROM location_positions WHERE id=?',[$position])||!$this->db->rows("SELECT id FROM trainers WHERE id=? AND trainer_type='PG'",[$viewer]))throw new ApiProblem(404,'NOT_FOUND');
        $this->db->execute('INSERT INTO location_visibility (viewer_trainer_id,position_id,identity_masked) VALUES (?,?,?) ON DUPLICATE KEY UPDATE identity_masked=VALUES(identity_masked)',[$viewer,$position,(int)$masked]);
        (new LocationMutation($this->db))->bump();
    }
}
