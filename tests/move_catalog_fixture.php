<?php
declare(strict_types=1);

set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);

function expect(bool $passed,string $message): void
{
    if (!$passed) throw new RuntimeException($message);
}
function refuses(callable $attempt,string $message): void
{
    try { $attempt(); } catch (DomainException) { return; }
    throw new RuntimeException($message);
}
function member(string $key,int $id,string $team,int $owner): array
{
    return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$owner,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,
        'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];
}
function fresh(): array
{
    global $pdo;
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=12,rank_label='Standard',types='Normal',status_condition='Sano',happiness=4");
    $state=['round'=>1,'participants'=>['u'=>member('u',11,'A',1),'ally'=>member('ally',33,'A',1),
        'a'=>member('a',22,'B',2),'b'=>member('b',44,'B',2)],
        'pending'=>[],'effects'=>[],'activeKey'=>'u','turnSequence'=>0,'healing'=>[]];
    foreach ([11,22,33,44] as $id) $state['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
    return $state;
}
function patch(string $column,int $id,string|int $value): void
{
    global $pdo;
    $pdo->prepare("UPDATE trainer_pokemon SET $column=? WHERE id=?")->execute([$value,$id]);
}
function card(array $state,string $key='u'): array
{
    global $pdo;
    return pokelar_battle_maneuver_card($pdo,$state,$state['participants'][$key]);
}
function move(string $slug): array
{
    global $pdo,$records;
    $id=$records[$slug]['id'];
    $row=$pdo->query("SELECT * FROM moves WHERE id=$id")->fetch();
    return ['id'=>1000+$id,'moveId'=>$id,'name'=>$row['name_it'],'type'=>$row['move_type'],'category'=>$row['category'],
        'accuracyFormula'=>$row['accuracy_formula'],'damageFormula'=>$row['damage_formula'],'isLearned'=>true];
}
function rules(string $slug): array
{
    global $pdo;
    return pokelar_battle_move_rules($pdo,move($slug));
}
function action(array &$state,string $slug,string $target='a',int $damage=2,?callable $roller=null,string $actor='u',array $damageDetails=[]): array
{
    global $pdo;
    $catalog=move($slug);
    $id=bin2hex(random_bytes(6));
    $state['pending'][$id]=['id'=>$id,'key'=>$actor,'trainerId'=>$state['participants'][$actor]['trainerId'],'kind'=>'move','label'=>$slug,'move'=>$catalog,
        'targets'=>[$target],'originalTargets'=>[$target],
        'roll'=>['mode'=>'successes','automatic'=>0,'successes'=>4,'difficulty'=>1,'passed'=>true],
        'damageByTarget'=>pokelar_battle_is_support($catalog) ? [] : [$target=>['damage'=>$damage,'details'=>['effect'=>0]+$damageDetails]]];
    $pdo->beginTransaction();
    try {
        $event=pokelar_battle_resolve($pdo,$state,['pendingId'=>$id,'decision'=>'confirm','targetKey'=>$target],'active',1,
            $roller ?? static fn(int $pool): array=>array_fill(0,$pool,6));
        $pdo->commit();
        return $event;
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }
}
function effect_stat(array $state,string $key,string $name,string $direction='up'): int
{
    return $state['statEffects'][$key][$name][$direction]['amount'] ?? 0;
}
function learned(array &$state,string $slug,array $targets,array $input=[]): array
{
    global $pdo,$records;
    $id=$records[$slug]['id'];
    $pdo->prepare('INSERT IGNORE INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
        SELECT ?,11,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([1000+$id,$id,$id]);
    return pokelar_battle_submit($pdo,1,$state,$state['participants']['u'],['trainer_id'=>1],true,
        $input+['kind'=>'move','moveId'=>1000+$id,'targets'=>$targets,'roll'=>['mode'=>'successes','successes'=>12]],'declared');
}
function damage(array $state,string $slug,string $target='a'): array
{
    global $pdo;
    return pokelar_battle_damage($pdo,$state['participants'][$target],move($slug),['mode'=>'successes','successes'=>12],[],
        $state,$state['participants']['u'],['successes'=>1,'difficulty'=>1,'automatic'=>0]);
}

expect((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
$records=array_column(json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/'.$package.'/01_profili.json'),true),null,'slug');
foreach ($records as $slug=>$record) {
    $loaded=rules($slug);
    expect($loaded['mechanicsProfile']===($record['mechanics'] ?? null),'mechanics_json '.$slug);
    expect($loaded['addedProfile']===($record['effects'] ?? null),'effects_json '.$slug);
}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG'),(2,'T2','Test 2','PG')");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5,"coo":3,"tou":3,"cle":3,"cut":3,"bea":3}';
foreach ([11,22,33,44] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,?,?,12,9,5,?)')
    ->execute([$id,in_array($id,[11,33],true)?1:2,'Mon '.$id,$stats]);
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Mosse aggiuntive','active','{}')");
