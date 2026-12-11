<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Master archive candidate. All data access is transaction-scoped. The injected
 * asset inspector must verify a PRIVATE normalized image and dimensions; it must
 * use trusted local metadata, not client URLs or remote downloads under lock. */
final class LocationArchiveRepository {
    private const TABLE=['location'=>'locations','map'=>'location_maps','area'=>'location_map_areas','poi'=>'location_pois','link'=>'location_links'];
    private \Closure $inspectAsset;
    public function __construct(private WriteDatabase $db,private string $scope,callable $inspectAsset,private bool $readOnly=false){if($scope==='')throw new \LogicException('CAM scope required');$this->inspectAsset=\Closure::fromCallable($inspectAsset);}
    private function table(string $kind):string{return self::TABLE[$kind]??throw new \InvalidArgumentException('INVALID_RESOURCE');}
    private function exists(string $table,int $id):bool{return (bool)$this->db->rows('SELECT id FROM '.$table.' WHERE campaign_id=? AND id=?',[$this->scope,$id]);}
    private function referenced(string $table,string $field,int $id):bool{return (bool)$this->db->rows($table==='location_loot'?'SELECT ll.id FROM location_loot ll JOIN locations l ON l.id=ll.location_id WHERE l.campaign_id=? AND ll.'.$field.'=? LIMIT 1':'SELECT id FROM '.$table.' WHERE campaign_id=? AND '.$field.'=? LIMIT 1',[$this->scope,$id]);}
    private function requireRef(string $table,?int $id):void{if($id!==null&&!$this->exists($table,$id))throw new ApiProblem(409,'INVALID_REFERENCE');}
    private function parents():array {$parents=[];foreach($this->db->rows('SELECT id,parent_id FROM locations WHERE campaign_id=?',[$this->scope]) as $r)$parents[(int)$r['id']]=$r['parent_id']===null?null:(int)$r['parent_id'];return $parents;}
    public static function compatible(int $locationId,int $mapOwner,array $parents):bool{
        $seen=[];while(true){if(!array_key_exists($locationId,$parents)||isset($seen[$locationId]))return false;if($locationId===$mapOwner)return true;$seen[$locationId]=true;$next=$parents[$locationId];if(!is_int($next))return false;$locationId=$next;}
    }
    private function mapContext(int $loc,?int $map,array $parents):void{
        if(!array_key_exists($loc,$parents))throw new ApiProblem(409,'INVALID_LOCATION');if($map===null)return;
        $r=$this->db->rows('SELECT location_id FROM location_maps WHERE campaign_id=? AND id=?',[$this->scope,$map])[0]??null;
        if(!$r||!self::compatible($loc,(int)$r['location_id'],$parents))throw new ApiProblem(409,'INVALID_MAP_CONTEXT');
    }
    private function reparent(int $id,?int $parent,array $parents):void{
        if(!Geometry::canReparent($id,$parent,$parents))throw new ApiProblem(409,'INVALID_HIERARCHY');
        $parents[$id]=$parent;
        // Recheck stored map relationships against the proposed tree, including
        // descendants, rather than only checking the moved room itself.
        foreach([['location_map_areas','location_id','map_id'],['location_pois','location_id','map_id'],['location_positions','location_id','map_id'],['location_links','from_location_id','from_map_id'],['location_links','to_location_id','to_map_id'],['location_action_requests','target_location_id','target_map_id']] as [$table,$loc,$map]){
            foreach($this->db->rows("SELECT {$loc} AS location_id,{$map} AS map_id FROM {$table} WHERE campaign_id=? AND {$loc} IS NOT NULL AND {$map} IS NOT NULL",[$this->scope]) as $row)$this->mapContext((int)$row['location_id'],(int)$row['map_id'],$parents);
        }
    }
    private function protectMap(int $id):void {
        $references=[];
        foreach([['location_map_areas','map_id','aree'],['location_pois','map_id','POI'],['location_positions','map_id','posizioni'],['location_links','from_map_id','accessi in uscita'],['location_links','to_map_id','accessi in entrata'],['location_action_requests','target_map_id','richieste']] as [$t,$f,$label])if($this->referenced($t,$f,$id))$references[]=$label;
        if($references)throw new ApiProblem(409,'MAP_REFERENCED','Impossibile eliminare o spostare la mappa: contiene riferimenti a '.implode(', ',$references).'. Puoi sostituire la sola immagine senza rimuoverli.');
    }
    private function guard(string $kind,array $row,?array $old,?int $id):array{
        $parents=$this->parents();
        switch($kind){
            case 'location':
                $this->requireRef('locations',$row['parent_id']);if($row['cover_asset_id']!==null)$this->privateAsset($row['cover_asset_id']);
                if($id!==null&&($old['parent_id']===null?null:(int)$old['parent_id'])!==$row['parent_id'])$this->reparent($id,$row['parent_id'],$parents);
                break;
            case 'map':
                $this->mapContext($row['location_id'],null,$parents);
                // Replacing the image preserves the map identity, coordinates and references.
                if($old&&(int)$old['location_id']!==$row['location_id'])$this->protectMap($id);
                if($old&&$old['legacy_origin_location_id']!==null&&(int)$old['location_id']!==$row['location_id'])throw new ApiProblem(409,'LEGACY_MAP_OWNER','Questa mappa proviene dai luoghi esistenti e non può essere spostata. È possibile sostituirne l’immagine.');
                $dims=$this->privateAsset($row['asset_id']);
                $row['width_px']=$dims['width'];$row['height_px']=$dims['height'];break;
            case 'area':case 'poi':
                $this->mapContext($row['location_id'],$row['map_id'],$parents);
                if($kind==='poi'){
                    $this->requireRef('archive_documents',$row['archive_document_id']);if($row['item_id']!==null&&!$this->db->rows("SELECT id FROM items WHERE id=?",[$row['item_id']]))throw new ApiProblem(409,'INVALID_REFERENCE');
                    if($old&&(int)$old['location_id']!==$row['location_id']&&$this->referenced('location_loot','poi_id',$id))throw new ApiProblem(409,'LOOT_REFERENCED');
                    if($old&&(int)$old['location_id']!==$row['location_id']&&$this->referenced('location_links','controller_poi_id',$id))throw new ApiProblem(409,'ENTITY_CONTRACT_REQUIRED');
                }break;
            case 'link':
                if($old&&$old['controller_poi_id']!==null){
                    // The linked door remains authoritative for physical state.
                    // Do not move its endpoints or change its stored fallback.
                    foreach(['from','to'] as $side)foreach(['location_id','map_id','x','y'] as $key){
                        $k=$side.'_'.$key;
                        if(($old[$k]===null)!==($row[$k]===null)||($old[$k]!==null&&(float)$old[$k]!=(float)$row[$k]))throw new ApiProblem(409,'ENTITY_CONTRACT_REQUIRED');
                    }
                    $row['access_state']=$old['access_state'];
                }
                foreach(['from','to'] as $s)$this->mapContext($row[$s.'_location_id'],$row[$s.'_map_id'],$parents);break;
        }return $row;
    }
    private function privateAsset(int $id):array{
        $r=$this->db->rows("SELECT id,mime_type FROM media_assets WHERE id=? AND campaign_id=? AND asset_type='location_image'",[$id,$this->scope])[0]??null;
        if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp'],true))throw new ApiProblem(409,'INVALID_PRIVATE_ASSET');
        $dims=($this->inspectAsset)($id,$this->scope);
        if(!is_array($dims)||($dims['private']??false)!==true||!is_int($dims['width']??null)||!is_int($dims['height']??null)||$dims['width']<1||$dims['height']<1||$dims['width']>8192||$dims['height']>8192||$dims['width']*$dims['height']>12000000)throw new ApiProblem(409,'INVALID_PRIVATE_ASSET');
        return $dims;
    }
    private function revision(int $expected):void{
        if($expected<0||$expected>9007199254740991)throw new \InvalidArgumentException('INVALID_REVISION');
        $r=$this->db->rows('SELECT revision FROM location_runtime WHERE campaign_id=?',[$this->scope])[0]??null;
        if(!$r||(int)$r['revision']!==$expected)throw new ApiProblem(409,'STALE_EDITOR');
    }
    private function bump(int $expected):void{
        if($this->db->execute("UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=? AND revision=?",[$this->scope,$expected])!==1)throw new ApiProblem(409,'STALE_EDITOR');
    }
    /** Internal Master-only read: never forward unfiltered to a player. */
    public function list(string $kind,?int $scope=null):array{return $this->db->atomic(function()use($kind,$scope){$r=$this->db->rows('SELECT revision FROM location_runtime WHERE campaign_id=?',[$this->scope])[0]??null;if(!$r)throw new ApiProblem(503,'RUNTIME_NOT_READY');$field=match($kind){'map','poi'=>'location_id','area'=>'map_id',default=>null};if($scope!==null){ArchiveInput::id($scope);if($field===null)throw new \InvalidArgumentException('INVALID_SCOPE');}return ['revision'=>(int)$r['revision'],'items'=>$this->db->rows('SELECT * FROM '.$this->table($kind).' WHERE campaign_id=?'.($scope===null?'':' AND '.$field.'=?').' ORDER BY id',$scope===null?[$this->scope]:[$this->scope,$scope])];});}
    public function detail(string $kind,int $id):array{ArchiveInput::id($id);return $this->db->atomic(function()use($kind,$id){$r=$this->db->rows('SELECT revision FROM location_runtime WHERE campaign_id=?',[$this->scope])[0]??null;if(!$r)throw new ApiProblem(503,'RUNTIME_NOT_READY');$item=$this->db->rows('SELECT * FROM '.$this->table($kind).' WHERE campaign_id=? AND id=?',[$this->scope,$id])[0]??null;if(!$item)throw new ApiProblem(404,'NOT_FOUND');return ['revision'=>(int)$r['revision'],'item'=>$item];});}
    public function save(string $kind,?int $id,array $body,int $expected,bool $patch=false):array{
        if($this->readOnly)throw new ApiProblem(403,'READ_ONLY_OR_INACTIVE');
        $cover=null;
        if($kind==='map'&&array_key_exists('useAsCover',$body)){
            if(!is_bool($body['useAsCover']))throw new \InvalidArgumentException('INVALID_BOOLEAN');
            $cover=$body['useAsCover'];unset($body['useAsCover']);
        }
        $row=$patch?null:ArchiveInput::parse($kind,$body);$table=$this->table($kind);
        if($id!==null)ArchiveInput::id($id);if($patch&&$id===null)throw new \InvalidArgumentException('INVALID_PATCH');
        return $this->db->atomic(function()use($kind,$table,$id,$row,$body,$expected,$patch,$cover){
            $this->revision($expected);
            $old=$id===null?null:($this->db->rows('SELECT * FROM '.$table.' WHERE campaign_id=? AND id=?',[$this->scope,$id])[0]??null);
            if($id!==null&&!$old)throw new ApiProblem(404,'NOT_FOUND');
            if($patch)$row=ArchiveInput::patch($kind,$old,$body);
            $row=$this->guard($kind,$row,$old,$id);
            if($id===null){
                if($kind==='location'){
                    // Technical slug; name uniqueness is deliberately NOT required.
                    // Random suffix; unique collision is a transaction error, never upsert.
                    $base=trim(preg_replace('/[^a-z0-9]+/','-',strtolower($row['name']))??'','-');
                    $row['slug']=substr($base?:'luogo',0,100).'-'.bin2hex(random_bytes(8));
                }
                $row=['campaign_id'=>$this->scope]+$row;$fields=array_keys($row);$this->db->execute('INSERT INTO '.$table.' ('.implode(',',$fields).') VALUES ('.implode(',',array_fill(0,count($fields),'?')).')',array_values($row));$savedId=$this->db->insertId();
            }else{
                $set=implode(',',array_map(fn($k)=>$k.'=?',array_keys($row)));$this->db->execute('UPDATE '.$table.' SET '.$set.' WHERE campaign_id=? AND id=?',[...array_values($row),$this->scope,$id]);$savedId=$id;
            }
            if($kind==='map'){
                // The cover is an explicit publication of the image, never of map geometry or visibility.
                $wasCover=$old&&($this->db->rows('SELECT cover_asset_id FROM locations WHERE campaign_id=? AND id=?',[$this->scope,$old['location_id']])[0]['cover_asset_id']??null)==$old['asset_id'];
                if($wasCover&&($old['location_id']!=$row['location_id']||$old['asset_id']!=$row['asset_id']||$cover===false))
                    $this->db->execute('UPDATE locations SET cover_asset_id=NULL WHERE campaign_id=? AND id=? AND cover_asset_id=?',[$this->scope,$old['location_id'],$old['asset_id']]);
                if($cover===true||($cover===null&&$wasCover&&$old['location_id']==$row['location_id']))
                    $this->db->execute('UPDATE locations SET cover_asset_id=? WHERE campaign_id=? AND id=?',[$row['asset_id'],$this->scope,$row['location_id']]);
            }
            if($kind==='link'&&$id!==null)$this->db->execute("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND link_id=? AND status='pending'",[$this->scope,$id]);
            $this->bump($expected);return ['id'=>$savedId,'revision'=>$expected+1];
        });
    }
    public function delete(string $kind,int $id,int $expected):array{
        if($this->readOnly)throw new ApiProblem(403,'READ_ONLY_OR_INACTIVE');
        $table=$this->table($kind);ArchiveInput::id($id);
        return $this->db->atomic(function()use($kind,$id,$table,$expected){
            $this->revision($expected);if(!$this->exists($table,$id))throw new ApiProblem(404,'NOT_FOUND');
            // Legacy loot FK CASCADE: explicit gate until coordinated RESTRICT migration.
            if($kind==='location'&&$this->referenced('location_loot','location_id',$id))throw new ApiProblem(409,'REFERENCED_RESOURCE');
            if($kind==='poi'){
                $this->db->execute("UPDATE location_links SET controller_poi_id=NULL,access_state='blocked' WHERE campaign_id=? AND controller_poi_id=?",[$this->scope,$id]);
                $this->db->execute('UPDATE entity_instances SET poi_id=NULL,revision=revision+1 WHERE campaign_id=? AND poi_id=?',[$this->scope,$id]);
                $this->db->execute('UPDATE location_loot SET poi_id=NULL WHERE poi_id=? AND location_id IN (SELECT id FROM locations WHERE campaign_id=?)',[$id,$this->scope]);
            }
            if($kind==='map'){
                $this->protectMap($id);
                $this->db->execute('UPDATE locations SET cover_asset_id=NULL WHERE campaign_id=? AND (id,cover_asset_id) IN (SELECT location_id,asset_id FROM location_maps WHERE campaign_id=? AND id=?)',[$this->scope,$this->scope,$id]);
            }
            // Remaining RESTRICT FKs are authoritative; boundary translates violations.
            if($this->db->execute('DELETE FROM '.$table.' WHERE campaign_id=? AND id=?',[$this->scope,$id])!==1)throw new ApiProblem(409,'DELETE_CONFLICT');
            $this->bump($expected);return ['id'=>$id,'revision'=>$expected+1];
        });
    }
}
