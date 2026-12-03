<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Only isolated socket database');
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
function refused(callable $f,string $label,?int $code=null): void {try {$f();} catch (DomainException $e) {if ($code!==null) check($e->getCode()===$code,$label.' code');return;} throw new RuntimeException($label);}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES(1,'P','Player','PG'),(2,'N','Npc','PNG'),(3,'X','Other player','PG')");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,rank_label,stats_json) VALUES
 (11,1,'Player Mon',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (22,2,'Npc Mon',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (33,NULL,'Wild Mon',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (44,3,'Other Mon',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
$abilityNames=[1=>['Levitate','Levitazione'],2=>['Flash Fire','Fuocardore'],3=>['Pressure','Pressione'],4=>['Neutralizing Gas','Gas Reagente'],5=>['Drought','Siccità'],6=>['Drizzle','Piovischio'],7=>['Receiver','Ricezione']];
foreach ($abilityNames as $id=>[$en,$it]) {$q=$pdo->prepare('INSERT INTO abilities(id,slug,name_en,name_it) VALUES(?,?,?,?)');$q->execute([$id,pokelar_slug($en),$en,$it]);}
foreach ([[101,11,1,1],[102,11,2,1],[103,11,7,1],[201,22,3,1],[202,22,4,0],[301,33,5,1],[302,33,6,1],[401,44,3,1]] as [$id,$pokemon,$ability,$active]) {
    $q=$pdo->prepare('INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name,is_active) VALUES(?,?,?,?,?)');$q->execute([$id,$pokemon,$ability,$abilityNames[$ability][1],$active]);
}
$permanent=$pdo->query('SELECT * FROM trainer_pokemon_abilities ORDER BY id')->fetchAll();
function member(string $key,int $id,?int $trainer,string $team): array {return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$trainer,'team'=>$team,'active'=>true,'name'=>$key,'kind'=>'pokemon','sourceId'=>$id,'isPlayer'=>$trainer===1 || $trainer===3];}
$player=['id'=>1,'role'=>'player','trainer_id'=>1];$other=['id'=>2,'role'=>'player','trainer_id'=>3];$master=['id'=>3,'role'=>'master','trainer_id'=>null];
$state=['round'=>1,'participants'=>['p'=>member('p',11,1,'A'),'n'=>member('n',22,2,'B'),'w'=>member('w',33,null,'B')],'pending'=>[],'effects'=>[]];
check(count(pokelar_admin_fetch_single_pokemon($pdo,11)['abilities'])===3,'Outside battle all possessed abilities remain');
check(pokelar_battle_card($pdo,$state,11)['abilities']===[],'No implicit all-active fallback');
check(!pokelar_battle_abilities_ready($state),'Selection required before start');
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$other,'draft',['pokemonId'=>11,'abilityId'=>101]),'Other player forbidden',403);
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$master,'draft',['pokemonId'=>11,'abilityId'=>101]),'Master cannot choose for another PG',403);
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>22,'abilityId'=>201]),'Player cannot choose NPC',403);
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>33,'abilityId'=>301]),'Player cannot choose wild',403);
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>11,'abilityId'=>301]),'Foreign ability rejected');
pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>11,'abilityId'=>101]);
pokelar_battle_select_ability($pdo,$state,$master,'draft',['pokemonId'=>22,'abilityId'=>202]);
check(pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,22),'neutralizing-gas'),'Possessed ability selectable without changing sheet flag');
pokelar_battle_select_ability($pdo,$state,$master,'draft',['pokemonId'=>22,'abilityId'=>201]);
pokelar_battle_select_ability($pdo,$state,$master,'draft',['pokemonId'=>33,'abilityId'=>301]);
check(pokelar_battle_abilities_ready($state),'All registered selections ready');
$card=pokelar_battle_card($pdo,$state,11);$immunity=null;
check(count($card['abilities'])===1 && pokelar_battle_attack_effect(['type'=>'ground','category'=>'Fisica'],$card,[],$immunity)===null,'Selected Levitate works');
$immunity=null;check(pokelar_battle_attack_effect(['type'=>'fire','category'=>'Speciale'],$card,[],$immunity)!==null && $immunity===null,'Unselected Flash Fire inactive');
$roster=pokelar_battle_roster_abilities($pdo,$state,$state['participants']);
check(in_array('drought',$roster['w'],true) && !in_array('drizzle',$roster['w'],true),'Field roster excludes other owned ability');
pokelar_battle_sync_gas($pdo,$state);check(empty($state['gasTeams']),'Unselected gas inactive');
// Draft changes are allowed; once active neither a withdrawal nor a new participant key resets the choice.
pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>11,'abilityId'=>102]);
pokelar_battle_select_ability($pdo,$state,$player,'draft',['pokemonId'=>11,'abilityId'=>101]);
pokelar_battle_select_ability($pdo,$state,$player,'active',['pokemonId'=>11,'abilityId'=>101]);
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$player,'active',['pokemonId'=>11,'abilityId'=>102]),'Active change forbidden');
$state['participants']['p']['active']=false;
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$player,'paused',['pokemonId'=>11,'abilityId'=>102]),'Withdrawal does not unlock');
$state['participants']['again']=$state['participants']['p'];$state['participants']['again']['key']='again';$state['participants']['again']['active']=true;unset($state['participants']['p']);
check(pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,11),'levitate'),'Reentry same choice');
$pdo->prepare("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(1,'Test','active',?)")->execute([json_encode($state)]);
$state=json_decode($pdo->query('SELECT state_json FROM battle_encounters WHERE id=1')->fetchColumn(),true);
check(pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,11),'levitate'),'Saved choice survives reload');
$state['abilityOverrides'][11]=[['nameEn'=>'Flash Fire','name'=>'Fuocardore','isActive'=>true]];
$card=pokelar_battle_card($pdo,$state,11);$immunity=null;
check(pokelar_battle_attack_effect(['type'=>'fire','category'=>'Speciale'],$card,[],$immunity)===null && !pokelar_battle_has_ability($card,'levitate'),'Legal replacement takes precedence');
$roster=pokelar_battle_roster_abilities($pdo,$state,$state['participants']);check(in_array('flash-fire',$roster['again'],true) && !in_array('levitate',$roster['again'],true),'Same replacement in field roster');
unset($state['abilityOverrides'][11]);check(pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,11),'levitate'),'Replacement reset restores selected original');
$state['abilityOverrides'][22]=[['nameEn'=>'Neutralizing Gas','isActive'=>true]];
pokelar_battle_sync_gas($pdo,$state);check($state['gasTeams']===['B'],'Legal replacement can activate gas');
check(!pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,11),'levitate'),'Gas suppresses selected ability');
unset($state['abilityOverrides'][22]);pokelar_battle_sync_gas($pdo,$state);check(pokelar_battle_has_ability(pokelar_battle_card($pdo,$state,11),'levitate'),'Gas removal restores selection');
// Inheritance's raw-sheet shortcut must not activate an unselected Receiver.
$state['participants']['w']['team']='A';$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=33');
pokelar_battle_inheritance($pdo,$state);
check(empty(pokelar_battle_card($pdo,$state,11)['battleProfile']['battleInheritedAbilities']),'Unselected Receiver cannot inherit');
$inherit=$state;unset($inherit['combatEffects']['w']['inheritanceHandled']);
pokelar_battle_select_ability($pdo,$inherit,$player,'draft',['pokemonId'=>11,'abilityId'=>103]);
pokelar_battle_inheritance($pdo,$inherit);
$received=pokelar_battle_card($pdo,$inherit,11);
check(count($received['abilities'])===1 && pokelar_battle_has_ability($received,'drought'),'Selected Receiver preserves legal inheritance');
$pdo->exec('UPDATE trainer_pokemon SET battle_profile_json=NULL WHERE id=11');
$playerView=pokelar_battle_ability_selection_view($pdo,$state,false,1,'active');
check(count($playerView)===1 && $playerView[0]['pokemonId']===11 && $playerView[0]['locked'],'Player view private and locked');
$masterView=pokelar_battle_ability_selection_view($pdo,$state,true,0,'active');
$pg=array_values(array_filter($masterView,fn($r)=>$r['pokemonId']===11))[0];check(!$pg['canSelect'],'Master UI cannot change PG selection');
refused(fn()=>pokelar_battle_require_ability($state,44),'Late entry requires saved ability');
refused(fn()=>pokelar_battle_select_ability($pdo,$state,$master,'ended',['pokemonId'=>22,'abilityId'=>201]),'Ended selection closed');
check($pdo->query('SELECT * FROM trainer_pokemon_abilities ORDER BY id')->fetchAll()===$permanent,'Permanent ability rows unchanged');
echo "Battle ability selection: ownership, one ability, lock/reentry, persistence, legal replacements, gas, field effects, inheritance and unchanged sheet OK\n";
