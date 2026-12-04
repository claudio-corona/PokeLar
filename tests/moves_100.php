<?php
declare(strict_types=1);

$package='100-mosse';
require __DIR__.'/move_catalog_fixture.php';

$checked=[];
$familiar=['riserva','critico','infallibile','contraccolpo','effetti'];
foreach ($records as $slug=>$record) {
    if (!in_array($record['family'],$familiar,true)) continue;
    $s=fresh();
    $rules=rules($slug);
    $canonical=pokelar_battle_catalog_move(['category'=>'Supporto','type'=>'???','accuracyFormula'=>'1','damageFormula'=>'0'],$rules);
    $definition=$record['mechanics']['mechanics'][0];
    expect($canonical['category']===$definition['category'] && $canonical['type']===$definition['moveType'] &&
        $canonical['accuracyFormula']===$definition['accuracy'] && $canonical['damageFormula']===$definition['damage'],$slug.' canonical profile');
    if ($record['family']==='riserva') {
        patch('types',22,'Grass');
        learned($s,$slug,['a']);
        expect($s['pending']['declared']['roll']['pool']>0 && $s['pending']['declared']['roll']['formula']===$definition['accuracy'],$slug.' declared precision');
        $impact=damage($s,$slug);
        expect(($impact['details']['beforeDefense'] ?? 0)>0 && $impact['damage']>0,$slug.' uses the damage formula');
    }
    if ($record['family']==='critico') {
        $roll=['automatic'=>0,'successes'=>3,'difficulty'=>1];
        expect(pokelar_battle_damage_bonuses(move($slug),$rules,card($s),$roll)['critical']===2,$slug.' critical at +2');
        $roll['successes']=2;
        expect(pokelar_battle_damage_bonuses(move($slug),$rules,card($s),$roll)['critical']===0,$slug.' no critical at +1');
    }
    if ($record['family']==='infallibile') {
        expect(!in_array('evade',pokelar_battle_defense_options($pdo,move($slug)),true),$slug.' no evasion');
        $roll=pokelar_battle_accuracy(['mode'=>'successes','automatic'=>0,'successes'=>0],1,$s,$s['participants']['u'],
            card($s),$rules,move($slug));
        expect(!$roll['passed'],$slug.' still requires successful precision');
    }
    if ($record['family']==='contraccolpo') {
        $event=action($s,$slug,damageDetails:['damageRoll'=>['successes'=>2,'automatic'=>0,'pool'=>2]]);
        expect($event['details']['recoil']['pool']===2,$slug.' recoil uses damage roll successes');
    }
    if (isset($record['effects'])) {
        $s=fresh();
        action($s,$slug);
        foreach ($record['effects']['groups'] as $group) {
            $key=$group['recipient']==='user' ? 'u' : 'a';
            foreach ($group['effects'] as $effect) {
                if ($effect['kind']==='condition') expect(in_array($effect['condition'],
                    array_map('pokelar_battle_status_key',pokelar_battle_statuses(card($s,$key)['statusCondition'])),true),$slug.' condition');
                else {
                    $stat=$effect['stat'] ?? 'accuracySuccesses';
                    expect(effect_stat($s,$key,$stat,$effect['amount']<0 ? 'down' : 'up')===$effect['amount'],$slug.' trait');
                }
            }
        }
    }
    $checked[]=$slug;
}

foreach (['nature-s-madness','super-fang','seismic-toss','night-shade','psywave'] as $slug) {
    $s=fresh();patch('hp_current',22,9);
    $impact=damage($s,$slug);
    expect($impact['details']['beforeDefense']===4,$slug.' special damage pool');
    $checked[]=$slug;
}
$s=fresh();patch('hp_current',22,1);
refuses(function() use (&$s) { learned($s,'nature-s-madness',['a']); },'Nature’s Madness fails on 1 HP');

