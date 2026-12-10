<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-r00-backup-[\w-]+/maria\.sock$~D',$argv[1]??''))exit(2);
$db=$argv[2]??'';
if(!in_array($db,['pokelar_cam_fresh','pokelar_cam_restore'],true))exit(2);
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname='.$db.';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','campaign_device','entity_operations','locations/Runtime','campaign_cf_config','campaign_cf_api'] as $m)require_once __DIR__.'/../public/api/'.$m.'.php';
function cfi(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
function cfi_denied(callable $fn,int $code):void{try{$fn();}catch(DomainException $e){cfi($e->getCode()===$code,'wrong error '.$e->getCode().' '.$e->getMessage());return;}throw new RuntimeException('Expected denial '.$code);}
if(!pokelar_entity_operations_ready($pdo))pokelar_entity_operations_install($pdo,true);
pokelar_cf_config_install($pdo,true);
cfi(pokelar_cf_config_install($pdo,true)===[],'repeat installation');
$pdo->beginTransaction();
try{
    $scope=str_repeat('e',32);$other=str_repeat('f',32);
    $pdo->prepare("INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES (?,'CF integration','db_only',0),(?,'CF foreign','db_only',0)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO location_runtime(campaign_id) VALUES (?),(?)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (98501,?,'CF-I-A','A','PG'),(98502,?,'CF-I-B','B','PG')")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO locations(id,campaign_id,slug,name,is_published,is_secret) VALUES(98501,?,'cf-room','Room',1,0),(98502,?,'cf-away','Away',1,0),(98503,?,'cf-foreign','Foreign',1,0)")->execute([$scope,$scope,$other]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098501',98501,98501),(?,'00000000-0000-4000-8000-000000098502',98502,98503)")->execute([$scope,$other]);
    $pdo->prepare("INSERT INTO location_pois(id,campaign_id,location_id,name,default_visible) VALUES(98501,?,98501,'Bench',1)")->execute([$scope]);
    $actor=(string)$pdo->query('SELECT id FROM app_users ORDER BY id LIMIT 1')->fetchColumn();
    $m=['role'=>'master','write'=>true,'campaignId'=>$scope,'userId'=>$actor];
    $p=['role'=>'trainer','write'=>true,'campaignId'=>$scope,'trainerId'=>'98501','userId'=>$actor];
    $foreign=$m;$foreign['campaignId']=$other;
    pokelar_as_set_window($pdo,$m,0,true,'0');pokelar_as_set_budget($pdo,$m,98501,0,8,true,'0');
    // Actual scoped model creation and binding, using canonical item writer.
    $bindings=pokelar_cf_prepare_materials($pdo,$m,['fibre-vegetali','metallo','legno'],true);
    cfi(pokelar_cf_prepare_materials($pdo,$m,['legno','metallo','fibre-vegetali'],false)===$bindings,'idempotent binding');
    cfi_denied(fn()=>pokelar_cf_prepare_materials($pdo,$p,['legno'],true),403);
    cfi(pokelar_cf_bindings($pdo,$other)===[],'bindings scoped');
    $refs=array_column(pokelar_cf_seed_catalog()['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    // Synthetic official model in disposable DB only, pinned diagnostic ID.
    $ref=$refs['corda-di-fuga'];
    $q=$pdo->prepare('SELECT id FROM items WHERE id=?');$q->execute([$ref['item_id']]);
    if(!$q->fetchColumn())$pdo->prepare("INSERT INTO items(id,slug,name,category,is_custom) VALUES(?,?,?,?,0)")->execute([$ref['item_id'],$ref['slug'],$ref['name'],$ref['category']]);
    $give=function(string $slug,int $qty)use($pdo,$scope,$refs,$bindings):void{
        $model=pokelar_cf_model($pdo,$scope,$slug,$refs,$bindings);
        pokelar_append_inventory($pdo,98501,['item_id'=>$model['id'],'item_name'=>$model['name'],'category'=>$model['category'],'max_uses'=>$model['default_max_uses']??$model['healing_units']??null],$qty,'BORSA',null,$scope);
    };
    $give('fibre-vegetali',8);$give('metallo',2);
    $bag=function(string $slug)use($pdo,$scope):int{
        $q=$pdo->prepare('SELECT COALESCE(SUM(i.quantity),0) FROM trainer_inventory i JOIN items m ON m.id=i.item_id JOIN trainers t ON t.id=i.trainer_id WHERE t.campaign_id=? AND t.id=98501 AND m.slug=?');$q->execute([$scope,$slug]);return (int)$q->fetchColumn();
    };
    $e=pokelar_entity_master($pdo,$m,['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Bench'],'initialState'=>['power'=>'on','integrity'=>'intact']],'poiId'=>98501],true)['id'];
    $st=pokelar_cf_station_configure($pdo,$m,$e,'crafts',1,[],true,null);
    cfi($st['revision']==='1','station configured');
    cfi_denied(fn()=>pokelar_cf_station_configure($pdo,$foreign,$e,'crafts',1,[],true,null),404);
    $q=$pdo->prepare('SELECT revision FROM location_positions WHERE campaign_id=? AND trainer_id=98501');$q->execute([$scope]);$posRev=(int)$q->fetchColumn();
    $q=$pdo->prepare('SELECT revision FROM entity_instances WHERE campaign_id=? AND id=?');$q->execute([$scope,$e]);$entRev=(string)$q->fetchColumn();
    // Real location/entity/material checks; fixture supplies pool and
    // digital mode only, not a production Master approval or skill adapter.
    $auth=function(PDO $db,array $ctx,array $cmd,array $recipe)use($e,$entRev,$posRev,$bindings):array{
        return ['approved'=>true,'pool'=>2,'skill'=>1,'bindings'=>$bindings,'station'=>pokelar_cf_station_context($db,$ctx,$e,'1',$entRev,$posRev)];
    };
    $cmd=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'1','recipeId'=>'ART-001','mode'=>'digital'];
    $good=static fn($min,$max)=>$max;$bad=static fn($min,$max)=>$min;
    $receipt=pokelar_cf_craft($pdo,$p,'cf-real-craft-0001',$cmd,$auth,$good);
    cfi($receipt['status']==='succeeded'&&$bag('fibre-vegetali')===4&&$bag('metallo')===1&&$bag('corda-di-fuga')===1,'real ingredients and output');
    cfi(pokelar_cf_craft($pdo,$p,'cf-real-craft-0001',$cmd,$auth,$bad)===$receipt&&$bag('corda-di-fuga')===1,'replay no reroll or output');
    $cmd['budgetRevision']='2';
    $receipt=pokelar_cf_craft($pdo,$p,'cf-real-craft-0002',$cmd,$auth,$bad);
    cfi($receipt['status']==='failed'&&$bag('fibre-vegetali')===3&&$bag('metallo')===1,'normal failure loss');
    $cmd['budgetRevision']='3';
    cfi_denied(fn()=>pokelar_cf_craft($pdo,$p,'cf-real-craft-0003',$cmd,$auth,$good),409);
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===2,'missing ingredients no debit');
    $policy=['collection'=>['profile'=>'forest_collect','enabledRare'=>[],'excluded'=>[]]];
    $rc=pokelar_cf_resource_configure($pdo,$m,98501,'forest',8,$policy,true,false,null);
    cfi($rc['revision']==='1'&&$rc['remaining']===8,'local capacity');
    cfi_denied(fn()=>pokelar_cf_resource_context($pdo,$p,98502,'collection','1',$posRev),403);
    $remote=pokelar_cf_resource_configure($pdo,$m,98502,'forest',8,$policy,true,false,null);
    $remoteAuth=pokelar_cf_resource_context($pdo,$p,98502,'collection',$remote['revision'],$posRev);
    cfi($remoteAuth['locationId']===98502&&$remoteAuth['remaining']===8,'Master-selected remote foraging destination');
    $catalog=pokelar_cf_player_catalog($pdo,$p);
    cfi(in_array(98502,array_column($catalog['foragingLocations'],'locationId'),true),'remote destination listed');
    cfi_denied(fn()=>pokelar_cf_resource_context($pdo,$p,98503,'collection','1',$posRev),403);
    $remote=pokelar_cf_resource_configure($pdo,$m,98502,'forest',8,$policy,false,false,$remote['revision']);
    cfi_denied(fn()=>pokelar_cf_resource_context($pdo,$p,98502,'collection',$remote['revision'],$posRev),403);
    // Resolve the remote excursion with the same canonical material and
    // UT engine. The live token stays at Room throughout.
    $remote=pokelar_cf_resource_configure($pdo,$m,98502,'forest',8,$policy,true,false,$remote['revision']);
    $fa=function(PDO $db,array $ctx,array $cmd)use($posRev):array{
        return ['approved'=>true,'basePool'=>2]+pokelar_cf_resource_context($db,$ctx,98502,'collection',$cmd['resourceRevision'],$posRev);
    };
    $fc=['day'=>0,'windowRevision'=>'1','budgetRevision'=>'3','ut'=>2,'target'=>'legno','mode'=>'digital','resourceRevision'=>$remote['revision']];
    $fr=pokelar_cf_forage($pdo,$p,'cf-real-forage-001',$fc,$fa,'pokelar_cf_resource_spend',$good);
    cfi($fr['status']==='succeeded'&&$bag('legno')>0&&$fr['result']['remainingAfter']===6,'real forage capacity and loot');
    $wood=$bag('legno');
    cfi(pokelar_cf_forage($pdo,$p,'cf-real-forage-001',$fc,$fa,'pokelar_cf_resource_spend',$bad)===$fr&&$bag('legno')===$wood,'forage replay');
    $fc['budgetRevision']='4';$fc['resourceRevision']=(string)((int)$remote['revision']+1);
    $fr=pokelar_cf_forage($pdo,$p,'cf-real-forage-002',$fc,$fa,'pokelar_cf_resource_spend',$bad);
    cfi($fr['status']==='failed'&&$bag('legno')===$wood&&$fr['result']['remainingAfter']===4,'zero successes spend capacity and UT');
    cfi((int)$pdo->query("SELECT location_id FROM location_positions WHERE campaign_id='".$scope."' AND trainer_id=98501")->fetchColumn()===98501,'remote foraging does not move live token');
    $rc=pokelar_cf_resource_configure($pdo,$m,98502,'forest',8,$policy,false,false,(string)((int)$remote['revision']+2));
    cfi($rc['remaining']===4,'disable preserves depletion');
    $rc=pokelar_cf_resource_configure($pdo,$m,98502,'forest',8,$policy,true,true,$rc['revision']);
    cfi($rc['remaining']===8,'explicit manual restock');
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===6,'shared UT ledger actual operations');
    cfi((int)$pdo->query("SELECT campaign_hour FROM campaign_config WHERE id='".$scope."'")->fetchColumn()===0,'clock unchanged');
    // Real trainer values, server derived mode and preview/replay; use
    // deterministic RNG only at the internal fixture boundary.
    $pdo->prepare('UPDATE trainers SET dexterity=3,insight=2 WHERE id=98501 AND campaign_id=?')->execute([$scope]);
    $pdo->exec("INSERT INTO trainer_skills(trainer_id,skill_key,skill_name,value) VALUES(98501,'crafts','Artigianato',2),(98501,'nature','Natura',1)");
    $give('fibre-vegetali',5);$give('metallo',1);
    $catalog=pokelar_cf_api($pdo,$p,'GET','/activities/cf');
    cfi(count($catalog['recipes'])===126&&count($catalog['stations'])===1&&$catalog['resources']['remaining']===8,'player actual scoped catalogue');
    $presentation=$catalog['craftingPresentation'];
    $available=(array)$presentation['availableByStation']->{'entity:'.$e};
    cfi($available['fibre-vegetali']===$bag('fibre-vegetali')&&$available['metallo']===$bag('metallo'),'advisory quantities match intact own stock');
    cfi($presentation['recipes']->{'ART-001'}['mainSlug']==='corda-di-fuga','canonical recipe output');
    cfi($presentation['recipes']->{'ART-001'}['outputs'][0][0]['quantity']===1,'public output quantity');
    cfi(count((array)$presentation['recipes'])===count($catalog['recipes']),'presentation excludes hidden recipes');
    cfi($presentation['items']->{'corda-di-fuga'}['name']==='Corda di Fuga','canonical display metadata');
    cfi_denied(fn()=>pokelar_cf_api($pdo,$p,'GET','/admin/activities/cf'),403);
    $b=pokelar_as_budget($pdo,$scope,98501,0);
    $real=['day'=>0,'windowRevision'=>'1','budgetRevision'=>$b['revision'],'positionRevision'=>$posRev,'recipeId'=>'ART-001','groups'=>[],
        'mode'=>'digital','module'=>null,'station'=>['kind'=>'entity','id'=>$e,'revision'=>'1','entityRevision'=>$entRev]];
    $preview=pokelar_cf_api($pdo,$p,'POST','/activities/cf/preview',['kind'=>'crafting','command'=>$real]);
    cfi($preview['pool']===5&&$preview['costUT']===1&&$preview['breakdown']['skillValue']===2,'real sheet pool');
    cfi_denied(fn()=>pokelar_cf_api($pdo,$p,'POST','/activities/cf/preview',['kind'=>'crafting','command'=>$real+['pool'=>99]]),400);
    cfi_denied(fn()=>pokelar_cf_api($pdo,$p,'POST','/activities/cf/preview',['kind'=>'crafting','command'=>array_replace($real,['mode'=>'no_roll'])]),403);
    $pdo->prepare('UPDATE trainers SET dexterity=4 WHERE id=98501 AND campaign_id=?')->execute([$scope]);
    cfi_denied(fn()=>pokelar_cf_resolve($pdo,$p,'crafting',$real,'cf-preview-stale-001',$preview['token'],$good),409);
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===6,'stale preview no debit');
    $preview=pokelar_cf_api($pdo,$p,'POST','/activities/cf/preview',['kind'=>'crafting','command'=>$real]);
    $result=pokelar_cf_resolve($pdo,$p,'crafting',$real,'cf-preview-real-0001',$preview['token'],$good);
    cfi($result['status']==='succeeded'&&$result['result']['roll']['successes']===6&&$bag('corda-di-fuga')===2,'real server dice pool and inventory');
    cfi(pokelar_cf_api($pdo,$p,'GET','/activities/cf/receipt/cf-preview-real-0001')===$result,'own receipt');
    cfi(pokelar_cf_resolve($pdo,$p,'crafting',$real,'cf-preview-real-0001',$preview['token'],$bad)===$result,'exact old preview replay');
    cfi_denied(fn()=>pokelar_cf_api($pdo,$p,'PUT','/admin/activities/cf/materials',['slugs'=>['legno'],'createMissing'=>true]),403);
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===7,'single additional UT');
    // Real two-controller CAM consent and canonical shared crafting.
    require_once __DIR__.'/../public/api/campaign_cf_cooperation.php';
    $pdo->prepare("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES(98503,?,'CF-I-C','Helper','PG')")->execute([$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES (?,'00000000-0000-4000-8000-000000098503',98503,98501)")->execute([$scope]);
    $pdo->exec("INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES (98501,'cf-a@fixture.invalid','cf-a','trainer','active','standard'),(98502,'cf-b@fixture.invalid','cf-b','trainer','active','standard'),(98503,'cf-m@fixture.invalid','cf-m','master','active','standard')");
    $pdo->prepare("INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES (?,98501,'trainer','active',98501),(?,98502,'trainer','active',98503),(?,98503,'master','active',NULL)")->execute([$scope,$scope,$scope]);
    $p2=pokelar_entity_op_actor($pdo,$scope,98501,'98501');$helper=pokelar_entity_op_actor($pdo,$scope,98503,'98502');
    pokelar_as_set_budget($pdo,$m,98503,0,8,true,'0');
    $give('fibre-vegetali',4);$give('metallo',1);
    $real['budgetRevision']=pokelar_as_budget($pdo,$scope,98501,0)['revision'];
    $preview=pokelar_cf_preview($pdo,$p2,'crafting',$real);
    $invite=pokelar_cf_coop_invite($pdo,$p2,'cf-coop-invite-0001',98503,'crafting',$real,$preview['token']);
    cfi($invite['status']==='pending'&&pokelar_as_budget($pdo,$scope,98503,0)['spentUT']===0,'invitation free');
    $inbox=pokelar_cf_coop_catalog($pdo,$helper);
    cfi(count($inbox['proposals'])===1&&$inbox['proposals'][0]['summary']['pool']===7,'helper sees exact proposal');
    cfi_denied(fn()=>pokelar_cf_coop_resolve($pdo,$p2,$invite['id'],'cf-coop-execute-001',$good),409);
    pokelar_cf_coop_api($pdo,$helper,'/activities/cf/decide-invite',['id'=>$invite['id'],'accept'=>true]);
    $result=pokelar_cf_coop_resolve($pdo,$p2,$invite['id'],'cf-coop-execute-001',$good);
    cfi($result['result']['roll']['successes']===7&&$result['result']['helperBonus']===1&&$bag('corda-di-fuga')===3,'one output with helper die');
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===8&&pokelar_as_budget($pdo,$scope,98503,0)['spentUT']===1,'atomic dual debit');
    cfi(pokelar_cf_coop_resolve($pdo,$p2,$invite['id'],'cf-coop-execute-001',$bad)===$result,'exact cooperative replay');
    // Review an exact physical-roll proposal with a present Pokémon.
    require_once __DIR__.'/../public/api/campaign_cf_reviews.php';
    pokelar_as_set_budget($pdo,$m,98501,0,10,true,pokelar_as_budget($pdo,$scope,98501,0)['revision']);
    $give('fibre-vegetali',4);$give('metallo',1);
    $pdo->prepare("INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,is_reserve) VALUES(98501,?,98501,'Support',5,0)")->execute([$scope]);
    $pdo->prepare("INSERT INTO location_positions(campaign_id,public_key,pokemon_id,location_id,pokemon_mode) VALUES (?,'00000000-0000-4000-8000-000000098504',98501,98501,'follow')")->execute([$scope]);
    $real['budgetRevision']=pokelar_as_budget($pdo,$scope,98501,0)['revision'];
    $special=array_replace($real,['mode'=>'successes','evidence'=>7,'support'=>['pokemonId'=>98501,'mode'=>'die']]);
    cfi_denied(fn()=>pokelar_cf_preview($pdo,$p2,'crafting',$special),403);
    $r=pokelar_cf_review_request($pdo,$p2,'cf-review-request-001','crafting',$special);
    cfi($r['status']==='pending'&&pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===8,'review free');
    $authorized=$special+['approvalId'=>$r['id']];
    cfi_denied(fn()=>pokelar_cf_preview($pdo,$p2,'crafting',$authorized),403);
    pokelar_cf_review_decide($pdo,$m,$r['id'],'0',true,'Fixture: pertinent capability and physical evidence confirmed');
    $preview=pokelar_cf_preview($pdo,$p2,'crafting',$authorized);
    cfi($preview['pool']===7,'approved Pokemon die');
    cfi_denied(fn()=>pokelar_cf_preview($pdo,$p2,'crafting',array_replace($authorized,['evidence'=>6])),403);
    $result=pokelar_cf_resolve($pdo,$p2,'crafting',$authorized,'cf-reviewed-result-01',$preview['token'],$bad);
    cfi($result['result']['roll']['successes']===7&&$bag('corda-di-fuga')===4,'exact approved successes and single output');
    cfi(pokelar_as_budget($pdo,$scope,98501,0)['spentUT']===9,'Pokemon no additional debit');
    echo "R05 CF review, exact evidence, Pokemon support and canonical inventory PASS\n";
    echo "R05 CF canonical cooperative craft, consent, single output and dual UT PASS\n";
    echo "R05 CF canonical player preview, real sheet, stale snapshot, exact receipt and role checks PASS\n";
    echo "R05 CF actual inventory, canonical location/entity, local capacity, replay and Master material binding PASS (fixture roll authority)\n";
}finally{$pdo->rollBack();}
