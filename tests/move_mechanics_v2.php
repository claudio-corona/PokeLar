<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never { throw new ErrorException($message,0,$severity,$file,$line); });
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Isolated MariaDB only');
$records=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json'),true)['records'];
$bySlug=array_column($records,null,'slug');
$cases=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v2/05_test_accettazione.json'),true)['cases'];
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG')");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5}';
foreach ([11,22,33,44] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,1,?,3,9,4,?)')->execute([$id,'Mon '.$id,$stats]);
foreach ($records as $i=>$r) {
    $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared) SELECT ?,11,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([1000+$r['id'],$i,$r['id']]);
}
function member(string $key,int $id,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];}
$base=['round'=>1,'participants'=>['u'=>member('u',11,'A'),'a'=>member('a',22,'B'),'b'=>member('b',33,'B'),'c'=>member('c',44,'B')],
    'pending'=>[],'effects'=>[],'activeKey'=>null,'abilitySelections'=>[]];
foreach ([11,22,33,44] as $id) $base['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
function fresh(): array {
    global $pdo,$base,$stats;
    $pdo->prepare("UPDATE trainer_pokemon SET hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=11');
    return $base;
}
function rules(string $slug): array {global $pdo,$bySlug;return pokelar_battle_move_rules($pdo,['moveId'=>$bySlug[$slug]['id']]);}
function queue(array &$state,string $slug,int $damage=4,array $targets=['a']): void {
    global $pdo,$bySlug;
    $id=1000+$bySlug[$slug]['id'];$card=pokelar_battle_card($pdo,$state,11);
    $move=array_values(array_filter($card['moves'],static fn(array $m): bool => $m['id']===$id))[0];
    if ($slug==='dream-eater') $move['category']='Speciale'; // same runtime normalization as submit
    $state['pending']['action']=['id'=>'action','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$slug,'move'=>$move,
        'targets'=>$targets,'originalTargets'=>$targets,'roll'=>['passed'=>true,'successes'=>1,'automatic'=>0,'difficulty'=>1],
        'damageByTarget'=>array_fill_keys($targets,['damage'=>$damage,'details'=>['effect'=>0]])];
}
function resolve(array &$state,array $body=[],?callable $roller=null): array {
    global $pdo;
    $snapshot=$state;$pdo->beginTransaction();
    try { $entry=pokelar_battle_resolve($pdo,$state,$body+['pendingId'=>'action','decision'=>'confirm'],'active',1,$roller);$pdo->commit();return $entry; }
    catch(Throwable $e) {$pdo->rollBack();$state=$snapshot;throw $e;}
}
function refused(callable $f,string $label): void {try {$f();} catch (DomainException $e) {return;} throw new RuntimeException($label);}
function hp(array $state,int $id=11): int {global $pdo;return pokelar_battle_card($pdo,$state,$id)['hpCurrent'];}
function ability(array &$state,int $id,string $name): void {$state['abilitySelections'][$id]['ability']=['nameEn'=>$name];}
function deterministic(array $faces): callable {return static function(int $dice) use ($faces): array {check(count($faces)===$dice,'Expected effect dice');return $faces;};}

if (in_array($argv[2],['drain','all'],true)) {
    $drains=array_filter($records,static fn(array $r): bool=>$r['family']==='assorbimento');
    check(count($drains)===11,'Eleven drains');
    foreach ($drains as $r) {
        check(pokelar_battle_move_mechanics(json_encode($r['profile']))===$r['profile'],'Valid drain '.$r['slug']);
        $state=fresh();if ($r['slug']==='dream-eater') $pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=22");
        queue($state,$r['slug'],5);$e=resolve($state,['drainTarget'=>true,'heal'=>999],deterministic([1,1]));
        check(hp($state)===5 && hp($state,22)===7,'Actual drain only '.$r['slug'].' '.json_encode([$e,hp($state),hp($state,22)]));
        check(pokelar_battle_card($pdo,$state,11)['willCurrent']===4 && $state['healing']['u']===2,'Zero Will and shared cap');
        refused(function() use (&$state) {resolve($state);},'No repeated resolution');
    }
    foreach ($cases as $case) {
        if (!str_starts_with($case['id'],'D') && $case['id']!=='R02') continue;
        $s=$case['scenario'];$x=$case['expected'];$state=fresh();
        $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=11')->execute([$s['userHp'] ?? 3]);
        if (isset($s['targetAbility'])) ability($state,22,$s['targetAbility']);
        if (($s['targetCondition'] ?? '')==='sleep') $pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=22");
        if (($s['userCondition'] ?? '')==='freeze') {$pdo->exec("UPDATE trainer_pokemon SET status_condition='Congelamento' WHERE id=11");$state['conditions']['u']['freeze']=['iceHp'=>3];}
        if (isset($s['healedRound'])) $state['healing']['u']=$s['healedRound'];
        queue($state,$case['slug'],$s['damageApplied'] ?? 4);
        if ($case['id']==='D05') {
            refused(function() use (&$state) {resolve($state);},'Dream Eater requires sleep at confirmation');
            check(hp($state,22)===12 && hp($state)===3,'No loss on missing prerequisite');
        } elseif ($case['id']==='D04') {
            queue($state,$case['slug'],2,['a','b','c']);
            foreach (['a'=>2,'b'=>6,'c'=>4] as $key=>$damage) $state['pending']['action']['damageByTarget'][$key]['damage']=$damage;
            $heals=0;
            foreach (['a','b','c'] as $key) {$e=resolve($state,['targetKey'=>$key,'drainTargetKey'=>'b']);$heals+=(int)isset($e['details']['drain']);}
            check(hp($state)===6 && $heals===1,'Parabolic Charge one selected recipient');
        } else {
            if ($case['id']==='D08') $state['effects']['sub']=['kind'=>'Sostituto','protectedKey'=>'a','hp'=>6];
            $e=resolve($state,[],deterministic($s['chanceFaces'] ?? [1,1]));
            $healed=$e['details']['drain']['delta'] ?? 0;
            if (isset($x['heal'])) check($healed===$x['heal'],'Acceptance heal '.$case['id']);
            if (isset($x['hp'])) check(hp($state)===$x['hp'],'Acceptance HP '.$case['id']);
            if (isset($x['damageToUser'])) check(-($e['details']['liquidOoze']['delta'] ?? 0)===$x['damageToUser'],'Ooze replaces healing');
            if ($case['id']==='D07') {
                check(!isset($state['conditions']['u']['freeze']) && !str_contains(pokelar_battle_card($pdo,$state,11)['statusCondition'],'Congelamento'),'Freeze and ice block removed');
                check(in_array('burn',array_map('pokelar_battle_status_key',pokelar_battle_statuses(pokelar_battle_card($pdo,$state,22)['statusCondition'])),true),'Deterministic burn');
            }
            if ($case['id']==='R02') {refused(function() use (&$state) {resolve($state);},'Replay rejects');check(hp($state)===5,'Drain applied once');}
        }
        echo 'PASS '.$case['id']."\n";
    }
    foreach ([['Magic Guard',3],['Wonder Guard',3],['Turboblaze',5]] as [$name,$after]) {
        $state=fresh();ability($state,11,$name);ability($state,22,'Liquid Ooze');queue($state,'giga-drain',4);resolve($state);check(hp($state)===$after,'Ooze protection/bypass '.$name);
    }
    $state=fresh();queue($state,'giga-drain',99);$pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=22');resolve($state);check(hp($state)===4,'No overkill drain');
    $state=fresh();queue($state,'giga-drain',6);$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=11');resolve($state);check(hp($state)===0,'No revival');
    $state=fresh();queue($state,'giga-drain',6);$state['combatEffects']['u']['lethalHp']=9;resolve($state);check(hp($state)===3,'No ordinary lethal healing');
    $state=fresh();ability($state,22,'Comatose');queue($state,'dream-eater',4);resolve($state);check(hp($state)===5,'Comatose satisfies prerequisite');
    $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=22");
    pokelar_battle_submit($pdo,1,$state,$state['participants']['u'],['trainer_id'=>1],true,['kind'=>'move','moveId'=>1503,'targets'=>['a'],'roll'=>['mode'=>'successes','successes'=>10]],'dream');
    check(!pokelar_battle_is_support($state['pending']['dream']['move']),'Dream Eater normalizes damaging action against ordinary sleep');
    $state=fresh();queue($state,'parabolic-charge',4,['a','b']);refused(function() use (&$state) {resolve($state);},'Explicit choice required before resolution');check(hp($state,22)===12,'No damage before choice');
    $state=fresh();queue($state,'giga-drain',4);$state['pending']['action']['damageByTarget']['a']['details']['effect']=null;$state['pending']['action']['damageByTarget']['a']['damage']=0;resolve($state);check(hp($state)===3,'No drain on immunity');
    $state=fresh();queue($state,'giga-drain',4);$state['pending']['action']['responsesByTarget']['a']=['kind'=>'evade','passed'=>true];resolve($state);check(hp($state)===3,'No drain after evasion');
    $state=fresh();queue($state,'giga-drain',4);$state['combatEffects']['a']['shield']=['name'=>'Protezione','round'=>1];resolve($state);check(hp($state)===3,'No drain through shield');
    $state=fresh();queue($state,'matcha-gotcha',4);$pdo->exec("UPDATE trainer_pokemon SET status_condition='Congelamento, Paralisi' WHERE id=11");resolve($state,['skipAdditionalEffects'=>true]);
    check(pokelar_battle_card($pdo,$state,11)['statusCondition']==='Paralisi','Own thaw survives waived target effects');
    $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Congelamento' WHERE id=11");
    pokelar_battle_submit($pdo,1,$state,$state['participants']['u'],['trainer_id'=>1],true,['kind'=>'move','moveId'=>1777,'targets'=>['a'],'roll'=>['mode'=>'successes','successes'=>10]],'thaw');
    check(isset($state['pending']['thaw']),'Frozen user can submit learned Matcha Gotcha');
    foreach (['denominator'=>0,'willCost'=>1,'source'=>'manual','extra'=>true] as $key=>$value) {$bad=$bySlug['giga-drain']['profile'];$bad['mechanics'][0][$key]=$value;check(pokelar_battle_move_mechanics(json_encode($bad))===null,'Invalid drain rejected');}
    echo "PASS: all 11 drains, caps/KO/overkill, Melma/bypass, Parabolic selection, Matcha thaw and strict contract\n";
}
