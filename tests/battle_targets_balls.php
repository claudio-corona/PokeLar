<?php
declare(strict_types=1);

set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);

function check(bool $result,string $message): void
{
    if (!$result) throw new RuntimeException($message);
}
function refuses(callable $action,string $message): void
{
    try { $action(); } catch (DomainException $error) { return; }
    throw new RuntimeException($message);
}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
pokelar_run_additive_migrations($pdo);
pokelar_run_additive_migrations($pdo);
check(pokelar_col_exists($pdo,'trainer_pokemon','pokeball_item_id'),'Ball schema present and idempotent');
$previousLocale=setlocale(LC_CTYPE,0);
try{
    setlocale(LC_CTYPE,'C');
    foreach(['Poké Ball'=>4,'POKÉ BALL'=>4,"Poke\u{0301} Ball"=>4,'Pokéball'=>4,'Mega Ball'=>6,'Ultra Ball'=>8] as $name=>$pool)
        check(pokelar_battle_capture_seal($name)===$pool,'Canonical seal independent of locale: '.$name);
    check(pokelar_battle_capture_seal('Master Ball')===null,'Special ball still requires its own profile');
    check(pokelar_battle_capture_seal('Poké Ball fake')===null,'Do not accept arbitrary names');
}finally{if(is_string($previousLocale))setlocale(LC_CTYPE,$previousLocale);}

