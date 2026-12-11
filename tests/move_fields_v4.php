<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never { throw new ErrorException($message,0,$severity,$file,$line); });
if (PHP_SAPI !== 'cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void { if (!$ok) throw new RuntimeException($label); }
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Isolated MariaDB only');
$records=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v4/02_profili_meccaniche_v4.json'),true)['records'];
$bySlug=array_column($records,null,'slug');
$cases=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v4/04_test_accettazione.json'),true);
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'T','Test','PG')");
$stats='{"str":4,"dex":3,"vit":3,"spe":4,"ins":5}';
foreach ([11,22,33,44] as $id) $pdo->prepare('INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,will_current,stats_json) VALUES(?,1,?,3,9,4,?)')->execute([$id,'Mon '.$id,$stats]);
foreach ($pdo->query('SELECT id,slug FROM moves ORDER BY id')->fetchAll() as $i=>$r) {
    if(!isset($bySlug[$r['slug']]) && !in_array($r['slug'],['tackle','thunder','earthquake','surf'],true)) continue;
    $bySlug[$r['slug']] ??= $r;
    foreach ([11=>1000,22=>2000] as $pokemon=>$offset) $pdo->prepare('INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared) SELECT ?,?,id,?,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE id=?')->execute([$offset+$r['id'],$pokemon,$i,$r['id']]);
}
function member(string $key,int $id,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>1,'sourceId'=>$id,'kind'=>'pokemon','isPlayer'=>true,'active'=>true,'team'=>$team,'name'=>$key,'modifiers'=>[]];}
$base=['round'=>1,'participants'=>['u'=>member('u',11,'A'),'a'=>member('a',22,'B'),'b'=>member('b',33,'B'),'c'=>member('c',44,'B')],
    'pending'=>[],'effects'=>[],'activeKey'=>null,'abilitySelections'=>[]];
