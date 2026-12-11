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
    $pdo->prepare("UPDATE trainer_pokemon SET species_id=NULL,hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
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
    $state=fresh();$pdo->exec('UPDATE moves SET mechanics_json=NULL WHERE id=192');$pdo->exec('UPDATE trainer_pokemon SET hp_current=8 WHERE id=11');
    ability($state,22,'Liquid Ooze');ability($state,33,'Liquid Ooze');queue($state,'parabolic-charge',4,['a','b']);
    resolve($state,['targetKey'=>'a']);check(hp($state)===8,'Unselected legacy Parabolic target does not trigger Ooze');
    resolve($state,['targetKey'=>'b','drainTarget'=>true]);check(hp($state)===6,'Selected legacy Parabolic target still triggers Ooze once');
    $pdo->prepare('UPDATE moves SET mechanics_json=? WHERE id=192')->execute([json_encode($bySlug['parabolic-charge']['profile'])]);
    $state=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Congelamento' WHERE id=11");
    pokelar_battle_submit($pdo,1,$state,$state['participants']['u'],['trainer_id'=>1],true,['kind'=>'move','moveId'=>1777,'targets'=>['a'],'roll'=>['mode'=>'successes','successes'=>10]],'thaw');
    check(isset($state['pending']['thaw']),'Frozen user can submit learned Matcha Gotcha');
    foreach (['denominator'=>0,'willCost'=>1,'source'=>'manual','extra'=>true] as $key=>$value) {$bad=$bySlug['giga-drain']['profile'];$bad['mechanics'][0][$key]=$value;check(pokelar_battle_move_mechanics(json_encode($bad))===null,'Invalid drain rejected');}
    echo "PASS: all 11 drains, caps/KO/overkill, Melma/bypass, Parabolic selection, Matcha thaw and strict contract\n";
}

