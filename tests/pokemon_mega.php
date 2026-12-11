<?php
declare(strict_types=1);

if (PHP_SAPI!=='cli' || !preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1] ?? '')) exit(2);
set_error_handler(static function (int $severity,string $message,string $file,int $line): never {
    throw new ErrorException($message,0,$severity,$file,$line);
});
foreach (['bootstrap','media_routes','schema_migrator','db_ops','progression','type_effectiveness','admin_routes','battle_routes','item_effects'] as $module) {
    require_once __DIR__.'/../public/api/'.$module.'.php';
}
$pdo = new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);

function expect(bool $condition,string $message): void
{
    if (!$condition) throw new RuntimeException($message);
}
function refuses(callable $run,string $message): void
{
    try { $run(); } catch (DomainException) { return; }
    throw new RuntimeException($message);
}
function insert(PDO $pdo,string $table,array $values): void
{
    $fields = implode(',',array_keys($values));
    $marks = implode(',',array_fill(0,count($values),'?'));
    $pdo->prepare("INSERT INTO $table ($fields) VALUES ($marks)")->execute(array_values($values));
}
function member(string $key,int $id,int $trainer,string $team): array
{
    return ['key'=>$key,'pokemonId'=>$id,'trainerId'=>$trainer,'sourceId'=>$id,'kind'=>'pokemon',
        'active'=>true,'team'=>$team,'name'=>$key,'isPlayer'=>true,'modifiers'=>[]];
}
function row(PDO $pdo,int $id): array
{
    $q = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=?');
    $q->execute([$id]);
    return $q->fetch();
}

