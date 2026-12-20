<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
require_once $api.'campaign_activities.php';
require_once $api.'campaign_cf_config.php';
require_once $api.'campaign_cf_recipes.php';

if(pokelar_as_ready($db)){
    foreach($db->query("SELECT w.campaign_id,w.canonical_day,w.enabled_global,w.revision
        FROM as_windows w JOIN campaign_config c ON c.id=w.campaign_id WHERE c.status IN ('active','archived')") as $entry){
        row('activity_windows',[$entry['campaign_id'],$entry['canonical_day'],$entry['enabled_global'],$entry['revision']]);
    }
    foreach($db->query("SELECT b.campaign_id,b.trainer_id,b.canonical_day,b.enabled_individual,b.budget_ut,b.spent_ut,b.revision
        FROM as_trainer_days b JOIN campaign_config c ON c.id=b.campaign_id
        JOIN trainers t ON t.campaign_id=b.campaign_id AND t.id=b.trainer_id
        WHERE c.status IN ('active','archived') AND t.is_archived=0 AND t.trainer_type='PG'") as $entry){
        row('activity_budgets',[$entry['campaign_id'],$entry['trainer_id'],$entry['canonical_day'],$entry['enabled_individual'],
            $entry['budget_ut'],$entry['spent_ut'],$entry['revision']]);
    }
}
if(pokelar_table_exists($db,'cf_location_resources')){
    $catalogue=[];
    foreach($db->query("SELECT r.* FROM cf_location_resources r JOIN campaign_config c ON c.id=r.campaign_id
        WHERE c.status IN ('active','archived') ORDER BY r.campaign_id,r.location_id")->fetchAll() as $entry){
        $scope=$entry['campaign_id'];
        $data=$catalogue[$scope]??=pokelar_cf_recipe_data($db,$scope);
        $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
        $materials=[];
        foreach(json_decode($entry['activities_json'],true,512,JSON_THROW_ON_ERROR) as $activity=>$policy){
            try{
                $pool=pokelar_cf_profile_materials($data,$policy['profile'],$activity,$policy['enabledRare'],$policy['excluded']);
            }catch(DomainException $e){$pool=[];}
            $materials[$activity]=array_map(static fn($item)=>['slug'=>$item['slug'],'name'=>$refs[$item['slug']]['name']],$pool);
        }
        row('activity_resources',[$scope,$entry['location_id'],$entry['biome'],$entry['capacity_ut'],$entry['remaining_ut'],
            $entry['enabled'],$entry['revision'],$entry['activities_json'],json_encode((object)$materials,JSON_THROW_ON_ERROR)]);
    }

}
if(pokelar_table_exists($db,'cf_material_bindings')){
    $refs=array_column(pokelar_cf_seed_catalog()['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')")->fetchAll() as $campaign){
        $scope=$campaign['id'];
        $bindingsQuery=$db->prepare('SELECT slug,item_id FROM cf_material_bindings WHERE campaign_id=? ORDER BY slug');
        $bindingsQuery->execute([$scope]);
        $bindings=$bindingsQuery->fetchAll(PDO::FETCH_KEY_PAIR);
        foreach($refs as $slug=>$ref){
            try{$item=pokelar_cf_model($db,$scope,$slug,$refs,$bindings,true);}
            catch(DomainException $e){continue;}
            row('activity_materials',[$scope,$slug,$item['id']]);
        }
    }
}

// Keep rejected collisions as well as validated exact models so that the
// Worker cannot provision a second model for an occupied name or slug.
$seed=pokelar_cf_seed_catalog()['CATALOGO_RIFERIMENTI.json']['items'];
$checkCandidate=$db->prepare('SELECT * FROM items WHERE slug=? OR name=? ORDER BY id');
foreach($seed as $ref){
    if($ref['item_id']!==null)continue;
    $checkCandidate->execute([$ref['slug'],$ref['name']]);
    $candidates=$checkCandidate->fetchAll(PDO::FETCH_ASSOC);
    if(!$candidates)continue;
    $candidate=$candidates[0];
    $exact=count($candidates)===1&&$candidate['slug']===$ref['slug']&&$candidate['name']===$ref['name']&&
        $candidate['category']===$ref['category']&&(bool)$candidate['is_custom']&&!(bool)$candidate['is_consumable']&&
        (bool)$candidate['is_stackable']&&!(bool)$candidate['is_healing_item']&&$candidate['default_max_uses']===null&&
        $candidate['healing_units']===null&&empty($candidate['use_profile_json'])&&empty($candidate['effect_definitions_json']);
    $status=$exact?'proposed_match_review':(count($candidates)>1?'collision':'metadata_mismatch');
    row('activity_material_candidates',[$ref['slug'],$exact?$candidate['id']:null,$status]);
}
