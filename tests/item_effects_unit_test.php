<?php
declare(strict_types=1);
require __DIR__.'/../public/api/item_effects.php';
require __DIR__.'/../public/api/battle_conditions.php';

$profiles = [
    null, ['target'=>'trainer','effects'=>[['type'=>'will','amount'=>-1]]],
    ['target'=>'pokemon','effects'=>[['type'=>'cure','condition'=>'poison'],['type'=>'trait','stat'=>'dex','amount'=>2]]],
];
foreach ($profiles as $profile) {
    if (pokelar_item_profile($profile) !== $profile) throw new RuntimeException('Profilo valido alterato.');
}
foreach ([['type'=>'bogus'],['type'=>'healing','amount'=>-2],['type'=>'will','amount'=>'2'],
    ['type'=>'cure','condition'=>'inventata'],['type'=>'trait','stat'=>'inventata','amount'=>1]] as $bad) {
    try {
        pokelar_item_profile(['target'=>'pokemon','effects'=>[$bad]]);
    } catch (DomainException) { continue; }
    throw new RuntimeException('Profilo invalido accettato.');
}
echo "Validazione profili OK\n";


// MC08: keep legacy rows readable for the Master, never accept or apply them.
$legacy=['target'=>'pokemon','effects'=>[['type'=>'healing','amount'=>2],['type'=>'happiness','amount'=>20]]];
if (!pokelar_mc08_legacy_profile($legacy)) throw new RuntimeException('Legacy profile not detected.');
if (pokelar_item_use_profile(['use_profile_json'=>json_encode($legacy)])!==$legacy) throw new RuntimeException('Legacy profile lost during read.');
foreach ([static fn()=>pokelar_item_profile($legacy),static fn()=>pokelar_mc08_assert_profile($legacy)] as $attempt) {
    try {$attempt();} catch (DomainException) {continue;}
    throw new RuntimeException('Legacy profile allowed.');
}
$points=['target'=>'pokemon','effects'=>[['type'=>'happinessScore','amount'=>1]]];
if (pokelar_item_profile($points)!==$points||pokelar_mc08_legacy_profile($points)) throw new RuntimeException('Canonical happiness score changed.');
echo "PASS MC08 legacy detection, whole profile refusal and canonical happiness score\n";
