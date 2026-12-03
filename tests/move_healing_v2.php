<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC
]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn() === 1,'Isolated socket database');
$records = array_values(array_filter(json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json'),true)['records'],
    static fn(array $r): bool => $r['family'] === 'cura diretta'));
check(count($records) === 12,'Exactly twelve direct/conditional heals');
$bySlug = array_column($records,null,'slug');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES
    (11,1,'User',2,11,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
    (22,1,'Ally',2,11,4,'{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
foreach ($records as $i=>$record) {
    check(pokelar_battle_move_mechanics(json_encode($record['profile'])) === $record['profile'],'Valid heal profile '.$record['slug']);
    $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,is_learned,is_prepared) VALUES(?,11,?,?,?,\'Supporto\',1,1)')
        ->execute([1000+$i,$record['id'],$i,$record['name_it']]);
}
function member(string $key,int $id): array {
    return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,
        'isPokemon'=>true,'active'=>true,'team'=>'A','name'=>$key,'modifiers'=>[]];
}
$base = ['round'=>1,'participants'=>['u'=>member('u',11),'a'=>member('a',22)],'pending'=>[],'effects'=>[],
    'abilitySelections'=>[11=>['ability'=>['nameEn'=>'Pressure']],22=>['ability'=>['nameEn'=>'Pressure']]],
    'moduleRules'=>[],'moduleGrants'=>[],'activeKey'=>null];
function reset_cards(): void {
    global $pdo;
    $pdo->exec("UPDATE trainer_pokemon SET hp_current=2,will_current=4,status_condition='Sano',types='Normale',battle_profile_json=NULL");
}
function queue_heal(array &$state,string $slug,bool $passed=true): string {
    global $bySlug;
    $r = $bySlug[$slug];
    $target = $r['target'] === 'Un alleato' ? 'a' : 'u';
    $state['pending']['heal'] = ['id'=>'heal','key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$r['name_it'],
        'move'=>['id'=>1000+array_search($slug,array_keys($bySlug),true),'moveId'=>$r['id'],'category'=>'Supporto'],
        'targets'=>[$target],'originalTargets'=>[$target],
        'roll'=>['passed'=>$passed,'successes'=>$passed ? 5 : 0,'automatic'=>0,'difficulty'=>1]];
    return $target;
}
function resolve_heal(array &$state,array $body=[]): array {
    global $pdo;
    $before = $state;
    $pdo->beginTransaction();
    try {
        $result = pokelar_battle_resolve($pdo,$state,$body+['pendingId'=>'heal','decision'=>'confirm','activateHealing'=>true],'active',1);
        $pdo->commit();
        return $result;
    } catch (Throwable $e) {
        $pdo->rollBack(); $state=$before; throw $e;
    }
}
function rejected(array &$state,array $body=[]): void {
    global $pdo;
    $before=$state;
    $cards=$pdo->query('SELECT hp_current,will_current,status_condition FROM trainer_pokemon ORDER BY id')->fetchAll();
    try { resolve_heal($state,$body); } catch (DomainException $e) {
        check($state===$before,'Failed activation preserves pending state');
        check($pdo->query('SELECT hp_current,will_current,status_condition FROM trainer_pokemon ORDER BY id')->fetchAll()===$cards,'Failed activation changes no vitals');
        return;
    }
    throw new RuntimeException('Activation should have been rejected');
}
foreach ($records as $r) {
    reset_cards(); $state=$base; $target=queue_heal($state,$r['slug']);
    $entry=resolve_heal($state);
    $amount=$r['slug']==='rest' ? 5 : 3;
    check($entry['details']['healing']===$amount && $entry['applied']['after']===2+$amount,'Heal '.$r['slug']);
    check(pokelar_battle_card($pdo,$state,11)['willCurrent']===3,'One Will '.$r['slug']);
    check($state['healing'][$target]===$amount,'Shared round allowance '.$r['slug']);
    check(!isset($state['pending']['heal']),'Pending consumed '.$r['slug']);
    rejected($state); // duplicate resolution cannot heal or charge again
}
echo "PASS: all 12 heals, Will cost, shared counter, duplicate resolution\n";

