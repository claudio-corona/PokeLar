<?php
declare(strict_types=1);

$package='50-mosse';
require __DIR__.'/move_catalog_fixture.php';

foreach ([
    'bulk-up'=>['str'=>1,'defense'=>1],
    'shift-gear'=>['str'=>1,'dex'=>2],
    'psyshield-bash'=>['defense'=>1,'specialDefense'=>1],
    'take-heart'=>['spe'=>1,'specialDefense'=>1],
    'fillet-away'=>['str'=>2,'dex'=>2,'spe'=>2],
    'victory-dance'=>['str'=>1,'defense'=>1],
    'curse-non-ghost-user'=>['str'=>1,'defense'=>1],
    'no-retreat'=>['str'=>1,'dex'=>1,'spe'=>1,'defense'=>1,'specialDefense'=>1],
] as $slug=>$stats) {
    $state=fresh();
    if ($slug==='take-heart') patch('status_condition',11,'Paralisi, Confusione');
    action($state,$slug,$slug==='psyshield-bash' ? 'a' : 'u');
    foreach ($stats as $name=>$value) expect(effect_stat($state,'u',$name)===$value,$slug.' '.$name);
    if ($slug==='take-heart') expect(card($state)['statusCondition']==='Confusione','Take heart only ailments');
    if ($slug==='fillet-away') expect(card($state)['hpCurrent']===10,'Fillet away applies two HP damage');
    if ($slug==='curse-non-ghost-user') {
        expect(effect_stat($state,'u','dex','down')===-1,'Curse lowers dexterity');
        patch('types',11,'Ghost');
        refuses(function() use (&$state) { learned($state,'curse-non-ghost-user',['u']); },'Curse must refuse Ghost user');
    }
    if ($slug==='victory-dance') {
        expect(pokelar_battle_damage_effect_dice($state,$state['participants']['u'],move('false-swipe'),rules('false-swipe'),card($state))['Danzavittoria']===1,'Victory Dance close physical');
        expect(!isset(pokelar_battle_damage_effect_dice($state,$state['participants']['u'],move('anchor-shot'),rules('anchor-shot'),card($state))['Danzavittoria']),'Victory Dance excludes ranged');
    }
}
foreach ([
    'coaching'=>['Normal','str','defense'],
    'magnetic-flux'=>['Electric','defense','specialDefense'],
    'gear-up'=>['Steel','str','spe'],
    'dragon-cheer'=>['Dragon','str','spe'],
] as $slug=>[$type,$first,$second]) {
    $state=fresh();
    patch('types',33,$type);
    action($state,$slug,'ally');
    expect(effect_stat($state,'ally',$first)===1 && effect_stat($state,'ally',$second)===1,$slug.' eligible recipient');
    if ($slug!=='coaching') {
        $state=fresh();
        action($state,$slug,'ally');
        expect(!effect_stat($state,'ally',$first),$slug.' gated stats');
        if ($slug==='dragon-cheer') expect(!empty(card($state,'ally')['_battleHighCritical']),'Dragon Cheer grants critical to non-Dragons');
    }
}
$state=fresh();
refuses(function() use (&$state) { learned($state,'coaching',['u']); },'Coaching cannot target its user');
$state=fresh();patch('types',11,'Steel');patch('types',33,'Electric');
learned($state,'magnetic-flux',['ally']);
expect($state['pending']['declared']['targets']===['u','ally'],'Magnetic Flux includes the eligible user');
foreach (['u','ally'] as $key) {
    pokelar_battle_resolve($pdo,$state,['pendingId'=>'declared','targetKey'=>$key],'active',1);
    expect(effect_stat($state,$key,'defense')===1,'Magnetic Flux boosts '.$key);
}
foreach (['rototiller'=>['str','spe'],'flower-shield'=>['defense']] as $slug=>$stats) {
    $state=fresh();
    patch('types',22,'Grass');
    patch('types',33,'Grass/Steel');
    learned($state,$slug,['u']);
    expect($state['pending']['declared']['targets']===['ally','a'],$slug.' all active Grass targets');
    foreach (['ally','a'] as $key) {
        pokelar_battle_resolve($pdo,$state,['pendingId'=>'declared','targetKey'=>$key],'active',1);
        foreach ($stats as $stat) expect(effect_stat($state,$key,$stat)===1,$slug.' '.$stat);
    }
}
foreach (['sharpen'=>['u','str','up',1],'syrup-bomb'=>['a','dex','down',-1],
    'luster-purge'=>['a','specialDefense','down',-1],'mist-ball'=>['a','spe','down',-1]] as $slug=>[$key,$name,$direction,$sign]) {
    $state=fresh();
    for ($i=1;$i<=4;$i++) {
        action($state,$slug,$key);
        expect(effect_stat($state,$key,$name,$direction)===$sign*min(3,$i),$slug.' stack '.$i);
    }
}
$state=fresh();
action($state,'mist-ball','a',2,static fn(int $n): array=>array_fill(0,$n,5));
expect(effect_stat($state,'a','spe','down')===0,'Failed opportunity does not add a stack');
$state=fresh();action($state,'focus-energy','u');
expect(pokelar_battle_damage_bonuses(move('false-swipe'),rules('false-swipe'),card($state),['automatic'=>0,'successes'=>3,'difficulty'=>1])['critical']===2,'Focus Energy');