foreach (['rage-fist'=>[0,8],'revenge'=>[0,2],'payback'=>[0,2],'assurance'=>[0,2]] as $slug=>[$initial,$boosted]) {
    $s=fresh();
    expect((damage($s,$slug)['details']['poolModifiers']['Meccanica mossa'] ?? 0)===$initial,$slug.' no damage history');
    for ($i=0;$i<5;$i++) pokelar_battle_apply_hp($pdo,11,-1,$s);
    $s['combatEffects']['u']['damageThisTurn'][22]=['round'=>1,'turn'=>0];
    $s['combatEffects']['a']['damageThisTurn'][11]=['round'=>1,'turn'=>0];
    expect((damage($s,$slug)['details']['poolModifiers']['Meccanica mossa'] ?? 0)===$boosted,$slug.' same-round limit');
    $s['round']=2;
    expect((damage($s,$slug)['details']['poolModifiers']['Meccanica mossa'] ?? 0)===0,$slug.' clears next round');
    $checked[]=$slug;
}
$s=fresh();action($s,'blood-moon');
$s['round']=2;
refuses(function() use (&$s) { learned($s,'blood-moon',['a']); },'Blood Moon skips following round');
$s['round']=3;learned($s,'blood-moon',['a']);
$checked[]='blood-moon';

foreach (['fake-out','first-impression'] as $slug) {
    $s=fresh();
    learned($s,$slug,['a']);
    unset($s['pending']['declared']);
    $s['round']=2;$s['firstPokemonRound'][11]=1;
    $s['combatEffects']['u']['enteredRound']=2;
    refuses(function() use (&$s,$slug) { learned($s,$slug,['a']); },$slug.' does not reset with withdrawal');
    $checked[]=$slug;
}

foreach (['sucker-punch','thunderclap'] as $slug) {
    $s=fresh();
    refuses(function() use (&$s,$slug) { learned($s,$slug,['a']); },$slug.' cannot be used proactively');
    $parent=['id'=>'parent','kind'=>'move','key'=>'a','targets'=>['u'],'move'=>move('spiky-shield')];
    $s['pending']['parent']=$parent;
    refuses(function() use (&$s,$slug) { learned($s,$slug,['a'],['reactionTo'=>'parent']); },$slug.' cannot counter support');
    $s['pending']['parent']['move']=move('revenge');
    learned($s,$slug,['a'],['reactionTo'=>'parent']);
    expect($s['pending']['declared']['reactionRule']['timing']===($slug==='sucker-punch' ? 'late' : 'early'),$slug.' correct response timing');
    $checked[]=$slug;
}

foreach (['aromatherapy','refresh','heal-bell'] as $slug) {
    $s=fresh();
    $target=$slug==='refresh' ? 'u' : 'ally';
    patch('status_condition',$s['participants'][$target]['pokemonId'],'Paralisi, Sonno, Confusione');
    action($s,$slug,$target);
    $conditions=card($s,$target)['statusCondition'];
    expect(!str_contains($conditions,'Paralisi') && str_contains($conditions,'Confusione') &&
        str_contains($conditions,'Sonno')===($slug==='refresh'),$slug.' ailment mask');
    $checked[]=$slug;
}
$s=fresh();action($s,'yawn');
expect(card($s,'a')['statusCondition']==='Sano','Yawn waits');
$s['round']++;
pokelar_battle_catalog_start_round($pdo,$s);
expect(card($s,'a')['statusCondition']==='Sonno' && !pokelar_battle_catalog_start_round($pdo,$s),'Yawn resolves only once');
$s=fresh();action($s,'yawn');
$s['participants']['a']['active']=false;pokelar_battle_timing_cleanup($pdo,$s);
$s['participants']['a']['active']=true;$s['round']=2;
expect(!pokelar_battle_catalog_start_round($pdo,$s),'Yawn lost on withdrawal');
$checked[]='yawn';
$s=fresh();
refuses(function() use (&$s) { learned($s,'memento',['ally']); },'Memento requires an enemy');
action($s,'memento');
expect(card($s)['hpCurrent']===0 && effect_stat($s,'a','defense','down')===-2 &&
    effect_stat($s,'a','spe','down')===-2,'Memento sacrifice and debuffs');