foreach ([11,22,33,44] as $id) $base['abilitySelections'][$id]=['ability'=>['nameEn'=>'Pressure']];
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'V3','active','{}')");
function fresh(): array {
    global $pdo,$base,$stats;
    $pdo->prepare("UPDATE trainer_pokemon SET species_id=NULL,hp_current=12,hp_base=9,will_current=4,status_condition='Sano',types='Normale',held_item_name=NULL,held_item_id=NULL,held_inventory_id=NULL,stats_json=?,happiness=3,battle_profile_json=NULL")->execute([$stats]);
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=11');
    $pdo->exec('DELETE FROM battle_events');
    $state=$base;$state['activeKey']='u';$state['turnSequence']=0;
    $pdo->exec('UPDATE trainer_pokemon SET hp_current=12');
    return $state;
}
function rules(string $slug): array {global $pdo,$bySlug;return pokelar_battle_move_rules($pdo,['moveId'=>$bySlug[$slug]['id']]);}
function queue(array &$state,string $slug,int $damage=4,array $targets=['a']): void {
    global $pdo,$bySlug;
    $id=1000+$bySlug[$slug]['id'];$card=pokelar_battle_card($pdo,$state,11);
    $move=array_values(array_filter($card['moves'],static fn(array $m): bool => $m['id']===$id))[0];
    if ($slug==='dream-eater') $move['category']='Speciale'; // same runtime normalization as submit
    $actionId=bin2hex(random_bytes(6));
    $state['pending']['action']=['id'=>$actionId,'key'=>'u','trainerId'=>1,'kind'=>'move','label'=>$slug,'move'=>$move,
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


function done(string $id): void {echo 'PASS '.$id."\n";}
function cast(array &$s,string $slug,string $target='u',array $choices=[]): void {
    global $pdo;
    pokelar_battle_field_apply($pdo,$s,['id'=>bin2hex(random_bytes(6))],rules($slug),$s['participants']['u'],$s['participants'][$target],$choices);
}
function card(array $s,string $key='u'): array {global $pdo;return pokelar_battle_card($pdo,$s,$s['participants'][$key]['pokemonId']);}
function live(array $s,string $key='u'): array {global $pdo;return pokelar_battle_live_pokemon($pdo,$s,$s['participants'][$key],card($s,$key));}
function tick(array &$s): array {global $pdo;return pokelar_battle_field_tick($pdo,$s,static fn(int $n): array=>array_fill(0,$n,6));}
function next_round(array &$s): void {global $pdo;tick($s);foreach($s['effects'] as $k=>&$r) if($r['rounds']!==null && --$r['rounds']<=0) unset($s['effects'][$k]);unset($r);$s['round']++;$s['healing']=[];pokelar_battle_timing_cleanup($pdo,$s);}
function enter(array &$s,string $key='a',int $face=1): array {global $pdo;$previous=$s['participants'];$previous[$key]['active']=false;return pokelar_battle_entry_hazards($pdo,$s,$previous,static fn(int $n): array=>array_fill(0,$n,$face));}
function type(int $id,string $types): void {global $pdo;$pdo->prepare('UPDATE trainer_pokemon SET types=? WHERE id=?')->execute([$types,$id]);}
function health(int $id,int $hp): void {global $pdo;$pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?')->execute([$hp,$id]);}
function apply_stat(array &$s,string $key,string $stat,int $n): void {pokelar_battle_apply_trait($s,$s['participants'][$key],card($s,$key),$stat,$n,'test',true);}
function move(string $type='normal',string $category='physical'): array {return ['type'=>$type,'category'=>$category,'damageFormula'=>'Forza + 4'];}
function damage(array $s,string $slug,string $target='a'): array {global $pdo;return pokelar_battle_damage($pdo,$s['participants'][$target],move(),['mode'=>'successes','successes'=>10],[],$s,$s['participants']['u'],[],null);}

$s=fresh();cast($s,'rain-dance','u',['environment'=>true]);check(pokelar_battle_weather($s)==='pioggia' && $s['effects']['managed-weather']['rounds']===4,'rain');check(pokelar_battle_environment($s,move('water'),card($s),false)['dice']===1,'water weather');check(pokelar_battle_new_condition_blocked($s,card($s),'majorBurn'),'rain burn');done('W01');
$s=fresh();refused(fn()=>cast($s,'sunny-day'),'unknown sunlight');check(!$s['effects'],'no weather');done('W02');
cast($s,'sunny-day','u',['environment'=>true]);check(pokelar_battle_environment($s,move('fire'),card($s),false)['dice']===1 && pokelar_battle_new_condition_blocked($s,card($s),'freeze'),'sun');done('W03');
foreach(['sandstorm','hail'] as $slug) {$s=fresh();refused(fn()=>cast($s,$slug,'u',['environment'=>false]),'closed weather');}cast($s,'snowscape');check(pokelar_battle_weather($s)==='neve','snow no invented requirement');done('W04');
$s=fresh();cast($s,'sandstorm','u',['environment'=>true]);type(22,'Roccia');$before=hp($s,11);pokelar_battle_end_round_effects($pdo,$s,static fn($n)=>array_fill(0,$n,1));check(hp($s,11)===$before-1 && hp($s,22)===12,'sand exclusions');check(pokelar_battle_environment($s,move(),card($s,'a'),false)['defense']===1,'rock defense');done('W05');
$s=fresh();cast($s,'hail','u',['environment'=>true]);$before=hp($s);pokelar_battle_end_round_effects($pdo,$s,static fn($n)=>array_fill(0,$n,1));check(hp($s)===$before-1,'hail tick');cast($s,'snowscape');type(11,'Ghiaccio');check(pokelar_battle_environment($s,move('ice'),card($s),true)['defense']===1,'snow defense');done('W06');
$s['effects']['managed-weather']['rounds']=2;cast($s,'snowscape');check($s['effects']['managed-weather']['rounds']===2,'weather no renewal');cast($s,'rain-dance','u',['environment'=>true]);check(pokelar_battle_weather($s)==='pioggia','weather replacement');done('W07');
$s=fresh();pokelar_battle_set_weather($s,'Temporale',null,'u');check(!pokelar_battle_set_weather($s,'Neve',4,null),'extreme precedence');$s['airLock']=true;check(!pokelar_battle_set_weather($s,'Desertico',4,null),'air lock');done('W08');
$s=fresh();pokelar_battle_set_weather($s,'Neve',4,null);check(count($s['effects'])===1,'shared future weather setter');done('W09');

$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id IN (11,22)");ability($s,22,'Levitate');cast($s,'electric-terrain');check(card($s)['statusCondition']==='Sano' && card($s,'a')['statusCondition']==='Sonno','electric cure grounded');$dice=pokelar_battle_damage_effect_dice($s,$s['participants']['a'],move('electric'),[],card($s,'a'));check($dice['Terreno']===1,'flying damage bonus');done('T01');
$s=fresh();health(11,5);type(11,'Volante');cast($s,'grassy-terrain','u',['healing'=>true]);$will=card($s)['willCurrent'];tick($s);check(hp($s)===6 && $will===3,'grass heal and one WP');done('T02');
$s=fresh();health(11,5);$s['healing']['u']=3;cast($s,'grassy-terrain','u',['healing'=>true]);tick($s);check(hp($s)===5,'grass cap');$s['round']++;$s['healing']=[];$s['combatEffects']['u']['lethalHp']=7;tick($s);check(hp($s)===5,'lethal no heal');$s['round']++;health(11,0);tick($s);check(hp($s)===0,'no revive');done('T03');
$s=fresh();$pdo->exec('UPDATE trainer_pokemon SET will_current=0 WHERE id=11');refused(fn()=>cast($s,'grassy-terrain','u',['healing'=>true]),'no free heal');cast($s,'grassy-terrain');check(empty($s['effects']['managed-terrain']['healingActive']) && card($s)['willCurrent']===0,'declined healing');done('T04');
$s=fresh();ability($s,11,'Levitate');$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno, Paralisi' WHERE id=11");cast($s,'misty-terrain');check(card($s)['statusCondition']==='Sano' && pokelar_battle_new_condition_blocked($s,card($s),'sleep'),'mist all');done('T05');
$rules=['power'=>4];$m=move('dragon');check(pokelar_battle_damage_base($s,$m,$rules,card($s))===4,'dragon zero power not entire pool');done('T06');
$s=fresh();cast($s,'psychic-terrain');refused(fn()=>pokelar_battle_reaction_target($pdo,$s,$s['participants']['u'],['reaction'=>'Reazione 1'],move(),['a']),'psychic reaction');ability($s,11,'Levitate');pokelar_battle_reaction_target($pdo,$s,$s['participants']['u'],['reaction'=>'Reazione tardiva 1'],move(),['a']);done('T07');
$s['effects']['managed-terrain']['rounds']=2;cast($s,'psychic-terrain');check($s['effects']['managed-terrain']['rounds']===2,'terrain no renewal');cast($s,'electric-terrain');check(pokelar_battle_terrain_type($s)==='electric' && count($s['effects'])===1,'terrain replace');done('T08');
$s=fresh();health(11,2);cast($s,'grassy-terrain','u',['healing'=>true]);$s['effects']['managed-terrain']['rounds']=1;next_round($s);check(hp($s)===3 && pokelar_battle_terrain_type($s)===null,'final tick before expire');tick($s);check(hp($s)===3,'no tick after expiry');done('T09');

$s=fresh();cast($s,'spikes','a');check(hp($s,22)===12,'no immediate hazard');enter($s);check(hp($s,22)===11,'entry spikes');done('H01');
$s=fresh();cast($s,'spikes','a');cast($s,'spikes','a');ability($s,22,'Levitate');enter($s);check(hp($s,22)===12 && count($s['effects'])===1,'hazard immunity no stack');done('H02');
foreach([1=>'poison',6=>'toxic'] as $face=>$kind) {$s=fresh();cast($s,'toxic-spikes','a');enter($s,'a',$face);check(in_array($kind,array_map('pokelar_battle_status_key',pokelar_battle_statuses(card($s,'a')['statusCondition'])),true),'toxic chance');}done('H03');
$s=fresh();$s['effects']['toxic-spikes:B']=['key'=>'toxic-spikes:B','kind'=>'Pericolo','name'=>'Mantossina','team'=>'B','rounds'=>null];cast($s,'toxic-spikes','a');check(count($s['effects'])===1,'debris common identity');done('H04');
$s=fresh();cast($s,'stealth-rock','a');type(22,'Volante');ability($s,22,'Levitate');enter($s);check(hp($s,22)===10,'rock hits ground immune with type');done('H05');
$s=fresh();cast($s,'sticky-web','a');enter($s);check(live($s,'a')['stats']['dex']===2,'web dex');ability($s,33,'Levitate');enter($s,'b');check(live($s,'b')['stats']['dex']===3,'web exemption');done('H06');
$s=fresh();cast($s,'spikes','a');cast($s,'toxic-spikes','a');health(22,1);enter($s);check(hp($s,22)===0 && card($s,'a')['statusCondition']==='Sano','hazards stop KO');done('H07');
$s=fresh();cast($s,'spikes','a');enter($s);$before=hp($s,22);pokelar_battle_entry_hazards($pdo,$s,$s['participants']);check(hp($s,22)===$before,'refresh no entry');enter($s);check(hp($s,22)===$before-1,'reentry new generation');$previous=$s['participants'];$s['participants']['a']['pokemonId']=33;pokelar_battle_entry_hazards($pdo,$s,$previous);check(hp($s,33)===11,'slot reuse entry');done('H08');
$s=fresh();cast($s,'grass-pledge','a');cast($s,'sticky-web','a');enter($s,'a');enter($s,'u');check(live($s,'a')['stats']['dex']===2 && live($s)['stats']['dex']===2,'global pledge max sign');done('H09');

$s=fresh();cast($s,'reflect');cast($s,'light-screen');check(pokelar_battle_screen_reduction($s,move(),$s['participants']['u'])===1 && pokelar_battle_screen_reduction($s,move('normal','special'),$s['participants']['u'])===1,'category reduction');done('F01');
$s=fresh();cast($s,'aurora-veil');check(!$s['effects'],'aurora requirement');done('F02');
cast($s,'snowscape');cast($s,'aurora-veil');cast($s,'reflect');cast($s,'rain-dance','u',['environment'=>true]);check(pokelar_battle_screen_reduction($s,move(),$s['participants']['u'])===1 && isset($s['effects']['aurora-veil:A']),'veil no stack and persists');done('F03');
$s['effects']['reflect:A']['rounds']=1;cast($s,'reflect');check($s['effects']['reflect:A']['rounds']===1,'reflect no renewal');next_round($s);check(!isset($s['effects']['reflect:A']),'reflect expires');done('F04');
$s=fresh();$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=11");cast($s,'safeguard');check(card($s)['statusCondition']==='Sonno' && pokelar_battle_new_condition_blocked($s,card($s),'poison'),'safeguard preserves old');done('F05');
check(pokelar_battle_bypasses_protection([],move(),['properties_text'=>'Sonora'],true),'sound bypass');$immune=null;$target=card($s);$target['abilities']=[['nameEn'=>'Soundproof','isActive'=>true]];check(pokelar_battle_attack_effect(move(),$target,[],$immune,['properties_text'=>'Sonora'])===null,'soundproof respected');done('F06');
$s['terrainSuppressed']=true;check(pokelar_battle_screen_reduction($s,move(),$s['participants']['u'])===0 && !pokelar_battle_new_condition_blocked($s,card($s),'poison'),'suppression');check(pokelar_battle_bypasses_protection(['abilities'=>[['nameEn'=>'Infiltrator','isActive'=>true]]],move(),[],true),'infiltrator');done('F07');

$s=fresh();cast($s,'gravity');ability($s,11,'Levitate');check(!pokelar_battle_ground_immune(card($s)),'gravity immunity');$r=pokelar_battle_accuracy(['mode'=>'successes','successes'=>3,'jumpFly'=>true],1,$s,$s['participants']['u'],card($s),[],move());check($r['difficulty']===3,'gravity jump difficulty');done('E01');
$r=pokelar_battle_accuracy(['mode'=>'successes','successes'=>1,'jumpFly'=>false],1,$s,$s['participants']['u'],card($s),[],move('flying'));check($r['difficulty']===1,'not type classification');refused(fn()=>pokelar_battle_accuracy(['mode'=>'successes','successes'=>3],1,$s,$s['participants']['u'],card($s),[],move()),'unknown gravity');done('E02');
$s=fresh();$s['participants']['u']['initiative']=8;$s['participants']['a']['initiative']=2;cast($s,'trick-room');check(array_search('a',pokelar_battle_turn_order($s['participants'],true))<array_search('u',pokelar_battle_turn_order($s['participants'],true)) && $s['participants']['u']['initiative']===8,'room reverses values unchanged');done('E03');
$s=fresh();$before=live($s)['derived']['defense'];apply_stat($s,'u','defense',1);cast($s,'wonder-room');check(live($s)['derived']['defense']===$before+1+2,'wonder basis preserving buff');unset($s['effects']['wonder-room']);check(live($s)['derived']['defense']===$before+1,'wonder restore');done('E04');
$s=fresh();apply_stat($s,'u','dex',2);cast($s,'tailwind');check(live($s)['stats']['dex']===5,'tailwind no stack');$s['participants']['b']['team']='A';check(live($s,'b')['stats']['dex']===5,'tailwind new entrant');done('E05');
unset($s['effects']['tailwind:A']);check(live($s)['stats']['dex']===5 && live($s,'b')['stats']['dex']===3,'only overlay removed');done('E06');
$s=fresh();apply_stat($s,'a','dex',-1);cast($s,'mist','a');apply_stat($s,'a','dex',-2);check(live($s,'a')['stats']['dex']===2,'mist retains old prevents new');done('E07');
$s=fresh();$s['effects']['v3-block']=['key'=>'v3-block','kind'=>'Blocco','name'=>'V3','team'=>'B','rounds'=>null];cast($s,'fairy-lock');check(pokelar_battle_cannot_switch($pdo,$s,$s['participants']['u'])==='Blocco Fatato','fairy lock all');next_round($s);check(isset($s['effects']['v3-block']) && pokelar_battle_cannot_switch($pdo,$s,$s['participants']['u'])===null,'only fairy expiry');done('E08');
$s=fresh();cast($s,'ion-deluge');check(pokelar_battle_effective_move($s,move(),[],card($s))['type']==='electric','ion damage');check(pokelar_battle_effective_move($s,move('normal','Supporto'),[],card($s))['type']==='normal','ion no support');done('E09');
foreach(['mud-sport'=>'electric','water-sport'=>'fire'] as $slug=>$type) {$s=fresh();cast($s,$slug);check(pokelar_battle_damage_base($s,move($type),['power'=>4],card($s))===4,'power suppression');}done('E10');
$s=fresh();cast($s,'water-pledge');check(count(pokelar_battle_opportunity(3,card($s),[],true,true))===5,'pledge chance once');ability($s,11,'Serene Grace');check(count(pokelar_battle_opportunity(3,card($s),[],true,true))===7,'grace plus pledge');check(pokelar_battle_opportunity(0,card($s),[],true,true)===[],'certain remains certain');ability($s,22,'Shield Dust');check(pokelar_battle_opportunity(3,card($s),card($s,'a'),true,true)===[],'dust');done('E11');
$s=fresh();cast($s,'after-you','a');cast($s,'after-you','b');check(!isset($s['participants']['a']['turnOrder']) && pokelar_battle_turn_order($s['participants'])[0]==='b','placement restore');cast($s,'quash','a');$s['participants']['a']['active']=false;pokelar_battle_field_cleanup($pdo,$s);check(isset($s['participants']['a']['fieldPlacement']),'quash persists');cast($s,'trick-room');refused(fn()=>cast($s,'after-you','c'),'room conflict guided');done('E12');
$s=fresh();cast($s,'reflect');cast($s,'spikes','a');cast($s,'electric-terrain');cast($s,'snowscape');$s['rechargeDebts'][11]=[2=>1];cast($s,'defog');check(array_keys($s['effects'])===['managed-weather'] && $s['rechargeDebts'][11][2]===1,'defog categories only');done('C01');
$s=fresh();$s['combatEffects']['u']['ongoingDamage']=['rule'=>[]];$s['effects']['linked']=['key'=>'linked','kind'=>'Blocco','name'=>'linked','team'=>'A','rounds'=>4,'timingBlock'=>true,'linkedTarget'=>'u'];$s['effects']['other']=['key'=>'other','kind'=>'Blocco','name'=>'other','team'=>'A','rounds'=>null];cast($s,'rapid-spin','a');check(!isset($s['combatEffects']['u']['ongoingDamage'],$s['effects']['linked']) && isset($s['effects']['other']),'spin linked only');$p=['id'=>'spin','move'=>move(),'profileResolved'=>[]];pokelar_battle_resolve_profile($pdo,$s,$p,rules('rapid-spin'),$s['participants']['u'],$s['participants']['a']);check(live($s)['stats']['dex']===4,'spin self buff');done('C02');
$s=fresh();pokelar_battle_field_apply($pdo,$s,['id'=>'enemy-spikes'],rules('spikes'),$s['participants']['a'],$s['participants']['u']);$pending=['id'=>'mortal','move'=>move(),'profileResolved'=>[]];foreach(['a','b'] as $key) pokelar_battle_resolve_profile($pdo,$s,$pending,rules('mortal-spin'),$s['participants']['u'],$s['participants'][$key]);cast($s,'mortal-spin','a');check(card($s,'a')['statusCondition']!=='Sano' && card($s,'b')['statusCondition']!=='Sano' && !$s['effects'],'mortal all targets one clear');done('C03');
$s=fresh();cast($s,'substitute');cast($s,'spikes','a');cast($s,'reflect');cast($s,'tidy-up');check(pokelar_battle_substitute_key($s,$s['participants']['u'])===null && count($s['effects'])===1 && isset($s['effects']['reflect:A']),'tidy category');$p=['id'=>'tidy','move'=>move(),'profileResolved'=>[]];pokelar_battle_resolve_profile($pdo,$s,$p,rules('tidy-up'),$s['participants']['u'],$s['participants']['u']);check(live($s)['stats']['str']===5 && live($s)['stats']['dex']===4,'tidy buffs');done('C04');
$s=fresh();cast($s,'electric-terrain');cast($s,'ice-spinner','a');check(pokelar_battle_terrain_type($s)===null,'ice terrain removal');cast($s,'electric-terrain');cast($s,'steel-roller','a');check(pokelar_battle_terrain_type($s)===null,'steel terrain removal');done('C05');
$s=fresh();$source=$s['participants']['u'];$source['team']='B';pokelar_battle_field_apply($pdo,$s,['id'=>'reflect'],rules('reflect'),$source,$s['participants']['a']);$r=rules('brick-break');$local=$s;$m=move();$m['fieldBreakDice']=2;pokelar_battle_field_remove($local,pokelar_battle_mechanics($r,'fieldRemove')[0],$s['participants']['u'],$s['participants']['a']);check(pokelar_battle_screen_reduction($local,$m,$s['participants']['a'])===0 && pokelar_battle_damage_effect_dice($s,$source,$m,$r,card($s))['Breccia']===2,'brick preview');cast($s,'brick-break','a');check(!$s['effects'],'brick confirmed removal');done('C06');
$s=fresh();cast($s,'reflect');$snapshot=$s;pokelar_battle_screen_reduction($s,move(),$s['participants']['u']);check($s===$snapshot,'preview no mutation');queue($s,'brick-break',1);resolve($s,['decision'=>'fail']);check(isset($s['effects']['reflect:A']),'failed removal no effect');done('C07');
$s=fresh();cast($s,'reflect');cast($s,'substitute');$s['combatEffects']['u']['shield']=['round'=>1,'name'=>'Protezione'];$source=$s['participants']['a'];pokelar_battle_field_remove($s,pokelar_battle_mechanics(rules('psychic-fangs'),'fieldRemove')[0],$source,$s['participants']['u']);check(!isset($s['effects']['reflect:A']) && pokelar_battle_substitute_key($s,$s['participants']['u'])!==null && isset($s['combatEffects']['u']['shield']),'fangs only forcefields');done('C08');
$s=fresh();cast($s,'reflect');cast($s,'spikes','a');cast($s,'grassy-terrain','u',['healing'=>true]);$s['effects']['reflect:A']['rounds']=1;cast($s,'court-change','a');check($s['effects']['reflect:B']['rounds']===1 && isset($s['effects']['spikes:A']) && $s['effects']['managed-terrain']['team']==='B','atomic side swap');done('C09');
$s=fresh();apply_stat($s,'u','str',2);apply_stat($s,'a','dex',-1);$pdo->exec("UPDATE trainer_pokemon SET status_condition='Sonno' WHERE id=11");cast($s,'clear-smog','a');check(live($s,'a')['stats']['dex']===3 && live($s)['stats']['str']===6,'clear target');cast($s,'haze');check(live($s)['stats']['str']===4 && card($s)['statusCondition']==='Sonno','haze no permanent/status');done('C10');
$s=fresh();cast($s,'electric-terrain');refused(fn()=>cast($s,'rapid-spin','a'),'global terrain choice');cast($s,'rapid-spin','a',['removeGlobalTerrain'=>true]);check(!$s['effects'],'confirmed global removal');done('C11');

$s=fresh();foreach(['a','b'] as $key) cast($s,'wide-guard',$key);foreach(['a','b'] as $key) check(pokelar_battle_profile_shield($s,$key,move(),[])===['reduction'=>3,'negate'=>true],'wide recipients');done('S01');
$s=fresh();cast($s,'quick-guard','a');check(pokelar_battle_profile_shield($s,'a',move(),['properties_text'=>'Precedenza'])===['reduction'=>3,'negate'=>false],'priority separate');check(pokelar_battle_profile_shield($s,'a',move(),['reaction'=>'Reazione tardiva 1'])===['reduction'=>0,'negate'=>true],'reaction separate');done('S02');
$s=fresh();cast($s,'crafty-shield','a');check(pokelar_battle_profile_shield($s,'a',move(),[])===['reduction'=>0,'negate'=>true],'crafty');done('S03');
$s=fresh();cast($s,'mat-block','a');check(pokelar_battle_profile_shield($s,'a',move(),[])===['reduction'=>3,'negate'=>false],'mat');done('S04');
$s=fresh();$r=rules('wide-guard');check(pokelar_battle_shield_attempt($s,'u',$r)===0,'first shield');refused(fn()=>pokelar_battle_shield_attempt($s,'u',$r),'one shield round');$s['round']=2;check(pokelar_battle_shield_attempt($s,'u',$r)===2,'consecutive2');$s['round']=3;check(pokelar_battle_shield_attempt($s,'u',$r)===4,'consecutive4');$s['round']=5;check(pokelar_battle_shield_attempt($s,'u',$r)===0,'pause reset');done('S05');
$s=fresh();health(11,6);apply_stat($s,'u','defense',2);$def=live($s)['derived']['defense'];$max=card($s)['hpMax'];cast($s,'substitute');$key=pokelar_battle_substitute_key($s,$s['participants']['u']);check(hp($s)===4 && $s['effects'][$key]['hp']===2 && $s['effects'][$key]['defenses']['defense']===$def && card($s)['hpMax']===$max,'substitute snapshot cost');done('S06');
$s=fresh();cast($s,'substitute');$key=pokelar_battle_substitute_key($s,$s['participants']['u']);pokelar_battle_edit_condition($pdo,$s,$s['participants']['u'],['condition'=>'burn']);check(card($s)['statusCondition']!=='Sano' && $s['effects'][$key]['hp']===2,'environment status real pokemon');done('S07');
$before=$s['effects'][$key]['defenses'];apply_stat($s,'u','defense',3);check($s['effects'][$key]['defenses']===$before,'snapshot immutable');$impact=pokelar_battle_damage_substitute($s,$key,3);check($impact['after']===0 && hp($s)>0,'decoy no overflow');check(pokelar_battle_bypasses_protection([],move(),['properties_text'=>'Sonora'],true),'sound bypass decoy');done('S08');
$s=fresh();health(11,2);refused(fn()=>cast($s,'substitute'),'no free KO decoy');health(11,8);cast($s,'substitute');refused(fn()=>cast($s,'substitute'),'existing decoy guided');check(hp($s)===6,'no second charge');done('S09');

foreach(['thunder','hurricane'] as $slug) {$s=fresh();$r=rules($slug);check(pokelar_battle_printed_accuracy_penalty($s,$r)===2,'neutral2');pokelar_battle_set_weather($s,'Pioggia',4,null);check(pokelar_battle_printed_accuracy_penalty($s,$r)===0,'rain0');pokelar_battle_set_weather($s,'Sole Cocente',4,null);check(pokelar_battle_printed_accuracy_penalty($s,$r)===4,'sun4');}done('M01');
$s=fresh();cast($s,'snowscape');$r=rules('blizzard');$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>0],3,$s,$s['participants']['u'],card($s),$r,move('ice','special'));check(!$roll['passed'] && $roll['automatic']===0,'Blizzard still needs accuracy successes');done('M02');
$charge=json_decode(file_get_contents(__DIR__.'/../packages/mosse-v2-v3/v3/02_profili_meccaniche_v3.json'),true)['records'];$fly=array_values(array_filter($charge,static fn($r)=>$r['slug']==='fly'))[0];$s['combatEffects']['a']['charge']=['rule'=>$fly['profile']['mechanics'][0],'slug'=>'fly'];check(pokelar_battle_charge_access($s,$s['participants']['a'],rules('thunder')),'v3 airborne vulnerability');done('M03');
$s=fresh();cast($s,'electric-terrain');$r=rules('terrain-pulse');$m=pokelar_battle_effective_move($s,move(),$r,card($s));$dice=pokelar_battle_damage_effect_dice($s,$s['participants']['u'],$m,$r,card($s));check($m['type']==='electric' && $dice['Ondacampo']===2 && $dice['Terreno']===1,'pulse plus ordinary');$s['effects']=[];check(pokelar_battle_effective_move($s,move(),$r,card($s))['type']==='normal','pulse no terrain');done('M04');
$s=fresh();cast($s,'grassy-terrain');check(pokelar_battle_reaction_with_ability(rules('grassy-glide'),move('grass'),card($s))['reaction']==='Reazione 1','glide terrain reaction');$s['effects']=[];check(empty(pokelar_battle_reaction_with_ability(rules('grassy-glide'),move('grass'),card($s))['reaction']),'glide no reaction');done('M05');
$s=fresh();cast($s,'snowscape');$s['combatEffects']['u']['damageThisTurn'][22]=['round'=>1,'turn'=>0];check(array_sum(pokelar_battle_mechanic_damage_dice(rules('avalanche'),$s,card($s),card($s,'a')))===4,'avalanche both');$s['turnSequence']=1;check(array_sum(pokelar_battle_mechanic_damage_dice(rules('avalanche'),$s,card($s),card($s,'a')))===2,'avalanche old turn excluded');done('M06');
$s=fresh();$source=$s['participants']['u'];$target=$s['participants']['a'];foreach(['protect','detect','feint','follow-me','rage-powder','helping-hand'] as $slug) check(pokelar_battle_apply_move_effect($s,[],['slug'=>$slug,'name_it'=>$slug],$source,$target)!==null || $slug==='feint','legacy handler '.$slug);pokelar_battle_set_weather($s,'Pioggia',4,null);check(pokelar_battle_effective_move($s,move(),['slug'=>'weather-ball'])['type']==='water','weatherball legacy');done('M07');

// Exercise the real confirmed/cancelled/failed resolution path for every installed profile.
foreach($records as $record) {
    $s=fresh();$slug=$record['slug'];$target=$record['target']==='Chi la usa' || in_array($record['family'],['meteo','terreni','campi_di_forza'],true) ? 'u' : 'a';
    if($slug==='spotlight') $s['participants']['a']['team']='A';
    if($slug==='aurora-veil') cast($s,'snowscape');
    if($slug==='steel-roller') cast($s,'electric-terrain');
    foreach(['cancel','fail'] as $decision) {queue($s,$slug,1,[$target]);$before=$s['effects'];resolve($s,['decision'=>$decision]);check($s['effects']===$before,'no field on '.$decision.' '.$slug);}
    queue($s,$slug,1,[$target]);resolve($s,['fieldChoices'=>['environment'=>true,'healing'=>true,'seed'=>true,'removeGlobalTerrain'=>true,'placementOverridesRoom'=>true]]);
    check(!isset($s['pending']['action']),'resolved '.$slug);
    refused(fn()=>resolve($s),'duplicate '.$slug);
    check(rules($slug)['mechanicsProfile']===$record['profile'],'strict contract '.$slug);
}
done('G01');
$s=fresh();cast($s,'fire-pledge','a');$before=hp($s,22);tick($s);$after=hp($s,22);$s=json_decode(json_encode($s),true);tick($s);check(hp($s,22)===$after && $after===$before-2,'reload no duplicate tick');for($i=0;$i<4;$i++)next_round($s);check(!pokelar_battle_field_has($s,'periodicDamage'),'regular expiry');done('G02');
foreach(['sky-drop','electro-shot','shadow-force','magma-storm','lucky-chant','snatch','magic-coat','glitzy-glow','baddy-bad','nature-s-power','secret-power','ingrain'] as $slug) check(!isset($bySlug[$slug]),'excluded untouched');check(count($records)===55 && count(array_filter($records,static fn($r)=>$r['added_profile']!==null))===7,'package exact counts');done('G05');
$s=fresh();refused(fn()=>cast($s,'rain-dance'),'unknown requires choice');check(isset(pokelar_battle_field_choices(rules('rain-dance'))['environment']),'usable weather choice');check(isset(pokelar_battle_field_choices(rules('substitute'))['replaceDecoy']),'usable decoy choice');done('G06');

$s=fresh();ability($s,33,'Levitate');cast($s,'fire-pledge','a');cast($s,'fire-pledge','b');check(count($s['effects'])===1,'global fire one record');tick($s);check(hp($s)===10 && hp($s,22)===10 && hp($s,33)===12,'fire all valid');done('AP01');
$s=fresh();type(22,'Acqua');ability($s,33,'Flash Fire');cast($s,'fire-pledge','a');tick($s);check(hp($s,22)===11 && hp($s,33)===12,'fire type modifiers and immunity');done('AP02');
$s=fresh();cast($s,'fire-pledge','a');$s['effects']['fire-pledge']['rounds']=2;cast($s,'fire-pledge','a');cast($s,'court-change','a');check($s['effects']['fire-pledge']['rounds']===2 && $s['effects']['fire-pledge']['team']==='','fire no renew/transfer');next_round($s);next_round($s);check(!isset($s['effects']['fire-pledge']),'fire expires');done('AP03');
$s=fresh();cast($s,'leech-seed','a',['seed'=>true]);check(card($s)['willCurrent']===3 && isset($s['effects']['leech-seed:a']),'seed valid activation');cast($s,'leech-seed','a',['seed'=>true]);check(card($s)['willCurrent']===3,'seed no duplicate payment');type(33,'Erba');cast($s,'leech-seed','b',['seed'=>true]);check(!isset($s['effects']['leech-seed:b']),'grass immune');done('AP04');
$s=fresh();health(11,4);$s['healing']['u']=2;cast($s,'leech-seed','a',['seed'=>true]);tick($s);check(hp($s)===5 && hp($s,22)===10,'seed actual capped heal');$s['round']++;ability($s,22,'Liquid Ooze');$before=hp($s);tick($s);check(hp($s)===$before-2 && empty($s['combatEffects']['a']['oozeSeed']),'ooze one replacement');done('AP05');
$s=fresh();health(11,4);cast($s,'leech-seed','a',['seed'=>true]);$s['participants']['u']['active']=false;tick($s);check(hp($s)===4 && hp($s,22)===10,'absent source damage continues');$s['round']++;$s['participants']['u']['active']=true;tick($s);check(hp($s)===6,'source reentry heals');$s['round']++;health(11,0);tick($s);check(hp($s)===0,'KO source no revive');done('AP06');
$s=fresh();cast($s,'leech-seed','a',['seed'=>true]);$s['participants']['a']['active']=false;pokelar_battle_field_cleanup($pdo,$s);check(!isset($s['effects']['leech-seed:a']),'target withdraw removes');$s['participants']['a']['active']=true;cast($s,'leech-seed','u',['seed'=>true]);cast($s,'rapid-spin','a');check(!isset($s['effects']['leech-seed:u']),'spin seed cleanup');done('AP07');
$s=fresh();$s['participants']['a']['team']='A';cast($s,'spotlight','a');$source=$s['participants']['b'];$redirect=pokelar_battle_redirect_targets($pdo,$s,$source,move(),['target'=>'Un bersaglio'],['u']);check($redirect===['a'] && rules('spotlight')['reaction']==='Reazione 3','spotlight ally reaction3');done('AP08');
check(pokelar_battle_redirect_targets($pdo,$s,$source,move(),['target'=>'Tutti gli avversari'],['u','a'])===['u','a'],'area not redirect');$s['participants']['a']['active']=false;check(pokelar_battle_redirect_targets($pdo,$s,$source,move(),['target'=>'Un bersaglio'],['u'])===['u'],'absent no redirect');done('AP09');
$s=fresh();$s['participants']['a']['team']='A';cast($s,'spotlight','a');$s['round']++;$source=$s['participants']['b'];check(pokelar_battle_redirect_targets($pdo,$s,$source,move(),['target'=>'Un bersaglio'],['u'])===['u'],'spotlight expires round');done('AP10');

// Boundary checks beyond the 89 named vectors: real damage preview/confirmation and held-item hooks.
$s=fresh();$enemy=$s['participants']['a'];pokelar_battle_field_apply($pdo,$s,['id'=>'enemy-screen'],rules('reflect'),$enemy,$enemy);
queue($s,'brick-break',1);$m=$s['pending']['action']['move'];$before=$s['effects'];
$staged=pokelar_battle_damage($pdo,$s['participants']['a'],$m,['mode'=>'successes','successes'=>3],[],$s,$s['participants']['u']);
check($staged['details']['screenReduction']===0 && ($staged['details']['poolModifiers']['Breccia'] ?? 0)===2 && $s['effects']===$before,'real brick preview zero writes');
$s['pending']['action']['damageByTarget']['a']=$staged;resolve($s);check(!isset($s['effects']['reflect:B']),'real brick confirmed removes');
$s=fresh();$boots=array_values(array_filter(json_decode(file_get_contents(__DIR__.'/fixtures/items_v4/02_profili_v4.json'),true)['items'],static fn($r)=>$r['id']===112))[0];
$pdo->prepare('INSERT INTO items(id,slug,name,effect_definitions_json) VALUES(112,?,?,?)')->execute([$boots['slug'],$boots['name'],json_encode($boots['profile'])]);
$pdo->exec("UPDATE trainer_pokemon SET held_item_id=112,held_item_name='Scarponi Robusti' WHERE id=22");
foreach(['spikes','toxic-spikes','stealth-rock','sticky-web'] as $slug)cast($s,$slug,'a');enter($s,'a',6);check(hp($s,22)===12 && card($s,'a')['statusCondition']==='Sano' && live($s,'a')['stats']['dex']===3,'boots all four hazards');
$s=fresh();cast($s,'gravity');ability($s,22,'Earth Eater');
$impact=pokelar_battle_damage($pdo,$s['participants']['a'],move('ground'),['mode'=>'successes','successes'=>3],[],$s,$s['participants']['u']);
check($impact['details']['abilityImmunity']==='Mangiaterra','I01 Earth Eater absorbs under Gravity');
$s=fresh();cast($s,'ion-deluge');ability($s,11,'Normalize');
check(pokelar_battle_effective_move($s,move('fire'),[],card($s))['type']==='electric','I02 Normalize before field conversion');
ability($s,11,'Pixilate');check(pokelar_battle_effective_move($s,move('normal'),[],card($s))['type']==='fairy','I02 Fairy remains Fairy');
$s=fresh();cast($s,'leech-seed','a',['seed'=>true]);$seed=$s['effects']['leech-seed:a'];
$second=$s['participants']['b'];$second['team']=$s['participants']['u']['team'];$s['participants']['b']=$second;
pokelar_battle_field_apply($pdo,$s,['id'=>'second-seed'],rules('leech-seed'),$second,$s['participants']['a'],['seed'=>true]);
check($s['effects']['leech-seed:a']===$seed,'I03 first source retained');
$s=fresh();cast($s,'fire-pledge','a');cast($s,'leech-seed','a',['seed'=>true]);$s['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$s);check(!$s['effects'],'scene close removes all v4 records');
$s=fresh();health(11,4);ability($s,11,'Magic Guard');ability($s,22,'Liquid Ooze');cast($s,'leech-seed','a',['seed'=>true]);tick($s);check(hp($s)===4 && hp($s,22)===10,'seed uses common Melma immunity replacement');
echo "PASS additional V4 boundaries: real barrier damage preview/confirmation, Boots, approved V4 interactions, scene cleanup, Melma immunities\n";

$s=fresh();$pdo->exec('UPDATE trainer_pokemon SET will_current=0 WHERE id=11');refused(fn()=>cast($s,'leech-seed','a',['seed'=>true]),'seed insufficient WP');check(!$s['effects'],'no unpaid seed');
$s=fresh();pokelar_battle_create_substitute($pdo,$s,$s['participants']['a'],$s['participants']['a']);$before=hp($s,22);queue($s,'mortal-spin',1);resolve($s);check(hp($s,22)===$before && card($s,'a')['statusCondition']==='Sano','decoy absorbs move and certain added poison');
queue($s,'leech-seed',0);$wp=card($s)['willCurrent'];resolve($s,['fieldChoices'=>['seed'=>true]]);check(card($s)['willCurrent']===$wp && !isset($s['effects']['leech-seed:a']),'decoy blocks support without WP');
$s=fresh();$s['participants']['a']['team']='A';cast($s,'spotlight','a');$s['combatEffects']['u']['redirect']=['round'=>1,'slug'=>'follow-me'];$enemy=$s['participants']['b'];check(pokelar_battle_redirect_targets($pdo,$s,$enemy,move(),['target'=>'Un bersaglio'],['a'])===['a'],'Master selects a legal concurrent redirect using existing target control');
echo "PASS additional V4 activation guards: seed WP, substitute support/added effects, selectable concurrent redirection\n";

$s=fresh();cast($s,'snowscape');health(11,1);$r=rules('blizzard');$m=move('ice','special');$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>0],3,$s,$s['participants']['u'],card($s),$r,$m);check(!$roll['passed'] && $roll['automatic']===0,'Never Miss preserves pain and accuracy threshold');
$s=fresh();cast($s,'grassy-terrain','u',['healing'=>true]);$s['effects']['managed-terrain']['team']='B';refused(fn()=>cast($s,'rapid-spin','a'),'global grass cleanup requires Master even when heal belongs to other side');cast($s,'rapid-spin','a',['removeGlobalTerrain'=>true]);check(!$s['effects'],'confirmed cleanup global grass');
echo "PASS additional V4 weather/terrain boundaries: Never Miss with pain, global terrain cleanup across healing sides\n";

