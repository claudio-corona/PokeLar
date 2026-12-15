<?php
declare(strict_types=1);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/db_ops.php';
require_once __DIR__.'/../public/api/progression.php';
function mc02_check(bool $ok,string $label):void {if(!$ok)throw new RuntimeException($label);}
function mc02_refuses(callable $fn):void {try{$fn();}catch(DomainException){return;}throw new RuntimeException('Expected refusal');}
$skills=['empathy'=>2,'Empatia'=>2,'Medicina'=>1,'brawl'=>3];
$state=['pending'=>['skills'=>4],'allocated'=>['skills'=>['empathy'=>2,'medicine'=>1,'brawl'=>3]],'other'=>['untouched'=>true]];
$p=pokelar_plan_pokemon_skill_cleanup($skills,$state);
mc02_check($p['refund']===3&&$p['skills']===['brawl'=>3]&&$p['state']['pending']['skills']===7&&!$p['warnings'],'Alias refund once and conserve budget');
mc02_check($p['state']['allocated']['skills']===['brawl'=>3]&&$p['state']['other']===$state['other'],'Only matching allocation removed');
$p2=pokelar_plan_pokemon_skill_cleanup($p['skills'],$p['state']);
mc02_check(!$p2['removed']&&$p2['refund']===0&&$p2['state']===$p['state'],'Second run idempotent');
foreach ([
    [['empathy'=>2,'Empatia'=>3,'medicine'=>1],$state],
    [['empathy'=>-1,'medicine'=>1],[]],
    [['empathy'=>null,'medicine'=>1],[]],
    [['empathy'=>1.5,'medicine'=>1],[]],
    [['medicine'=>1],['pending'=>['skills'=>-1]]],
    [['medicine'=>1],['pending'=>['skills'=>null]]],
    [['medicine'=>1],['allocated'=>['skills'=>['medicine'=>2]]]],
    [['medicine'=>1],['baseBreakdown'=>['skills'=>['medicine'=>['master'=>1]]]]],
    [['medicine'=>1],['megaProfiles'=>['x'=>['allocation'=>['skills'=>['Empatia'=>1]]]]]],
    [['medicine'=>1],['training'=>['phase'=>'trainer','pokemonTest'=>['ins','medicine']]]],
] as [$badSkills,$badState]) {
    $plan=pokelar_plan_pokemon_skill_cleanup($badSkills,$badState);
    mc02_check($plan['warnings']&&$plan['skills']===$badSkills&&$plan['state']===$badState&&!$plan['removed']&&$plan['refund']===0,'All-or-nothing on anomaly');
}
mc02_check(pokelar_plan_pokemon_skill_cleanup(['medicine'=>0],[])['refund']===0,'Zero not refunded');
$history=['training'=>['phase'=>'complete','pokemonTest'=>['ins','medicine'],'earned'=>3]];
mc02_check(pokelar_plan_pokemon_skill_cleanup(['medicine'=>1],$history)['state']['training']===$history['training'],'Completed training history preserved');
mc02_check(!array_intersect(['empathy','medicine'],pokelar_progression_skill_keys(true))&&
    count(array_intersect(['empathy','medicine'],pokelar_progression_skill_keys(false)))===2,'Pokemon allowlist only');
mc02_refuses(fn()=>pokelar_assert_pokemon_skill_input(['Medicina'=>1]));
mc02_refuses(fn()=>pokelar_pokemon_skill_cleanup_row(['skills_json'=>'{broken']));
mc02_refuses(fn()=>pokelar_assert_pokemon_skill_cleanup_ready(['skills_json'=>'{"Empatia":2}']));
$traits=pokelar_pokemon_traits(['stats_json'=>null,'social_stats_json'=>null,'skills_json'=>'{"Empatia":2,"Medicina":1,"brawl":3}'],[]);
mc02_check($traits['skills']===['brawl'=>3],'Read-only trait projection removes aliases');
mc02_refuses(fn()=>pokelar_training_pool(['attributes'=>['ins'=>3],'social'=>[],'skills'=>['medicine'=>1]],0,'ins','medicine',true));
mc02_check(pokelar_training_pool(['attributes'=>['ins'=>3],'social'=>[],'skills'=>['medicine'=>1]],0,'ins','medicine',false)===4,'Trainer medicine intact');
echo "PASS MC02 aliases, exact refund, no partial migration, idempotence, training and trainer separation\n";

$historical=['skills_json'=>'{"Empatia":2,"Medicina":1,"brawl":3,"alert":1}'];
mc02_check(pokelar_pokemon_skills_unchanged($historical,['alert'=>1,'brawl'=>3]),'Unrelated editor save preserves historical raw values');
mc02_check(!pokelar_pokemon_skills_unchanged($historical,['brawl'=>4,'alert'=>1]),'Changed skill is not a no-op');
mc02_check(!pokelar_pokemon_skills_unchanged($historical,['brawl'=>3,'alert'=>1,'Empatia'=>0]),'Hidden skills cannot be erased through editor');
mc02_check(!pokelar_pokemon_skills_unchanged(['skills_json'=>'{broken'],[]),'Invalid JSON does not count as a no-op');
mc02_refuses(fn()=>pokelar_assert_pokemon_skill_cleanup_ready($historical));

$visible=['brawl'=>3,'alert'=>1];
$edited=pokelar_merge_visible_pokemon_skills($historical,$visible,['brawl'=>4,'alert'=>1]);
mc02_check($edited===['brawl'=>4,'alert'=>1,'Empatia'=>2,'Medicina'=>1],'Master edits preserve historical aliases and points');
mc02_check(pokelar_plan_pokemon_skill_cleanup($edited,[])['refund']===3,'Future refund unchanged');
mc02_refuses(fn()=>pokelar_merge_visible_pokemon_skills($historical,['brawl'=>2],['brawl'=>4]));
mc02_refuses(fn()=>pokelar_merge_visible_pokemon_skills($historical,$visible,['medicine'=>1]));
mc02_refuses(fn()=>pokelar_merge_visible_pokemon_skills(['skills_json'=>'{broken'],[],['alert'=>3]));
