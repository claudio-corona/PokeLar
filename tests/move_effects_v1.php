<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC
]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
$pdo->exec("INSERT INTO trainers(id,trnr_code,name) VALUES(1,'T','Test')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,stats_json) VALUES
    (11,1,'User',7,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
    (22,1,'Target',7,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
    (33,1,'Target B',7,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
$records=json_decode(file_get_contents(__DIR__.'/fixtures/move_effects_v1/move_effects_v1.json'),true)['records'];
check(count($records)===211,'211 profili');
$count=0;
foreach ($records as $record) {
    check(pokelar_battle_move_profile(json_encode($record['profile']))===$record['profile'],'Contratto v1 supportato');
    foreach ($record['profile']['groups'] as $group) $count+=count($group['effects']);
}
check($count===259,'259 effetti');
$vectors=json_decode(file_get_contents(__DIR__.'/fixtures/move_effects_v1/test_vectors.json'),true);
$bySlug=array_column($vectors,null,'slug');
function participant(string $key,int $id,string $team): array {
    return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'team'=>$team,'active'=>true,'name'=>$key];
}
$source=participant('u',11,'A'); $target=participant('a',22,'B'); $other=participant('b',33,'B');
$base=['round'=>1,'participants'=>['u'=>$source,'a'=>$target,'b'=>$other],'pending'=>[],'effects'=>[]];
$run=function(string $slug,array $queue,array &$state,?array &$pending=null,?array $recipient=null) use($pdo,$bySlug,$source,$target): array {
    $v=$bySlug[$slug];
    $rules=pokelar_battle_move_rules($pdo,['moveId'=>$v['id']]);
    check($rules['addedProfile']===$v['profile'],"Profilo DB $slug");
    $pending ??= ['move'=>['moveId'=>$v['id']]];
    $rolls=0;
    $roller=static function(int $dice) use(&$queue,&$rolls): array {
        $rolls++;
        check((bool)$queue,'Tiro extra');
        $faces=array_shift($queue);
        check(count($faces)===$dice,'Numero dadi');
        return $faces;
    };
    $result=pokelar_battle_resolve_profile($pdo,$state,$pending,$rules,$source,$recipient ?? $target,$roller);
    check(!$queue,'Tiri mancanti');
    return [$result,$rolls];
};
foreach (['swords-dance','dragon-dance','coil','cosmic-power','meditate','howl','clanging-scales'] as $slug) {
    $state=$base; $pending=null;
    [$journal,$rolls]=$run($slug,[],$state,$pending);
    check($rolls===0,"Deterministico $slug");
    check((bool)($state['statEffects'] ?? []),"Statistiche $slug");
    if ($slug==='coil') check(pokelar_battle_accuracy_trait($state,'u','accuracyDice')===1,'Dadi precisione');
    if ($slug==='meditate') check(!isset($state['statEffects']['u']['str']),'Meditazione senza Forza');
    if ($slug==='clanging-scales') {
        $run($slug,[],$state,$pending,$other);
        check($state['statEffects']['u']['defense']['down']['amount']===-1,'Self una sola volta');
    }
}
foreach ([[6],[5]] as $faces) {
    $state=$base; $pending=null;
    [, $rolls]=$run('silver-wind',[$faces],$state,$pending);
    check($rolls===1,'Un tiro condiviso');
    check(count($state['statEffects']['u'] ?? [])===($faces===[6] ? 5 : 0),'Cinque effetti condivisi');
}
foreach ([[[6,1],[1,1]],[[1,1],[6,1]]] as $queue) {
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=7,status_condition='Sano',battle_conditions_json=NULL WHERE id=22");
    $state=$base; $pending=null;
    [, $rolls]=$run('fire-fang',$queue,$state,$pending);
    check($rolls===2,'Rogodenti due tiri');
    $status=$pdo->query('SELECT status_condition FROM trainer_pokemon WHERE id=22')->fetchColumn();
    check(str_contains($status,$queue[0][0]===6 ? 'Tentennamento' : 'Scottatura'),'Rogodenti esito');
}
foreach (['tri-attack'=>[[1,1],[6,1],[1,1]],'flamethrower'=>[[6]],'blazing-torque'=>[[1,1,6]]] as $slug=>$queue) {
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=7,status_condition='Sano',battle_conditions_json=NULL WHERE id=22");
    $state=$base; $pending=null;
    [, $rolls]=$run($slug,$queue,$state,$pending);
    check($rolls===count($queue),"$slug indipendenza");
    $status=$pdo->query('SELECT status_condition FROM trainer_pokemon WHERE id=22')->fetchColumn();
    check(str_contains($status,$slug==='tri-attack' ? 'Congelamento' : 'Scottatura II'),"$slug condizione");
}
foreach (['glaciate','rock-slide'] as $slug) {
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=7,status_condition='Sano',battle_conditions_json=NULL WHERE id IN (22,33)");
    $state=$base; $pending=null;
    $run($slug,[[6,1,1]],$state,$pending);
    $run($slug,[[1,1,1]],$state,$pending,$other);
    check($pdo->query('SELECT status_condition FROM trainer_pokemon WHERE id=33')->fetchColumn()==='Sano',"$slug per destinatario");
    if ($slug==='glaciate') check(isset($state['statEffects']['a']['dex'],$state['statEffects']['b']['dex']),'Destrezza deterministica');
}
$state=$base; $pending=null;
$run('kinesis',[],$state,$pending);
check(pokelar_battle_accuracy_trait($state,'a','accuracySuccesses')===-1,'Successi precisione');
check(pokelar_battle_accuracy_trait($state,'a','accuracyDice')===0,'Pool invariato');
check(pokelar_battle_move_profile('{"version":9,"groups":[]}')===null,'Fallback versione');
$bad=$bySlug['coil']['profile'];$bad['groups'][0]['effects'][]=$bad['groups'][0]['effects'][0];
check(pokelar_battle_move_profile(json_encode($bad))===null,'Fallback atomico duplicati');
echo "Vettori statistiche, gruppi condivisi/indipendenti, destinatari e precisione OK\n";

function resolve_support(PDO $pdo,array $base,int $moveId,array $body = [],?array $shield = null): array
{
    $state=$base;
    if ($shield) $state['combatEffects']['u']['shield']=$shield;
    $state['pending']['action']=['id'=>'action','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>'Test',
        'targets'=>['u'],'originalTargets'=>['u'],'move'=>['id'=>999,'moveId'=>$moveId,'name'=>'Test','type'=>'Normale','category'=>'Supporto'],
        'roll'=>['mode'=>'successes','successes'=>4,'automatic'=>0,'difficulty'=>1,'passed'=>true]];
    $entry=pokelar_battle_resolve($pdo,$state,['pendingId'=>'action']+$body,'active',1);
    return [$state,$entry];
}
[$state,$entry]=resolve_support($pdo,$base,47);
check(count($entry['details']['addedEffects'])===1 && !isset($entry['details']['statChange'],$entry['details']['additionalStatus']),'Fallback esclusivo nel resolver');
check(count($state['statEffects']['u'])===2,'Dragodanza nel resolver');
foreach ([['skipAdditionalEffects'=>true],['decision'=>'fail'],['decision'=>'cancel']] as $body) {
    [$state,$entry]=resolve_support($pdo,$base,47,$body);
    check(empty($state['statEffects']),'Nessun effetto su skip/fallimento');
}
$pdo->prepare("UPDATE moves SET effects_json=? WHERE id=27")->execute(['{"version":99,"groups":[]}']);
[$state,$entry]=resolve_support($pdo,$base,27);
check(isset($entry['details']['statChange']) && !isset($entry['details']['addedEffects']),'Profilo invalido: solo legacy');
check(count($state['statEffects']['u'])===1,'Fallback Danzaspada originale');
$pdo->prepare("UPDATE moves SET effects_json=? WHERE id=27")->execute([json_encode($bySlug['swords-dance']['profile'])]);
$state=$base; $pending=null;
$run('coil',[],$state,$pending);
$pending=null;
$run('coil',[],$state,$pending);
check($state['statEffects']['u']['str']['up']['amount']===1,'Massimo per direzione');
$card=pokelar_battle_card($pdo,$state,11);
$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>3],1,$state,$source,$card,
    [],['accuracyFormula'=>'Destrezza + Atletica']);
check($roll['pool']===4,'Bonus dado applicato al pool reale');
$state=$base; $pending=null;
$run('kinesis',[],$state,$pending);
$card=pokelar_battle_card($pdo,$state,22);
$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>1],1,$state,$target,$card,
    [],['accuracyFormula'=>'Destrezza + Atletica']);