// Package acceptance vectors H01-H09 and R03, through the real resolver.
foreach (json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v2/05_test_accettazione.json'),true)['cases'] as $case) {
    if (!preg_match('/^H\d+$/D',$case['id']) && $case['id']!=='R03') continue;
    reset_cards(); $state=$base; $s=$case['scenario']; $expected=$case['expected'];
    $target=queue_heal($state,$case['slug'],$s['accuracyPassed'] ?? true);
    if (isset($s['healedRound'])) $state['healing'][$target]=$s['healedRound'];
    if (isset($s['userAbility'])) $state['abilitySelections'][11]['ability']=['nameEn'=>$s['userAbility']];
    if (isset($s['weather'])) $state['effects'][]=['kind'=>'Meteo','name'=>['sun'=>'Sole cocente','rain'=>'Pioggia'][$s['weather']]];
    if (isset($s['terrain'])) $state['effects'][]=['kind'=>'Terreno','name'=>'Campo Erboso'];
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=?,hp_base=?,will_current=? WHERE id=11')->execute([$s['hp'] ?? 2,($s['maxHp'] ?? 14)-3,$s['will'] ?? 4]);
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=?,hp_base=? WHERE id=22')->execute([$s['targetHp'] ?? 2,($s['targetMaxHp'] ?? 14)-3]);
    if ($case['id']==='H08') { rejected($state); echo 'PASS '.$case['id']."\n"; continue; }
    if (!empty($s['groundImmune'])) $pdo->exec("UPDATE trainer_pokemon SET types='Volante' WHERE id=11");
    $entry=resolve_heal($state,empty($s['accuracyPassed']) ? ['decision'=>'fail'] : []);
    $hp=$expected['targetHp'] ?? $expected['hp'] ?? (2+($expected['ordinaryHeal'] ?? 0));
    check(pokelar_battle_card($pdo,$state,$state['participants'][$target]['pokemonId'])['hpCurrent']===$hp,'Acceptance '.$case['id']);
    check(pokelar_battle_card($pdo,$state,11)['willCurrent']===($expected['will'] ?? 3),'Acceptance Will '.$case['id']);
    if (isset($expected['healedRound'])) check(($state['healing'][$target] ?? 0)===$expected['healedRound'],'Acceptance round counter '.$case['id']);
    if ($case['id']==='H09') {
        check(pokelar_battle_ground_immune(pokelar_battle_card($pdo,$state,11))===$expected['groundImmuneDuringEffect'],'Acceptance Roost immunity during effect');
        $state['round']++;
        check(pokelar_battle_ground_immune(pokelar_battle_card($pdo,$state,11))===$expected['groundImmuneAfterExpiry'],'Acceptance Roost immunity after expiry');
    }
    echo 'PASS '.$case['id']."\n";
    if (isset($expected['ordinaryHealRemaining'])) check(max(0,3-($state['healing'][$target] ?? 0))===$expected['ordinaryHealRemaining'],'Complete closes allowance');
}
echo "PASS: acceptance H01-H09, R03\n";

foreach (['morning-sun','synthesis','shore-up'] as $slug) {
    foreach ([''=>3,'Sole cocente'=>5,'Pioggia'=>1,'Tempesta di sabbia'=>1,'Grandine'=>1,'Neve'=>1] as $weather=>$amount) {
        if ($slug==='shore-up') $amount=$weather==='Tempesta di sabbia' ? 5 : 3;
        reset_cards();$state=$base;queue_heal($state,$slug);
        if ($weather) $state['effects'][]=['kind'=>'Meteo','name'=>$weather];
        check(resolve_heal($state)['details']['healing']===$amount,"Weather $slug $weather");
    }
}
foreach ([false,true] as $suppressed) {
    reset_cards();$state=$base;queue_heal($state,'heal-pulse');
    $state['abilitySelections'][11]['ability']=['nameEn'=>'Mega Launcher'];
    if ($suppressed) $state['gasTeams']=['B'];
    $card=pokelar_battle_card($pdo,$state,11);
    $amount=pokelar_battle_has_ability($card,'mega-launcher') ? 5 : 3;
    check($amount===($suppressed ? 3 : 5),'Suppression disables Mega Launcher');
    check(resolve_heal($state)['details']['healing']===$amount,'Live Mega Launcher');
}
reset_cards();$state=$base;queue_heal($state,'heal-pulse');
$state['abilitySelections'][11]['ability']=['nameEn'=>'Pressure'];
$state['abilityOverrides'][11]=[['nameEn'=>'Mega Launcher','isActive'=>true]];
check(resolve_heal($state)['details']['healing']===5,'Legal battle ability replacement used');
echo "PASS: weather matrix, live ability selection/replacement\n";

