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