foreach (['water-sport'=>['fire','Speciale + 2',3], 'mud-sport'=>['electric','Speciale + 4',6],
    'misty-terrain'=>['dragon','Forza + 4',3]] as $fieldSlug=>[$type,$formula,$power]) {
    $s=fresh();cast($s,$fieldSlug);
    $m=move($type);$m['damageFormula']=$formula;
    check(pokelar_battle_damage_base($s,$m,['power'=>$power],card($s))===4,'Power suppression uses formula constant, not catalogue column '.$fieldSlug);
    $m['damageFormula']='Speciale + Potenza';
    check(pokelar_battle_damage_base($s,$m,['power'=>$power],card($s))===4,'Power suppression handles symbolic power '.$fieldSlug);
}
echo "PASS BUG-03 mismatched formula power and symbolic power in Water Sport, Mud Sport and Misty Terrain\n";
foreach (['grandine','neve'] as $weather) {
    $s=fresh();pokelar_battle_set_weather($s,$weather,4,'u');$r=rules('blizzard');
    $m=pokelar_battle_effective_move($s,move('ice','special'),$r,card($s));
    check(!empty($m['weatherNeverMiss']) && pokelar_battle_printed_accuracy_penalty($s,$r)===0,'Blizzard weather removes printed penalty');
    $m['moveId']=$bySlug['blizzard']['id'];
    $m['abilityCannotEvade']=$m['weatherNeverMiss'];
    $options=pokelar_battle_defense_options($pdo,$m);
    check(!in_array('evade',$options,true) && in_array('specialClash',$options,true),'Never Miss forbids dodge and preserves clash');
    $roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>3],3,$s,$s['participants']['u'],card($s),$r,$m);
    check($roll['passed'] && $roll['automatic']===0,'Blizzard passes only with actual successes');
}
foreach (['water-sport'=>['heat-wave','temper-flare'],'mud-sport'=>['electro-shot']] as $field=>$slugs) {
    foreach ($slugs as $slug) {
        $row=$pdo->query("SELECT * FROM moves WHERE slug='$slug'")->fetch();
        $s=fresh();cast($s,$field);
        $m=['type'=>$row['move_type'],'damageFormula'=>$row['damage_formula']];
        check(pokelar_battle_damage_base($s,$m,['power'=>$row['power']],card($s))===4,'Power zero preserves attribute for catalogue '.$slug);
    }
}
echo "PASS BUG-01 snow/hail precision, no dodge, clash preserved; BUG-03 actual Heat Wave, Electro Shot, Temper Flare catalogue\n";
