<?php
declare(strict_types=1);
// Only the socket-only backup rehearsal; no live configuration.
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
require_once __DIR__.'/../public/api/location_foundation.php';
require_once __DIR__.'/../public/api/locations/archive.php';
require_once __DIR__.'/../public/api/locations/Runtime.php';
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/media_routes.php';
require_once __DIR__.'/../public/api/schema_migrator.php';
function loc_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function loc_reject(PDO $pdo,string $sql,array $args=[]):void{
    try{$pdo->prepare($sql)->execute($args);}catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23')||($e->errorInfo[1]??0)===4025)return;throw $e;}
    throw new RuntimeException('Invalid location row accepted');
}
function loc_legacy(PDO $pdo):array{
    $out=[];
    foreach(['locations','location_loot','trainers','trainer_pokemon','media_assets','trainer_inventory','campaign_config','archive_documents'] as $table){
        $rows=$pdo->query('SELECT * FROM '.pokelar_cam_ident($table).' ORDER BY id')->fetchAll();
        foreach($rows as &$row){foreach(['parent_id','public_name','category','master_notes','cover_asset_id','discovery_blocked','poi_id'] as $col){
            if($table==='locations'||$table==='location_loot')unset($row[$col]);
        }}unset($row);
        $out[$table]=$rows;
    }
    return $out;
}
$before=loc_legacy($pdo);
try{pokelar_locations_install($pdo);throw new RuntimeException('Unapproved migration accepted');}catch(LogicException){}
$applied=pokelar_locations_install($pdo,true);
loc_check(count($applied)>=8,'Eight new tables');
loc_check(pokelar_locations_install($pdo,true)===[],'DDL rerun no changes');
loc_check(loc_legacy($pdo)===$before,'Legacy records unchanged by DDL');
$first=pokelar_locations_backfill($pdo,true);
loc_check($first['maps']===(int)$pdo->query("SELECT COUNT(*) FROM locations WHERE map_image_url IS NOT NULL AND TRIM(map_image_url)<>''")->fetchColumn(),'Exactly one hidden map per nonempty legacy URL');
loc_check((int)$pdo->query("SELECT COUNT(*) FROM location_maps WHERE default_visible<>0 OR initial_visibility<>'hidden' OR asset_id IS NOT NULL")->fetchColumn()===0,'No asset publication');
loc_check((int)$pdo->query("SELECT COUNT(*) FROM location_positions")->fetchColumn()===0,'No fabricated positions');
loc_check((int)$pdo->query("SELECT COUNT(*) FROM location_runtime WHERE default_movement_mode<>'locked' OR revision<>0")->fetchColumn()===0,'Conservative runtime');
loc_check(pokelar_locations_backfill($pdo,true)===['maps'=>0,'runtime'=>0],'Backfill repeat idempotent');
loc_check(loc_legacy($pdo)===$before,'Legacy records unchanged by backfill');
$pdo->beginTransaction();
try{
    $pdo->exec("INSERT INTO campaign_config(id,campaign_name,data_mode) VALUES ('r03-test-b','R03 fixture B','db_only')");
    $pdo->exec("INSERT INTO locations(id,campaign_id,slug,name,is_published) VALUES (97001,'master','r03-a','A',0),(97002,'r03-test-b','r03-b','B',0),(97003,'master','r03-child','Child',0)");
    $pdo->exec("UPDATE locations SET parent_id=97001 WHERE id=97003");
    loc_reject($pdo,"UPDATE locations SET parent_id=97002 WHERE id=97003");
    $pdo->exec("INSERT INTO location_maps(id,campaign_id,location_id,name,width_px,height_px) VALUES (97001,'master',97001,'A map',200,100),(97002,'r03-test-b',97002,'B map',200,100)");
    loc_reject($pdo,"INSERT INTO location_maps(campaign_id,location_id,name) VALUES ('master',97002,'Cross')");
    loc_reject($pdo,"INSERT INTO location_maps(campaign_id,location_id,name,width_px) VALUES ('master',97001,'Bad dimensions',100)");
    $pdo->exec("INSERT INTO location_map_areas(campaign_id,map_id,location_id,polygon_json) VALUES ('master',97001,97003,'[[0,0],[1,0],[1,1]]')");
    loc_reject($pdo,"INSERT INTO location_map_areas(campaign_id,map_id,location_id,polygon_json) VALUES ('master',97002,97003,'[]')");
    $pdo->exec("INSERT INTO location_pois(id,campaign_id,location_id,name) VALUES (97001,'master',97003,'Independent POI')");
    loc_reject($pdo,"INSERT INTO location_pois(campaign_id,location_id,map_id,x,y,name) VALUES ('master',97003,97001,1.1,0,'Invalid')");
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name) VALUES (97001,'master','R03-A','Fixture A'),(97002,'r03-test-b','R03-B','Fixture B')");
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name) VALUES (97001,'master',97001,'Fixture Pokémon')");
    $pdo->exec("INSERT INTO location_positions(id,campaign_id,public_key,trainer_id,location_id,map_id,x,y) VALUES (97001,'master','00000000-0000-4000-8000-000000097001',97001,97003,97001,0.2,0.4)");
    loc_reject($pdo,"INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES ('master','00000000-0000-4000-8000-000000097002',97001,97003)");
    loc_reject($pdo,"INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES ('master','00000000-0000-4000-8000-000000097003',97002,97003)");
    loc_reject($pdo,"INSERT INTO location_positions(campaign_id,public_key,pokemon_id,pokemon_mode,location_id) VALUES ('master','00000000-0000-4000-8000-000000097004',97001,'ball',97003)");
    $pdo->exec("INSERT INTO location_positions(id,campaign_id,public_key,pokemon_id,pokemon_mode) VALUES (97002,'master','00000000-0000-4000-8000-000000097005',97001,'ball')");
    $pdo->exec("INSERT INTO location_visibility(campaign_id,viewer_trainer_id,position_id,visibility,identity_known,identity_masked) VALUES ('master',97001,97002,'unknown',1,1)");
    loc_reject($pdo,"INSERT INTO location_visibility(campaign_id,viewer_trainer_id,location_id) VALUES ('master',97001,97002)");
    loc_reject($pdo,"INSERT INTO location_visibility(campaign_id,viewer_trainer_id,location_id,position_id) VALUES ('master',97001,97001,97001)");
    loc_reject($pdo,"INSERT INTO location_visibility(campaign_id,viewer_trainer_id,position_id,discovery_blocked_override) VALUES ('master',97001,97001,1)");
    $pdo->exec("INSERT INTO location_loot(id,location_id,item_name,quantity,poi_id) VALUES (97001,97003,'Fixture object',1,97001)");
    loc_reject($pdo,"INSERT INTO location_loot(location_id,item_name,quantity,poi_id) VALUES (97001,'Wrong POI',1,97001)");
    $q="INSERT INTO location_action_requests(campaign_id,request_key,payload_hash,requester_trainer_id,subject_position_id,action_type,target_location_id,loot_id,expected_position_revision) VALUES ('master','fixture-request',?,97001,97001,'collect_loot',97003,97001,0)";
    $pdo->prepare($q)->execute([str_repeat('a',64)]);
    loc_reject($pdo,$q,[str_repeat('b',64)]);
    loc_reject($pdo,"DELETE FROM locations WHERE id=97003");
    loc_reject($pdo,"INSERT INTO location_links(campaign_id,name,from_location_id,to_location_id) VALUES ('master','Cross',97001,97002)");
    // Real service, inside the existing authenticated-context transaction
    // boundary. Asset inspector is a synthetic metadata fixture, not storage.
    $ctx=['role'=>'master','campaignId'=>'master','write'=>true];
    $a=\Pokelar\Locations\archiveForContext($pdo,$ctx,static fn($id,$scope)=>['private'=>true,'width'=>200,'height'=>100]);
    $refuse=static function(callable $fn,string $code){try{$fn();}catch(\Pokelar\Locations\ApiProblem $e){loc_check($e->problem===$code,'expected '.$code);return;}throw new RuntimeException('Expected '.$code);};
    $rev=$a->list('location')['revision'];
    loc_check(!in_array(97002,array_map('intval',array_column($a->list('location')['items'],'id')),true),'Master list scoped');
    $refuse(fn()=>$a->detail('location',97002),'NOT_FOUND');
    $refuse(fn()=>$a->save('location',null,['name'=>'Cross','parentId'=>97002],$rev),'INVALID_REFERENCE');
    $room=$a->save('location',null,['name'=>'Name only','parentId'=>97001],$rev);
    $rev=$room['revision'];$rid=$room['id'];$row=$a->detail('location',$rid)['item'];
    loc_check((int)$row['is_published']===0&&(int)$row['is_secret']===1,'Name-only private draft');
    $refuse(fn()=>$a->save('location',$rid,['name'=>'Stale'],0,true),'STALE_EDITOR');
    $refuse(fn()=>$a->save('location',97001,['parentId'=>$rid],$rev,true),'INVALID_HIERARCHY');
    $pdo->exec("INSERT INTO media_assets(id,campaign_id,scope_kind,asset_type,original_filename,mime_type,storage_path) VALUES (97001,'master','campaign','location_image','synthetic.png','image/png','locations/r03-fixture.png'),(97002,'r03-test-b','campaign','location_image','synthetic-b.png','image/png','locations/r03-fixture-b.png')");
    $refuse(fn()=>$a->save('map',null,['name'=>'Foreign','locationId'=>97001,'assetId'=>97002],$rev),'INVALID_PRIVATE_ASSET');
    $map=$a->save('map',null,['name'=>'Second floor','locationId'=>97001,'assetId'=>97001],$rev);$rev=$map['revision'];$mid=$map['id'];
    loc_check((int)$a->detail('map',$mid)['item']['width_px']===200,'Server metadata dimensions');
    loc_check(pokelar_r03_reserved_location_asset($pdo,[97001],'locations/r03-fixture.png'),'Original reserved even if legacy published alias exists');
    $pdo->exec("UPDATE locations SET map_image_url='/api/media/asset/97001',is_published=1,is_secret=0 WHERE id=97001");
    $media=pokelar_asset_location_context($pdo,97001,['asset_type'=>'location_image','storage_path'=>'locations/r03-fixture.png']);
    loc_check(!pokelar_location_media_allowed('trainer',$media['references'])&&pokelar_location_media_allowed('master',$media['references']),'Legacy alias cannot disclose new map');
    $polygon=[['x'=>0.1,'y'=>0.1],['x'=>0.9,'y'=>0.1],['x'=>0.9,'y'=>0.9],['x'=>0.1,'y'=>0.9]];
    $area=$a->save('area',null,['mapId'=>$mid,'locationId'=>$rid,'polygon'=>$polygon],$rev);$rev=$area['revision'];
    try{$a->save('area',null,['mapId'=>$mid,'locationId'=>$rid,'polygon'=>[$polygon[0],$polygon[2],$polygon[1],$polygon[3]]],$rev);throw new RuntimeException('Self intersection accepted');}catch(InvalidArgumentException){}
    $refuse(fn()=>$a->save('location',$rid,['parentId'=>null],$rev,true),'INVALID_MAP_CONTEXT');
    $poi=$a->save('poi',null,['locationId'=>$rid,'name'=>'Terminal without map'],$rev);$rev=$poi['revision'];
    loc_check($a->detail('poi',$poi['id'])['item']['map_id']===null,'Independent POI');
    $rev=$a->save('poi',$poi['id'],['mapId'=>$mid,'x'=>0.5,'y'=>0.5],$rev,true)['revision'];
    $link=$a->save('link',null,['name'=>'Passage','from'=>['locationId'=>97001],'to'=>['locationId'=>$rid]],$rev);$rev=$link['revision'];
    loc_check($a->detail('link',$link['id'])['item']['access_state']==='blocked','New access blocked by default');
    $refuse(fn()=>$a->delete('map',$mid,$rev),'MAP_REFERENCED');
    $refuse(fn()=>$a->delete('location',97003,$rev),'REFERENCED_RESOURCE');
    loc_check($a->list('location')['revision']===$rev,'Rejected changes do not bump revision');
    echo "PASS R03 L2 scoped archive service, hierarchy, geometry, independent POI, private asset and legacy original denial\n";
    // L3/L4: actual runtime against finalized scoped DB, no production data.
    $pdo->exec("UPDATE trainers SET trainer_type='PG' WHERE id=97001");
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (97004,'master','R03-C','Fixture peer','PG')");
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,is_reserve) VALUES (97003,'master',97001,'Follower',0),(97004,'master',97001,'Left behind',0)");
    $pdo->exec("UPDATE locations SET is_published=1 WHERE id=".$rid);
    $pdo->exec("UPDATE location_maps SET default_visible=1,initial_visibility='partial' WHERE id=".$mid);
    $live=new \Pokelar\Locations\Runtime($pdo,$ctx);
    $change=static function(array $b)use($live,&$rev){$out=$live->change(['expectedRevision'=>$rev]+$b);$rev=$out['revision'];};
    $dest=['locationId'=>$rid,'mapId'=>$mid,'x'=>0.5,'y'=>0.5];
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001,97004],'position'=>$dest]);
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97003],'pokemonMode'=>'follow','position'=>$dest]);
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97004],'pokemonMode'=>'stay','position'=>$dest]);
    $p=$live->projection(97001);
    loc_check($p['dto']['location']['id']===$rid&&$p['plan']['coverage']==='partial'&&$p['plan']['areas'][0]['visible'],'authorized PG entry discovers only physical room');
    loc_check($p['dto']['pois']===[]&&$p['dto']['links']===[]&&$p['dto']['presences']===[],'hidden contents stay hidden');
    $peerPos=(int)$pdo->query("SELECT id FROM location_positions WHERE trainer_id=97004")->fetchColumn();
    $change(['type'=>'visibility','kind'=>'position','id'=>$peerPos,'viewerId'=>97001,'visibility'=>'identified']);
    loc_check($live->projection(97001)['dto']['presences'][0]['label']==='Fixture peer','identity revealed');
    $change(['type'=>'mask','id'=>$peerPos,'viewerId'=>97001,'masked'=>true]);
    $change(['type'=>'visibility','kind'=>'position','id'=>$peerPos,'viewerId'=>null,'visibility'=>'unknown','anonymousKind'=>'presence']);
    $marker=$live->projection(97001)['dto']['presences'][0];
    loc_check($marker['visibility']==='unknown'&&!isset($marker['trainerId'],$marker['avatarUrl'])&&$marker['label']==='Presenza sconosciuta','mask survives group update, no real ID');
    $change(['type'=>'mask','id'=>$peerPos,'viewerId'=>97001,'masked'=>false]);
    loc_check($live->projection(97001)['dto']['presences'][0]['label']==='Fixture peer','known identity persists');
    $change(['type'=>'visibility','kind'=>'location','id'=>$rid,'viewerId'=>97001,'visibility'=>'hidden']);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>['locationId'=>97001]]);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>$dest]);
    loc_check($live->projection(97001)['dto']['location']===null&&$live->projection(97004)['dto']['location']['id']===$rid,'G1 re-entry does not undo individual veto');
    $change(['type'=>'visibility','kind'=>'location','id'=>$rid,'viewerId'=>null,'visibility'=>'identified']);
    loc_check($live->projection(97001)['dto']['location']['id']===$rid,'G2 party replaces override');
    $change(['type'=>'movement','viewerId'=>97001,'mode'=>'free']);
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'request']);
    loc_check($live->projection(97001)['dto']['movementMode']==='request','party mode resets individual override');
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>['locationId'=>97001]]);
    loc_check((int)$pdo->query("SELECT location_id FROM location_positions WHERE pokemon_id=97003")->fetchColumn()===97001,'follower moved atomically');
    loc_check((int)$pdo->query("SELECT location_id FROM location_positions WHERE pokemon_id=97004")->fetchColumn()===$rid,'stay remains');
    loc_check($live->projection(97001)['dto']['presences']===[],'no remote live presences');
    $refuse(fn()=>$live->change(['type'=>'place','expectedRevision'=>$rev,'kind'=>'trainer','ids'=>[97001,97002],'position'=>$dest]),'NOT_FOUND');
    loc_check((int)$pdo->query("SELECT location_id FROM location_positions WHERE trainer_id=97001")->fetchColumn()===97001,'invalid group leaves first subject unchanged');
    $refuse(fn()=>$live->change(['type'=>'movement','expectedRevision'=>0,'mode'=>'free']),'STALE_SCENE');
    echo "PASS R03 L3/L4 current projection, G1/G2 veto and identity, group movement, atomic followers and stay\n";
    $pdo->rollBack();
}catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
loc_check(loc_legacy($pdo)===$before,'Constraint tests rolled back all fixture writes');
echo "PASS R03 L1 ".$db." scoped FK, hidden map backfill, no invented positions, exact legacy preservation and repeat migration\n";