foreach (['toxic-thread'=>'poison','twister'=>'flinch','hydro-steam'=>'burn','constrict'=>''] as $slug=>$condition) {
    $state=fresh();
    action($state,$slug);
    if ($condition) expect(in_array($condition,array_map('pokelar_battle_status_key',pokelar_battle_statuses(card($state,'a')['statusCondition'])),true),$slug.' condition');
    else expect(effect_stat($state,'a','dex','down')===-1,'constrict stat');
}
$state=fresh();$rolls=0;
action($state,'dire-claw','a',2,static function(int $pool) use (&$rolls): array {
    expect($pool===2,'Dire Claw independent pool');
    return [++$rolls===2 ? 6 : 5,1];
});
expect($rolls===3 && card($state,'a')['statusCondition']==='Paralisi','Dire Claw rolls three independent effects');
$state=fresh();action($state,'throat-chop');
$state['participants']['a']['active']=false;
pokelar_battle_timing_cleanup($pdo,$state);
refuses(fn()=>pokelar_battle_extension_user($state,$state['participants']['a'],card($state,'a'),['properties_text'=>'Sonora']),'Throat Chop persists after retreat');
pokelar_battle_extension_user($state,$state['participants']['a'],card($state,'a'),['properties_text'=>'A distanza']);
foreach (['wake-up-slap'=>'Sonno','smelling-salts'=>'Paralisi'] as $slug=>$condition) {
    $state=fresh();
    patch('status_condition',22,$condition);
    expect(damage($state,$slug)['details']['poolModifiers']['Meccanica mossa']===2,$slug.' bonus damage');
    action($state,$slug);
    expect(card($state,'a')['statusCondition']==='Sano',$slug.' removes its condition');
}

foreach (['psyshock','psystrike','secret-sword'] as $slug) {
    $state=fresh();
    $state['statEffects']['a']['specialDefense']['up']=['amount'=>2];
    $event=damage($state,$slug);
    expect($event['details']['defense']===card($state,'a')['derived']['defense'],$slug.' physical defense');
    expect(pokelar_battle_is_close_physical(move($slug),rules($slug),[])===false,$slug.' remains Special');
}
$state=fresh();
expect(damage($state,'return')['details']['poolModifiers']['Meccanica mossa']===4,'Return uses Happiness');
$state['statEffects']['u']=['str'=>['up'=>['amount'=>3]],'spe'=>['up'=>['amount'=>3]],'dex'=>['up'=>['amount'=>2]]];
$state['statEffects']['a']['dex']['up']=['amount'=>2];
foreach (['stored-power'=>7,'power-trip'=>7,'punishment'=>2] as $slug=>$bonus) {
    expect(damage($state,$slug)['details']['poolModifiers']['Meccanica mossa']===$bonus,$slug.' attribute scaling');
}
$state=fresh();patch('hp_current',22,3);
$event=damage($state,'false-swipe');
expect($event['damage']===2,'False Swipe damage preview cap');
action($state,'false-swipe','a',12);
expect(card($state,'a')['hpCurrent']===1,'False Swipe resolution leaves 1 HP');
$state=fresh();patch('hp_current',22,1);
$decoy=pokelar_battle_create_substitute($pdo,$state,$state['participants']['a'],$state['participants']['a'],0,2,true);
$event=action($state,'false-swipe','a',12);
expect($event['details']['substitute']['after']===0 && !isset($state['effects'][$decoy]) &&
    card($state,'a')['hpCurrent']===1,'False Swipe can destroy a substitute without knocking out its user');
$state=fresh();
pokelar_battle_set_weather($state,'Sole cocente',4,null);
$event=damage($state,'hydro-steam');
expect($event['details']['poolModifiers']['meteo']===2 && $event['details']['weatherReduction']===0,'Hydro Steam in sun');
$state=fresh();patch('types',22,'Ghost');
expect(damage($state,'constrict')['details']['effect']===0,'Constrict is typeless against Ghost');

foreach (['multi-attack'=>'fire','revelation-dance'=>'fire','ivy-cudgel'=>'steel','raging-bull'=>'steel'] as $slug=>$expected) {
    $state=fresh();patch('types',11,'Fire/Steel');
    expect(pokelar_battle_effective_move($state,move($slug),rules($slug),card($state))['type']===$expected,$slug.' effective type');
}
foreach (['soak'=>'water','magic-powder'=>'psychic','forest-s-curse'=>'fire/steel/grass','trick-or-treat'=>'fire/steel/ghost'] as $slug=>$expected) {
    $state=fresh();patch('types',22,'Fire/Steel/Fighting');
    action($state,$slug);
    expect(card($state,'a')['types']===$expected,$slug.' modifies the battle type');
    $state['participants']['a']['active']=false;pokelar_battle_timing_cleanup($pdo,$state);
    expect(card($state,'a')['types']===$expected,$slug.' survives withdrawal');
    $state['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$state);
    expect(card($state,'a')['types']==='Fire/Steel/Fighting',$slug.' keeps the stored base types');
}

foreach (['anchor-shot','spirit-shackle','mean-look','thousand-waves','snap-trap','jaw-lock','octolock','no-retreat'] as $slug) {
    $state=fresh();
    action($state,$slug,$slug==='no-retreat' ? 'u' : 'a');
    foreach ($slug==='jaw-lock' ? ['u','a'] : [$slug==='no-retreat' ? 'u' : 'a'] as $key) {
        expect(pokelar_battle_cannot_switch($pdo,$state,$state['participants'][$key])===move($slug)['name'],$slug.' blocks '.$key);
    }
    if ($slug==='octolock') expect(effect_stat($state,'a','defense','down')===-1 && effect_stat($state,'a','specialDefense','down')===-1,'Octolock lowers both defenses');
    $state['sceneEnded']=true;pokelar_battle_timing_cleanup($pdo,$state);
    expect(!$state['effects'],$slug.' clears at scene end');
}
echo "PASS five families: 50 loaded and tested through profile resolution, declaration or damage\n";
