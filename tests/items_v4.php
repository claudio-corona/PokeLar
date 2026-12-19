<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
function refused(callable $f,string $label): void {try {$f();} catch (DomainException $e) {return;} throw new RuntimeException($label);}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'Only isolated MariaDB');
pokelar_run_additive_migrations($pdo);
check(pokelar_col_exists($pdo,'trainer_pokemon','pokeball_item_id'),'Capture schema upgraded');
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,rank_label,hp_current) VALUES(1,'T','Test','Rookie',5)");
$pdo->exec("INSERT INTO pokemon_species(id,dex_number,name,evolution_json,weight_kg) VALUES(2649,'#649','Genesect','{\"stage\":1}',100)");
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,species_id,species_name,name,hp_current,hp_base,rank_label,stats_json) VALUES
 (11,1,2649,'Genesect','User',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (22,1,NULL,'Test','Target',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (33,1,NULL,'Test','Other',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (44,1,NULL,'Test','Reserve',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
$source=['key'=>'u','pokemonId'=>11,'trainerId'=>1,'team'=>'A','active'=>true,'name'=>'User'];
$target=['key'=>'a','pokemonId'=>22,'trainerId'=>1,'team'=>'B','active'=>true,'name'=>'Target'];
$other=['key'=>'b','pokemonId'=>33,'trainerId'=>1,'team'=>'B','active'=>true,'name'=>'Other'];
$base=['round'=>1,'participants'=>['u'=>$source,'a'=>$target,'b'=>$other],'pending'=>[],'effects'=>[],'activeKey'=>'u'];
$state=$base;
function held(PDO $pdo,array $state,int $item,int $pokemon=11): array {
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=(SELECT name FROM items WHERE id=?),held_inventory_id=NULL WHERE id=?')->execute([$item ?: null,$item,$pokemon]);
    return pokelar_battle_card($pdo,$state,$pokemon);
}
$records=json_decode(file_get_contents(__DIR__.'/fixtures/items_v4/02_profili_v4.json'),true)['items'];
foreach ($records as $record) {
    if ($record['column']==='use_profile_json') check(pokelar_item_profile($record['profile'])===$record['profile'],'Active contract '.$record['id']);
    elseif ($record['status']!=='decision_required') check(pokelar_item_validate_definition($record['profile'])===$record['profile'],'Structured contract '.$record['id']);
    elseif ($record['status']==='decision_required') refused(fn()=>pokelar_item_validate_definition($record['profile']),'Suspended accepted');
}
$pdo->exec("INSERT INTO moves(id,slug,name_it,move_type,category,power,properties_text) VALUES(1,'fixture','Test','Normale','Fisica','2',''),(2,'other','Other','Normale','Fisica','4',''),(3,'techno-blast','Tecnobotto','Normale','Speciale','3','')");
$pdo->exec("INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,is_learned) VALUES(1,11,1,0,'Test','Fisica',1),(2,11,2,1,'Other','Fisica',1)");
$move=['id'=>1,'moveId'=>1,'type'=>'normal','category'=>'Fisica','damageFormula'=>'Forza + 2'];
$card=held($pdo,$state,100);
pokelar_battle_choose_ability($pdo,$state,$source,['ability'=>'held-move','choice'=>'1']);
$card=pokelar_battle_card($pdo,$state,11);
$rules=pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$move),$move,$card);
check($rules['power']==='5' && pokelar_battle_damage_base($state,$move,$rules,$card)===8,'Chosen power, not automatic damage');
$second=$move;$second['id']=2;$second['moveId']=2;$second['damageFormula']='Forza + 4';
$r=pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$second),$second,$card);
check($r['power']==='1' && pokelar_battle_damage_base($state,$second,$r,$card)===4,'Other move available at reduced power');
$ambiguous=pokelar_item_move_rules(['power'=>'2'],$second,$card);
check(!empty($ambiguous['heldPowerNeedsMaster']) && pokelar_battle_damage_base($state,$second,$ambiguous,$card)===null,'Undefined minimum uses Master reserve, not a ban');
$card=held($pdo,$state,102);$state['heldChoices'][11][pokelar_item_held_identity($card)]=['move'=>'1'];$card=pokelar_battle_card($pdo,$state,11);
check(pokelar_battle_reaction_rule(pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$move),$move,$card))['number']===5,'Chosen reaction');
$card=held($pdo,$state,124);$state['heldChoices'][11][pokelar_item_held_identity($card)]=['stat'=>'str'];$card=pokelar_battle_card($pdo,$state,11);
$state['statEffects']['u']=['str'=>['up'=>['amount'=>1]],'dex'=>['down'=>['amount'=>-2]]];
$live=pokelar_battle_live_pokemon($pdo,$state,$source,$card);
check($live['stats']['str']===5 && $live['stats']['dex']===1,'Strongest move/item directions');
$state['combatEffects']['u']['abilityStats']['fixture']=['str'=>2];
check(pokelar_battle_live_pokemon($pdo,$state,$source,$card)['stats']['str']===7,'Ability separate stacking');
$state=$base;$card=held($pdo,$state,103,22);
check(pokelar_battle_apply_trait($state,$target,$card,'str',-2,'Opponent',true,$source)===0,'External reduction blocked');
check(pokelar_battle_apply_trait($state,$target,$card,'str',-2,'Own',false,$target)===-2,'Own reduction retained');
$card=held($pdo,$state,97,22);$immunity=null;
check(pokelar_battle_attack_effect(['type'=>'ground','category'=>'Fisica'],$card,[],$immunity)===null,'Balloon ground immunity');
$card=held($pdo,$state,113,22);$card['types']='Volante';$immunity=null;
check(pokelar_battle_attack_effect(['type'=>'ground','category'=>'Fisica'],$card,[],$immunity)!==null && !pokelar_battle_ground_immune($card),'Iron Ball removes ground immunity');
$card=held($pdo,$state,132,22);
check(pokelar_item_blocks_added($card,['slug'=>'poison-powder']) && !pokelar_item_blocks_added($card,['slug'=>'tackle']),'Powder added effects only');
$card=held($pdo,$state,136);
$weather=$state;$weather['effects']=[['kind'=>'Meteo','name'=>'Pioggia']];
check(pokelar_battle_weather($weather,$card)==='' && pokelar_battle_weather($weather)==='pioggia','Umbrella local');
$card=held($pdo,$state,321);
check(pokelar_battle_effective_move($state,['type'=>'normal'],['slug'=>'techno-blast'],$card)['type']==='fire','Genesect module');
check(pokelar_battle_effective_move($state,['type'=>'normal'],['slug'=>'tackle'],$card)['type']==='normal','Other move unchanged');
$card=held($pdo,$state,321,22);
check(pokelar_battle_effective_move($state,['type'=>'normal'],['slug'=>'techno-blast'],$card)['type']==='normal','Other species unchanged');
$state=$base;$card=held($pdo,$state,119);
$profile=['groups'=>[['id'=>'g1','recipient'=>'resolved_target','rollScope'=>'per_recipient','chanceDice'=>1,'effects'=>array_map(fn($s)=>['kind'=>'stat','stat'=>$s,'amount'=>1],['str','dex','vit','spe','ins'])]]];
$rules=['slug'=>'fixture','name_it'=>'Fixture','addedProfile'=>$profile];$pending=['move'=>$move];$calls=0;
$roller=function(int $dice) use (&$calls):array {check($dice===3,'Loaded Dice +2 per roll');$calls++;return [6,1,1];};
pokelar_battle_resolve_profile($pdo,$state,$pending,$rules,$source,$target,$roller);
pokelar_battle_resolve_profile($pdo,$state,$pending,$rules,$source,$target,$roller);
pokelar_battle_resolve_profile($pdo,$state,$pending,$rules,$source,$other,$roller);
check($calls===2 && count($state['statEffects']['a'])===5 && count($state['statEffects']['b'])===5,'Shared once, separate targets, replay');
check(pokelar_item_chance_dice(0,$card)===0,'No deterministic opportunity');
$card=held($pdo,$state,128);$flinch=[['id'=>'g1','recipient'=>'resolved_target','chanceDice'=>2,'effects'=>[['kind'=>'condition','condition'=>'flinch']]]];
$groups=pokelar_item_added_groups($flinch,$card,$move);
check(count($groups)===1 && $groups[0]['chanceDice']===3 && count($groups[0]['effects'])===1,'Merge existing flinch group');
$card=held($pdo,$state,117);$recoil=pokelar_item_move_rules(['properties_text'=>'Contraccolpo'],$move,$card);
check(substr_count($recoil['properties_text'],'Contraccolpo')===1 && pokelar_item_held_damage_dice($pdo,$card,$move)===2,'Recoil property not duplicated');
check(pokelar_item_held_damage_dice($pdo,$card,['category'=>'Supporto'])===0,'Support no Life Orb dice');
$state=$base;$card=held($pdo,$state,131,22);$before=pokelar_battle_card($pdo,$state,11)['hpCurrent'];
pokelar_item_held_on_hit($pdo,$state,$source,$target,pokelar_battle_card($pdo,$state,11),$card,$move,[],['delta'=>-1,'before'=>7,'after'=>6]);
check(pokelar_battle_card($pdo,$state,11)['hpCurrent']===$before-1,'Rocky Helmet close hit');
$card=held($pdo,$state,105,22);
pokelar_item_held_on_hit($pdo,$state,$source,$target,pokelar_battle_card($pdo,$state,11),$card,$move,[],['delta'=>-1,'before'=>7,'after'=>6]);
check(!empty($state['combatEffects']['a']['escapeOptions']),'Valid replacement choice');
$state['combatEffects']['a']['escapeOptions']=[];
pokelar_item_held_on_hit($pdo,$state,$source,$target,pokelar_battle_card($pdo,$state,11),$card,$move,[],['delta'=>-1,'before'=>6,'after'=>5]);
check(empty($state['combatEffects']['a']['escapeOptions']),'Switcher once per round');
$state['round']++;
pokelar_item_held_on_hit($pdo,$state,$source,$target,pokelar_battle_card($pdo,$state,11),$card,$move,[],['delta'=>-1,'before'=>5,'after'=>4]);
check(!empty($state['combatEffects']['a']['escapeOptions']),'Switcher next round');
$state=$base;held($pdo,$state,104,11);held($pdo,$state,104,22);
pokelar_battle_edit_condition($pdo,$state,$target,['condition'=>'attraction','loved'=>'u'],'Test');
check(str_contains(pokelar_battle_card($pdo,$state,11)['statusCondition'],'Innamoramento'),'Destiny Knot reflects without recursion');
foreach ([4=>0,5=>3,6=>9,7=>8,8=>13,9=>7,10=>4] as $item=>$expected) {
    $p=pokelar_item_trigger_profile($pdo,$item,'capture');
    $s=pokelar_item_capture_seal($p,['stats'=>['dex'=>12],'weightKg'=>100],2,['night'=>true,'cave'=>true]);
    check($s['pool']===$expected,'Capture pool '.$item);
    if ($item===4) check($s['guaranteed'],'Master seal');
    if ($item===10) check($s['happinessBonus']===1,'Luxury happiness score');
}
$tm=pokelar_item_trigger_profile($pdo,171,'teach');
check(pokelar_item_teach_allowed($tm,['category'=>'Fisica','power'=>'3'],'MT') && !pokelar_item_teach_allowed($tm,['category'=>'Fisica','power'=>'4'],'MT'),'TM power categories');
$actor=['trainer_id'=>1];
function stock(PDO $pdo,int $item,int $qty=2): int {$q=$pdo->prepare("INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) SELECT 1,id,'BORSA',id,name,? FROM items WHERE id=?");$q->execute([$qty,$item]);return (int)$pdo->lastInsertId();}
function useBody(PDO $pdo,int $id,?int $pokemon=22,int $units=1): array {$pdo->beginTransaction();$r=pokelar_locked_use_item($pdo,1,$id);$pdo->rollBack();$x=bin2hex(random_bytes(16));return ['inventoryId'=>$id,'pokemonId'=>$pokemon,'units'=>$units,'revision'=>pokelar_item_revision($r),'requestId'=>substr($x,0,8).'-'.substr($x,8,4).'-'.substr($x,12,4).'-'.substr($x,16,4).'-'.substr($x,20)];}
pokelar_campaign_change($pdo,['day'=>0,'phase'=>0,'expectedRevision'=>0]);
$pdo->exec("UPDATE trainer_pokemon SET hp_current=2,status_condition='Sano',held_item_id=NULL,held_item_name=NULL WHERE id=22");
$id=stock($pdo,36);$body=useBody($pdo,$id);
pokelar_use_item($pdo,$actor,$body);pokelar_use_item($pdo,$actor,$body);
check(pokelar_battle_card($pdo,$base,22)['hpCurrent']===2,'Drink no immediate healing');
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'One drink after retry');
$revision=(int)$pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn();
pokelar_campaign_change($pdo,['day'=>0,'phase'=>1,'expectedRevision'=>$revision]);
check(pokelar_battle_card($pdo,$base,22)['hpCurrent']===2,'Time is not rest');
$rest=(int)$pdo->query("SELECT id FROM campaign_item_effects WHERE JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='restHealing'")->fetchColumn();
pokelar_item_confirm_rest($pdo,$rest);pokelar_item_confirm_rest($pdo,$rest);
check(pokelar_battle_card($pdo,$base,22)['hpCurrent']===7,'Rest heals once');
$pdo->exec('UPDATE trainer_pokemon SET hp_current=3 WHERE id=22');$id=stock($pdo,42,1);
pokelar_use_item($pdo,$actor,useBody($pdo,$id,22,2));
check((int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$id")->fetchColumn()===2,'Partial herb doses');
pokelar_use_item($pdo,$actor,useBody($pdo,$id,22,2));
check(!$pdo->query("SELECT id FROM trainer_inventory WHERE id=$id")->fetchColumn(),'Exhausted single herb removed');
$pdo->exec('UPDATE trainer_pokemon SET hp_current=0 WHERE id=22');$id=stock($pdo,32,1);$b=useBody($pdo,$id);pokelar_use_item($pdo,$actor,$b);pokelar_use_item($pdo,$actor,$b);
check(pokelar_battle_card($pdo,$base,22)['hpCurrent']===1,'Revive once');
$id=stock($pdo,191,1);pokelar_use_item($pdo,$actor,useBody($pdo,$id,null));
check((bool)$pdo->query("SELECT id FROM campaign_item_effects WHERE state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='campaignFlag'")->fetchColumn(),'Repellent reminder active');
$revision=(int)$pdo->query("SELECT campaign_time_revision FROM campaign_config WHERE id='master'")->fetchColumn();pokelar_campaign_change($pdo,['day'=>0,'phase'=>2,'expectedRevision'=>$revision]);
check(!$pdo->query("SELECT id FROM campaign_item_effects WHERE state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='campaignFlag'")->fetchColumn(),'Repellent expires at 8h');

// Avanzi: persistent per-unit counter using existing inventory columns.
$state=$base;$id=stock($pdo,116,2);
$pdo->prepare("UPDATE trainer_pokemon SET hp_current=6,held_item_id=116,held_item_name='Avanzi',held_inventory_id=? WHERE id=22")->execute([$id]);
pokelar_item_held_round($pdo,$state);pokelar_item_held_round($pdo,$state);
$single=(int)$pdo->query('SELECT held_inventory_id FROM trainer_pokemon WHERE id=22')->fetchColumn();
check($single!==$id && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'One unit split without loss');
check((int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$single")->fetchColumn()===1,'One actual healing, replay safe');
$state['round']=2;$state['healing']=[];pokelar_item_held_round($pdo,$state);
check((int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$single")->fetchColumn()===1,'No use at full HP');
$item=pokelar_battle_held_item(pokelar_battle_card($pdo,$state,22));
$state['heldOverrides'][33]=$item;$state['heldOverrides'][22]=[];
pokelar_battle_finalize_held_transfers($pdo,$state);
$state=$base;$state['round']=3;$pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id=33');
pokelar_item_held_round($pdo,$state);
check((int)$pdo->query("SELECT used_count FROM trainer_inventory WHERE id=$single")->fetchColumn()===2,'Counter survives transfer and reload');
$state['round']=4;$state['healing']=[];$pdo->exec('UPDATE trainer_pokemon SET hp_current=6 WHERE id=33');pokelar_item_held_round($pdo,$state);
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$single")->fetchColumn()===0,'Consumed after three actual HP');
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'Other unit untouched');
// Power Herb: explicit Master charge choice, resolved only when action is used.
$state=$base;$pdo->exec("UPDATE moves SET properties_text='Carica' WHERE id=1");
$card=held($pdo,$state,123);check(isset(pokelar_item_held_choices($card)['held-charge']),'Guided charge option');
pokelar_battle_choose_ability($pdo,$state,$source,['ability'=>'held-charge','choice'=>'1']);
$card=pokelar_battle_card($pdo,$state,11);check($card['_heldChoice']['chargeMove']==='1','Charge choice persists');


// Balloon consumes one linked unit only after real damage.
$state=$base;$id=stock($pdo,97,2);$pdo->prepare("UPDATE trainer_pokemon SET hp_current=7,held_item_id=97,held_item_name='Palloncino',held_inventory_id=? WHERE id=22")->execute([$id]);
pokelar_battle_apply_hp($pdo,22,0,$state);check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===2,'Zero damage does not pop');
pokelar_battle_apply_hp($pdo,22,-1,$state);check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1 && empty(pokelar_battle_card($pdo,$state,22)['heldItemId']),'Balloon one unit pop');
// White Herb removes negative directions only and spends a single unit.
$state=$base;$id=stock($pdo,138,2);$pdo->prepare("UPDATE trainer_pokemon SET held_item_id=138,held_item_name='Erbachiara',held_inventory_id=? WHERE id=22")->execute([$id]);
$state['statEffects']['a']['str']=['up'=>['amount'=>2],'down'=>['amount'=>-1]];
check(pokelar_item_restore_lowered($pdo,$state,$target),'White Herb restoration');
check(isset($state['statEffects']['a']['str']['up']) && !isset($state['statEffects']['a']['str']['down']),'Positive direction preserved');
check(!pokelar_item_restore_lowered($pdo,$state,$target) && (int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'White Herb no repeat');
// Sitrus Berry's actual healing is capped to one lethal wound.
$state=$base;$id=stock($pdo,56,2);$pdo->prepare("UPDATE trainer_pokemon SET hp_current=1,held_item_id=56,held_item_name='Baccacedro',held_inventory_id=? WHERE id=22")->execute([$id]);
$state['combatEffects']['a']['lethalHp']=5;
pokelar_battle_use_held_berry($pdo,$state,$target,pokelar_battle_card($pdo,$state,22));
check(pokelar_battle_card($pdo,$state,22)['hpCurrent']===3 && $state['combatEffects']['a']['lethalHp']===4,'Mixed healing maximum one lethal');
// Master Ball still requires a successful throw and a free wild target.
$pdo->exec("INSERT INTO trainer_pokemon(id,name,hp_current,hp_base,rank_label,stats_json) VALUES(55,'Wild',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
$state=$base;$state['participants']['wild']=['key'=>'wild','pokemonId'=>55,'trainerId'=>null,'team'=>'B','active'=>true,'name'=>'Wild'];$id=stock($pdo,4,2);
$pending=['trainerId'=>1,'inventoryId'=>$id,'targets'=>['wild'],'roll'=>['passed'=>false]];
$pdo->beginTransaction();pokelar_battle_resolve_capture($pdo,$state,$pending,[]);$pdo->commit();
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===2,'Failed throw not bypassed');
$pending['roll']['passed']=true;
$pdo->beginTransaction();$caught=pokelar_battle_resolve_capture($pdo,$state,$pending,['reserve'=>true]);$pdo->commit();
check($caught['captured'] && (int)$pdo->query('SELECT trainer_id FROM trainer_pokemon WHERE id=55')->fetchColumn()===1,'Guaranteed seal assigned once');
check((int)$pdo->query('SELECT pokeball_item_id FROM trainer_pokemon WHERE id=55')->fetchColumn()===4,'Master Ball catalog identity persisted');
refused(fn()=>pokelar_battle_resolve_capture($pdo,$state,$pending,[]),'Capture retry accepted');
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'No double ball consumption');
// Power Herb is spent on action use, never on a cancelled choice or replay.
$state=$base;$id=stock($pdo,123,2);$pdo->prepare("UPDATE trainer_pokemon SET hp_current=7,held_item_id=123,held_item_name='Vigorerba',held_inventory_id=? WHERE id=11")->execute([$id]);
$card=pokelar_battle_card($pdo,$state,11);pokelar_battle_choose_ability($pdo,$state,$source,['ability'=>'held-charge','choice'=>'1']);
$state['pending']['charge']=['id'=>'charge','kind'=>'move','key'=>'u','trainerId'=>1,'targets'=>['a'],'move'=>$move,'roll'=>['passed'=>true,'successes'=>1,'automatic'=>0,'difficulty'=>1],'skipCharge'=>pokelar_item_held_identity($card),'label'=>'Test'];
pokelar_battle_resolve($pdo,$state,['pendingId'=>'charge','decision'=>'fail'],'active',1);
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'Power Herb consumed on used charge');
refused(fn()=>pokelar_battle_resolve($pdo,$state,['pendingId'=>'charge','decision'=>'fail'],'active',1),'Charge retry accepted');


// Sticky Barb: round retry and a legal transfer to a free held slot.
$state=$base;held($pdo,$state,0,11);$id=stock($pdo,133,2);
$pdo->prepare("UPDATE trainer_pokemon SET hp_current=7,held_item_id=133,held_item_name='Viscospina',held_inventory_id=? WHERE id=22")->execute([$id]);
pokelar_item_held_round($pdo,$state);pokelar_item_held_round($pdo,$state);
check(pokelar_battle_card($pdo,$state,22)['hpCurrent']===6,'Round damage once on retry');
$holder=pokelar_battle_card($pdo,$state,22);$attacker=pokelar_battle_card($pdo,$state,11);
pokelar_item_held_on_hit($pdo,$state,$source,$target,$attacker,$holder,$move,[],['delta'=>-1,'before'=>6,'after'=>5]);
check(pokelar_battle_card($pdo,$state,11)['heldItemId']===133 && empty(pokelar_battle_card($pdo,$state,22)['heldItemId']),'Sticky Barb transfers without overwriting');
// Existing teaching handler and inventory transaction: failure rolls back DT;
// a successful learning consumes DT while the Master association remains required.
$pdo->exec("INSERT INTO moves(id,slug,name_it,category,power) VALUES(4,'taught-fixture','Taught fixture','Fisica','3')");
$id=stock($pdo,174,1);
$settings=['technicalMoves'=>[['speciesId'=>2649,'itemId'=>174,'moveId'=>4,'type'=>'TR']]];
$pdo->prepare("UPDATE campaign_config SET settings_json=? WHERE id='master'")->execute([json_encode($settings)]);
$mon=$pdo->query('SELECT * FROM trainer_pokemon WHERE id=11')->fetch();
$teachable=pokelar_technical_moves($pdo,$mon);
check(count($teachable)===1 && $teachable[0]['moveId']===4,'Master association plus inventory required');
$taught=$pdo->query('SELECT * FROM moves WHERE id=4')->fetch();
$pdo->beginTransaction();
try {pokelar_inventory_consume($pdo,1,$id);pokelar_teach_move($pdo,$mon,[],$taught,'TR',null,0);throw new RuntimeException('Learning should fail at zero slots');}
catch (DomainException $e) {$pdo->rollBack();}
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===1,'DT rollback on failed learning');
$pdo->beginTransaction();pokelar_inventory_consume($pdo,1,$id);pokelar_teach_move($pdo,$mon,[],$taught,'TR',null,6);$pdo->commit();
check((int)$pdo->query("SELECT quantity FROM trainer_inventory WHERE id=$id")->fetchColumn()===0 && (int)$pdo->query('SELECT COUNT(*) FROM trainer_pokemon_moves WHERE trainer_pokemon_id=11 AND move_id=4 AND is_learned=1')->fetchColumn()===1,'DT consumed only with successful teaching');

echo "V4: contracts, choices, stacking, opportunities, events, immunities, capture, modules, teaching, rest, doses, revive and contextual expiry OK\n";