check($roll['pool']===3 && !$roll['passed'],'Penalità successi applicata al confronto');

// Native opportunities retain their existing ability modifiers.
$ability=static fn(string $name): array => ['abilities'=>[['nameEn'=>$name,'isActive'=>true]]];
check(count(pokelar_battle_opportunity(1,$ability('Serene Grace'),[],true,true))===3,'Leggiadro');
check(pokelar_battle_opportunity(3,[],$ability('Shield Dust'),true,true)===[],'Polvoscudo');
check(pokelar_battle_opportunity(2,[],$ability('Wonder Skin'),true,true)===[],'Splendicute');
$pdo->exec("UPDATE trainer_pokemon SET hp_current=7,status_condition='Sano',types='Fuoco' WHERE id=22");
$state=$base; $pending=null;
[, $rolls]=$run('flamethrower',[],$state,$pending);
check($rolls===0,'Immunità prima del tiro');
$pdo->exec("UPDATE trainer_pokemon SET types='Normale' WHERE id=22");
$state=$base;
pokelar_battle_apply_trait($state,$source,$ability('Contrary'),'str',1,'Test',false);
check($state['statEffects']['u']['str']['down']['amount']===-1,'Inversione');
$state=$base;
pokelar_battle_apply_trait($state,$source,$ability('Simple'),'str',1,'Test',false);
check($state['statEffects']['u']['str']['up']['amount']===2,'Disinvoltura');