function scenario_cards(array $s): array {
    $user=['hpCurrent'=>$s['userHp'] ?? 12,'hpMax'=>$s['userMaxHp'] ?? 12,'willCurrent'=>$s['userWill'] ?? 4,'willMax'=>$s['userMaxWill'] ?? 8,
        'stats'=>['str'=>4,'dex'=>$s['userDex'] ?? 3,'vit'=>3,'spe'=>4,'ins'=>5],'happiness'=>$s['happiness'] ?? 3,
        'weightKg'=>$s['userWeightKg'] ?? 250,'heldItemName'=>!empty($s['userHasHeldItem']) ? 'Fixture' : null,
        'statusCondition'=>$s['userCondition'] ?? 'Sano','types'=>'Normale'];
    $target=['hpCurrent'=>$s['targetHp'] ?? 12,'hpMax'=>$s['targetMaxHp'] ?? 12,'stats'=>['str'=>4,'dex'=>$s['targetDex'] ?? 3,'vit'=>3,'spe'=>4,'ins'=>5],
        'weightKg'=>$s['targetWeightKg'] ?? 100,'statusCondition'=>$s['targetCondition'] ?? 'Sano','types'=>$s['targetTypes'] ?? 'Normale'];
    $state=['effects'=>isset($s['terrain']) ? [['kind'=>'Terreno','name'=>['electric'=>'Campo Elettrico','grass'=>'Campo Erboso'][$s['terrain']]]] : []];
    return [$user,$target,$state];
}
function stage_damage(array &$state,string $target,array $input=[]): array {
    global $pdo;
    return pokelar_battle_stage_move_roll($pdo,1,$state,['pendingId'=>'action','targetKey'=>$target,'roll'=>$input+['mode'=>'successes','successes'=>0,'pool'=>count($input['faces'] ?? [])]],'roll_damage');
}
if (in_array($argv[2],['damage','all'],true)) {
    $samples=[
        'venoshock'=>[2,['targetCondition'=>'poison']], 'brine'=>[3,['targetHp'=>4,'targetMaxHp'=>8]],
        'acrobatics'=>[-2,['userHasHeldItem'=>true]], 'trump-card'=>[8,['userWill'=>0]],
        'low-kick'=>[2,['targetWeightKg'=>149]], 'reversal'=>[5,['userHp'=>3]],
        'infernal-parade'=>[2,['targetCondition'=>'burn']], 'dragon-energy'=>[-5,['userHp'=>3]],
        'rising-voltage'=>[3,['terrain'=>'electric']], 'electro-ball'=>[3,['userDex'=>5,'targetDex'=>2]],
        'eruption'=>[-5,['userHp'=>3]], 'facade'=>[3,['userCondition'=>'poison']], 'flail'=>[5,['userHp'=>3]],
        'frustration'=>[2,['happiness'=>3]], 'electro-drift'=>[4,['targetTypes'=>'Acqua']], 'grass-knot'=>[2,['targetWeightKg'=>149]],
        'bitter-malice'=>[2,['targetCondition'=>'poison']], 'barb-barrage'=>[2,['targetCondition'=>'burn']],
        'heavy-slam'=>[3,[]], 'heat-crash'=>[3,[]], 'hard-press'=>[-5,['userHp'=>3]], 'psyblade'=>[2,['terrain'=>'electric']],
        'crush-grip'=>[8,[]], 'hex'=>[2,['targetCondition'=>'poison']], 'wring-out'=>[-4,['targetHp'=>3]],
        'collision-course'=>[4,[]], 'gyro-ball'=>[2,['targetDex'=>5]], 'water-spout'=>[-5,['userHp'=>3]],
    ];
    check(count($samples)===28,'Twenty-eight conditional moves');
    foreach ($cases as $case) {
        if (!str_starts_with($case['id'],'M')) continue;
        [$user,$target,$context]=scenario_cards($case['scenario']);
        $bonus=array_sum(pokelar_battle_mechanic_damage_dice(rules($case['slug']),$context,$user,$target));
        check($bonus===$case['expected']['damageDice'],'Acceptance modifier '.$case['id']);
        if (isset($case['scenario']['chanceFaces'])) {
            $state=fresh();queue($state,$case['slug'],1);
            $pdo->prepare('UPDATE trainer_pokemon SET status_condition=? WHERE id=22')->execute([$target['statusCondition']]);
            $before=hp($state,22);resolve($state,[],deterministic($case['scenario']['chanceFaces']));
            $statuses=array_map('pokelar_battle_status_key',pokelar_battle_statuses(pokelar_battle_card($pdo,$state,22)['statusCondition']));
            check(in_array('poison',$statuses,true)===($case['id']==='M15'),'Added status roll after hit '.$case['id']);
            check(hp($state,22)<=$before-1,'Hit and status affect only post-hit state');
        }
        echo 'PASS '.$case['id']."\n";
    }
    $pdo->exec("INSERT INTO pokemon_species(id,dex_number,name,weight_kg) VALUES(9901,'#001','Fixture U',250),(9902,'#002','Fixture T',100)");
    $catalog=$pdo->query('SELECT id,power,damage_formula FROM moves ORDER BY id')->fetchAll();
    foreach ($samples as $slug=>[$expected,$s]) {
        $r=rules($slug);check(pokelar_battle_move_mechanics(json_encode($bySlug[$slug]['profile']))===$bySlug[$slug]['profile'],'Valid damage profile '.$slug);
        [$user,$target,$context]=scenario_cards($s);$state=fresh();$state['effects']=$context['effects'];
        foreach ([11=>$user,22=>$target] as $id=>$card) {
            $pdo->prepare('UPDATE trainer_pokemon SET hp_current=?,hp_base=?,stats_json=?,status_condition=?,types=?,species_id=? WHERE id=?')->execute([
                $card['hpCurrent'],$card['hpMax']-3,json_encode($card['stats']),$card['statusCondition'],$card['types'],$id===11 ? 9901 : 9902,$id]);
        }
        $pdo->prepare('UPDATE trainer_pokemon SET will_current=?,happiness=?,held_item_name=? WHERE id=11')->execute([$user['willCurrent'],$user['happiness'],$user['heldItemName']]);
        $pdo->prepare('UPDATE pokemon_species SET weight_kg=? WHERE id=9902')->execute([$target['weightKg']]);
        queue($state,$slug,1);$move=$state['pending']['action']['move'];
        $result=pokelar_battle_damage($pdo,$state['participants']['a'],$move,['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],['successes'=>1,'automatic'=>0,'difficulty'=>1]);
        $details=$result['details'];check(($details['poolModifiers']['Meccanica mossa'] ?? 0)===$expected,'Live pool modifier '.$slug.' '.json_encode($details));
        check(!isset($details['poolModifiers']['Peso']),'No duplicate legacy weight');
        check($details['damageRoll']['pool']===min(100,max(1,$details['beforeDefense']+array_sum($details['poolModifiers'])-$details['defense'])),'Modifier applies to dice before defense '.$slug);
    }
    check($pdo->query('SELECT id,power,damage_formula FROM moves ORDER BY id')->fetchAll()===$catalog,'Printed Power and formulas never changed');
    [$user,$target,$context]=scenario_cards(['targetCondition'=>'toxic']);check(array_sum(pokelar_battle_mechanic_damage_dice(rules('venoshock'),$context,$user,$target))===2,'Toxic and poison both count');
    foreach (['Confusione','Innamoramento','Inibizione','Tentennamento','Sano','KO'] as $status) {
        [$user,$target,$context]=scenario_cards(['userCondition'=>$status]);check(array_sum(pokelar_battle_mechanic_damage_dice(rules('facade'),$context,$user,$target))===0,'Facade excludes volatile/unrecognized states');
    }
    [$user,$target,$context]=scenario_cards([]);$context['combatEffects']['a']['shield']=true;check(array_sum(pokelar_battle_mechanic_damage_dice(rules('hex'),$context,$user,$target))===0,'Field flags are not status conditions');
    unset($user['happiness']);refused(fn()=>pokelar_battle_mechanic_damage_dice(rules('frustration'),$context,$user,$target),'Missing Happiness needs Master');
    $user['happiness']=null;refused(fn()=>pokelar_battle_mechanic_damage_dice(rules('frustration'),$context,$user,$target),'Null Happiness needs Master');
    unset($target['weightKg']);refused(fn()=>pokelar_battle_mechanic_damage_dice(rules('low-kick'),$context,$user,$target),'Missing weight needs Master');
    $target['weightKg']=149;$target['abilityWeight']=300;$target['abilities']=[['nameEn'=>'Heavy Metal','isActive'=>true]];
    check(array_sum(pokelar_battle_mechanic_damage_dice(rules('low-kick'),$context,$user,$target))===4,'Effective Heavy Metal weight');
    unset($target['abilityWeight']);refused(fn()=>pokelar_battle_mechanic_damage_dice(rules('low-kick'),$context,$user,$target),'Ability weight must be provided');
    // Live Dex buffs must feed scalable dice, while the species/base attributes remain untouched.
    $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');queue($state,'electro-ball',1);
    $state['statEffects']['u']['dex']['up']=['amount'=>2];
    $result=pokelar_battle_damage($pdo,$state['participants']['a'],$state['pending']['action']['move'],['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u']);
    check($result['details']['poolModifiers']['Meccanica mossa']===2,'Live Dex above target');
    // Successive recipients recalculate intrinsic bonuses and never reuse successes outside the current pool.
    $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');queue($state,'brine',0,['a','b']);unset($state['pending']['action']['damageByTarget']);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id=33');
    refused(function() use (&$state) {stage_damage($state,'b');},'Smaller effective pool must be resolved first');
    stage_damage($state,'a',['mode'=>'physical','faces'=>[6,6,6]]);
    stage_damage($state,'b',['mode'=>'physical','faces'=>[1,1,1]]);
    check($state['pending']['action']['damageByTarget']['a']['details']['poolModifiers']['Meccanica mossa']===0 &&
        $state['pending']['action']['damageByTarget']['b']['details']['poolModifiers']['Meccanica mossa']===3,'Distinct per-target bonuses');
    // A changed target condition can shrink a previously rolled pool: retain only the legal face prefix.
    $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');queue($state,'brine',0,['a','b']);unset($state['pending']['action']['damageByTarget']);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id IN (22,33)');
    stage_damage($state,'a',['mode'=>'physical','faces'=>[6,6,6,6,6,6]]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=33');
    stage_damage($state,'b',['mode'=>'physical','faces'=>[]]);
    $roll=$state['pending']['action']['damageByTarget']['b']['details']['damageRoll'];
    check($roll['pool']===3 && $roll['successes']===3 && count($roll['faces'])===3,'Shrinking pool trims shared dice and successes');
    $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');queue($state,'brine',0,['a','b']);unset($state['pending']['action']['damageByTarget']);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id IN (22,33)');stage_damage($state,'a',['successes'=>5]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=33');
    refused(function() use (&$state) {stage_damage($state,'b',['successes'=>4]);},'No aggregate successes outside smaller pool');
    stage_damage($state,'b',['successes'=>1]);$details=$state['pending']['action']['damageByTarget']['b']['details'];
    check($details['independentTargetRoll'] && $details['damageRoll']['pool']===3 && $details['damageRoll']['successes']===1,'Smaller aggregate pool uses explicit recipient successes');
    $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');$pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento' WHERE id=22");
    queue($state,'infernal-parade',1);unset($state['pending']['action']['damageByTarget']);$state['pending']['action']['move']['sheerForce']=true;
    stage_damage($state,'a');check($state['pending']['action']['damageByTarget']['a']['details']['poolModifiers']['Meccanica mossa']===2,'Sheer Force retains intrinsic conditional bonus');
    resolve($state);check(!str_contains(pokelar_battle_card($pdo,$state,22)['statusCondition'],'Scottatura'),'Sheer Force removes only additional target effects');
    foreach ([['kind'=>'damageDice','amount'=>2,'when'=>['unknown'=>true]],['kind'=>'damageDice','amount'=>2,'when'=>['targetHpAtMostFraction'=>[1,0]]],
        ['kind'=>'damageDiceScaled','source'=>'arbitrary','amountPerUnit'=>1,'maxMagnitude'=>5],['kind'=>'damageDiceScaled','source'=>'userMissingHp','amountPerUnit'=>1,'maxMagnitude'=>-1]] as $bad) {
        check(pokelar_battle_move_mechanics(json_encode(['version'=>1,'mechanics'=>[$bad]]))===null,'Malformed damage contract rejected');
    }
    echo "PASS: all 28 live damage pools, printed data, weights, statuses, caps, missing data and per-recipient incremental dice\n";
}

if (in_array($argv[2],['critical','all'],true)) {
    $criticals=array_filter($records,static fn(array $r): bool=>$r['family']==='critico automatico');
    check(count($criticals)===3,'Three forced criticals');
    foreach ($cases as $case) {
        if (!str_starts_with($case['id'],'C')) continue;
        $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');
        if (isset($case['scenario']['userAbility'])) ability($state,11,$case['scenario']['userAbility']);
        if (isset($case['scenario']['targetAbility'])) ability($state,22,$case['scenario']['targetAbility']);
        queue($state,$case['slug'],1);$move=$state['pending']['action']['move'];
        $damage=pokelar_battle_damage($pdo,$state['participants']['a'],$move,['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],['successes'=>1,'automatic'=>0,'difficulty'=>1]);
        check($damage['details']['poolModifiers']['critical']===$case['expected']['criticalBonusDice'],'Acceptance critical '.$case['id']);
        echo 'PASS '.$case['id']."\n";
    }
    foreach ($criticals as $r) {
        check(pokelar_battle_move_mechanics(json_encode($r['profile']))===$r['profile'],'Valid critical profile');
        foreach ([['Pressure','Pressure',2],['Sniper','Pressure',3],['Pressure','Battle Armor',0],['Pressure','Shell Armor',0],['Merciless','Pressure',2]] as [$attack,$defend,$expected]) {
            $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');ability($state,11,$attack);ability($state,22,$defend);
            $pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento' WHERE id=22");queue($state,$r['slug'],1);$move=$state['pending']['action']['move'];
            $damage=pokelar_battle_damage($pdo,$state['participants']['a'],$move,['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],['successes'=>6,'automatic'=>0,'difficulty'=>1]);
            check($damage['details']['poolModifiers']['critical']===$expected,'One critical bonus: '.$r['slug'].' '.$attack.' '.$defend);
            $waived=pokelar_battle_damage($pdo,$state['participants']['a'],$move,['mode'=>'successes','successes'=>0],['declineCritical'=>true],$state,$state['participants']['u'],['successes'=>6,'automatic'=>0,'difficulty'=>1]);
            check($waived['details']['poolModifiers']['critical']===0,'Critical can be declined');
        }
        $state=fresh();queue($state,$r['slug'],1);$state['pending']['action']['roll']['passed']=false;
        refused(function() use (&$state) {stage_damage($state,'a');},'Forced critical still requires successful accuracy');
        refused(function() use (&$state) {resolve($state);},'No automatic accuracy');
        $state=fresh();$pdo->exec('UPDATE trainer_pokemon SET hp_current=12 WHERE id=11');queue($state,$r['slug'],0);unset($state['pending']['action']['damageByTarget']);
        pokelar_battle_stage_move_roll($pdo,1,$state,['pendingId'=>'action','targetKey'=>'a','declineCritical'=>true,'roll'=>['mode'=>'successes','successes'=>0]],'roll_damage');
        check($state['pending']['action']['move']['declineCritical']===true && $state['pending']['action']['damageByTarget']['a']['details']['poolModifiers']['critical']===0,'Decline persists in pending action');
        $state=json_decode(json_encode($state),true);resolve($state);check(!isset($state['pending']['action']),'Declined move resolves and persists normally');
    }
    $bad=['version'=>1,'mechanics'=>[['kind'=>'forcedCritical','amount'=>99]]];check(pokelar_battle_move_mechanics(json_encode($bad))===null,'Unknown critical field rejected');
    $state=fresh();$state['abilityOverrides'][11]=[['nameEn'=>'Merciless','isActive'=>true],['nameEn'=>'Sniper','isActive'=>true]];
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=12 WHERE id=11");$pdo->exec("UPDATE trainer_pokemon SET status_condition='Avvelenamento' WHERE id=22");queue($state,'frost-breath',1);
    $damage=pokelar_battle_damage($pdo,$state['participants']['a'],$state['pending']['action']['move'],['mode'=>'successes','successes'=>0],[],$state,$state['participants']['u'],['successes'=>9,'automatic'=>0,'difficulty'=>1]);
    check($damage['details']['poolModifiers']['critical']===3,'Normal + intrinsic + Merciless + Sniper use a single maximum');
    echo "PASS: all 3 criticals, Sniper, armor, Merciless/max, decline persistence and failed accuracy\n";
}

if ($argv[2]==='all') {
    $state=fresh();ability($state,11,'Rock Head');
    $id=(int)$pdo->query("SELECT id FROM moves WHERE slug='flare-blitz'")->fetchColumn();$bySlug['flare-blitz']=['id'=>$id];
    $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,is_learned,is_prepared) SELECT ?,11,id,99,name_it,category,move_type,damage_formula,1,1 FROM moves WHERE id=?')->execute([1000+$id,$id]);
    queue($state,'flare-blitz',4);$before=hp($state);$entry=resolve($state,[],deterministic([6]));
    check(hp($state)===$before && empty($entry['details']['recoilDamage']),'R01 Rock Head preserves recoil immunity');
    $statuses=array_map('pokelar_battle_status_key',pokelar_battle_statuses(pokelar_battle_card($pdo,$state,22)['statusCondition']));
    check(in_array('severeBurn',$statuses,true),'R01 existing severe burn still applies via legacy status catalogue');
    echo "PASS R01\n";
}
