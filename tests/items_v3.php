<?php
declare(strict_types=1);
set_error_handler(static function(int $severity,string $message,string $file,int $line): never {throw new ErrorException($message,0,$severity,$file,$line);});
if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes'] as $module) require_once __DIR__.'/../public/api/'.$module.'.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',[
    PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label): void {if (!$ok) throw new RuntimeException($label);}
$pdo->exec("INSERT INTO trainers(id,trnr_code,name) VALUES(1,'T','Test')");
foreach ([25,83,104,105,113,999] as $dex) {
    $q=$pdo->prepare('INSERT INTO pokemon_species(id,dex_number,name,evolution_json) VALUES(?,?,?,?)');
    $q->execute([$dex+2000,'#'.str_pad((string)$dex,3,'0',STR_PAD_LEFT),'Species '.$dex,'{"stage":1}']);
}
$pdo->exec("INSERT INTO trainer_pokemon(id,trainer_id,species_id,species_name,dex_number,name,hp_current,hp_base,rank_label,stats_json) VALUES
 (11,1,2025,'Species 25','#025','User',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (22,1,2999,'Species 999','#999','Holder',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}'),
 (33,1,2999,'Species 999','#999','Normal',7,4,'Rookie','{\"str\":3,\"dex\":3,\"vit\":3,\"spe\":3,\"ins\":3}')");
$source=['key'=>'u','pokemonId'=>11,'trainerId'=>1,'team'=>'A','active'=>true,'name'=>'User'];
$target=['key'=>'a','pokemonId'=>22,'trainerId'=>1,'team'=>'B','active'=>true,'name'=>'Holder'];
$other=['key'=>'b','pokemonId'=>33,'trainerId'=>1,'team'=>'B','active'=>true,'name'=>'Normal'];
$base=['round'=>1,'participants'=>['u'=>$source,'a'=>$target,'b'=>$other],'pending'=>[],'effects'=>[],'activeKey'=>'u'];
$state=$base;
function held(PDO $pdo,array $state,int $item,?int $dex=null): array {
    $pdo->prepare('UPDATE trainer_pokemon SET held_item_id=?,held_item_name=(SELECT name FROM items WHERE id=?) WHERE id=11')->execute([$item,$item]);
    if ($dex!==null) $pdo->prepare('UPDATE trainer_pokemon SET species_id=?,species_name=? WHERE id=11')->execute([$dex+2000,'Species '.$dex]);
    return pokelar_battle_card($pdo,$state,11);
}
$records=json_decode(file_get_contents(__DIR__.'/fixtures/items_v3/held_profiles_v3.json'),true);
foreach ($records as $record) check(pokelar_item_held_profile(json_encode($record['profile']))===$record['profile'],'Approved profile '.$record['id']);
$move=['id'=>1,'moveId'=>1,'type'=>'Acqua','category'=>'Speciale','damageFormula'=>'Speciale + 2','accuracyFormula'=>'Destrezza'];
$card=held($pdo,$state,122);
foreach (['Azione doppia','Azione tripla','Azioni successive','Successive actions'] as $property) {
    check(pokelar_item_held_damage_dice($pdo,$card,$move,['properties_text'=>$property])===1,'Metronome '.$property);
}
check(pokelar_item_held_damage_dice($pdo,$card,$move,[])===0,'Normal move no metronome');
check(pokelar_item_held_damage_dice($pdo,$card,array_replace($move,['category'=>'Supporto']),['properties_text'=>'Azione doppia'])===0,'Support no metronome');
check(pokelar_item_held_damage_dice($pdo,$card,$move,['slug'=>'sonic-boom','properties_text'=>'Azione doppia'])===0,'Fixed no metronome');
$before=held($pdo,$state,0);
$card=held($pdo,$state,126);
check($card['derived']['initiative']===$before['derived']['initiative']+2 && $card['stats']['dex']===$before['stats']['dex'],'Initiative not dexterity');
$accuracy=['successes'=>3,'difficulty'=>1,'automatic'=>0];
$card=held($pdo,$state,127);
check(pokelar_battle_damage_bonuses($move,[],$card,$accuracy)['critical']===2,'Held high critical');
check(pokelar_battle_damage_bonuses($move,['properties_text'=>'Critico facilitato'],$card,['successes'=>2,'difficulty'=>1,'automatic'=>0])['critical']===0,'High critical not duplicated');
check(pokelar_battle_damage_bonuses(array_replace($move,['category'=>'Supporto']),[],$card,$accuracy)['critical']===0,'Support no critical');
$card=held($pdo,$state,139);
$roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>1],1,$state,$source,$card,[],$move);
check($roll['pool']===5 && $roll['successes']===1 && $roll['automatic']===0,'Accuracy dice not successes');
$manual=pokelar_battle_accuracy(['mode'=>'successes','successes'=>1,'pool'=>4],1,$state,$source,$card,[],[]);
check($manual['pool']===6,'Accuracy dice for manual reserve');
$card=held($pdo,$state,140);
foreach ([5=>3,1=>0] as $printed=>$expected) {
    $roll=pokelar_battle_accuracy(['mode'=>'successes','successes'=>7],4,$state,$source,$card,['accuracy_penalty'=>(string)$printed],$move);
    check(($roll['accuracyPenalty'] ?? 0)===$expected && $roll['difficulty']===4 && $roll['pool']===3,'Zoom only printed penalty '.$printed);
}
$card['abilities']=[['nameEn'=>'Compound Eyes','isActive'=>true]];
check(pokelar_battle_accuracy_effect_dice($state,'u',['accuracy_penalty'=>'1'],$card)===2,'Compound Eyes still sees printed property');
// Species restrictions use the catalog, not the editable pokemon dex field.
foreach ([118=>[25],115=>[83],121=>[113],134=>[104,105]] as $item=>$allowed) {
    foreach ([25,83,104,105,113,999] as $dex) {
        $baseline=held($pdo,$state,0,$dex);
        $card=held($pdo,$state,$item,$dex);
        check((bool)$card['_heldEffects']===in_array($dex,$allowed,true),'Species condition '.$item.'/'.$dex);
        if (in_array($dex,$allowed,true)) {
            $delta=match($item) {118=>1,121,134=>2,default=>0};
            check($card['stats']['str']===$baseline['stats']['str']+$delta,'Held strength');
            if ($item===118) check($card['stats']['spe']===$baseline['stats']['spe']+1,'Held special');
        }
    }
}
$card=held($pdo,$state,121,113);
check(pokelar_battle_damage_bonuses($move,[],$card,$accuracy)['critical']===0,'Lucky Punch no special critical');
check(pokelar_battle_damage_bonuses(array_replace($move,['category'=>'Fisica']),[],$card,$accuracy)['critical']===2,'Lucky Punch physical critical');
$pdo->exec("UPDATE pokemon_species SET catalog_form_key='regional',form_name='Regional' WHERE id=2105");
check(held($pdo,$state,134,105)['_heldEffects']===[],'Unverified regional form excluded');
$pdo->exec("UPDATE trainer_pokemon SET dex_number='#025' WHERE id=11");
check(held($pdo,$state,118,999)['_heldEffects']===[],'Editable dex cannot grant bonus');
foreach ([1,2,3,null] as $stage) {
    $pdo->prepare('UPDATE pokemon_species SET evolution_json=? WHERE id=2999')->execute([json_encode(['stage'=>$stage,'description'=>'From: Something'])]);
    $baseline=held($pdo,$state,0,999);
    $card=held($pdo,$state,106,999);
    foreach (['defense','specialDefense'] as $stat) check($card['derived'][$stat]===$baseline['derived'][$stat]+(in_array($stage,[1,2],true) ? 1 : 0),'Explicit stage '.json_encode($stage));
}
$card=held($pdo,$state,118,25);
$state['heldOverrides'][11]=['heldItemId'=>null,'heldItemName'=>null];
check(pokelar_battle_card($pdo,$state,11)['stats']['str']===$card['stats']['str']-1,'Lost held removes stats');
$state['heldOverrides'][11]=['heldItemId'=>139,'heldItemName'=>'Grandelente'];
$swapped=pokelar_battle_card($pdo,$state,11);
check($swapped['stats']['str']===$card['stats']['str']-1 && pokelar_item_held_bonus($swapped,'accuracyDice')===2,'Swap removes previous effects');
$state=$base;
$state['abilityOverrides'][11]=[['nameEn'=>'Klutz','isActive'=>true]];
check(pokelar_battle_card($pdo,$state,11)['_heldEffects']===[],'Klutz suppresses held');
$copy=$base;
pokelar_battle_imposter($pdo,$copy,$target,pokelar_battle_card($pdo,$copy,22),'u');
check(pokelar_battle_card($pdo,$copy,22)['stats']['str']===3,'Transformation does not copy equipment bonus');
// Real multi-target submission: Bright Powder only penalizes its own target.
$state=$base;
held($pdo,$state,0,25);
$pdo->exec("UPDATE trainer_pokemon SET held_item_id=99,held_item_name='Polverelucente' WHERE id=22");
$pdo->exec("INSERT INTO moves(id,slug,name_it,move_type,category,power,target,accuracy_formula,damage_formula) VALUES(1,'fixture-v3','Test','Acqua','Speciale','2','Tutti i nemici','Destrezza','Speciale + 2')");
$pdo->exec("INSERT INTO trainer_pokemon_moves(trainer_pokemon_id,move_id,slot_order,move_name,move_type,category,accuracy_formula,damage_formula,is_learned,is_prepared) VALUES(11,1,0,'Test','Acqua','Speciale','Destrezza','Speciale + 2',1,1)");
pokelar_battle_submit($pdo,1,$state,$source,['trainer_id'=>1],false,['kind'=>'move','moveId'=>1,'targets'=>['a','b'],'roll'=>['mode'=>'successes','successes'=>1]],'test');
check(($state['pending']['test']['move']['targetAccuracyPenalties']['a'] ?? 0)===1,'Holder target penalty');
check(empty($state['pending']['test']['move']['targetAccuracyPenalties']['b']),'Normal target unpenalized');
check(($state['pending']['test']['roll']['accuracyPenalty'] ?? 0)===0,'Multi target no global penalty');
check(pokelar_battle_target_accuracy($state['pending']['test'],'a')===0 && pokelar_battle_target_accuracy($state['pending']['test'],'b')===1,'Per target hit threshold');
$chance=$base;
pokelar_battle_submit($pdo,1,$chance,$source,['trainer_id'=>1],false,['kind'=>'move','moveId'=>1,'targets'=>['a','b'],'roll'=>['mode'=>'successes','successes'=>1,'chanceDie'=>true]],'chance');
check(empty($chance['pending']['chance']['move']['targetAccuracyPenalties']['a']),'Chance die exception');
$state['abilityOverrides'][11]=[['nameEn'=>'Keen Eye','isActive'=>true]];
check(pokelar_item_held_target_penalties($pdo,$state,['a','b'],pokelar_battle_card($pdo,$state,11))===[],'Keen Eye exception');
check(json_decode($pdo->query('SELECT stats_json FROM trainer_pokemon WHERE id=11')->fetchColumn(),true)['str']===3,'Base unchanged');
check((int)$pdo->query('SELECT held_item_id FROM trainer_pokemon WHERE id=22')->fetchColumn()===99,'No held consumption');
echo "11 held profiles: accuracy, multi-target, properties, initiative, species/stages, swaps, suppression and unchanged bases OK\n";
