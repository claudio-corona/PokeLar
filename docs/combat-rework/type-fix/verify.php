<?php
declare(strict_types=1);
// Pure harness: use the real chart helper and extracted hit/normalization functions.
// Local CLI may lack mbstring: the test vocabulary is entirely ASCII; this fallback is test-only.
if (!function_exists('mb_strtolower')) {
    function mb_strtolower(string $s): string { if (preg_match('/[^\x00-\x7f]/',$s)) throw new RuntimeException('ASCII-only test harness'); return strtolower($s); }
    fwrite(STDERR,"Test-only ASCII strtolower fallback (mbstring unavailable)\n");
}
require $argv[1].'/public/api/type_effectiveness.php';
require $argv[1].'/hit-extract.php';
$manual=json_decode(file_get_contents(__DIR__.'/manual-types.json'),true,flags:JSON_THROW_ON_ERROR);
$n=0;
function check(mixed $actual,mixed $expected,string $label): void { global $n; ++$n; if ($actual!==$expected) throw new RuntimeException($label.': '.json_encode([$actual,$expected])); }
function expected(string $a,array $ds): ?int { global $manual; $v=0; foreach ($ds as $d) { $row=$manual[$d]; if(in_array($a,$row['immune'],true)) return null; $v+=(int)in_array($a,$row['weak'],true)-(int)in_array($a,$row['resist'],true); } return $v; }
$types=array_keys($manual); check(count($types),18,'manual types');
foreach($types as $d) foreach($types as $a) check(pokelar_type_modifier($a,$d),expected($a,[$d]),"$a/$d");
foreach($types as $i=>$d) foreach(array_slice($types,$i+1) as $e) foreach($types as $a) check(pokelar_type_modifier($a,"$d/$e"),expected($a,[$d,$e]),"$a/$d/$e");
check(pokelar_type_modifier('Lotta','Coleottero / Volante'),-2,'Scyther');
check(pokelar_type_modifier('Psico','Acciaio / Psico'),-2,'Metagross');
check(pokelar_type_modifier('Volante','Coleottero / Acciaio'),0,'Scizor');
check(pokelar_type_modifier('Terra','Acciaio / Volante'),null,'Skarmory');
check(pokelar_type_modifier('psychic','steel',['psychic'=>2]),2,'override');
check(pokelar_type_modifier('psychic','steel',['psychic'=>'immune']),null,'immunity override');
check(pokelar_type_modifier('fighting','steel',[],false),0,'support');
check(pokelar_type_modifier('ground','steel flying',[],true,true),1,'ignore immunity');
$typeCount=$n;
// Explicit oracle: columns correspond to immunity, -2, -1, 0, +1, +2.
$matrix=[[0,0,0,1,1,1],[0,0,0,1,2,3],[0,0,1,2,3,4],[0,1,2,3,4,5],[0,2,3,4,5,6]];
foreach($matrix as $successes=>$row) foreach([null,-2,-1,0,1,2] as $i=>$effect) check(pokelar_battle_damage_on_hit(['successes'=>$successes],$effect),$row[$i],"hit $successes / ".json_encode($effect));
check(pokelar_battle_damage_on_hit(['successes'=>2,'conditionPenalty'=>1],-2),0,'reported Colpo Basso');
check(pokelar_battle_damage_on_hit(['successes'=>2,'painPenalty'=>1,'conditionPenalty'=>1],1),1,'no positive bonus on zero effective');
$stage=function(array $details): int {return pokelar_battle_normalize_staged_damage(['details'=>$details])['damage'];};
check($stage(['damageRoll'=>['successes'=>2,'conditionPenalty'=>1],'effect'=>-2]),0,'staged Colpo Basso');
check($stage(['damageRoll'=>['successes'=>1],'effect'=>0,'screenReduction'=>1]),0,'screen');
check($stage(['damageRoll'=>['successes'=>3],'effect'=>0,'shieldReduction'=>3]),0,'shield');
check($stage(['damageRoll'=>['successes'=>3],'effect'=>null,'abilityDamageAdjustments'=>['X'=>2]]),0,'immunity');
check($stage(['damageRoll'=>['successes'=>3],'effect'=>0,'maxDirectDamage'=>1]),1,'false swipe cap');
check($stage(['damageRoll'=>['successes'=>3],'effect'=>0,'allyProtection'=>true]),0,'ally protection');
printf("PHP: %d type/override assertions; %d hit/staged assertions; %d total PASS\n",$typeCount,$n-$typeCount,$n);