$s=fresh();patch('dex_number',11,'875');
$s['abilitySelections'][11]['ability']=['nameEn'=>'Ice Face'];
expect(card($s)['hpCurrent']===14,'Ice Face projects temporary HP');
action($s,'memento');
expect(card($s)['hpCurrent']===0,'Memento also sacrifices the user through Ice Face');
patch('dex_number',11,'');
$checked[]='memento';

foreach (['spiky-shield','burning-bulwark','baneful-bunker','obstruct','king-s-shield','silk-trap'] as $slug) {
    $s=fresh();
    action($s,$slug,'ally',actor:'ally');
    expect(pokelar_battle_profile_shield($s,'ally',move('revenge'),rules('revenge'))['reduction']===3,$slug.' shield reduces three');
    $effect=pokelar_battle_catalog_shield_contact($pdo,$s,$s['participants']['a'],$s['participants']['ally'],
        move('revenge'),rules('revenge'),card($s,'a'),static fn(int $pool): array=>array_fill(0,$pool,6));
    expect($effect!==null && !isset($s['combatEffects']['ally']['profileShield']),$slug.' triggers and is consumed');
    if ($slug==='spiky-shield') expect($effect['applied']['delta']===-2,$slug.' damage');
    elseif ($slug==='burning-bulwark' || $slug==='baneful-bunker') expect($effect['applied'],$slug.' condition');
    else expect($effect['amount']===-2,$slug.' stat reduction');
    $checked[]=$slug;
}
$s=fresh();
action($s,'spiky-shield','a',actor:'a');
$staged=damage($s,'revenge');
expect(isset($staged['details']['contactShield']) && $staged['details']['shieldReduction']===3,'Offensive stages record the one-use shield');
$move=move('revenge');
foreach (['first'=>'u','second'=>'ally'] as $attack=>$key) {
    $s['pending'][$attack]=['id'=>$attack,'key'=>$key,'trainerId'=>1,'kind'=>'move','label'=>'Vendetta',
        'targets'=>['a'],'originalTargets'=>['a'],'move'=>$move,'roll'=>['successes'=>1,'difficulty'=>1,'automatic'=>0,'passed'=>true],
        'damageByTarget'=>['a'=>$staged]];
}
$deterministic=static fn(int $pool): array=>array_fill(0,$pool,6);
$first=pokelar_battle_resolve($pdo,$s,['pendingId'=>'first','targetKey'=>'a'],'active',1,$deterministic);
expect(isset($first['details']['shieldContact']),'First attack triggers retaliation');
$second=pokelar_battle_resolve($pdo,$s,['pendingId'=>'second','targetKey'=>'a'],'active',1,$deterministic);
expect(!isset($second['details']['shieldContact']) && $second['details']['shieldReduction']===0,'Second staged attack receives no spent shield reduction');

foreach (['hyper-drill','mighty-cleave','hyperspace-hole','hyperspace-fury'] as $slug) {
    $s=fresh();
    action($s,'spiky-shield','a',actor:'a');
    $s['effects']['reflect:B']=['kind'=>'Barriera','team'=>'B','rounds'=>4,'secret'=>false,'name'=>'Riflesso'];
    $s['effects']['light-screen:B']=['kind'=>'Barriera','team'=>'B','rounds'=>4,'secret'=>false,'name'=>'Schermoluce'];
    $impact=damage($s,$slug);
    expect($impact['details']['shieldReduction']===0 && $impact['details']['screenReduction']===($slug==='hyper-drill' ? 1 : 0),$slug.' selected bypass layers');
    $checked[]=$slug;
}
$s=fresh();$hit=damage($s,'wicked-blow');
expect($hit['details']['poolModifiers']['critical']===2,'Wicked Blow automatic critical');
$checked[]='wicked-blow';
expect(count($checked)===100 && !array_diff(array_keys($records),$checked),'All 100 records covered');
echo "PASS all 100 moves, including 30 specific battle interactions\n";