expect((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB isolato');
foreach ([21,22] as $trainer) {
    insert($pdo,'trainers',['id'=>$trainer,'trnr_code'=>'MEGA-'.$trainer,'name'=>'Trainer '.$trainer,
        'trainer_type'=>'PG','rank_label'=>'Expert']);
}
foreach ([[920,'mega-x-stone','Mega X Stone','Megapietra'],[921,'mega-y-stone','Mega Y Stone','Mega Stones'],
    [922,'pietrachiave','Pietrachiave','Trainer Gear'],[923,'pietranera','Pietranera','Elemental Stones'],
    [924,'neropietra','Neropietra','Evoluzione']] as [$id,$slug,$name,$category]) {
    insert($pdo,'items',['id'=>$id,'slug'=>$slug,'name'=>$name,'category'=>$category,'is_consumable'=>1]);
}
foreach ([[30,21,920],[31,21,922],[32,21,921],[33,22,920],[34,21,923],[35,21,924],[36,21,920]] as [$id,$owner,$item]) {
    $q = $pdo->prepare('INSERT INTO trainer_inventory(id,trainer_id,item_id,item_name,quantity,slot_index)
        SELECT ?,?,id,name,1,? FROM items WHERE id=?');
    $q->execute([$id,$owner,$id,$item]);
}
insert($pdo,'abilities',['id'=>990,'slug'=>'pressure','name_it'=>'Pressione','name_en'=>'Pressure']);
insert($pdo,'abilities',['id'=>991,'slug'=>'magic-guard','name_it'=>'Magicscudo','name_en'=>'Magic Guard']);
insert($pdo,'moves',['id'=>989,'slug'=>'mega-fixture','name_it'=>'Colpo prova Mega','name_en'=>'Mega Fixture',
    'category'=>'Fisica','move_type'=>'Fuoco','accuracy_formula'=>'Destrezza + Rissa','damage_formula'=>'Forza + 3','target'=>'Un bersaglio']);
$base = ['str'=>4,'dex'=>3,'vit'=>3,'spe'=>2,'ins'=>3];
$limit = ['str'=>8,'dex'=>6,'vit'=>6,'spe'=>5,'ins'=>6];
$links = ['mega'=>[['speciesId'=>751,'itemId'=>920],['speciesId'=>752,'itemId'=>921]]];
foreach ([[750,'Fixture','',4,['Normale'],$links],[751,'Fixture-Mega-X','fixture-mega-x',7,['Fuoco'],[]],
    [752,'Fixture-Mega-Y','fixture-mega-y',8,['Volante'],[]]] as [$id,$name,$form,$hp,$types,$metadata]) {
    insert($pdo,'pokemon_species',['id'=>$id,'dex_number'=>'#990','name'=>$name,'catalog_form_key'=>$form,'base_hp'=>$hp,
        'base_stats_json'=>json_encode($base),'attr_limits_json'=>json_encode($limit),'types_json'=>json_encode($types),
        'abilities_json'=>json_encode($id===750 ? ['Pressure'] : ['Magic Guard']),
        'evolution_json'=>json_encode($metadata),
        'learnset_json'=>json_encode([['rank'=>'Starter','moves'=>['Mega Fixture']]])]);
}
foreach ([[41,21,920,30],[42,21,921,32],[43,22,920,33],[44,21,0,0]] as [$id,$trainer,$item,$slot]) {
    insert($pdo,'trainer_pokemon',['id'=>$id,'trainer_id'=>$trainer,'species_id'=>750,'name'=>'Pokemon '.$id,'species_name'=>'Fixture',
        'dex_number'=>'#990','hp_current'=>2,'will_current'=>4,'rank_label'=>'Standard','stats_json'=>json_encode($base),
        'status_condition'=>'Sonno','battle_conditions_json'=>'{"sleep":{"successes":3}}','held_item_id'=>$item ?: null,
        'held_inventory_id'=>$slot ?: null,'held_item_name'=>$item===921 ? 'Mega Y Stone' : ($item ? 'Mega X Stone' : null)]);
}
$species = pokelar_progression_species($pdo,750);
expect(!pokelar_species_evolution($species)['to'],'Mega links excluded from permanent evolution');
expect(array_keys(pokelar_mega_options($pdo,row($pdo,41),$species,[]))===[751,752],'two documented Mega branches');
expect(array_column(pokelar_evolution_items($pdo,row($pdo,44),'Dusk Stone','bag',null),'id')===[34],'Dusk Stone resolves to Pietranera only');
expect(array_column(pokelar_evolution_items($pdo,row($pdo,44),'Black Augurite','bag',null),'id')===[35],'Black Augurite resolves to Neropietra only');
expect(!pokelar_evolution_items($pdo,row($pdo,44),'Black Augurite','bag',null)[0]['consume'],'a catalog flag alone does not consume an evolution item');
$draft = ['allocation'=>['attributes'=>['str'=>4],'social'=>['beauty'=>4],
    'skills'=>['brawl'=>3,'evasion'=>3,'channel'=>3,'athletic'=>3,'alert'=>2]],'abilityId'=>991,'moveIds'=>[989]];
foreach ([41=>751,42=>752,43=>751] as $id=>$form) {
    $pokemon = row($pdo,$id);
    $configuration = pokelar_progression_state($pokemon);
    refuses(fn()=>pokelar_mega_profile($pdo,pokelar_mega_options($pdo,$pokemon,$species,$configuration)[$form],['allocation'=>[]]+$draft),
        'Mega points must be redistributed');
    pokelar_mega_save($pdo,$configuration,$pokemon,$species,['speciesId'=>$form]+$draft);
    $pdo->prepare('UPDATE trainer_pokemon SET progression_json=? WHERE id=?')->execute([json_encode($configuration),$id]);
}
$state = ['round'=>1,'turnSequence'=>0,'activeKey'=>'a','pending'=>[],'effects'=>[],'healing'=>[],
    'participants'=>['a'=>member('a',41,21,'A'),'b'=>member('b',42,21,'A'),'c'=>member('c',43,22,'B')],
    'conditions'=>['a'=>['sleep'=>['successes'=>3]]],'combatEffects'=>['a'=>['lethalHp'=>4]],
    'statEffects'=>['a'=>['str'=>['up'=>['amount'=>3,'source'=>'Test']],'dex'=>['down'=>['amount'=>-1,'source'=>'Test']]]]];
foreach ([41,42,43] as $id) $state['abilitySelections'][$id] = ['ability'=>['name'=>'Pressione','nameEn'=>'Pressure']];
$trainer = [];
expect(!pokelar_battle_mega_options($pdo,$state,$state['participants']['a']),'owned device must be equipped');
refuses(fn()=>pokelar_mega_device_save($pdo,$trainer,22,31),'cannot equip another trainer’s device');
pokelar_mega_device_save($pdo,$trainer,21,31);
$pdo->prepare('UPDATE trainers SET progression_json=? WHERE id=21')->execute([json_encode($trainer)]);
expect(!pokelar_battle_mega_options($pdo,$state,$state['participants']['b']),'wrong turn');
$state['activeKey']='b';
$pdo->exec('UPDATE trainer_pokemon SET held_inventory_id=36,held_item_id=920 WHERE id=42');
expect(!pokelar_battle_mega_options($pdo,$state,$state['participants']['b']),'wrong Mega Stone');
$pdo->exec('UPDATE trainer_pokemon SET held_inventory_id=32,held_item_id=921 WHERE id=42');
$state['activeKey']='a';
$member = $state['participants']['a'];
refuses(fn()=>pokelar_battle_mega($pdo,$state,$member,'active',false,['bondConfirmed'=>true],false),'Master approval required');
refuses(fn()=>pokelar_battle_mega($pdo,$state,$member,'active',true,[],false),'bond required');
pokelar_battle_mega($pdo,$state,$member,'active',false,[],true);
expect(isset($state['megaRequests']['a']) && (int)row($pdo,41)['will_current']===4,'request alone spends nothing');
pokelar_battle_mega($pdo,$state,$member,'active',true,['bondConfirmed'=>true],false);
$card = pokelar_battle_card($pdo,$state,41);
expect($card['hpCurrent']===10 && $card['willCurrent']===6 && $card['statusCondition']==='Sano','starts full and clear');
expect($card['speciesId']===751 && $card['rank']==='Standard' && $card['types']==='Fuoco','separate form and same rank');
expect(pokelar_battle_has_ability($card,'magic-guard') && $card['moves'][0]['moveId']===989,'Mega ability and move');
$live = pokelar_battle_live_pokemon($pdo,$state,$member,$card);
expect($live['stats']['str']===11 && $live['stats']['dex']===2,'buff over 10 and debuff are retained');
expect((int)row($pdo,41)['species_id']===750 && (int)row($pdo,41)['will_current']===3 &&
    (int)row($pdo,41)['hp_current']===2 && row($pdo,41)['status_condition']==='Sonno','only original fee on the original sheet');

insert($pdo,'campaign_item_effects',['trainer_id'=>21,'request_id'=>'test-mega-vitamin','effect_index'=>0,
    'pokemon_id'=>41,'item_name'=>'Vitamina di prova','effect_json'=>json_encode(['type'=>'campaignTrait',
        'stat'=>'str','amount'=>2,'respectAttributeLimit'=>true]),'used_hour'=>0,'activate_hour'=>0,'state'=>'active']);
$enhanced = pokelar_battle_live_pokemon($pdo,$state,$member,pokelar_battle_card($pdo,$state,41));
expect($enhanced['stats']['str']===13,'Mega retains vitamin gains above the normal limit');
$pdo->exec("DELETE FROM campaign_item_effects WHERE request_id='test-mega-vitamin'");
$state['activeKey']='b';
expect(!pokelar_battle_mega_options($pdo,$state,$state['participants']['b']),'only one activation per trainer in each battle');
$state['activeKey']='a';
insert($pdo,'battle_encounters',['id'=>94,'name'=>'Mega integration','status'=>'active','state_json'=>json_encode($state)]);
pokelar_battle_submit($pdo,94,$state,$member,['trainer_id'=>21],true,
    ['kind'=>'move','moveId'=>$card['moves'][0]['id'],'targets'=>['c'],'roll'=>['mode'=>'successes','successes'=>5]],'mega-fixture-move');
expect($state['pending']['mega-fixture-move']['roll']['pool']===5,'Mega move uses Mega Dexterity and skills');
unset($state['pending']['mega-fixture-move']);
pokelar_battle_spend_will($pdo,$state,$member,['trainer_id'=>21],true,'fate');
pokelar_battle_apply_hp($pdo,41,-2,$state,false,true,true);
pokelar_battle_apply_status($pdo,$state,'a',$card,'Sonno');
expect(pokelar_battle_vitals($pdo,$member,false,$state)['hpCurrent']===8,'Mega HP changed');
expect(pokelar_battle_vitals($pdo,$member,false,$state)['willCurrent']===5,'Mega Will changed');
expect((int)row($pdo,41)['hp_current']===2 && (int)row($pdo,41)['will_current']===3,'base vitals kept separately');
expect((int)$pdo->query('SELECT COUNT(*) FROM battle_shadow_wounds WHERE pokemon_id=41')->fetchColumn()===0,'no lasting Mega wounds');
$state['participants']['a']['active']=false;
expect(pokelar_battle_card($pdo,$state,41)['speciesId']===751,'Mega persists when withdrawn');
$state['participants']['a']['active']=true;
$held = pokelar_battle_held_item($card);
expect(pokelar_battle_item_move_protected($pdo,$card,$held,true),'Mega Stone protected even with ability bypass');
refuses(fn()=>pokelar_battle_displace_item($pdo,$state,$member,$held,'field','test-throw'),'Mega stone cannot be thrown');
$pickpocket = ['dbId'=>43,'abilities'=>[['nameEn'=>'Pickpocket','isActive'=>true]]];
expect(pokelar_battle_held_hit($pdo,$state,$state['participants']['c'],$member,$pickpocket,$card,['category'=>'Fisica'],[])===null,
    'Pickpocket cannot steal Mega Stones');
expect((int)$pdo->query('SELECT SUM(quantity) FROM trainer_inventory WHERE id IN (30,31)')->fetchColumn()===2,'device and stone remain in inventory');

$healthy = $state;
pokelar_battle_finish_encounter($pdo,$healthy,94,['outcome'=>'Fine']);
expect((int)row($pdo,41)['species_id']===750 && (int)row($pdo,41)['hp_current']===2 &&
    (int)row($pdo,41)['will_current']===3 && row($pdo,41)['status_condition']==='Sonno','restore original after normal end');
expect($healthy['conditions']['a']['sleep']['successes']===3,'restore original sleep tracking');

pokelar_battle_apply_hp($pdo,41,-20,$state,false,true);
expect(pokelar_battle_card($pdo,$state,41)['speciesId']===751 && pokelar_battle_card($pdo,$state,41)['hpCurrent']===0,'Mega persists at zero HP');
$state['participants']['a']['active']=false;
refuses(fn()=>pokelar_battle_deploy_candidate($pdo,$state['participants'],21,41,$state),'cannot deploy a knocked-out Mega');
pokelar_battle_finish_encounter($pdo,$state,94,['outcome'=>'KO']);
expect((int)row($pdo,41)['hp_current']===0 && (int)row($pdo,41)['species_id']===750,'KO transferred at scene end');
echo "PASS Mega profiles, equipment, activation, points, combat, recall, protection, restoration and exhaustion\n";