$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG'),(2,'T2','Test 2','PG')");
foreach ([11=>1,12=>1,13=>2,14=>2,15=>null] as $id=>$trainer) {
    $pdo->prepare("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json)
        VALUES(?,?,?,7,9,5,'Standard',?)")->execute([$id,$trainer,'Mon '.$id,'{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}']);
}
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Bersagli','active','{}')");
$members = [];
foreach (['self'=>11,'ally'=>12,'enemy'=>13,'enemy2'=>14,'wild'=>15] as $key=>$id) {
    $owner = $id < 13 ? 1 : ($id === 15 ? null : 2);
    $members[$key] = ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$owner,'sourceId'=>$id,'isPlayer'=>true,'active'=>true,
        'team'=>$owner===1 ? 'A' : 'B','name'=>$key,'kind'=>'pokemon','modifiers'=>[]];
}
$base = ['round'=>1,'participants'=>$members,'pending'=>[],'effects'=>[],'activeKey'=>'self','healing'=>[]];
$base['participants']['self']['outOfRange'] = ['wild'];
$source = $base['participants']['self'];
$moveId = static fn(string $slug): int => (int)$pdo->query("SELECT id FROM moves WHERE slug=".$pdo->quote($slug))->fetchColumn();
$rules = static fn(string $slug): array => pokelar_battle_move_rules($pdo,['moveId'=>$moveId($slug)]);
foreach (['earthquake','surf','explosion','discharge','dark-pulse','outrage'] as $slug) {
    $id = $moveId($slug);
    $pdo->exec("INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
        SELECT id+1000,11,id,id,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=$id");
}
function submit(PDO $pdo,array &$state,string $slug,array $targets,string $request,array $extra=[]): void {
    global $moveId;
    pokelar_battle_submit($pdo,1,$state,$state['participants']['self'],['trainer_id'=>1],true,
        $extra+['kind'=>'move','moveId'=>$moveId($slug)+1000,'targets'=>$targets,'roll'=>['mode'=>'successes','successes'=>10]],$request);
}
foreach (['earthquake','surf','explosion','discharge'] as $slug) {
    $state = $base;
    refuses(function() use ($pdo,&$state,$slug) { submit($pdo,$state,$slug,['enemy'],'short'); },$slug.' missing ally and second enemy');
    refuses(function() use ($pdo,&$state,$slug) { submit($pdo,$state,$slug,['enemy','enemy2','wild'],'range'); },$slug.' target outside Master range');
    submit($pdo,$state,$slug,['enemy','enemy2','ally'],'area');
    check($state['pending']['area']['targets']===['enemy','enemy2','ally'],$slug.' enemy priority and mandatory ally');
}
$state = $base;
$state['combatEffects']['enemy']['charge'] = ['rule'=>['outOfRange'=>['allowedMoves'=>['earthquake'],'vulnerable'=>true]]];
check(in_array('enemy',pokelar_battle_target_candidates($pdo,$state,$source,$rules('earthquake'),'area'),true),'Earthquake reaches a charging opponent when permitted');
check(!in_array('enemy',pokelar_battle_target_candidates($pdo,$state,$source,$rules('discharge'),'area'),true),'Ordinary Area cannot reach a charging opponent');
check(pokelar_battle_area_targets($base,$source,['ally','enemy','enemy2'],1)===['enemy'],'Starter prioritizes an enemy over an ally');
foreach ([['earthquake','tackle',false],['earthquake','surf',true],['surf','discharge',true],['surf','flamethrower',false]] as [$attack,$response,$ok]) {
    check(pokelar_battle_clash_scope($rules($attack)['target'],$rules($response)['target'])===$ok,"Clash $attack / $response");
}
foreach (['coaching'=>[['ally'],['self']],'dragon-cheer'=>[['ally'],['self']],'howl'=>[['self','ally'],['ally']],
    'aromatherapy'=>[['self','ally'],['ally']],'life-dew'=>[['self','ally'],['ally']],'wish'=>[['self'],['self','ally']],
    'pollen-puff'=>[['ally'],['self']]] as $slug=>[$valid,$invalid]) {
    $target = $rules($slug)['target'];
    pokelar_battle_validate_move_targets($base,$source,$valid,$target,$slug);
    refuses(fn()=>pokelar_battle_validate_move_targets($base,$source,$invalid,$target,$slug),$slug.' invalid target');
}
foreach (['dark-pulse','uproar','thrash','raging-fury','outrage','petal-dance'] as $slug) {
    check(pokelar_battle_target_mode($rules($slug)['target'],$slug)==='randomEnemy',$slug.' random enemy');
}
$state = $base;
submit($pdo,$state,'dark-pulse',['ally'],'random',['tableTarget'=>'enemy2']);
check($state['pending']['random']['targets']===['enemy2'],'Master records the draw');
unset($state['pending']['random']);
submit($pdo,$state,'dark-pulse',[],'retry',['tableTarget'=>'enemy']);
check($state['pending']['retry']['targets']===['enemy2'],'Retry does not reroll');
$state = $base;
submit($pdo,$state,'outrage',[],'fury1',['tableTarget'=>'enemy']);
unset($state['pending']['fury1']);
$state['closeout'][11]['furyAttempts']=1;
submit($pdo,$state,'outrage',[],'fury2',['tableTarget'=>'enemy2']);
check($state['pending']['fury2']['targets']===['enemy2'],'Next Fury attack has its own draw');
$state = $base;
submit($pdo,$state,'dark-pulse',['ally'],'digital');
check(in_array($state['pending']['digital']['targets'][0],['enemy','enemy2'],true),'Digital draw excludes allies and out of range enemy');
echo "PASS Area, Clash, target categories and random draws\n";

$pdo->exec("INSERT INTO items(slug,name,category,image_url) VALUES('test-ball','Poké Ball','Pokeballs','/ball.png'),('test-ration','Ration','Food',NULL)");
$ball = (int)$pdo->query("SELECT id FROM items WHERE slug='test-ball'")->fetchColumn();
$ration = (int)$pdo->query("SELECT id FROM items WHERE slug='test-ration'")->fetchColumn();
refuses(fn()=>pokelar_pokeball_catalog_item($pdo,$ration),'Food is not a Poké Ball');
$pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_id,item_name,quantity) VALUES(1,?,'Poké Ball',2)")->execute([$ball]);
$inventory = (int)$pdo->lastInsertId();
$pdo->exec("UPDATE trainer_pokemon SET rank_label='Starter' WHERE id=15");
$pending = ['key'=>'self','trainerId'=>1,'inventoryId'=>$inventory,'targets'=>['wild'],'roll'=>['passed'=>false]];
$state = $base;
$pdo->beginTransaction();
$failed=pokelar_battle_resolve_capture($pdo,$state,$pending,[]);
check(empty($failed['locationExits']),'D15 failed capture emits no exit');
$pdo->commit();
check(pokelar_pokeball_fields($pdo,$pdo->query('SELECT * FROM trainer_pokemon WHERE id=15')->fetch())['pokeballItemId']===null,'Failed throw preserves NULL');
$pending['roll']['passed'] = true;
$input = ['reserve'=>true,'captureDifficulty'=>1,'captureRoll'=>['mode'=>'successes','successes'=>4], 'pokeballItemId'=>$ration];
$pdo->beginTransaction();
$result = pokelar_battle_resolve_capture($pdo,$state,$pending,$input);
$pdo->commit();
$captured = pokelar_admin_fetch_single_pokemon($pdo,15);
check($result['captured'] && $captured['trainerId']===1 && $captured['pokeballItemId']===$ball &&
    $captured['pokeballName']==='Poké Ball' && $captured['pokeballImageUrl']==='/ball.png','Capture uses inventory catalog ID and projects ball');
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$inventory")->fetchColumn()===1,'Exactly one ball consumed');
check($result['locationExits']===[['key'=>'wild','outcome'=>'captured','ownerId'=>1]],'D15 capture emits actual target and new owner');
echo "PASS Poké Ball migration, validation, failed throw, capture and inventory consumption\n";
