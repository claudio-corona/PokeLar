<?php
declare(strict_types=1);
// CLI: php docs/master-console/tests/skill-cleanup.test.php
// Synthetic resolver. Does not load application bootstrap or database.
function pokelar_skill_key(string $k):?string {return match(strtolower(trim($k))) {'empathy','empatia'=>'empathy','medicine','medicina'=>'medicine','brawl'=>'brawl',default=>null};}
require_once __DIR__.'/../prototypes/skill-cleanup.php';
function check(bool $value,string $message):void{if(!$value)throw new RuntimeException($message);}
$s=['empathy'=>2,'Empatia'=>2,'Medicina'=>1,'brawl'=>3];$p=['pending'=>['skills'=>4],'allocated'=>['skills'=>['empathy'=>2,'medicine'=>1,'brawl'=>3]]];
$r=pokelar_plan_pokemon_skill_cleanup($s,$p);check($r['refund']===3,'refund once');check($r['skills']===['brawl'=>3],'aliases removed');check($r['state']['pending']['skills']===7,'budget conserved');check($r['state']['allocated']['skills']===['brawl'=>3],'allocation removed');check(!$r['warnings'],'no warnings');
$r2=pokelar_plan_pokemon_skill_cleanup($r['skills'],$r['state']);check($r2['refund']===0&&!$r2['removed'],'idempotence');
check((bool)pokelar_plan_pokemon_skill_cleanup(['empathy'=>1,'Empatia'=>2],[])['warnings'],'ambiguous aliases blocked');
check((bool)pokelar_plan_pokemon_skill_cleanup(['empathy'=>1],['allocated'=>['skills'=>['empathy'=>2]]])['warnings'],'inconsistent allocation blocked');
check(pokelar_plan_pokemon_skill_cleanup(['medicine'=>0],[])['refund']===0,'zero no refund');
echo "Skill cleanup isolated tests OK\n";