foreach (['cancel','fail'] as $decision) {
    reset_cards();$state=$base;queue_heal($state,'roost');resolve_heal($state,['decision'=>$decision]);
    check(pokelar_battle_card($pdo,$state,11)['hpCurrent']===2 && pokelar_battle_card($pdo,$state,11)['willCurrent']===4,'No effects on '.$decision);
    check(empty($state['combatEffects']['u']['groundVulnerableUntil']),'No Roost effect on '.$decision);
}
reset_cards();$state=$base;queue_heal($state,'recover',false);rejected($state);
reset_cards();$state=$base;queue_heal($state,'roost');resolve_heal($state,['activateHealing'=>false,'heal'=>999]);
check(pokelar_battle_card($pdo,$state,11)['hpCurrent']===2 && pokelar_battle_card($pdo,$state,11)['willCurrent']===4,'Manual amount cannot activate or duplicate heal');
foreach (['u','a'] as $knockedOut) {
    reset_cards();$state=$base;queue_heal($state,'heal-pulse');
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id='.$state['participants'][$knockedOut]['pokemonId']);rejected($state);
}
reset_cards();$state=$base;queue_heal($state,'recover');$pdo->exec('UPDATE trainer_pokemon SET will_current=0 WHERE id=11');rejected($state);
reset_cards();$state=$base;queue_heal($state,'recover');$state['pending']['heal']['targets']=['a'];$state['pending']['heal']['originalTargets']=['a'];rejected($state);
echo "PASS: failed accuracy, cancellation, no activation, no Will, KO, target validation\n";

foreach (['shield','evade'] as $defense) {
    reset_cards();$state=$base;queue_heal($state,'heal-pulse');
    if ($defense==='shield') $state['combatEffects']['a']['shield']=['name'=>'Protezione','round'=>1];
    else $state['pending']['heal']['responsesByTarget']['a']=['kind'=>'evade','passed'=>true];
    resolve_heal($state);
    check(pokelar_battle_card($pdo,$state,22)['hpCurrent']===2 && pokelar_battle_card($pdo,$state,11)['willCurrent']===4,'No healing or cost through '.$defense);
}
echo "PASS: existing shields and defensive responses block heal activation\n";

foreach (['Vital Spirit','Insomnia','Sweet Veil'] as $ability) {
    reset_cards();$state=$base;queue_heal($state,'rest');$state['abilitySelections'][11]['ability']=['nameEn'=>$ability];rejected($state);
}
reset_cards();$state=$base;queue_heal($state,'rest');$state['abilitySelections'][22]['ability']=['nameEn'=>'Sweet Veil'];rejected($state);
reset_cards();$state=$base;queue_heal($state,'rest');$state['effects'][]=['kind'=>'Terreno','name'=>'Campo Nebbioso'];rejected($state);
reset_cards();$state=$base;queue_heal($state,'rest');$pdo->exec("UPDATE trainer_pokemon SET status_condition='Paralisi' WHERE id=11");
resolve_heal($state,['skipAdditionalEffects'=>true]);
$conditions=pokelar_battle_statuses(pokelar_battle_card($pdo,$state,11)['statusCondition']);
check(in_array('Sonno',$conditions,true) && in_array('Paralisi',$conditions,true),'Rest sleeps once and preserves other conditions');
check(isset($state['conditions']['u']['sleep']),'Rest condition lifecycle registered');
echo "PASS: Rest live immunities, ally veil, terrain, atomic sleep and no unrelated cure\n";

foreach ([['recover',7,7,7,7],['recover',7,6,8,6],['rest',7,7,12,2]] as [$slug,$hp,$lethal,$after,$remaining]) {
    reset_cards();$state=$base;queue_heal($state,$slug);$pdo->exec('UPDATE trainer_pokemon SET hp_current='.$hp.' WHERE id=11');
    $state['combatEffects']['u']['lethalHp']=$lethal;resolve_heal($state);
    check(pokelar_battle_card($pdo,$state,11)['hpCurrent']===$after && $state['combatEffects']['u']['lethalHp']===$remaining,'Lethal wounds '.$slug);
}
reset_cards();$state=$base;queue_heal($state,'recover');$pdo->exec('UPDATE trainer_pokemon SET hp_current=13 WHERE id=11');
check(resolve_heal($state)['details']['healing']===1 && $state['healing']['u']===1,'Only actual HP count');
reset_cards();$state=$base;queue_heal($state,'rest');$pdo->exec('UPDATE trainer_pokemon SET hp_current=13 WHERE id=11');resolve_heal($state);
check($state['healing']['u']===3,'Small complete heal closes ordinary allowance');
$pdo->exec('UPDATE trainer_pokemon SET hp_current=10 WHERE id=11');queue_heal($state,'recover');
check(resolve_heal($state)['details']['healing']===0,'No ordinary heal after complete heal');
echo "PASS: normal/lethal wounds, max HP, actual healing, complete-then-ordinary\n";

