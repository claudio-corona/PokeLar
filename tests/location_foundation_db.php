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
require_once __DIR__.'/../public/api/progression.php';
require_once __DIR__.'/../public/api/type_effectiveness.php';
require_once __DIR__.'/../public/api/admin_routes.php';
require_once __DIR__.'/../public/api/campaign_inventory.php';
function loc_check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function loc_reject(PDO $pdo,string $sql,array $args=[]):void{
    try{$pdo->prepare($sql)->execute($args);}catch(PDOException $e){if(str_starts_with((string)$e->getCode(),'23')||($e->errorInfo[1]??0)===4025)return;throw $e;}
    throw new RuntimeException('Invalid location row accepted');
}
function loc_legacy(PDO $pdo):array{
    $out=[];
    foreach(['locations','location_loot','trainers','trainer_pokemon','media_assets','trainer_inventory','campaign_config','archive_documents'] as $table){
        $rows=$pdo->query('SELECT * FROM '.pokelar_cam_ident($table).' ORDER BY id')->fetchAll();
        foreach($rows as &$row){foreach(['parent_id','public_name','category','master_notes','cover_asset_id','discovery_blocked','poi_id','battle_environments_json'] as $col){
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
    // L5/L6 requests exercise the exact real service in this isolated transaction.
    require_once __DIR__.'/../public/api/campaign_context.php';
    require_once __DIR__.'/../public/api/campaign_locations.php';
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES (97001,'r03-master@fixture.invalid','master','active'),(97002,'r03-a@fixture.invalid','trainer','active'),(97004,'r03-b@fixture.invalid','trainer','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('master',97001,'master','active',NULL),('master',97002,'trainer','active',97001),('master',97004,'trainer','active',97004)");
    $master=new \Pokelar\Locations\Runtime($pdo,$ctx+['userId'=>97001]);
    $player=new \Pokelar\Locations\Runtime($pdo,['role'=>'trainer','campaignId'=>'master','write'=>true,'trainerId'=>'97001','userId'=>97002]);
    $peer=new \Pokelar\Locations\Runtime($pdo,['role'=>'trainer','campaignId'=>'master','write'=>true,'trainerId'=>'97004','userId'=>97004]);
    $change=static function(array $b)use($master){$master->change(['expectedRevision'=>$master->master()['revision']]+$b);};
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>$dest]);
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'free']);
    // E16/E17/H2: canonical POI and actor presence, not a permission grant.
    $refuse(fn()=>$player->interactionPresence($poi['id']),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $presence=$player->interactionPresence($poi['id']);
    loc_check($presence['locationId']===$rid&&$presence['trainerId']===97001&&$presence['subjectKind']==='trainer','E16/H2 same physical room');
    $pokemonPresence=$player->interactionPresence($poi['id'],97003);
    loc_check($pokemonPresence['subjectKind']==='pokemon'&&$pokemonPresence['subjectId']===97003,'E17 own present Pokemon');
    $refuse(fn()=>$player->interactionPresence($poi['id'],97001),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97004,'visibility'=>'identified']);
    loc_check($peer->interactionPresence($poi['id'])['trainerId']===97004,'peer can see same POI');
    $refuse(fn()=>$peer->interactionPresence($poi['id'],97003),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97004,'visibility'=>'hidden']);
    $refuse(fn()=>$player->interactionPresence(97001),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    $refuse(fn()=>$player->interactionPresence($poi['id']),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'identified']);
    loc_check($player->interactionPresence($poi['id'])['locationId']===$rid,'revealed polygon restores authorised POI');
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97003],'pokemonMode'=>'stay','position'=>['locationId'=>97001]]);
    $refuse(fn()=>$player->interactionPresence($poi['id'],97003),'ACTION_DENIED');
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97003],'pokemonMode'=>'follow','position'=>$dest]);
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    echo "PASS R03 L7 E16/E17/H2 scoped physical presence contract, ball/remote/foreign/hidden denial\n";
    // Avoid reading revisions from Master or from the other PG's projection.
    $revA=static fn()=> $player->projection(97001)['dto']['current']['positionRevision'];
    $revB=static fn()=> $peer->projection(97004)['dto']['current']['positionRevision'];
    $revP=static function(int $id)use($player){foreach($player->projection(97001)['dto']['squad'] as $p)if($p['pokemonId']===$id)return $p['positionRevision'];throw new RuntimeException('fixture squad');};
    $move=['requestKey'=>'r03-move-free','type'=>'move','expectedPositionRevision'=>$revA(),'target'=>['mapId'=>$mid,'x'=>0.6,'y'=>0.6]];
    $free=$player->submit($move);
    loc_check($free['status']==='applied'&&$player->submit($move)===$free,'free move replay identical');
    loc_check((float)$pdo->query("SELECT x FROM location_positions WHERE pokemon_id=97003")->fetchColumn()===0.6,'player free move follows');
    loc_check((float)$pdo->query("SELECT x FROM location_positions WHERE pokemon_id=97004")->fetchColumn()===0.5,'stay unchanged');
    $refuse(fn()=>$player->submit(array_replace($move,['target'=>['mapId'=>$mid,'x'=>0.7,'y'=>0.7]])),'REQUEST_CONFLICT');
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'request']);
    $pending=$player->submit(array_replace($move,['requestKey'=>'r03-move-pending','expectedPositionRevision'=>$revA(),'target'=>['mapId'=>$mid,'x'=>0.7,'y'=>0.7]]));
    loc_check($pending['status']==='pending'&&$player->projection(97001)['dto']['current']['x']===0.6,'pending no movement');
    $resolved=$master->resolve($pending['requestId'],['decision'=>'approve']);
    loc_check($resolved['status']==='applied'&&$master->resolve($pending['requestId'],['decision'=>'approve'])===$resolved,'approve exactly once');
    $stale=$player->submit(array_replace($move,['requestKey'=>'r03-cancel','expectedPositionRevision'=>$revA()]));
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'locked']);
    loc_check($master->resolve($stale['requestId'],['decision'=>'approve'])['status']==='cancelled','lock cancels movement');
    $refuse(fn()=>$player->submit(array_replace($move,['requestKey'=>'r03-locked','expectedPositionRevision'=>$revA()])),'ACTION_DENIED');
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'free']);
    $command=static fn($key,$cmd,$id=97001,$target=null)=>['requestKey'=>$key,'type'=>'pokemon_command','pokemonId'=>$id,'command'=>$cmd,'expectedPositionRevision'=>$revP($id),...($target===null?[]:['target'=>$target])];
    loc_check($player->submit($command('r03-release','release'))['status']==='applied','release from ball');
    loc_check($player->submit($command('r03-stay','stay'))['status']==='applied','stay');
    loc_check($player->submit($command('r03-goto','goto',97001,['mapId'=>$mid,'x'=>0.4,'y'=>0.4]))['status']==='applied','goto');
    loc_check($player->submit($command('r03-follow','follow'))['status']==='applied','follow');
    loc_check($player->submit($command('r03-recall','recall'))['status']==='applied','recall');
    loc_check($pdo->query("SELECT pokemon_mode FROM location_positions WHERE pokemon_id=97001")->fetchColumn()==='ball','ball mode');
    $refuse(fn()=>$peer->submit(['requestKey'=>'r03-other','type'=>'pokemon_command','pokemonId'=>97001,'command'=>'release','expectedPositionRevision'=>$revP(97001)]),'ACTION_DENIED');
    // Access and remote recall. Existing link goes from root to the child; set
    // endpoints to valid room positions and reveal it, not a client assertion.
    $lid=$link['id'];
    $pdo->exec("UPDATE location_links SET access_state='available',requires_master_approval=0,default_visible=1,to_map_id=".$mid.",to_x=0.5,to_y=0.5 WHERE id=".$lid);
    $transfer=$player->submit(['requestKey'=>'r03-exit','type'=>'transfer','linkId'=>$lid,'expectedPositionRevision'=>$revA()]);
    loc_check($transfer['status']==='applied'&&$player->projection(97001)['dto']['location']['id']===97001,'bidirectional access exit');
    $remote=$player->submit($command('r03-remote','recall',97004));
    loc_check($remote['status']==='pending','remote recall needs Master');
    loc_check($master->resolve($remote['requestId'],['decision'=>'approve'])['status']==='applied','remote recall approved');
    $enter=$player->submit(['requestKey'=>'r03-enter','type'=>'transfer','linkId'=>$lid,'expectedPositionRevision'=>$revA()]);
    loc_check($enter['status']==='applied'&&$player->projection(97001)['dto']['location']['id']===$rid,'return access');
    // E18: even with locked movement and two requesters, only one inventory grant.
    require_once __DIR__.'/../public/api/locations/archive_http.php';
    $masterCtx=$ctx+['userId'=>97001];
    $made=pokelar_location_archive_loot($pdo,$masterCtx,null,$master->master()['revision'],'create',['name'=>'R03 loot fixture','quantity'=>2,'locationId'=>$rid,'poiId'=>$poi['id']]);
    $lootId=$made['id'];
    $refuse(fn()=>pokelar_location_archive_loot($pdo,$masterCtx,null,$master->master()['revision'],'create',['name'=>'Cross','quantity'=>1,'locationId'=>97002]),'INVALID_REFERENCE');
    $refuse(fn()=>$player->submit(['requestKey'=>'r03-hidden-loot','type'=>'collect_loot','lootId'=>$lootId,'expectedPositionRevision'=>$revA()]),'ACTION_DENIED');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>null,'visibility'=>'identified']);
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'locked']);
    $lootA=$player->submit(['requestKey'=>'r03-loot-a','type'=>'collect_loot','lootId'=>$lootId,'expectedPositionRevision'=>$revA()]);
    $lootB=$peer->submit(['requestKey'=>'r03-loot-b','type'=>'collect_loot','lootId'=>$lootId,'expectedPositionRevision'=>$revB()]);
    loc_check($lootA['status']==='pending'&&$lootB['status']==='pending','loot always pending even when movement locked');
    loc_check((int)$pdo->query("SELECT COUNT(*) FROM trainer_inventory WHERE item_name='R03 loot fixture'")->fetchColumn()===0,'no grant before approval');
    loc_check($master->resolve($lootA['requestId'],['decision'=>'approve'])['status']==='applied','approved loot');
    loc_check($master->resolve($lootA['requestId'],['decision'=>'approve'])['status']==='applied'&&$master->resolve($lootB['requestId'],['decision'=>'approve'])['status']==='cancelled','retry and competing request');
    loc_check((int)$pdo->query("SELECT SUM(quantity) FROM trainer_inventory WHERE trainer_id=97001 AND item_name='R03 loot fixture'")->fetchColumn()===2,'exact grant');
    $refuse(fn()=>pokelar_location_archive_loot($pdo,$masterCtx,$lootId,$master->master()['revision'],'patch',['isCollected'=>false]),'COLLECTED_LOOT');
    $refuse(fn()=>pokelar_location_archive_loot($pdo,$masterCtx,$lootId,$master->master()['revision'],'delete',[]),'COLLECTED_LOOT');
    // Signed current map URL cannot be used after the associated ACL changes,
    // or for a different player. No original file is needed to test rejection.
    require_once __DIR__.'/../public/api/locations/live_http.php';
    $cfg=['SESSION_SECRET'=>str_repeat('fixture-secret',4)];
    $playerCtx=['role'=>'trainer','campaignId'=>'master','trainerId'=>'97001'];
    $dto=pokelar_location_player_read($pdo,$cfg,$playerCtx,$player);
    $token=basename($dto['map']['imageUrl']);
    loc_check(strlen($token)===64&&!str_contains(json_encode($dto),'r03-fixture.png'),'opaque protected URL');
    $refuse(fn()=>pokelar_location_player_read($pdo,$cfg,['role'=>'trainer','campaignId'=>'master','trainerId'=>'97004'],$peer,$token),'MAP_NOT_AVAILABLE');
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    $refuse(fn()=>pokelar_location_player_read($pdo,$cfg,$playerCtx,$player,$token),'MAP_NOT_AVAILABLE');
    echo "PASS R03 L5/L6 free/request/locked, idempotency, five commands, remote recall, bidirectional access, visible loot, competing approvals, collected history and protected media version\n";
    // MAP remembers only a physically left authorized map, not all known maps.
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>['locationId'=>97001]]);
    loc_check($player->mapHistory()===['equipped'=>false,'maps'=>[]],'no MAP no history');
    $pdo->exec("INSERT INTO module_definitions(module_id,display_name) VALUES ('MAP','Map') ON DUPLICATE KEY UPDATE is_enabled=1");
    $pdo->exec("INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,equipped_slot) VALUES (97001,'MAP',1,1)");
    $history=$player->mapHistory();
    loc_check($history['equipped']&&in_array($mid,array_column($history['maps'],'id'),true),'physically visited map recorded');
    $historic=pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid);
    loc_check(!isset($historic['presences'],$historic['current'],$historic['loot'])&&str_contains($historic['map']['imageUrl'],'/map-history/'),'history has no live information or original');
    $oldToken=basename($historic['map']['imageUrl']);
    $pdo->exec("UPDATE trainer_modules SET equipped_slot=NULL WHERE trainer_id=97001 AND module_id='MAP'");
    $refuse(fn()=>pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid,$oldToken),'MAP_NOT_AVAILABLE');
    $pdo->exec("UPDATE trainer_modules SET equipped_slot=1 WHERE trainer_id=97001 AND module_id='MAP'");
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    $refuse(fn()=>pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid,$oldToken),'MAP_NOT_AVAILABLE');
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>$dest]);
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    $sceneBeforeMap=$player->projection(97001);
    $complete=$player->mapHistory($mid);
    loc_check($complete['map']['current']===true&&$complete['plan']['coverage']==='full'&&$complete['plan']['areas']===[],'equipped MAP current plan is full even with hidden room areas');
    loc_check($sceneBeforeMap['plan']['areas'][0]['visible']===false&&$player->projection(97001)===$sceneBeforeMap,'MAP viewing never changes scene ACL or discovery');
    $full=pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid);
    loc_check(array_keys($full)===['ok','map']&&!isset($full['map']['assetId'],$full['map']['areas']),'MAP only map metadata, no live or raw storage data');
    $fullToken=basename($full['map']['imageUrl']);
    $pdo->exec("UPDATE trainer_modules SET equipped_slot=NULL WHERE trainer_id=97001 AND module_id='MAP'");
    $refuse(fn()=>pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid,$fullToken),'MAP_NOT_AVAILABLE');
    $pdo->exec("UPDATE trainer_modules SET equipped_slot=1 WHERE trainer_id=97001 AND module_id='MAP'");
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>['locationId'=>97001]]);
    $refuse(fn()=>pokelar_location_history_read($pdo,$cfg,$playerCtx,$player,$mid,$fullToken),'MAP_NOT_AVAILABLE');
    $change(['type'=>'visibility','kind'=>'area','id'=>$area['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97001],'position'=>$dest]);
    $change(['type'=>'movement','viewerId'=>null,'mode'=>'request']);
    // Two authorized accounts can share one PG; the request origin is exact.
    $pdo->exec("INSERT INTO app_users(id,email,role,status) VALUES (97005,'r03-shared@fixture.invalid','trainer','active')");
    $pdo->exec("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('master',97005,'trainer','active',97001)");
    $pending=$player->submit(array_replace($move,['requestKey'=>'r03-origin','expectedPositionRevision'=>$revA()]));
    $pdo->exec("UPDATE campaign_memberships SET revision=revision+1 WHERE campaign_id='master' AND user_id=97002");
    loc_check($master->resolve($pending['requestId'],['decision'=>'approve'])['status']==='cancelled','origin revision invalidates request even if other account remains active');
    $other=new \Pokelar\Locations\Runtime($pdo,['role'=>'trainer','campaignId'=>'master','write'=>true,'trainerId'=>'97001','userId'=>97005]);
    $refuse(fn()=>$other->submit(array_replace($move,['requestKey'=>'r03-origin','expectedPositionRevision'=>$revA()])),'REQUEST_CONFLICT');
    // Draft creation uses canonical battle service; no fake battle or auto start.
    require_once __DIR__.'/../public/api/battle_routes.php';
    require_once __DIR__.'/../public/api/campaign_battle.php';
    $masterCtx['trainerId']=null;
    $liveBattle=new \Pokelar\Locations\Runtime($pdo,$masterCtx);
    $aPos=(int)$pdo->query("SELECT id FROM location_positions WHERE trainer_id=97001")->fetchColumn();
    $bPos=(int)$pdo->query("SELECT id FROM location_positions WHERE trainer_id=97004")->fetchColumn();
    $actor=['id'=>97001,'role'=>'master','email'=>'r03-master@fixture.invalid','trainer_id'=>null];
    $draft=$liveBattle->prepareBattle(['name'=>'R03 draft','expectedRevision'=>$liveBattle->master()['revision'],'participants'=>[['positionId'=>$aPos,'team'=>'A'],['positionId'=>$bPos,'team'=>'B']]],$actor);
    $bid=$draft['battleId'];$row=pokelar_cam_battle_row($pdo,'master',$bid);$state=json_decode($row['state_json'],true,512,JSON_THROW_ON_ERROR);
    loc_check($row['status']==='draft'&&count($state['participants'])===2,'canonical draft from selected presences');
    loc_check(array_column($state['participants'],'team')===['A','B'],'explicit teams');
    loc_check($player->projection(97001)['dto']['movementMode']==='request','draft does not freeze');
    // Exercise suspension against actual canonical state transitions.
    $pdo->prepare("UPDATE battle_encounters SET status='active' WHERE id=?")->execute([$bid]);
    loc_check($player->projection(97001)['dto']['suspended']===true,'active battle suspends');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $refuse(fn()=>$player->interactionPresence($poi['id']),'SUBJECT_IN_BATTLE');
    $change(['type'=>'visibility','kind'=>'poi','id'=>$poi['id'],'viewerId'=>97001,'visibility'=>'hidden']);
    $refuse(fn()=>$player->submit(array_replace($move,['requestKey'=>'r03-battle','expectedPositionRevision'=>$revA()])),'SUBJECT_IN_BATTLE');
    $state['sceneEnded']=false;
    $pdo->prepare("UPDATE battle_encounters SET status='ended',state_json=? WHERE id=?")->execute([json_encode($state,JSON_THROW_ON_ERROR),$bid]);
    loc_check($player->projection(97001)['dto']['suspended']===true,'ended but open scene remains suspended');
    $state['sceneEnded']=true;
    $pdo->prepare('UPDATE battle_encounters SET state_json=? WHERE id=?')->execute([json_encode($state,JSON_THROW_ON_ERROR),$bid]);
    loc_check($player->projection(97001)['dto']['movementMode']==='request','closed scene resumes unchanged mode');
    loc_check($player->projection(97001)['dto']['current']['locationId']===$rid,'closed scene preserves physical room');
    echo "PASS R03 L7 equipped visited MAP, revocation, shared membership origin, canonical battle draft and scene guard\n";
    // D15 adapter: synthetic canonical outcomes only, not a claim that the
    // scoped Pokemon battle executor is enabled. Reuse existing positions.
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,name) VALUES (97011,'master','Wild D15')");
    $pdo->exec("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (97011,'master','R03-D15','NPC D15','PNG')");
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97011],'position'=>$dest,'pokemonMode'=>'stay']);
    $change(['type'=>'place','kind'=>'trainer','ids'=>[97011],'position'=>$dest]);
    $pos=static function(string $kind,int $id)use($pdo):array{
        $column=$kind==='pokemon'?'pokemon_id':'trainer_id';
        $q=$pdo->prepare("SELECT * FROM location_positions WHERE campaign_id='master' AND $column=?");$q->execute([$id]);return $q->fetch();
    };
    $wild=$pos('pokemon',97011);$npc=$pos('trainer',97011);
    $change(['type'=>'visibility','kind'=>'position','id'=>(int)$wild['id'],'viewerId'=>97001,'visibility'=>'identified']);
    $wild=$pos('pokemon',97011);
    $rev=$liveBattle->master()['revision'];
    $liveBattle->battleExit('pokemon',97011,'ko');
    $liveBattle->battleExit('pokemon',97011,'remains');
    loc_check($pos('pokemon',97011)===$wild&&$liveBattle->master()['revision']===$rev,'KO and remaining preserve location and revision');
    $refuse(fn()=>$player->battleExit('pokemon',97011,'fled'),'MASTER_REQUIRED');
    $refuse(fn()=>$liveBattle->battleExit('pokemon',97011,'recalled',97001),'BATTLE_OWNER_MISMATCH');
    $refuse(fn()=>$liveBattle->battleExit('trainer',97002,'fled'),'NOT_FOUND');
    $exitRoster=['participants'=>[
        'wild'=>['kind'=>'pokemon','sourceId'=>97011,'pokemonId'=>97011,'trainerId'=>null],
        'npc'=>['kind'=>'trainer','sourceId'=>97011,'trainerId'=>97011],
        'pg'=>['kind'=>'trainer','sourceId'=>97001,'trainerId'=>97001],
        'owned'=>['kind'=>'pokemon','sourceId'=>97003,'pokemonId'=>97003,'trainerId'=>97001],
        'foreign'=>['kind'=>'trainer','sourceId'=>97002,'trainerId'=>97002],
    ]];
    $exitEvent=static fn(array $exits,string $decision='confirm')=>['kind'=>'resolve','decision'=>$decision,'details'=>['locationExits'=>$exits]];
    $refuse(fn()=>$liveBattle->applyResolvedBattleExits($exitRoster,$exitEvent([['key'=>'wild','outcome'=>'fled']],'fail')),'INVALID_BATTLE_OUTCOME');
    $refuse(fn()=>$liveBattle->applyResolvedBattleExits($exitRoster,$exitEvent([['key'=>'missing','outcome'=>'fled']])),'INVALID_BATTLE_OUTCOME');
    $refuse(fn()=>$liveBattle->applyResolvedBattleExits($exitRoster,$exitEvent([['key'=>'foreign','outcome'=>'fled']])),'NOT_FOUND');
    loc_check($pos('pokemon',97011)===$wild,'rejected engine exits leave wild position unchanged');
    $pgBefore=$pos('trainer',97001);
    $liveBattle->applyResolvedBattleExits($exitRoster,$exitEvent([['key'=>'wild','outcome'=>'fled'],['key'=>'npc','outcome'=>'fled'],['key'=>'pg','outcome'=>'fled']]));
    loc_check($pos('trainer',97001)===$pgBefore,'fleeing PG position remains a Master decision');
    foreach([['pokemon',$wild],['trainer',$npc]] as [$kind,$original]){
        $after=$pos($kind,97011);
        loc_check($after['id']===$original['id']&&$after['public_key']===$original['public_key']&&$after['location_id']===null&&$after['map_id']===null&&$after['x']===null&&$after['y']===null&&$after['pokemon_mode']===null,'flee removes presence not identity');
    }
    loc_check((int)$pdo->query("SELECT identity_known FROM location_visibility WHERE position_id=".(int)$wild['id']." AND viewer_trainer_id=97001")->fetchColumn()===1,'flee retains recognition');
    $rev=$liveBattle->master()['revision'];
    $liveBattle->battleExit('pokemon',97011,'fled');
    loc_check($liveBattle->master()['revision']===$rev,'flee replay no revision change');
    $liveBattle->applyResolvedBattleExits($exitRoster,$exitEvent([['key'=>'owned','outcome'=>'recalled']]));
    $recalled=$pos('pokemon',97003);
    loc_check($recalled['pokemon_mode']==='ball'&&$recalled['location_id']===null,'canonical recall records ball');
    $rev=$liveBattle->master()['revision'];
    $liveBattle->battleExit('pokemon',97003,'recalled',97001);
    loc_check($liveBattle->master()['revision']===$rev,'recall replay no revision change');
    loc_check((int)$pdo->query("SELECT COUNT(*) FROM trainer_pokemon WHERE id IN (97003,97011)")->fetchColumn()===2,'Pokemon sheets preserved');
    echo "PASS R03 D15 adapter recall, flee, KO, unchanged presence, identity, authorization and replay\n";
    // Resolved deployment of a known ball follows its owner (C10);
    // no teleporting a left-behind Pokemon (C11), no fabricated initial state (F20).
    $enterRoster=['locationOriginId'=>$rid,'participants'=>[
        'owned'=>['kind'=>'pokemon','sourceId'=>97003,'pokemonId'=>97003,'trainerId'=>97001,'active'=>true],
        'left'=>['kind'=>'pokemon','sourceId'=>97004,'pokemonId'=>97004,'trainerId'=>97001,'active'=>true],
    ]];
    $enterEvent=static fn(string $key,string $decision='confirm')=>['kind'=>'resolve','decision'=>$decision,'details'=>['locationEntries'=>[['key'=>$key]]]];
    $rev=$liveBattle->master()['revision'];
    $refuse(fn()=>$liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('owned','fail')),'INVALID_BATTLE_OUTCOME');
    $refuse(fn()=>$player->applyResolvedBattleEntries($enterRoster,$enterEvent('owned')),'MASTER_REQUIRED');
    loc_check($pos('pokemon',97003)===$recalled&&$liveBattle->master()['revision']===$rev,'rejected entry unchanged');
    $liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('owned'));
    $deployed=$pos('pokemon',97003);$ownerPos=$pos('trainer',97001);
    loc_check($deployed['pokemon_mode']==='follow'&&$deployed['location_id']===$ownerPos['location_id']&&$deployed['map_id']===$ownerPos['map_id']&&$deployed['x']===$ownerPos['x']&&$deployed['y']===$ownerPos['y'],'deployment follows owner');
    $rev=$liveBattle->master()['revision'];
    $liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('owned'));
    loc_check($liveBattle->master()['revision']===$rev,'deployment repeat unchanged');
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97004],'pokemonMode'=>'stay','position'=>['locationId'=>97001]]);
    $remote=$pos('pokemon',97004);
    $refuse(fn()=>$liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('left')),'BATTLE_REMOTE_POKEMON');
    loc_check($pos('pokemon',97004)===$remote,'remote entry cannot teleport');
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97004],'pokemonMode'=>'stay','position'=>$dest]);
    $present=$pos('pokemon',97004);
    $liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('left'));
    loc_check($pos('pokemon',97004)===$present,'present Pokemon retains coordinates and mode');
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name) VALUES (97012,'master',97001,'Unplaced D15')");
    $enterRoster['participants']['unplaced']=['kind'=>'pokemon','sourceId'=>97012,'pokemonId'=>97012,'trainerId'=>97001,'active'=>true];
    $refuse(fn()=>$liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('unplaced')),'BATTLE_POSITION_REQUIRED');
    unset($enterRoster['locationOriginId']);
    $liveBattle->applyResolvedBattleEntries($enterRoster,$enterEvent('unplaced'));
    loc_check((int)$pdo->query("SELECT COUNT(*) FROM location_positions WHERE pokemon_id=97012")->fetchColumn()===0,'ordinary battle does not invent initial position');
    echo "PASS R03 D15 resolved deployment, remote rejection and no fabricated positions\n";
    // Scoped lineup candidate and event journal, exercised under the same
    // CAM transaction. Runtime Pokemon commands remain gated until all
    // subsequent resolution/entry/round/closeout hooks are converted.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,is_reserve=0,sprite_url='/private-fixture.png' WHERE id=97012");
    [$candidate,$existing]=pokelar_battle_deploy_candidate($pdo,[],97001,97012,[],'master');
    loc_check((int)$candidate['id']===97012&&$candidate['sprite_url']===null&&$existing===null,'scoped candidate redacts private image');
    $denyCandidate=static function(callable $fn):void{
        try{$fn();}catch(DomainException $e){return;}
        throw new RuntimeException('Candidate should be rejected');
    };
    $denyCandidate(fn()=>pokelar_battle_deploy_candidate($pdo,[],97001,97012,[],'r03-test-b'));
    $denyCandidate(fn()=>pokelar_battle_deploy_candidate($pdo,[],97004,97012,[],'master'));
    $pdo->exec("UPDATE trainer_pokemon SET is_reserve=1 WHERE id=97012");
    $denyCandidate(fn()=>pokelar_battle_deploy_candidate($pdo,[],97001,97012,[],'master'));
    $pdo->exec("UPDATE trainer_pokemon SET is_reserve=0,hp_current=0 WHERE id=97012");
    $denyCandidate(fn()=>pokelar_battle_deploy_candidate($pdo,[],97001,97012,[],'master'));
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4 WHERE id=97012");
    $inactive=['key'=>'ready','pokemonId'=>97012,'trainerId'=>97001,'active'=>false];
    [, $key]=pokelar_battle_deploy_candidate($pdo,['ready'=>$inactive],97001,97012,[],'master');
    loc_check($key==='ready','scoped candidate preserves existing roster key');
    $inactive['active']=true;
    $denyCandidate(fn()=>pokelar_battle_deploy_candidate($pdo,['ready'=>$inactive],97001,97012,[],'master'));
    $journal=pokelar_battle_round_events($pdo,$bid,['round'=>1],'master');
    loc_check(is_array($journal)&&count($journal)>=2,'scoped battle journal');
    echo "PASS R03 scoped candidate ownership, reserve, HP, roster and private journal\n";
    // Actual scoped request -> resolution -> Luoghi, within fixture transaction.
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97012],'pokemonMode'=>'ball','position'=>[]]);
    $pdo->exec("UPDATE trainers SET hp_current=4 WHERE id=97001");
    $pdo->prepare("UPDATE battle_encounters SET status='active' WHERE id=?")->execute([$bid]);
    $lineup=$state;$lineup['sceneEnded']=false;
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Pressure']];
    $trainerKey=null;
    foreach($lineup['participants'] as $k=>$m)if($m['trainerId']===97001){$trainerKey=$k;break;}
    loc_check($trainerKey!==null,'trainer fixture');
    $lineupActor=['id'=>97001,'role'=>'trainer','trainer_id'=>97001];
    $foreignActor=['id'=>97002,'role'=>'trainer','trainer_id'=>97002];
    $beforeLineup=$lineup;
    try{pokelar_battle_submit($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],$foreignActor,false,['kind'=>'deploy','pokemonId'=>97012],'r03-foreign-deploy','master');throw new RuntimeException('Foreign lineup actor accepted');}
    catch(DomainException $e){loc_check($e->getCode()===403,'Other owner cannot submit deployment');}
    loc_check($lineup===$beforeLineup,'Rejected lineup actor leaves state unchanged');
    try{pokelar_battle_submit($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],$lineupActor,false,['kind'=>'move','moveId'=>1],'r03-blocked-move','master');throw new RuntimeException('Unconverted move accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','Unconverted ordinary move still denied');}
    pokelar_battle_submit($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],$lineupActor,false,['kind'=>'deploy','pokemonId'=>97012],'r03-deploy','master');
    loc_check(isset(pokelar_cam_battle_lineup_pending_projection($lineup,false,97001)['r03-deploy'])&&
        pokelar_cam_battle_lineup_pending_projection($lineup,false,97002)===[],'Scoped lineup projection only exposes own requests');
    $secretProjection=$lineup;$secretProjection['pending']['r03-deploy']['privateFixture']='secret';
    loc_check(!isset(pokelar_cam_battle_lineup_pending_projection($secretProjection,false,97001)['r03-deploy']['privateFixture']),'Raw pending fields not exposed');
    $cancel=pokelar_battle_resolve($pdo,$lineup,['pendingId'=>'r03-deploy','decision'=>'cancel'],'active',$bid,null,'master');
    loc_check(empty($cancel['details']['locationEntries'])&&$pos('pokemon',97012)['pokemon_mode']==='ball','cancel leaves ball');
    pokelar_battle_submit($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],$lineupActor,false,['kind'=>'deploy','pokemonId'=>97012],'r03-deploy-2','master');
    $event=pokelar_battle_resolve($pdo,$lineup,['pendingId'=>'r03-deploy-2','decision'=>'confirm'],'active',$bid,null,'master');
    $key=$event['details']['locationEntries'][0]['key'];
    loc_check($lineup['participants'][$key]['pokemonId']===97012&&$lineup['participants'][$key]['active'],'scoped resolver deploys exact candidate');
    $liveBattle->applyResolvedBattleEntries($lineup,$event);
    loc_check($pos('pokemon',97012)['pokemon_mode']==='follow','actual deploy event synchronizes presence');
    $beforeHp=pokelar_battle_card($pdo,$lineup,97012,'master')['hpCurrent'];
    loc_check($beforeHp>=2,'HP fixture has room for damage');
    $beforePos=$pos('pokemon',97012);
    $hit=pokelar_battle_apply_hp($pdo,97012,-1,$lineup,true,false,false,0,null,'master');
    loc_check($hit['after']===$beforeHp-1&&$hit['delta']===-1,'scoped ordinary damage');
    $heal=pokelar_battle_apply_hp($pdo,97012,1,$lineup,true,false,false,0,null,'master');
    loc_check($heal['after']===$beforeHp,'scoped ordinary healing');
    $lineup['pursuitMarks'][97012]=true;
    $hit=pokelar_battle_pursuit_event($pdo,$lineup,$lineup['participants'][$key],'r03-pursuit','master');
    loc_check($hit['after']===$beforeHp-2&&pokelar_battle_pursuit_event($pdo,$lineup,$lineup['participants'][$key],'r03-pursuit','master')===null,'scoped Pursuit applied once');
    unset($lineup['pursuitMarks'][97012]);
    $hit=pokelar_battle_apply_hp($pdo,97012,-100,$lineup,true,false,false,0,null,'master');
    loc_check($hit['after']===0&&$pos('pokemon',97012)===$beforePos,'KO preserves physical presence');
    // Restore HP in fixture before testing recall.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4 WHERE id=97012");
    $denyCandidate(function()use($pdo,&$lineup){pokelar_battle_apply_hp($pdo,97012,-1,$lineup,true,false,false,0,null,'r03-test-b');});
    loc_check((int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97012")->fetchColumn()===4,'foreign damage rejected');
    echo "PASS R03 scoped ordinary damage, healing, pursuit replay and KO presence\n";
    // Real scoped conditions: damage, immune rejection, volatile versus
    // persistent records and removal. Keep the fixture in the same transaction.
    pokelar_battle_load_conditions($pdo,$lineup,'master');
    $conditionsBefore=$lineup['conditions']??[];
    $beforeHp=pokelar_battle_card($pdo,$lineup,97012,'master')['hpCurrent'];
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'poison'],'Master',null,false,'master');
    $card=pokelar_battle_card($pdo,$lineup,97012,'master');
    loc_check($card['hpCurrent']===$beforeHp-2&&isset($lineup['conditions'][$key]['poison']),'poison applies initial damage');
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'confusion'],'Master',null,false,'master');
    pokelar_battle_save_conditions($pdo,$lineup,$conditionsBefore,'master');
    $loaded=$lineup;unset($loaded['conditions']);
    pokelar_battle_load_conditions($pdo,$loaded,'master');
    loc_check(isset($loaded['conditions'][$key]['poison'])&&!isset($loaded['conditions'][$key]['confusion']),'only persistent conditions saved');
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Insomnia']];
    $denyCandidate(function()use($pdo,&$lineup,$key){pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'sleep'],'Master',null,false,'master');});
    loc_check(!isset($lineup['conditions'][$key]['sleep']),'immunity preserved');
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Pressure']];
    $denyCandidate(function()use($pdo,&$lineup,$key){pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'paralysis'],'Master',null,false,'r03-test-b');});
    loc_check(!isset($lineup['conditions'][$key]['paralysis']),'foreign condition denied');
    $conditionsBefore=$lineup['conditions'];
    foreach(['poison','confusion'] as $condition)pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>$condition,'remove'=>true],'Master',null,false,'master');
    pokelar_battle_save_conditions($pdo,$lineup,$conditionsBefore,'master');
    loc_check(pokelar_battle_card($pdo,$lineup,97012,'master')['statusCondition']==='Sano'&&$pos('pokemon',97012)===$beforePos,'condition removal retains presence');
    echo "PASS R03 scoped status damage, immunity, persistence, removal and campaign isolation\n";
    // Exercise actual reflected status and Fury, not synthetic log entries.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano' WHERE id=97011");
    $wildSource=['id'=>97011,'trainer_id'=>null,'trainer_type'=>null,'name'=>'Wild D15','sprite_url'=>null];
    $lineup['participants']['sync-wild']=pokelar_battle_participant('sync-wild',$wildSource,'pokemon','B',false,true);
    $lineup['abilitySelections'][97011]=['ability'=>['nameEn'=>'Synchronize']];
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants']['sync-wild'],['condition'=>'paralysis'],'Fixture',$key,false,'master');
    loc_check(isset($lineup['conditions']['sync-wild']['paralysis'],$lineup['conditions'][$key]['paralysis']),'Synchronize reflects once into canonical source');
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'paralysis','remove'=>true],'Master',null,false,'master');
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants']['sync-wild'],['condition'=>'paralysis','remove'=>true],'Master',null,false,'master');
    $lineup['abilitySelections'][97011]=['ability'=>['nameEn'=>'Neutralizing Gas']];
    pokelar_battle_sync_gas($pdo,$lineup,'master');
    loc_check($lineup['gasTeams']===['B'],'scoped Neutralizing Gas');
    unset($lineup['participants']['sync-wild'],$lineup['conditions']['sync-wild'],$lineup['abilitySelections'][97011]);
    pokelar_battle_sync_gas($pdo,$lineup,'master');
    loc_check($lineup['gasTeams']===[],'scoped gas clears');
    for($i=0;$i<3;$i++)pokelar_battle_closeout_fury_use($pdo,$lineup,$lineup['participants'][$key],['slug'=>'outrage'],false,true,'master');
    loc_check(isset($lineup['conditions'][$key]['confusion'])&&empty($lineup['closeout'][97012]['fury'])&&isset($lineup['closeout'][97012]['furyEnded']['outrage']),'Fury ends and confuses at third attempt');
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'confusion','remove'=>true],'Master',null,false,'master');
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=1 WHERE id=97012");
    $lineup['pursuitMarks'][97012]=true;
    pokelar_battle_request_recall($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],['kind'=>'withdraw','recallKey'=>$key],'r03-interrupted','master');
    $interrupted=pokelar_battle_resolve($pdo,$lineup,['pendingId'=>'r03-interrupted','decision'=>'confirm'],'active',$bid,null,'master');
    loc_check($interrupted['decision']==='fail'&&empty($interrupted['details']['locationExits'])&&$lineup['participants'][$key]['active']&&$pos('pokemon',97012)===$beforePos,'Pursuit KO interrupts recall without removing presence');
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4 WHERE id=97012");
    unset($lineup['pursuitMarks'][97012]);
    echo "PASS R03 scoped Synchronize, Neutralizing Gas, Fury and interrupted recall\n";
    // Periodic conditions and regeneration use the same scoped HP path.
    $lineup['round']=2;
    $lineup['combatEffects'][$key]['v6Regeneration']=['ingrain'=>true];
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Pressure']];
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'poison'],'Master',null,false,'master');
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4 WHERE id=97012");
    $startHp=pokelar_battle_card($pdo,$lineup,97012,'master')['hpCurrent'];
    $effects=pokelar_battle_end_round_effects($pdo,$lineup,null,'master');
    $afterHp=pokelar_battle_card($pdo,$lineup,97012,'master')['hpCurrent'];
    loc_check($startHp>=3&&$afterHp===$startHp-1&&($lineup['conditions'][$key]['poison']['elapsed']??null)===1,'periodic poison and Ingrain healing');
    loc_check(count($effects)>=2&&$pos('pokemon',97012)===$beforePos,'periodic effects journal and presence preserved');
    unset($lineup['combatEffects'][$key]['v6Regeneration']);
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'poison','remove'=>true],'Master',null,false,'master');
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'freeze'],'Master',null,false,'master');
    pokelar_battle_ice_break($pdo,$lineup,$lineup['participants'][$key],['damage'=>5],'master');
    loc_check(!isset($lineup['conditions'][$key]['freeze']),'scoped ice break clears freeze');
    echo "PASS R03 scoped round poison, regeneration, ice break and physical presence\n";
    // Scoped recovery and automatic round modifiers, using existing rolls.
    $lineup['activeKey']=$key;
    $pdo->prepare('UPDATE trainer_pokemon SET stats_json=? WHERE id=97012')->execute([json_encode(['ins'=>4])]);
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Early Bird']];
    pokelar_battle_edit_condition($pdo,$lineup,$lineup['participants'][$key],['condition'=>'sleep'],'Master',null,false,'master');
    $lineup['conditions'][$key]['sleep']['successes']=1;
    $card=pokelar_battle_card($pdo,$lineup,97012,'master');
    $pool=pokelar_battle_formula_pool('Percezione',$card)??0;
    loc_check($pool>=1,'recovery fixture dice pool');
    $recovery=pokelar_battle_recover_status($pdo,$bid,$lineup,$lineup['participants'][$key],['condition'=>'sleep','roll'=>['mode'=>'physical','faces'=>array_fill(0,$pool,6)]],'master');
    loc_check(!isset($lineup['conditions'][$key]['sleep'])&&$recovery['countsAction'],'Early Bird recovers sleep using action journal');
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Speed Boost']];
    for($i=0;$i<4;$i++)pokelar_battle_round_stat_abilities($pdo,$lineup,'master');
    loc_check($lineup['combatEffects'][$key]['speedBoost']===3,'Speed Boost retains cap');
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Stall']];
    pokelar_battle_round_ability_order($pdo,$lineup,'master');
    loc_check($lineup['participants'][$key]['abilityInitiative']===-1,'Stall initiative');
    $lineup['abilitySelections'][97012]=['ability'=>['nameEn'=>'Pressure']];
    $lineup['closeoutDelayed']['r03-delayed']=['round'=>$lineup['round'],'target'=>$key,'id'=>97012,'team'=>'A','damage'=>1,'lethal'=>false,'name'=>'Fixture delayed damage'];
    $startHp=pokelar_battle_card($pdo,$lineup,97012,'master')['hpCurrent'];
    $delayed=pokelar_battle_closeout_start_round($pdo,$lineup,'master');
    loc_check($delayed[0]['applied']['after']===$startHp-1&&!isset($lineup['closeoutDelayed']['r03-delayed']),'scoped delayed hit and no duplicate');
    loc_check($pos('pokemon',97012)===$beforePos,'round effects do not move presence');
    echo "PASS R03 scoped recovery, Speed Boost, Stall and delayed damage\n";





    pokelar_battle_submit($pdo,$bid,$lineup,$lineup['participants'][$trainerKey],$lineupActor,false,['kind'=>'withdraw','recallKey'=>$key],'r03-recall','master');
    $event=pokelar_battle_resolve($pdo,$lineup,['pendingId'=>'r03-recall','decision'=>'confirm'],'active',$bid,null,'master');
    loc_check(!$lineup['participants'][$key]['active']&&$event['details']['locationExits']===[['key'=>$key,'outcome'=>'recalled']],'scoped resolver emits recall');
    $liveBattle->applyResolvedBattleExits($lineup,$event);
    loc_check($pos('pokemon',97012)['pokemon_mode']==='ball','actual recall event synchronizes presence');
    echo "PASS R03 scoped lineup resolution to location presence integration\n";
    // Actual capture resolution from a locked, persisted encounter record.
    // The test uses only campaign-local synthetic ball and wild records.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano' WHERE id=97011");
    $change(['type'=>'place','kind'=>'pokemon','ids'=>[97011],'position'=>$dest,'pokemonMode'=>'stay']);
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97012,'r03-ball','Poké Ball','Pokeballs',1,'master','campaign','C:master')");
    pokelar_append_inventory($pdo,97001,['item_id'=>97012,'item_name'=>'Poké Ball','category'=>'Pokeballs'],3,'BORSA',null,'master');
    $inv=(int)$pdo->lastInsertId();
    $lineup['participants']['capture-wild']=pokelar_battle_participant('capture-wild',$wildSource,'pokemon','B',false,true);
    $lineup['abilitySelections'][97011]=['ability'=>['nameEn'=>'Pressure']];
    $capture=['id'=>'r03-capture','kind'=>'capture','key'=>$trainerKey,'trainerId'=>97001,'inventoryId'=>$inv,'quantity'=>1,'targets'=>['capture-wild'],'roll'=>['passed'=>false]];
    $lineup['pending'][$capture['id']]=$capture;
    $persist=static function()use($pdo,$bid,&$lineup){$pdo->prepare('UPDATE battle_encounters SET state_json=? WHERE id=?')->execute([json_encode($lineup,JSON_THROW_ON_ERROR),$bid]);};
    $persist();
    $miss=pokelar_battle_resolve_capture($pdo,$lineup,$capture,[],'master',$bid);
    loc_check(empty($miss['locationExits'])&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===3,'failed throw keeps ball');
    $capture['roll']['passed']=true;
    $lineup['pending'][$capture['id']]=$capture;$persist();
    $denyCandidate(function()use($pdo,&$lineup,$capture){pokelar_battle_capture($pdo,97011,97001,true,0,0,97012,'master');});
    try{
        pokelar_battle_resolve_capture($pdo,$lineup,$capture,[],'r03-test-b',$bid);
        throw new RuntimeException('Foreign capture accepted');
    }catch(PokelarCamDenied $e){loc_check($e->httpStatus===404,'Foreign capture denied');}
    $forged=$lineup;
    $forged['participants']['capture-wild']['sourceId']=$forged['participants']['capture-wild']['pokemonId']=97011;
    $forged['participants']['capture-wild']['active']=false;
    $denyCandidate(function()use($pdo,&$forged,$capture,$bid){pokelar_battle_resolve_capture($pdo,$forged,$capture,[],'master',$bid);});
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===3,'rejected capture does not consume ball');
    // Failed but recoverable seal. Keep the fixture rank and HP explicit.
    $pdo->exec("UPDATE trainer_pokemon SET rank_label='Starter',hp_current=100 WHERE id=97011");
    $failedSeal=pokelar_battle_resolve_capture($pdo,$lineup,$capture,['captureDifficulty'=>3,'captureRoll'=>['mode'=>'successes','successes'=>2]],'master',$bid);
    loc_check(empty($failedSeal['captured'])&&count($lineup['recoverableBalls']??[])===1,'failed seal queues recoverable ball');
    pokelar_battle_restore_balls($pdo,$lineup,'recoverableBalls','master');
    pokelar_battle_restore_balls($pdo,$lineup,'recoverableBalls','master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===3,'recovery restores one ball once');
    unset($lineup['pending'][$capture['id']]);
    $capture['id']='r03-capture-success';$lineup['pending'][$capture['id']]=$capture;$persist();
    $caught=pokelar_battle_resolve_capture($pdo,$lineup,$capture,['reserve'=>true,'captureDifficulty'=>1,'captureRoll'=>['mode'=>'successes','successes'=>4]],'master',$bid);
    loc_check(!empty($caught['captured'])&&$lineup['participants']['capture-wild']['trainerId']===97001&&!$lineup['participants']['capture-wild']['active'],'scoped capture reconciles historical roster');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===2,'capture consumes one ball');
    $liveBattle->applyResolvedBattleExits($lineup,['kind'=>'resolve','decision'=>'confirm','details'=>$caught]);
    loc_check($pos('pokemon',97011)['pokemon_mode']==='ball','actual capture moves to ball');
    unset($lineup['pending'][$capture['id']]);$persist();
    pokelar_cam_battle_roster_guard($pdo,'master',$lineup,$bid);
    echo "PASS R03 scoped capture, manual conflict, inventory and canonical ownership\n";
    // Close an ordinary scoped encounter without changing physical positions.
    // Inactive members still retain their persistent conditions and snapshots.
    unset($lineup['heldOverrides'],$lineup['battleForms'],$lineup['transformations'],$lineup['displacedHeld'],$lineup['illusions']);
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento, Confusione' WHERE id=97012");
    $lineup['conditions'][$key]=['poison'=>['elapsed'=>1],'confusion'=>['elapsed'=>0]];
    $conditionBefore=$lineup['conditions'];
    $posBefore=$pos('pokemon',97012);
    $caughtBefore=$pos('pokemon',97011);
    $blocked=$lineup;$blocked['heldOverrides'][97012]=['heldItemName'=>'Fixture'];
    try{pokelar_battle_finish_encounter($pdo,$blocked,$bid,['endScene'=>true],'master');throw new RuntimeException('Unconverted closeout accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','unconverted closeout fails closed');}
    // Empty overrides are valid only for a roster member whose physical
    // equipment is already cleared; never treat a pending transfer as spent.
    $blocked=$lineup;$blocked['heldOverrides'][97013]=[];
    try{pokelar_battle_finish_encounter($pdo,$blocked,$bid,['endScene'=>true],'master');throw new RuntimeException('Non-roster held marker accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','non-roster marker denied');}
    $blocked=$lineup;$blocked['heldOverrides'][97012]=[];
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=97012,held_item_name='Poké Ball',held_inventory_id=$inv WHERE id=97012");
    try{pokelar_battle_finish_encounter($pdo,$blocked,$bid,['endScene'=>true],'master');throw new RuntimeException('Stale held marker accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','stale marker with equipment denied');}
    loc_check((int)$pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97012")->fetchColumn()===97012&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===2,'rejected marker preserves equipment and inventory');
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL WHERE id=97012");
    $lineup['heldOverrides'][97012]=[];
    // A recalled Pokemon with a valid equipped berry keeps the physical
    // object and its stock; closeout removes only volatile conditions.
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97018,'r03-closeout-berry','Baccacedro','Food',1,'master','campaign','C:master')");
    pokelar_append_inventory($pdo,97001,['item_id'=>97018,'item_name'=>'Baccacedro'],2,'BORSA',null,'master');
    $closeoutBerry=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=1,status_condition='Avvelenamento, Confusione',held_item_id=97018,held_item_name='Baccacedro',held_inventory_id=$closeoutBerry WHERE id=97011");
    $lineup['conditions']['capture-wild']=['poison'=>['elapsed'=>1],'confusion'=>['elapsed'=>0]];
    $conditionBefore=$lineup['conditions'];
    $equippedBefore=$pdo->query("SELECT * FROM trainer_inventory WHERE id=$closeoutBerry")->fetch(PDO::FETCH_ASSOC);
    $activeCloseout=$lineup;
    $activeCloseout['participants']['capture-wild']['active']=true;
    $card=pokelar_battle_card($pdo,$lineup,97011,'master');
    try{pokelar_battle_apply_status($pdo,$lineup,'capture-wild',$card,'Sano',[],'master',true);throw new RuntimeException('Persistent status removal accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','cleanup cannot remove persistent status');}
    try{pokelar_battle_use_held_berry($pdo,$lineup,$lineup['participants']['capture-wild'],$card,null,'master');throw new RuntimeException('Inactive berry activation accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_BATTLE_STATE_NOT_READY','inactive held activation denied');}
    pokelar_battle_finish_encounter($pdo,$lineup,$bid,['endScene'=>true,'outcome'=>'Fixture complete'],'master');
    $snapshot=$lineup['participants']['capture-wild']['pokemon'];
    loc_check($snapshot['statusCondition']==='Avvelenamento'&&$snapshot['heldItemName']==='Baccacedro'&&$snapshot['hpCurrent']===1&&
        $pdo->query("SELECT * FROM trainer_inventory WHERE id=$closeoutBerry")->fetch(PDO::FETCH_ASSOC)===$equippedBefore&&
        (int)$pdo->query("SELECT held_inventory_id FROM trainer_pokemon WHERE id=97011")->fetchColumn()===$closeoutBerry,'inactive closeout retains berry, HP and stock');
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento, Confusione' WHERE id=97011");
    pokelar_battle_finish_encounter($pdo,$activeCloseout,$bid,['endScene'=>true],'master');
    loc_check($activeCloseout['participants']['capture-wild']['pokemon']['statusCondition']==='Avvelenamento'&&
        $pdo->query("SELECT * FROM trainer_inventory WHERE id=$closeoutBerry")->fetch(PDO::FETCH_ASSOC)===$equippedBefore,'active closeout retains stock');
    echo "PASS R03 scoped equipped closeout for active and recalled Pokemon without berry replay\n";
    loc_check(!isset($lineup['heldOverrides'])&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inv")->fetchColumn()===2,'consumed marker closes without inventory replay');
    echo "PASS R03 scoped consumed held marker closeout and stale marker rejection\n";
    pokelar_battle_save_conditions($pdo,$lineup,$conditionBefore,'master');
    $final=$lineup['participants'][$key]['pokemon'];
    loc_check($lineup['sceneEnded']===true&&$final['statusCondition']==='Avvelenamento'&&$final['spriteUrl']===null,'scoped final snapshot retains persistent condition and redacts private sprite');
    loc_check($pos('pokemon',97012)===$posBefore&&$pos('pokemon',97011)===$caughtBefore,'closing scene does not relocate Pokemon');
    echo "PASS R03 scoped ordinary closeout, persistent status, snapshot and presence\n";
    // Closeout now commits a verified same-owner transfer. The original
    // must be present in the override map and the recipient must be free.
    $transferCloseout=$lineup;
    $object=pokelar_battle_held_item(pokelar_battle_card($pdo,$lineup,97011,'master'));
    $transferCloseout['heldOverrides']=[97011=>[],97012=>$object];
    $invalid=$transferCloseout;unset($invalid['heldOverrides'][97011]);
    try{pokelar_battle_finish_encounter($pdo,$invalid,$bid,['endScene'=>true],'master');throw new RuntimeException('Incomplete transfer accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','incomplete transfer denied');}
    loc_check((int)$pdo->query("SELECT held_inventory_id FROM trainer_pokemon WHERE id=97011")->fetchColumn()===$closeoutBerry,'invalid transfer preserves original holder');
    pokelar_battle_finish_encounter($pdo,$transferCloseout,$bid,['endScene'=>true],'master');
    loc_check($pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97011")->fetchColumn()===null&&
        (int)$pdo->query("SELECT held_inventory_id FROM trainer_pokemon WHERE id=97012")->fetchColumn()===$closeoutBerry&&
        $pdo->query("SELECT * FROM trainer_inventory WHERE id=$closeoutBerry")->fetch(PDO::FETCH_ASSOC)===$equippedBefore&&
        $transferCloseout['participants'][$key]['pokemon']['heldItemName']==='Baccacedro'&&!isset($transferCloseout['heldOverrides']),
        'closeout transfer preserves exact stock and snapshots new holder');
    echo "PASS R03 scoped transfer closeout, incomplete mapping rejection and stock conservation\n";
    // Real scoped displacement, followed by recovery in encounter closeout.
    $fieldCloseout=$transferCloseout;
    $fieldCloseout['participants'][$key]['active']=true;
    $fieldObject=pokelar_battle_held_item(pokelar_battle_card($pdo,$fieldCloseout,97012,'master'));
    pokelar_battle_displace_item($pdo,$fieldCloseout,$fieldCloseout['participants'][$key],$fieldObject,'field','r03-closeout-drop','master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$closeoutBerry")->fetchColumn()===1,'field closeout fixture removes one unit');
    $invalid=$fieldCloseout;$invalid['displacedHeld']['r03-closeout-drop']['inventory']['quantity']=3;
    try{pokelar_battle_finish_encounter($pdo,$invalid,$bid,['endScene'=>true],'master');throw new RuntimeException('Invalid field ledger accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','ambiguous field ledger denied');}
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$closeoutBerry")->fetchColumn()===1,'invalid field ledger does not restore stock');
    pokelar_battle_finish_encounter($pdo,$fieldCloseout,$bid,['endScene'=>true],'master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$closeoutBerry")->fetchColumn()===2&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97012")->fetchColumn()===null&&
        $fieldCloseout['displacedHeld']['r03-closeout-drop']['disposition']==='recovered'&&
        pokelar_battle_recover_field_item($pdo,$fieldCloseout,'r03-closeout-drop','master')===null&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$closeoutBerry")->fetchColumn()===2,
        'field recovery restores exactly once without re-equipping');
    echo "PASS R03 scoped field closeout, invalid ledger and no recovery replay\n";
    // Exercise the held transfer finalizer in isolation; public commands
    // are still gated until item activation and round hooks are converted.
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name) VALUES (97013,'master',97004,'Held recipient')");
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97013,'r03-held','Fixture held','Food',1,'master','campaign','C:master')");
    pokelar_append_inventory($pdo,97001,['item_id'=>97013,'item_name'=>'Fixture held','category'=>'Food'],2,'BORSA',null,'master');
    $stock=(int)$pdo->lastInsertId();
    $pdo->prepare("UPDATE trainer_pokemon SET held_item_id=97013,held_item_name='Fixture held',held_inventory_id=? WHERE id=97003")->execute([$stock]);
    $giver=['key'=>'giver','kind'=>'pokemon','sourceId'=>97003,'pokemonId'=>97003,'trainerId'=>97001];
    $receiver=['key'=>'receiver','kind'=>'pokemon','sourceId'=>97013,'pokemonId'=>97013,'trainerId'=>97004];
    $object=['heldItemId'=>97013,'heldItemName'=>'Fixture held','heldInventoryId'=>$stock,'inventoryOwner'=>97001,'originalHolder'=>97003];
    $transfer=['participants'=>['giver'=>$giver,'receiver'=>$receiver],'heldOverrides'=>[97003=>[],97013=>$object]];
    $bad=$transfer;$bad['heldOverrides'][97013]['inventoryOwner']=97002;
    try{pokelar_battle_finalize_held_transfers($pdo,$bad,'master');throw new RuntimeException('Foreign held transfer accepted');}
    catch(DomainException|PokelarCamDenied|RuntimeException $e){if($e->getMessage()==='Foreign held transfer accepted')throw $e;}
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$stock")->fetchColumn()===2&&
        (int)$pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97003")->fetchColumn()===97013,'invalid held transfer unchanged');
    pokelar_battle_finalize_held_transfers($pdo,$transfer,'master');
    $q=$pdo->query("SELECT held_item_id,held_inventory_id FROM trainer_pokemon WHERE id=97013")->fetch(PDO::FETCH_ASSOC);
    $newStock=(int)$q['held_inventory_id'];
    loc_check((int)$q['held_item_id']===97013&&$newStock!==$stock&&
        (int)$pdo->query("SELECT trainer_id FROM trainer_inventory WHERE id=$newStock")->fetchColumn()===97004&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$stock")->fetchColumn()===1&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97003")->fetchColumn()===null,'scoped held transfer moves one unit and ownership');
    echo "PASS R03 scoped held transfer finalization, provenance and inventory conservation\n";
    // Counter conservation: explicit units keep their own use count.
    $serialized=[['unitIndex'=>1,'maxUses'=>5,'usedCount'=>2],['unitIndex'=>2,'maxUses'=>5,'usedCount'=>1]];
    pokelar_append_inventory($pdo,97001,['item_id'=>97013,'item_name'=>'Fixture held','max_uses'=>5],2,'BORSA',$serialized,'master');
    $counterStock=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=97013,held_item_name='Fixture held',held_inventory_id=$counterStock WHERE id=97003");
    $counterObject=$object;$counterObject['heldInventoryId']=$counterStock;
    $newCounter=pokelar_battle_transfer_held_inventory($pdo,$counterObject,97004,'master');
    $remainingCounter=$pdo->query("SELECT quantity,used_count,units_json FROM trainer_inventory WHERE id=$counterStock")->fetch(PDO::FETCH_ASSOC);
    $movedCounter=$pdo->query("SELECT quantity,used_count,units_json FROM trainer_inventory WHERE id=$newCounter")->fetch(PDO::FETCH_ASSOC);
    loc_check((int)$remainingCounter['quantity']===1&&(int)$remainingCounter['used_count']===1&&pokelar_json_decode_array($remainingCounter['units_json'])===[$serialized[1]]&&
        (int)$movedCounter['quantity']===1&&(int)$movedCounter['used_count']===2&&pokelar_json_decode_array($movedCounter['units_json'])===[$serialized[0]],'serialized transfer conserves individual use counters');
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL WHERE id=97003");
    try{pokelar_battle_scoped_held_unit_split(['quantity'=>2,'used_count'=>1,'units_json'=>null,'max_uses'=>5]);throw new RuntimeException('Ambiguous stack accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','ambiguous legacy counters denied');}
    echo "PASS R03 scoped serialized unit transfer and counter conservation\n";
    // Fresh battle state after physical transfer; use the actual held card.
    $receiver['active']=true;$receiver['team']='B';
    $heldState=['round'=>1,'participants'=>['receiver'=>$receiver]];
    $card=pokelar_battle_card($pdo,$heldState,97013,'master');
    $item=pokelar_battle_held_item($card);
    loc_check($item['heldInventoryId']===$newStock&&$item['originalHolder']===97013,'canonical transferred held object');
    $forged=$item;$forged['originalHolder']=97003;
    $denyCandidate(function()use($pdo,&$heldState,$receiver,$card,$forged){pokelar_battle_consume_equipped_berry($pdo,$heldState,$receiver,$card,$forged,null,true,'master');});
    pokelar_battle_displace_item($pdo,$heldState,$receiver,$item,'field','r03-drop','master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$newStock")->fetchColumn()===0,'dropped item consumes one inventory unit');
    loc_check(pokelar_battle_recover_field_item($pdo,$heldState,'r03-drop','master')==='Fixture held'&&
        pokelar_battle_recover_field_item($pdo,$heldState,'r03-drop','master')===null&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$newStock")->fetchColumn()===1,'recover item once');
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=97013,held_item_name='Fixture held',held_inventory_id=$newStock WHERE id=97013");
    unset($heldState['heldOverrides']);
    $card=pokelar_battle_card($pdo,$heldState,97013,'master');
    $item=pokelar_battle_held_item($card);
    pokelar_battle_consume_equipped_berry($pdo,$heldState,$receiver,$card,$item,null,true,'master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$newStock")->fetchColumn()===0&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97013")->fetchColumn()===null,'scoped equipped consumption clears holder and decrements stock');
    $denyCandidate(function()use($pdo,&$heldState,$receiver,$card,$item){pokelar_battle_consume_equipped_berry($pdo,$heldState,$receiver,$card,$item,null,true,'master');});
    echo "PASS R03 scoped held displacement, recovery, consumption and replay\n";
    // Actual scoped berry use, first HP recovery and then an automatic
    // condition-triggered berry. The card must be reloaded after consumption.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=1,status_condition='Sano',hp_max=6 WHERE id=97013");
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97014,'r03-berry-hp','Baccacedro','Food',1,'master','campaign','C:master'),(97015,'r03-berry-status','Baccaliegia','Food',1,'master','campaign','C:master')");
    pokelar_append_inventory($pdo,97004,['item_id'=>97014,'item_name'=>'Baccacedro'],1,'BORSA',null,'master');
    $berryStock=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET held_item_id=97014,held_item_name='Baccacedro',held_inventory_id=$berryStock WHERE id=97013");
    unset($heldState['heldOverrides']);
    $card=pokelar_battle_card($pdo,$heldState,97013,'master');
    $expected=min(3,$card['hpMax']-$card['hpCurrent']);
    loc_check($expected>0,'berry HP fixture');
    $used=pokelar_battle_use_held_berry($pdo,$heldState,$receiver,$card,null,'master');
    loc_check($used['healing']===$expected&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$berryStock")->fetchColumn()===0,'scoped berry heals and consumes exactly one');
    pokelar_append_inventory($pdo,97004,['item_id'=>97015,'item_name'=>'Baccaliegia'],1,'BORSA',null,'master');
    $statusStock=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Paralisi',held_item_id=97015,held_item_name='Baccaliegia',held_inventory_id=$statusStock WHERE id=97013");
    unset($heldState['heldOverrides']);
    $heldState['conditions']['receiver']['paralysis']=['elapsed'=>0,'appliedRound'=>1];
    pokelar_item_auto_berry($pdo,$heldState,$receiver,true,'master');
    loc_check(pokelar_battle_card($pdo,$heldState,97013,'master')['statusCondition']==='Sano'&&
        !isset($heldState['conditions']['receiver']['paralysis'])&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$statusStock")->fetchColumn()===0,'scoped automatic condition berry');
    pokelar_item_auto_berry($pdo,$heldState,$receiver,true,'master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$statusStock")->fetchColumn()===0,'automatic berry not replayed');
    echo "PASS R03 scoped berry healing, condition trigger and exact consumption\n";
    // Held profiles use exactly the existing validated catalog contracts.
    $receiver['name']='Held recipient';$heldState['participants']['receiver']=$receiver;
    $heldProfile=static function(int $id,array $effect)use($pdo):void{
        $pdo->prepare('UPDATE items SET effect_definitions_json=? WHERE id=?')->execute([json_encode(['version'=>1,'trigger'=>'held','effects'=>[$effect]],JSON_THROW_ON_ERROR),$id]);
    };
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97016,'r03-leftovers','Avanzi','Food',1,'master','campaign','C:master'),(97017,'r03-sash','Focalnastro','Food',1,'master','campaign','C:master')");
    $heldProfile(97016,['kind'=>'roundEndHeal','amount'=>1,'lifetimeHealedLimit'=>3]);
    $heldProfile(97017,['kind'=>'surviveMoveKO','remainingHp'=>1,'oncePerBattle'=>true,'consumeOnTrigger'=>true]);
    pokelar_append_inventory($pdo,97004,['item_id'=>97016,'item_name'=>'Avanzi'],2,'BORSA',null,'master');
    $pile=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=1,held_item_id=97016,held_item_name='Avanzi',held_inventory_id=$pile WHERE id=97013");
    unset($heldState['heldOverrides'],$heldState['healing']);
    $heldState['round']=2;
    pokelar_item_held_round($pdo,$heldState,'master');
    $single=(int)$pdo->query("SELECT held_inventory_id FROM trainer_pokemon WHERE id=97013")->fetchColumn();
    loc_check($single!==$pile&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$pile")->fetchColumn()===1&&
        (int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$single")->fetchColumn()===1,'leftovers split exact unit and increment');
    pokelar_item_held_round($pdo,$heldState,'master');
    loc_check((int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$single")->fetchColumn()===1,'leftovers no repeated round healing');
    for($i=0;$i<2;$i++){
        $heldState['round']++;$heldState['healing']=[];
        $pdo->exec("UPDATE trainer_pokemon SET hp_current=1 WHERE id=97013");
        pokelar_item_held_round($pdo,$heldState,'master');
    }
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$single")->fetchColumn()===0&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$pile")->fetchColumn()===1&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97013")->fetchColumn()===null,'leftovers exhaustion consumes only equipped unit');
    pokelar_append_inventory($pdo,97004,['item_id'=>97017,'item_name'=>'Focalnastro'],1,'BORSA',null,'master');
    $sash=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,held_item_id=97017,held_item_name='Focalnastro',held_inventory_id=$sash WHERE id=97013");
    unset($heldState['heldOverrides']);
    $hit=pokelar_battle_apply_hp($pdo,97013,-100,$heldState,true,false,false,0,1,'master');
    loc_check($hit['after']===1&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$sash")->fetchColumn()===0,'direct KO held trigger consumed and survives');
    $hit=pokelar_battle_apply_hp($pdo,97013,-100,$heldState,true,false,false,0,1,'master');
    loc_check($hit['after']===0,'held KO prevention not replayed');
    // Condition application itself now drives the automatic berry.
    $pdo->exec("UPDATE trainer_inventory SET quantity=1 WHERE id=$statusStock");
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano',held_item_id=97015,held_item_name='Baccaliegia',held_inventory_id=$statusStock WHERE id=97013");
    unset($heldState['heldOverrides']);
    pokelar_battle_edit_condition($pdo,$heldState,$receiver,['condition'=>'paralysis'],'Master',null,false,'master');
    loc_check(pokelar_battle_card($pdo,$heldState,97013,'master')['statusCondition']==='Sano'&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$statusStock")->fetchColumn()===0,'status engine triggers berry automatically');
    echo "PASS R03 scoped held round counters, stack split, exhaustion, KO trigger and automatic berry\n";
    // Destiny Knot uses the reciprocal condition contract, not an
    // automatic consumption. Reject inactive origins before status writes.
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97019,'r03-destiny-knot','Destincomune','Held',1,'master','campaign','C:master')");
    $heldProfile(97019,['kind'=>'reflectCondition','condition'=>'attraction','event'=>'condition_applied','recipient'=>'origin']);
    pokelar_append_inventory($pdo,97004,['item_id'=>97019,'item_name'=>'Destincomune'],1,'BORSA',null,'master');
    $knot=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano',held_item_id=97019,held_item_name='Destincomune',held_inventory_id=$knot WHERE id=97013");
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano' WHERE id=97003");
    $giver['active']=false;$giver['team']='A';$giver['name']='Held origin';
    $reflection=['round'=>1,'participants'=>['giver'=>$giver,'receiver'=>$receiver]];
    try{pokelar_battle_edit_condition($pdo,$reflection,$receiver,['condition'=>'attraction','loved'=>'giver'],'Fixture',null,false,'master');throw new RuntimeException('Inactive reflected origin accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_BATTLE_STATE_NOT_READY','inactive reciprocal origin denied');}
    loc_check(pokelar_battle_card($pdo,$reflection,97013,'master')['statusCondition']==='Sano','invalid reflection leaves holder unchanged');
    $reflection['participants']['giver']['active']=true;
    pokelar_battle_edit_condition($pdo,$reflection,$receiver,['condition'=>'attraction','loved'=>'giver'],'Fixture',null,false,'master');
    loc_check(isset($reflection['conditions']['receiver']['attraction'],$reflection['conditions']['giver']['attraction'])&&
        $reflection['conditions']['giver']['attraction']['sourceKey']==='receiver'&&
        $reflection['conditions']['giver']['attraction']['heldReflection']===true&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$knot")->fetchColumn()===1,'reciprocal attraction once without consumption');
    echo "PASS R03 scoped Destiny Knot reciprocal condition and inactive origin rejection\n";
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97020,'r03-white-herb','Erbachiara','Held',1,'master','campaign','C:master')");
    $heldProfile(97020,['kind'=>'restoreLoweredTraits','consumeOnTrigger'=>true]);
    pokelar_append_inventory($pdo,97004,['item_id'=>97020,'item_name'=>'Erbachiara'],2,'BORSA',null,'master');
    $herb=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano',held_item_id=97020,held_item_name='Erbachiara',held_inventory_id=$herb WHERE id=97013");
    $herbState=['round'=>1,'participants'=>['receiver'=>$receiver]];
    loc_check(!pokelar_item_restore_lowered($pdo,$herbState,$receiver,'master')&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$herb")->fetchColumn()===2,'white herb not consumed without reductions');
    $herbState['statEffects']['receiver']=['str'=>['down'=>['amount'=>-2,'source'=>'Fixture'],'up'=>['amount'=>1,'source'=>'Fixture']],'vit'=>['down'=>['amount'=>-1,'source'=>'Fixture']]];
    $inactiveHerb=$herbState;$inactiveHerb['participants']['receiver']['active']=false;
    try{pokelar_item_restore_lowered($pdo,$inactiveHerb,$inactiveHerb['participants']['receiver'],'master');throw new RuntimeException('Inactive herb accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_BATTLE_STATE_NOT_READY','inactive herb denied');}
    loc_check(pokelar_item_restore_lowered($pdo,$herbState,$receiver,'master')&&
        !isset($herbState['statEffects']['receiver']['str']['down'],$herbState['statEffects']['receiver']['vit']['down'])&&
        $herbState['statEffects']['receiver']['str']['up']['amount']===1&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$herb")->fetchColumn()===1&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97013")->fetchColumn()===null,'white herb restores reductions and consumes one unit');
    loc_check(!pokelar_item_restore_lowered($pdo,$herbState,$receiver,'master')&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$herb")->fetchColumn()===1,'white herb no replay');
    echo "PASS R03 scoped White Herb restoration, stock conservation and no replay\n";
    // Test the sound completion hook independently of the still gated
    // scoped move resolver: pending, cancelled, stale and completed moves.
    $pdo->exec("INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace) VALUES (97021,'r03-throat-spray','Golaspray','Held',1,'master','campaign','C:master')");
    $heldProfile(97021,['kind'=>'afterSoundMoveStat','stat'=>'spe','amount'=>1,'consumeOnTrigger'=>true]);
    pokelar_append_inventory($pdo,97004,['item_id'=>97021,'item_name'=>'Golaspray'],2,'BORSA',null,'master');
    $spray=(int)$pdo->lastInsertId();
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,status_condition='Sano',held_item_id=97021,held_item_name='Golaspray',held_inventory_id=$spray WHERE id=97013");
    $soundState=['round'=>1,'participants'=>['receiver'=>$receiver]];
    $soundCard=pokelar_battle_card($pdo,$soundState,97013,'master');
    $soundCandidate=['key'=>'receiver','identity'=>pokelar_item_held_identity($soundCard)];
    $soundState['heldSoundMoves']['r03-sound']=$soundCandidate;
    $soundState['pending']['r03-sound']=['kind'=>'move'];
    $soundEntry=['decision'=>'confirm'];
    pokelar_item_finish_sound_move($pdo,$soundState,'r03-sound',$soundEntry,'master');
    loc_check(isset($soundState['heldSoundMoves']['r03-sound'])&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$spray")->fetchColumn()===2,'sound waits for entire move');
    unset($soundState['pending']['r03-sound']);
    $cancelled=['decision'=>'cancel'];
    pokelar_item_finish_sound_move($pdo,$soundState,'r03-sound',$cancelled,'master');
    loc_check(!isset($soundState['heldSoundMoves']['r03-sound'])&&(int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$spray")->fetchColumn()===2,'cancelled sound does not consume');
    $soundState['heldSoundMoves']['r03-stale']=['key'=>'receiver','identity'=>'stale'];
    pokelar_item_finish_sound_move($pdo,$soundState,'r03-stale',$soundEntry,'master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$spray")->fetchColumn()===2,'stale sound identity denied consumption');
    $soundState['heldSoundMoves']['r03-complete']=$soundCandidate;
    pokelar_item_finish_sound_move($pdo,$soundState,'r03-complete',$soundEntry,'master');
    loc_check(($soundState['statEffects']['receiver']['spe']['up']['amount']??null)===1&&
        (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$spray")->fetchColumn()===1&&
        count($soundEntry['details']['effectMessages']??[])===1&&
        $pdo->query("SELECT held_item_id FROM trainer_pokemon WHERE id=97013")->fetchColumn()===null,'sound completion increases Special and consumes one');
    pokelar_item_finish_sound_move($pdo,$soundState,'r03-complete',$soundEntry,'master');
    loc_check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$spray")->fetchColumn()===1&&count($soundEntry['details']['effectMessages'])===1,'sound completion cannot replay');
    echo "PASS R03 scoped Throat Spray completion, cancellation, stale identity and no replay\n";
    // Exercise the common entry hooks together instead of instrument-by-instrument.
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,will_current=4,status_condition='Sano',held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL WHERE id IN (97003,97013)");
    $entryState=['round'=>1,'participants'=>['giver'=>$reflection['participants']['giver'],'receiver'=>$receiver],
        'abilitySelections'=>[97003=>['ability'=>['nameEn'=>'Drizzle']],97013=>['ability'=>['nameEn'=>'Pressure']]]];
    $weatherMessages=pokelar_battle_ability_weather($pdo,$entryState,[],'master');
    loc_check(count($weatherMessages)===1&&pokelar_battle_weather($entryState)==='pioggia','weather on entry uses scoped roster');
    $entryMessages=pokelar_battle_entry_abilities($pdo,$entryState,[],'master');
    loc_check(count($entryMessages)===1&&
        (int)$pdo->query("SELECT will_current FROM trainer_pokemon WHERE id=97003")->fetchColumn()===2&&
        !empty($entryState['combatEffects']['giver']['hasEntered'])&&!empty($entryState['combatEffects']['receiver']['hasEntered']),
        'entry pressure and canonical entry records');
    pokelar_battle_entry_abilities($pdo,$entryState,$entryState['participants'],'master');
    loc_check((int)$pdo->query("SELECT will_current FROM trainer_pokemon WHERE id=97003")->fetchColumn()===2,'entry pressure does not replay');
    $entryState['abilitySelections'][97013]=['ability'=>['nameEn'=>'Electric Surge']];
    pokelar_battle_entry_abilities($pdo,$entryState,['giver'=>$entryState['participants']['giver']],'master');
    loc_check(pokelar_battle_terrain_type($entryState)==='electric','terrain entry uses scoped ability');
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=97003");
    pokelar_battle_apply_terrain_conditions($pdo,$entryState,'master');
    loc_check($pdo->query("SELECT status_condition FROM trainer_pokemon WHERE id=97003")->fetchColumn()==='Sano','electric terrain clears sleep');
    echo "PASS R03 integrated scoped entry weather, terrain, pressure and repeat protection\n";

    // Candidate CAM entry hooks: same shared implementation, no public unlock.
    $abilityState=$entryState;
    $abilityState['participants']['giver']['team']=$abilityState['participants']['receiver']['team']='A';
    $abilityState['combatEffects']=[];
    $abilityState['abilitySelections']=[97003=>['ability'=>['nameEn'=>'Pressure']],97013=>['ability'=>['nameEn'=>'Receiver']]];
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=0,battle_profile_json=NULL WHERE id=97003");
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,battle_profile_json=NULL WHERE id=97013");
    $profileBefore=$pdo->query("SELECT battle_profile_json FROM trainer_pokemon WHERE id=97013")->fetchColumn();
    $foreign=$abilityState;
    try{pokelar_battle_inheritance($pdo,$foreign,'r03-test-b');throw new RuntimeException('Foreign inheritance accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign inheritance rejected');}
    loc_check($foreign===$abilityState&&$pdo->query("SELECT battle_profile_json FROM trainer_pokemon WHERE id=97013")->fetchColumn()===$profileBefore,'Foreign inheritance leaves no effect');
    $stale=$abilityState;$stale['participants']['receiver']['trainerId']=97001;
    try{pokelar_battle_inheritance($pdo,$stale,'master');throw new RuntimeException('Stale inheritance owner accepted');}
    catch(DomainException $e){loc_check($e->getCode()===409,'Stale inheritance owner rejected');}
    loc_check(count(pokelar_battle_inheritance($pdo,$abilityState,'master'))===1,'Scoped Receiver copies fainted ally ability');
    $profile=pokelar_json_decode_array($pdo->query("SELECT battle_profile_json FROM trainer_pokemon WHERE id=97013")->fetchColumn());
    loc_check(($profile['battleInheritedActive']??null)==='pressure'&&isset($profile['battleInheritedAbilities']['pressure']),'Scoped inheritance persists canonical ability');
    loc_check(pokelar_battle_inheritance($pdo,$abilityState,'master')===[],'Scoped inheritance not repeated');
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=4,battle_profile_json=NULL WHERE id IN (97003,97013)");
    $pdo->exec("UPDATE trainer_pokemon SET dex_number='#977' WHERE id=97013");
    $commander=$abilityState;$commander['combatEffects']=[];$commander['sceneBattleId']=$bid;
    $commander['abilitySelections']=[97003=>['ability'=>['nameEn'=>'Commander']],97013=>['ability'=>['nameEn'=>'Pressure']]];
    $foreign=$commander;
    try{pokelar_battle_commander($pdo,$foreign,'r03-test-b');throw new RuntimeException('Foreign Commander accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign Commander rejected');}
    loc_check($foreign===$commander,'Foreign Commander leaves state intact');
    loc_check(count(pokelar_battle_commander($pdo,$commander,'master'))===1&&($commander['combatEffects']['giver']['commanderTarget']??null)==='receiver','Scoped Commander pairs ally');
    $profile=pokelar_json_decode_array($pdo->query("SELECT battle_profile_json FROM trainer_pokemon WHERE id=97013")->fetchColumn());
    loc_check(($profile['commanderScene']??null)===$bid,'Commander marker scoped persistence');
    loc_check(pokelar_battle_commander($pdo,$commander,'master')===[],'Scoped Commander not repeated');
    pokelar_battle_release_commander($pdo,$commander,$bid,'master');
    loc_check(!isset(pokelar_json_decode_array($pdo->query("SELECT battle_profile_json FROM trainer_pokemon WHERE id=97013")->fetchColumn())['commanderScene']),'Commander marker scoped cleanup');
    $noTransfer=$commander;$noTransfer['combatEffects']=[];$noTransfer['abilitySelections']=[];
    try{pokelar_battle_symbiosis($pdo,$noTransfer,'r03-test-b');throw new RuntimeException('Foreign Symbiosis accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign Symbiosis rejected');}
    loc_check(pokelar_battle_symbiosis($pdo,$noTransfer,'master')===[],'No Symbiosis without selected ability');
    echo "PASS CAM scoped ability entry helpers, ownership, replay and Commander cleanup\n";

    // Synthetic wild replacement tests: no new global species or live data.
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base) VALUES (97031,'master',NULL,'Escape test',1,6),(97032,'master',NULL,'Replacement test',4,6),(97033,'r03-test-b',NULL,'Foreign replacement',4,6)");
    $wild1=['key'=>'escape','kind'=>'pokemon','sourceId'=>97031,'pokemonId'=>97031,'trainerId'=>null,'active'=>true,'team'=>'A','name'=>'Escape test','isPlayer'=>false];
    $wild2=['key'=>'next','kind'=>'pokemon','sourceId'=>97032,'pokemonId'=>97032,'trainerId'=>null,'active'=>false,'team'=>'A','name'=>'Replacement test','isPlayer'=>false];
    $escape=['round'=>1,'participants'=>['escape'=>$wild1,'next'=>$wild2],'abilitySelections'=>[97031=>['ability'=>['nameEn'=>'Wimp Out']],97032=>['ability'=>['nameEn'=>'Pressure']]]];
    $old=$escape;
    $foreign=$escape;
    $foreign['participants']['next']['sourceId']=$foreign['participants']['next']['pokemonId']=97033;
    $unchanged=$foreign;
    try{pokelar_battle_escape_abilities($pdo,$foreign,$foreign['participants'],'master');throw new RuntimeException('Foreign escape replacement accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign escape replacement rejected');}
    loc_check($foreign===$unchanged,'Foreign escape cannot mutate roster');
    try{pokelar_battle_escape_replacement($pdo,$escape,$wild1,'not-a-key','master');throw new RuntimeException('Invalid escape replacement accepted');}
    catch(DomainException $e){loc_check($e->getCode()===409,'Invalid escape replacement rejected');}
    loc_check($escape===$old,'Invalid escape leaves state intact');
    loc_check(count(pokelar_battle_escape_abilities($pdo,$escape,$old['participants'],'master'))===1&&
        !$escape['participants']['escape']['active']&&$escape['participants']['next']['active'],'Scoped Wimp Out replacement');
    loc_check(pokelar_battle_escape_abilities($pdo,$escape,$escape['participants'],'master')===[],'Scoped escape not repeated');
    // Same case for the second ability, using the existing canonical rule.
    $escape=$old;$escape['abilitySelections'][97031]=['ability'=>['nameEn'=>'Emergency Exit']];
    loc_check(count(pokelar_battle_escape_abilities($pdo,$escape,$old['participants'],'master'))===1&&$escape['participants']['next']['active'],'Scoped Emergency Exit replacement');
    // Scoped form read/write isolation: forms without complete restoration
    // use existing global species catalogue and do not alter the other root.
    $pdo->exec("INSERT INTO pokemon_species(id,dex_number,catalog_form_key,name,base_hp) VALUES (97031,'#877','','Fixture Morpeko',4),(97032,'#877','morpeko-hangry','Fixture Hangry',4)");
    $pdo->exec("UPDATE trainer_pokemon SET species_id=97031,dex_number='#877',species_name='Fixture Morpeko' WHERE id=97031");
    $formState=$old;$formState['abilitySelections'][97031]=['ability'=>['nameEn'=>'Hunger Switch']];
    $card=pokelar_battle_card($pdo,$formState,97031,'master');
    $bad=$formState;
    try{pokelar_battle_set_form($pdo,$bad,$wild1,$card,'morpeko-hangry',false,null,'r03-test-b');throw new RuntimeException('Foreign form accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign form rejected');}
    loc_check($bad===$formState,'Foreign form leaves state intact');
    $bad=$formState;
    try{pokelar_battle_set_form($pdo,$bad,$wild1,$card,'morpeko-hangry',true,null,'master');throw new RuntimeException('Unconverted restoration accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','Unconverted restoration fails closed');}
    loc_check($bad===$formState,'Unconverted restoration leaves state intact');
    loc_check(count(pokelar_battle_form_round($pdo,$formState,'master'))===1&&
        ($formState['battleForms'][97031]['slug']??null)==='morpeko-hangry','Scoped Hunger Switch changes form');
    $formState['round']++;
    loc_check(count(pokelar_battle_form_round($pdo,$formState,'master'))===1&&
        ($formState['battleForms'][97031]['slug']??null)==='','Scoped Hunger Switch restores base form on next round');
    loc_check((int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97033")->fetchColumn()===4,'Other campaign HP unchanged');
    echo "PASS CAM scoped automatic replacement and non-restorative form hooks\n";

    // Deferred status hook uses canonical Yawn catalog, not a second status engine.
    $moveId=$pdo->query("SELECT id FROM moves WHERE slug='yawn'")->fetchColumn();
    if(!$moveId){
        $pdo->exec("INSERT INTO moves(slug,name_it,name_en,category) VALUES('yawn','Sbadiglio','Yawn','Supporto')");
        $moveId=(int)$pdo->lastInsertId();
    }
    $delayedState=$old;$delayedState['participants']['next']['active']=true;
    $delayedState['participants']['next']['team']='B';
    $delayedState['abilitySelections'][97031]=['ability'=>['nameEn'=>'Pressure']];
    $delayedState['catalogDelayedConditions']['escape']=['due'=>2,'source'=>'next','pokemonId'=>97031,'move'=>['moveId'=>(int)$moveId],'name'=>'Sbadiglio'];
    $pdo->exec("UPDATE trainer_pokemon SET status_condition='Sano' WHERE id IN (97031,97032,97033)");
    loc_check(pokelar_battle_catalog_start_round($pdo,$delayedState,'master')===[]&&isset($delayedState['catalogDelayedConditions']['escape']),'Yawn waits for next round');
    $delayedState['round']=2;
    $bad=$delayedState;
    try{pokelar_battle_catalog_start_round($pdo,$bad,'r03-test-b');throw new RuntimeException('Foreign Yawn accepted');}
    catch(DomainException $e){loc_check($e->getCode()===404,'Foreign delayed condition rejected');}
    loc_check($bad===$delayedState,'Foreign delayed condition leaves state unchanged');
    $effects=pokelar_battle_catalog_start_round($pdo,$delayedState,'master');
    loc_check(count($effects)===1&&($effects[0]['condition']['applied']??false)&&
        $pdo->query("SELECT status_condition FROM trainer_pokemon WHERE id=97031")->fetchColumn()==='Sonno'&&
        !isset($delayedState['catalogDelayedConditions']['escape']),'Scoped delayed sleep applied once');
    loc_check(pokelar_battle_catalog_start_round($pdo,$delayedState,'master')===[]&&
        $pdo->query("SELECT status_condition FROM trainer_pokemon WHERE id=97033")->fetchColumn()==='Sano','Yawn cannot replay or affect other root');
    // Multiple replacements use the existing Master ability choice, never arbitrary IDs.
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base) VALUES(97034,'master',NULL,'Third wild',4,6)");
    $choiceState=$old;$third=$wild2;$third['key']='third';$third['sourceId']=$third['pokemonId']=97034;$third['name']='Third wild';
    $choiceState['participants']['third']=$third;
    $choiceState['abilitySelections'][97034]=['ability'=>['nameEn'=>'Pressure']];
    pokelar_battle_escape_abilities($pdo,$choiceState,$old['participants'],'master');
    loc_check(count($choiceState['combatEffects']['escape']['escapeOptions']??[])===2,'Two valid replacements offered');
    $beforeChoice=$choiceState;
    try{pokelar_battle_choose_ability($pdo,$choiceState,$wild1,['ability'=>'escape-replacement','choice'=>'foreign'],'master');throw new RuntimeException('Forged replacement choice accepted');}
    catch(DomainException $e){}
    loc_check($choiceState===$beforeChoice,'Rejected replacement choice does not modify state');
    pokelar_battle_choose_ability($pdo,$choiceState,$wild1,['ability'=>'escape-replacement','choice'=>'third'],'master');
    loc_check(!$choiceState['participants']['escape']['active']&&$choiceState['participants']['third']['active'],'Scoped Master replacement choice');
    echo "PASS CAM scoped lineup submission, redacted pending view, delayed sleep and explicit replacement choice\n";

    // Canonical move submission and roll stages share the normal combat
    // formula and damage engine. Public activation stays gated.
    $pdo->exec("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty,types) VALUES
        (97035,'master',97001,'Scoped attacker',10,10,5,'Standard','{\"str\":4,\"dex\":4,\"vit\":4,\"spe\":4,\"ins\":4}',4,'Normale'),
        (97036,'master',NULL,'Scoped target',10,10,5,'Standard','{\"str\":4,\"dex\":4,\"vit\":4,\"spe\":4,\"ins\":4}',4,'Normale')");
    $mid=$pdo->query("SELECT id FROM moves WHERE slug='tackle'")->fetchColumn();
    if(!$mid){
        $pdo->exec("INSERT INTO moves(slug,name_it,name_en,category,move_type,power,target,accuracy_formula,damage_formula) VALUES('tackle','Azione','Tackle','Fisico','Normale','2','Un avversario','Destrezza + Lotta','Forza + 2')");
        $mid=(int)$pdo->lastInsertId();
    }
    $pdo->exec("INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
        SELECT 97035,97035,id,1,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=".(int)$mid);
    $pdo->exec("INSERT INTO battle_encounters(campaign_id,name,status,state_json) VALUES('master','Scoped move fixture','active','{}')");
    $moveBid=(int)$pdo->lastInsertId();
    $pdo->exec("INSERT INTO battle_memberships(battle_id,trainer_id) VALUES($moveBid,97001)");
    $att=['key'=>'u','kind'=>'pokemon','sourceId'=>97035,'pokemonId'=>97035,'trainerId'=>97001,'isPlayer'=>true,'active'=>true,'team'=>'A','name'=>'Attacker','modifiers'=>[]];
    $tar=['key'=>'v','kind'=>'pokemon','sourceId'=>97036,'pokemonId'=>97036,'trainerId'=>null,'isPlayer'=>false,'active'=>true,'team'=>'B','name'=>'Target','modifiers'=>[]];
    $combat=['round'=>1,'turnSequence'=>0,'activeKey'=>'u','participants'=>['u'=>$att,'v'=>$tar],'pending'=>[],'effects'=>[],'healing'=>[],
        'abilitySelections'=>[97035=>['ability'=>['nameEn'=>'Pressure']],97036=>['ability'=>['nameEn'=>'Pressure']]]];
    $request='cam-move-test-001';
    $body=['kind'=>'move','targets'=>['v'],'moveId'=>97035,'deferAccuracy'=>true];
    $masterActor=['id'=>1,'role'=>'master','trainer_id'=>97001];
    $bad=$combat;
    try{pokelar_battle_submit($pdo,$moveBid,$bad,$att,['id'=>97002,'role'=>'trainer','trainer_id'=>97002],false,$body,$request,'master');throw new RuntimeException('Foreign actor accepted');}
    catch(DomainException $e){loc_check($e->getCode()===403,'Other owner cannot submit move');}
    loc_check($bad===$combat,'Foreign move leaves state unchanged');
    pokelar_battle_submit($pdo,$moveBid,$combat,$att,$masterActor,true,$body,$request,'master');
    loc_check(isset($combat['pending'][$request])&&empty($combat['pending'][$request]['roll']),'Canonical deferred accuracy');
    $bad=$combat;
    try{pokelar_battle_stage_move_roll($pdo,$moveBid,$bad,['pendingId'=>$request,'targetKey'=>'v','roll'=>['mode'=>'successes','successes'=>1]],'roll_damage','master');throw new RuntimeException('Damage before accuracy accepted');}
    catch(DomainException $e){}
    loc_check($bad===$combat,'Early damage leaves state unchanged');
    $accuracy=['pendingId'=>$request,'targetKey'=>'v','roll'=>['mode'=>'successes','successes'=>10]];
    pokelar_battle_stage_move_roll($pdo,$moveBid,$combat,$accuracy,'roll_accuracy','master');
    loc_check(!empty($combat['pending'][$request]['roll']['passed']),'Scoped accuracy recorded');
    $bad=$combat;
    try{pokelar_battle_stage_move_roll($pdo,$moveBid,$bad,$accuracy,'roll_accuracy','master');throw new RuntimeException('Accuracy replay accepted');}
    catch(DomainException $e){}
    loc_check($bad===$combat,'Accuracy replay leaves state unchanged');
    pokelar_battle_submit($pdo,$moveBid,$combat,$tar,$masterActor,true,['kind'=>'noDefense','reactionTo'=>$request], 'cam-move-no-defense','master');
    loc_check(($combat['pending'][$request]['responsesByTarget']['v']['kind']??null)==='noDefense','Scoped no-defense response');
    $damage=['pendingId'=>$request,'targetKey'=>'v','roll'=>['mode'=>'successes','successes'=>1]];
    pokelar_battle_stage_move_roll($pdo,$moveBid,$combat,$damage,'roll_damage','master');
    loc_check(isset($combat['pending'][$request]['damageByTarget']['v']['damage']),'Canonical staged damage');
    $bad=$combat;
    try{pokelar_battle_stage_move_roll($pdo,$moveBid,$bad,$damage,'roll_damage','master');throw new RuntimeException('Damage replay accepted');}
    catch(DomainException $e){}
    loc_check($bad===$combat&&(int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97036")->fetchColumn()===10,'Staging never applies HP or replays');
    echo "PASS CAM canonical move selection, deferred accuracy, no-defense and staged damage isolation\n";

    // Actual resolution uses the legacy shared executor, not a fixture
    // implementation of damage. No external HP override is permitted.
    $staged=$combat['pending'][$request]['damageByTarget']['v'];
    $expected=pokelar_battle_normalize_staged_damage($staged)['damage'];
    loc_check($expected>0,'Ordinary hit fixture produces damage');
    $bad=$combat;
    try{pokelar_battle_resolve($pdo,$bad,['pendingId'=>$request,'decision'=>'confirm','damage'=>999],'active',$moveBid,null,'master');throw new RuntimeException('Forged damage accepted');}
    catch(PokelarCamDenied $e){loc_check($e->reason==='CAM_ROUTE_NOT_READY','Forged damage denied');}
    loc_check($bad===$combat&&(int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97036")->fetchColumn()===10,'Forged damage leaves HP and state unchanged');
    $event=pokelar_battle_resolve($pdo,$combat,['pendingId'=>$request,'decision'=>'confirm','targetKey'=>'v'],'active',$moveBid,null,'master');
    loc_check(($event['applied']['before']??null)===10&&($event['applied']['after']??null)===max(0,10-$expected)&&
        (int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97036")->fetchColumn()===max(0,10-$expected)&&
        !isset($combat['pending'][$request]),'Canonical resolution applies staged damage once');
    $bad=$combat;
    try{pokelar_battle_resolve($pdo,$bad,['pendingId'=>$request,'decision'=>'confirm','targetKey'=>'v'],'active',$moveBid,null,'master');throw new RuntimeException('Resolved move replay accepted');}
    catch(DomainException $e){}
    loc_check($bad===$combat&&(int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97036")->fetchColumn()===max(0,10-$expected),'Resolved move cannot replay');
    echo "PASS CAM shared ordinary hit resolution applies staged damage exactly once\n";

    // Real catalog definitions for the new regression cases; the fixture
    // uses rollback-only rows if the backup does not include that catalogue.
    $moveFixture=function(string $slug,string $name,string $type,string $category,?array $profile,int $sheet,int $pokemon)use($pdo):void{
        $q=$pdo->prepare("SELECT id FROM moves WHERE slug=?");$q->execute([$slug]);$id=$q->fetchColumn();
        if(!$id){
            $q=$pdo->prepare("INSERT INTO moves(slug,name_it,name_en,category,move_type,power,target,accuracy_formula,damage_formula,effects_json) VALUES(?,?,?,?,?,'2','Un bersaglio','Destrezza + Lotta',?,?)");
            $q->execute([$slug,$name,$slug,$category,$type,$category==='Fisico'?'Forza + 2':'Speciale + 2',$profile?json_encode($profile):null]);$id=(int)$pdo->lastInsertId();
        }elseif($profile){
            // Exact approved fixture profile, independently of migration order.
            $pdo->prepare("UPDATE moves SET effects_json=? WHERE id=?")->execute([json_encode($profile),$id]);
        }
        $q=$pdo->prepare("INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
            SELECT ?,?,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?");
        $q->execute([$sheet,$pokemon,$sheet-97034,$id]);
    };
    $profileFixture=static fn(array $effect,int $dice):array=>['version'=>1,'groups'=>[['id'=>'g1','recipient'=>'resolved_target','chanceDice'=>$dice,'rollScope'=>'per_recipient','effects'=>[$effect]]]];
    $moveFixture('tackle','Azione','Normale','Fisico',null,97037,97036);
    $moveFixture('water-gun','Pistolacqua','Acqua','Speciale',null,97038,97036);
    $moveFixture('ember','Braciere','Fuoco','Speciale',$profileFixture(['kind'=>'condition','condition'=>'burn'],1),97039,97035);
    $moveFixture('crunch','Sgranocchio','Buio','Fisico',$profileFixture(['kind'=>'stat','stat'=>'defense','amount'=>-1],1),97040,97035);
    $freshCombat=function()use($pdo,$att,$tar):array{
        $pdo->exec("UPDATE trainer_pokemon SET hp_current=10,status_condition='Sano',battle_conditions_json=NULL WHERE id IN (97035,97036)");
        return ['round'=>1,'turnSequence'=>0,'activeKey'=>'u','participants'=>['u'=>$att,'v'=>$tar],'pending'=>[],'effects'=>[],'healing'=>[],
            'abilitySelections'=>[97035=>['ability'=>['nameEn'=>'Pressure']],97036=>['ability'=>['nameEn'=>'Pressure']]]];
    };
    $submitAttack=function(array &$s,int $move,string $id)use($pdo,$moveBid,$att,$masterActor):void{
        pokelar_battle_submit($pdo,$moveBid,$s,$att,$masterActor,true,['kind'=>'move','targets'=>['v'],'moveId'=>$move,'roll'=>['mode'=>'successes','successes'=>2]],$id,'master');
        loc_check(!empty($s['pending'][$id]['roll']['passed']),'Fixture attack succeeds');
    };
    foreach(['evade'=>null,'clash'=>97037,'specialClash'=>97038] as $defenseKind=>$counter){
        $case=$freshCombat();$attackId='cam-defense-'.$defenseKind;$responseId=$attackId.'-response';
        $submitAttack($case,97035,$attackId);
        $response=['kind'=>$defenseKind,'reactionTo'=>$attackId,'roll'=>['mode'=>'successes','successes'=>10]];
        if($counter!==null)$response['moveId']=$counter;
        pokelar_battle_submit($pdo,$moveBid,$case,$tar,$masterActor,true,$response,$responseId,'master');
        $event=pokelar_battle_resolve($pdo,$case,['pendingId'=>$responseId,'decision'=>'confirm'],'active',$moveBid,null,'master');
        loc_check(!empty($event['details']['defensePassed'])&&!isset($case['pending'][$responseId]),'Scoped '.$defenseKind.' succeeds');
        $hit=pokelar_battle_resolve($pdo,$case,['pendingId'=>$attackId,'decision'=>'confirm','targetKey'=>'v'],'active',$moveBid,null,'master');
        loc_check(($hit['details']['defense']??null)===$defenseKind&&!isset($case['pending'][$attackId]),'Scoped '.$defenseKind.' finishes attack');
        $hp=$pdo->query("SELECT id,hp_current FROM trainer_pokemon WHERE id IN (97035,97036) ORDER BY id")->fetchAll(PDO::FETCH_KEY_PAIR);
        loc_check($defenseKind==='evade'?((int)$hp[97035]===10&&(int)$hp[97036]===10):((int)$hp[97035]<10&&(int)$hp[97036]<10),'Defense preserves or applies canonical clash damage');
    }
    echo "PASS CAM successful evade, physical and special clash through shared resolver\n";
    // Added effects follow the existing profile and its shared opportunity
    // roll. A deterministic test roller is not part of the HTTP request.
    foreach([97039=>'burn',97040=>'stat'] as $sheet=>$effect){
        $case=$freshCombat();$id='cam-profile-'.$effect;
        $submitAttack($case,$sheet,$id);
        pokelar_battle_submit($pdo,$moveBid,$case,$tar,$masterActor,true,['kind'=>'noDefense','reactionTo'=>$id],$id.'-defense','master');
        pokelar_battle_stage_move_roll($pdo,$moveBid,$case,['pendingId'=>$id,'targetKey'=>'v','roll'=>['mode'=>'successes','successes'=>1]],'roll_damage','master');
        $roller=static fn(int $dice):array=>array_fill(0,$dice,6);
        $hit=pokelar_battle_resolve($pdo,$case,['pendingId'=>$id,'decision'=>'confirm','targetKey'=>'v'],'active',$moveBid,$roller,'master');
        loc_check(!empty($hit['details']['addedEffects'])&&!isset($case['pending'][$id]),'Scoped canonical added profile resolved');
        if($effect==='burn'){
            loc_check(in_array('burn',array_map('pokelar_battle_status_key',pokelar_battle_statuses($pdo->query("SELECT status_condition FROM trainer_pokemon WHERE id=97036")->fetchColumn())),true),'Burn persisted on scoped target');
        }else{
            loc_check(($hit['details']['addedEffects'][0]['effects'][0]['amount']??null)===-1,'Canonical defense decrease');
        }
        loc_check((int)$pdo->query("SELECT hp_current FROM trainer_pokemon WHERE id=97033")->fetchColumn()===4,'Foreign root unchanged');
    }
    echo "PASS CAM scoped added status and stat profiles through canonical resolution\n";
















    $pdo->rollBack();
}catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
loc_check(loc_legacy($pdo)===$before,'Constraint tests rolled back all fixture writes');
echo "PASS R03 L1 ".$db." scoped FK, hidden map backfill, no invented positions, exact legacy preservation and repeat migration\n";
