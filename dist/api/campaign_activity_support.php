<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_activity_operations.php';
// AS10 is a server-side planning primitive for immediate CF adapters.
// Master-approved pertinence and requirement classification are supplied
// by the canonical domain policy, never from untrusted client flags.
function pokelar_as_pokemon_support(PDO $pdo,array $ctx,array $selection,?int $consentingHelper,callable $authorize):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,true);
    if(!$selection)return ['pokemonId'=>null,'bonusDice'=>0,'substitution'=>null];
    if(array_diff(array_keys($selection),['pokemonId','mode','requirementKey'])||
        !is_int($selection['pokemonId']??null)||$selection['pokemonId']<1||
        !in_array($selection['mode']??null,['die','requirement'],true))
        throw new DomainException('Supporto Pokémon non valido.',400);
    $mode=$selection['mode'];$req=$selection['requirementKey']??null;
    if(($mode==='die'&&array_key_exists('requirementKey',$selection))||
        ($mode==='requirement'&&(!is_string($req)||!preg_match('/^[A-Za-z0-9_-]{1,80}$/D',$req))))
        throw new DomainException('Scegli un solo tipo di supporto.',400);
    // The optional helper is a trusted value from the accepted collaboration
    // adapter. Never pass an arbitrary trainer ID from an HTTP body.
    $q=$pdo->prepare("SELECT p.*,t.trainer_type,t.is_archived FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.campaign_id=? AND p.id=? AND p.is_reserve=0 AND p.hp_current>0 AND t.trainer_type='PG' AND t.is_archived=0 FOR UPDATE");
    $q->execute([$scope,$selection['pokemonId']]);$pokemon=$q->fetch(PDO::FETCH_ASSOC);
    if(!$pokemon||!in_array((int)$pokemon['trainer_id'],[$tid,$consentingHelper],true))throw new DomainException('Pokémon non disponibile.',404);
    $owner=(int)$pokemon['trainer_id'];$pid=(int)$pokemon['id'];
    $q=$pdo->prepare('SELECT location_id FROM location_positions WHERE campaign_id=? AND trainer_id=? FOR UPDATE');
    $q->execute([$scope,$tid]);$location=$q->fetchColumn();
    $q=$pdo->prepare('SELECT location_id,pokemon_mode FROM location_positions WHERE campaign_id=? AND pokemon_id=? FOR UPDATE');
    $q->execute([$scope,$pid]);$pos=$q->fetch(PDO::FETCH_ASSOC);
    if($location===false||$location===null||!$pos||(string)$pos['location_id']!==(string)$location||
        !in_array($pos['pokemon_mode'],['follow','stay'],true))throw new DomainException('Pokémon non presente.',409);
    pokelar_as_assert_no_battle($pdo,$scope,$owner,$pid);
    // Return a discriminated server policy result, not a general waiver.
    // A requirement substitution is permitted only for an explicitly
    // classified noncritical requirement, never ingredients, nuclei, ACL,
    // station levels or other mandatory costs.
    $policy=$authorize($pdo,$ctx,$pokemon,$mode,$req);
    if(!is_array($policy)||($policy['approved']??null)!==true)throw new DomainException('Supporto non autorizzato.',403);
    if($mode==='requirement'&&($policy['requirementClass']??null)!=='noncritical_capability')
        throw new DomainException('Requisito non sostituibile.',403);
    return ['pokemonId'=>$pid,'bonusDice'=>$mode==='die'?1:0,'substitution'=>$mode==='requirement'?$req:null];
}