reset_cards();$state=$base;queue_heal($state,'rest');$state['healing']['u']=3;
check(resolve_heal($state)['details']['healing']===5 && $state['healing']['u']===8,'Complete heal can exceed an exhausted ordinary allowance');
reset_cards();$state=$base;queue_heal($state,'roost');$pdo->exec('UPDATE trainer_pokemon SET hp_current=14 WHERE id=11');
check(resolve_heal($state)['details']['healing']===0 && $state['healing']['u']===0,'Full HP does not create fictitious healing');
check($state['combatEffects']['u']['groundVulnerableUntil']===1,'Valid Roost activation also grounds at full HP');

reset_cards();$state=$base;queue_heal($state,'roost');$pdo->exec("UPDATE trainer_pokemon SET types='Volante' WHERE id=11");
$state['abilitySelections'][11]['ability']=['nameEn'=>'Levitate'];
check(pokelar_battle_ground_immune(pokelar_battle_card($pdo,$state,11)),'Flying/Levitate initially immune');
resolve_heal($state);$immunity=null;$card=pokelar_battle_card($pdo,$state,11);
check(!pokelar_battle_ground_immune($card) && pokelar_battle_attack_effect(['type'=>'Terra','category'=>'Fisica'],$card,[],$immunity)===0 && $immunity===null,'Roost affects real Ground hit');
$state=json_decode(json_encode($state),true);check(!pokelar_battle_ground_immune(pokelar_battle_card($pdo,$state,11)),'Roost survives state reload');
$state['round']++;$card=pokelar_battle_card($pdo,$state,11);$immunity=null;
check(pokelar_battle_ground_immune($card) && pokelar_battle_attack_effect(['type'=>'Terra','category'=>'Fisica'],$card,[],$immunity)===null,'Roost expires at round boundary');
check($card['types']==='Volante' && pokelar_battle_has_ability($card,'levitate'),'Permanent types and abilities unchanged');
echo "PASS: Roost actual Ground hit, persistence, end-of-round expiry\n";

$valid=$bySlug['recover']['profile'];
$invalid=[];
foreach (['amount'=>-1,'willCost'=>0,'healClass'=>'unknown','recipient'=>'enemy','unexpected'=>true] as $key=>$value) {
    $bad=$valid;$bad['mechanics'][0][$key]=$value;$invalid[]=$bad;
}
$bad=$valid;unset($bad['mechanics'][0]['amount']);$invalid[]=$bad;
$bad=$valid;$bad['mechanics'][]=$bad['mechanics'][0];$invalid[]=$bad;
foreach ([['when'=>['arbitrary'=>true],'amount'=>5,'healClass'=>'complete'],['when'=>['weatherIn'=>'rain'],'amount'=>5,'healClass'=>'complete'],['when'=>['weather'=>'sun'],'amount'=>999,'healClass'=>'complete']] as $override) {
    $bad=$valid;$bad['mechanics'][0]['overrides']=[$override];$invalid[]=$bad;
}
$bad=$bySlug['roost']['profile'];$bad['mechanics'][1]['rounds']=0;$invalid[]=$bad;
$bad=$bySlug['roost']['profile'];array_shift($bad['mechanics']);$invalid[]=$bad;
foreach ($invalid as $bad) check(pokelar_battle_move_mechanics(json_encode($bad))===null,'Malformed heal rejects entire profile');
check(pokelar_battle_move_healing([],['slug'=>'recover','mechanicsProfile'=>null])===3,'Absent/invalid profile keeps legacy fallback');
echo "PASS: strict heal contract and exclusive legacy fallback\n";

// Leave only this family's fixtures ready for the authenticated HTTP lifecycle tests.
reset_cards();$state=$base;
$pdo->prepare("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Healing HTTP','active',?)")->execute([json_encode($state)]);
$pdo->exec('INSERT INTO battle_memberships(battle_id,trainer_id) VALUES(1,1)');