[$state,$entry]=resolve_support($pdo,$base,47,[],['round'=>1,'name'=>'Protezione']);
check(empty($state['statEffects']) && isset($entry['details']['shield']),'Scudo');
$state=$base;
$state['pending']['multi']=['id'=>'multi','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>'Multi',
    'targets'=>['a','b'],'originalTargets'=>['a','b'],
    'move'=>['id'=>999,'moveId'=>47,'name'=>'Test','type'=>'Normale','category'=>'Supporto'],
    'roll'=>['mode'=>'successes','successes'=>4,'automatic'=>0,'difficulty'=>1,'passed'=>true]];
$first=pokelar_battle_resolve($pdo,$state,['pendingId'=>'multi','targetKey'=>'a'],'active',1);
$second=pokelar_battle_resolve($pdo,$state,['pendingId'=>'multi','targetKey'=>'b'],'active',1);
check(count($first['details']['addedEffects'])===1 && $second['details']['addedEffects']===[],'Self nel resolver multi-bersaglio');
$state=$base;
$change=pokelar_battle_stat_move($pdo,$state,['slug'=>'shadow-ball','name_it'=>'Palla Ombra'],$source,$target,null,static fn()=>[6]);
check($change['amount']===-1 && $state['statEffects']['a']['specialDefense']['down']['amount']===-1,'Shadow Ball legacy');
pokelar_battle_validate_move_targets($base,$source,['u'],'Chi la usa');
try {
    pokelar_battle_validate_move_targets($base,$source,['a'],'Chi la usa');
    throw new RuntimeException('Cosmoforza bersaglio esterno');
} catch (DomainException) {}
try {
    pokelar_battle_validate_move_targets($base,$source,['a'],'Chi la usa e gli alleati a portata');
    throw new RuntimeException('Gridodilotta sui nemici');
} catch (DomainException) {}
$pdo->exec('ALTER TABLE moves DROP COLUMN effects_json');
check(pokelar_battle_move_rules($pdo,['moveId'=>27])['addedProfile']===null,'Colonna assente');
[$state,$entry]=resolve_support($pdo,$base,27);
check(isset($entry['details']['statChange']),'Legacy funzionante prima della migrazione');
echo "Resolver normale, fallback esclusivo, skip, fallimento, abilità, precisione e colonna assente OK\n";
