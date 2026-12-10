<?php
declare(strict_types=1);
// Optional marker. No legacy training cutover happens at install time.
function pokelar_as_training_cutover_done(PDO $pdo,string $scope):bool{
    if(!function_exists('pokelar_table_exists')||!pokelar_table_exists($pdo,'as_training_cutover'))return false;
    $q=$pdo->prepare('SELECT 1 FROM as_training_cutover WHERE campaign_id=?');
    $q->execute([$scope]);return $q->fetchColumn()!==false;
}
