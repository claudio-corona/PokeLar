<?php
declare(strict_types=1);
// R05.2 transactional adapters: canonical rules + shared AS ledger, no
// client-controlled price, pool, result or authority. Real location/station
// policy and catalogue binding supplied by trusted server domain callbacks.
require_once __DIR__.'/campaign_cf_rules.php';
require_once __DIR__.'/campaign_cf_recipes.php';
require_once __DIR__.'/campaign_activity_collaboration.php';
function pokelar_cf_model(PDO $pdo,string $scope,string $slug,array $references,array $bindings,bool $readOnly=false):array{
    $ref=$references[$slug]??null;
    if(!$ref)throw new DomainException('Riferimento materiale non disponibile.',409);
    if(!empty($ref['recipe_model'])){
        $id=(string)$ref['item_id'];
        if(!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$id))throw new DomainException('Strumento non disponibile.',409);
        $q=$pdo->prepare('SELECT * FROM items WHERE id=? AND slug=?'.($readOnly?'':' FOR UPDATE'));
        $q->execute([$id,$slug]);$m=$q->fetch(PDO::FETCH_ASSOC);
        if(!$m||$m['name']!==$ref['name']||$m['category']!==$ref['category'])throw new DomainException('Strumento della ricetta modificato. Verifica il ricettario.',409);
        return $m;
    }
    $checked=pokelar_cf_catalog_ref($pdo,$scope,$ref,$readOnly);
    if($checked['status']==='matched')$id=$checked['itemId'];
    elseif($checked['status']==='proposed_match_review'&&isset($bindings[$slug]))$id=(string)$bindings[$slug];
    else throw new DomainException('Materiale non associato al catalogo: '.$ref['name'].'. Chiedi al Master di verificare i materiali nella configurazione dell’attività.',409);
    if(!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$id))throw new DomainException('Strumento non disponibile.',409);
    $q=$pdo->prepare('SELECT * FROM items WHERE id=? AND slug=?'.($readOnly?'':' FOR UPDATE'));$q->execute([$id,$slug]);$m=$q->fetch(PDO::FETCH_ASSOC);
    if(!$m||$m['name']!==$ref['name']||$m['category']!==$ref['category'])throw new DomainException('Modello strumento modificato.',409);
    if($ref['item_id']===null&&(
        !(bool)$m['is_custom']||(bool)$m['is_consumable']||!(bool)$m['is_stackable']||(bool)$m['is_healing_item']||$m['default_max_uses']!==null||
        $m['healing_units']!==null||!empty($m['use_profile_json'])||!empty($m['effect_definitions_json'])))
        throw new DomainException('Definizione materiale non compatibile.',409);
    return $m;
}
// Shared eligibility predicate for the read-only catalogue and transactional execution.
function pokelar_cf_ingredient_eligible(PDO $pdo,string $scope,array $owner,array $m,array $row,array $excludedInventory=[]):bool{
    $id=(int)$row['id'];$cap=$m['default_max_uses']??$m['healing_units']??null;
    return !in_array($id,$excludedInventory,true)&&pokelar_inventory_reserved($pdo,$id,0,$scope)===0&&
        (int)(pokelar_progression_state($owner)['megaDevice']??0)!==$id&&!pokelar_catalog_mega_equipment($pdo,(int)$m['id'],$m['name'],$scope)&&
        (int)$row['used_count']===0&&!pokelar_json_decode_array($row['units_json'])&&
        ($row['max_uses']===null?null:(int)$row['max_uses'])===($cap===null?null:(int)$cap);
}
function pokelar_cf_inventory_prepare(PDO $pdo,array $ctx,array $inputs,array $possibleOutputs,array $refs,array $bindings,array $excludedInventory=[]):array{
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    $q=$pdo->prepare('SELECT * FROM trainers WHERE campaign_id=? AND id=? FOR UPDATE');$q->execute([$scope,$tid]);$owner=$q->fetch(PDO::FETCH_ASSOC);
    if(!$owner)throw new DomainException('Allenatore non disponibile.',404);
    $models=[];$alloc=[];
    foreach(array_unique(array_merge(array_keys($inputs),array_keys($possibleOutputs))) as $slug)$models[$slug]=pokelar_cf_model($pdo,$scope,$slug,$refs,$bindings);
    foreach($inputs as $slug=>$qty){
        $m=$models[$slug];$remaining=$qty;
        $q=$pdo->prepare('SELECT * FROM trainer_inventory WHERE trainer_id=? AND item_id=? AND quantity>0 ORDER BY id FOR UPDATE');
        $q->execute([$tid,$m['id']]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row){
            $id=(int)$row['id'];
            if(!pokelar_cf_ingredient_eligible($pdo,$scope,$owner,$m,$row,$excludedInventory))continue;
            $take=min($remaining,(int)$row['quantity']);$alloc[$slug][]=['id'=>$id,'take'=>$take,'quantity'=>(int)$row['quantity']];$remaining-=$take;
            if($remaining===0)break;
        }
        if($remaining!==0)throw new DomainException('Ingredienti integri insufficienti.',409);
    }
    return ['models'=>$models,'allocations'=>$alloc];
}
function pokelar_cf_inventory_apply(PDO $pdo,array $ctx,array $prepared,array $consumed,array $outputs):void{
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    $actor=['role'=>$ctx['role'],'id'=>$ctx['userId'],'email'=>'','trainer_id'=>$tid];
    foreach($consumed as $slug=>$qty){
        $remaining=$qty;
        foreach($prepared['allocations'][$slug]??[] as $a){
            $take=min($remaining,$a['take']);$left=$a['quantity']-$take;
            [$status,$payload]=pokelar_admin_roster_service($pdo,$actor,$left===0?'DELETE':'PATCH','/admin/inventory/'.$a['id'],$left===0?[]:['quantity'=>$left],$scope);
            if($status>=400)throw new DomainException('Consumo materiali non completato.',409);
            $remaining-=$take;if($remaining===0)break;
        }
        if($remaining!==0)throw new LogicException('CF unplanned consumption');
    }
    foreach($outputs as $slug=>$qty){
        $m=$prepared['models'][$slug]??null;if(!$m)throw new LogicException('CF unplanned output');
        $cap=$m['default_max_uses']??$m['healing_units']??null;
        $item=['item_id'=>$m['id'],'item_name'=>$m['name'],'category'=>$m['category'],'description'=>$m['description'],'image_url'=>$m['image_url'],'max_uses'=>$cap];
        if((bool)$m['is_stackable'])pokelar_append_inventory($pdo,$tid,$item,$qty,'BORSA',null,$scope);
        else for($i=0;$i<$qty;$i++)pokelar_append_inventory($pdo,$tid,$item,1,'BORSA',null,$scope);
    }
}
/** Trusted authorize callback verifies exact station/presence, skill/bonus,
 * manual mode authority, reviewed material bindings, special ball integrity
 * and safe no-roll policy. It must not mutate or perform RNG.
 * The prepare/apply boundary is shared with AS helper consent and replay. */
function pokelar_cf_craft(PDO $pdo,array $ctx,string $key,array $command,callable $authorize,?callable $random=null):array{
    return pokelar_as_execute_immediate($pdo,$ctx,'crafting',$key,$command,
        function(PDO $db,array $context,array $cmd)use($authorize):array{
            return pokelar_cf_craft_prepare($db,$context,$cmd,$authorize);
        },
        function(PDO $db,array $context,array $plan)use($random):array{
            return pokelar_cf_craft_apply($db,$context,$plan,$random);
        });
}
/** authorize derives profile, activity, local capacity and revision from
 * canonical location policy. writeCapacity must CAS that same configuration
 * in this transaction; no stock or E18 mutations. */
function pokelar_cf_forage(PDO $pdo,array $ctx,string $key,array $command,callable $authorize,callable $writeCapacity,?callable $random=null):array{
    return pokelar_as_execute_immediate($pdo,$ctx,'foraging',$key,$command,
        function(PDO $db,array $context,array $cmd)use($authorize):array{
            return pokelar_cf_forage_prepare($db,$context,$cmd,$authorize);
        },
        function(PDO $db,array $context,array $plan)use($writeCapacity,$random):array{
            return pokelar_cf_forage_apply($db,$context,$plan,$writeCapacity,$random);
        });
}

function pokelar_cf_craft_prepare(PDO $db,array $context,array $cmd,callable $authorize):array{
    $data=pokelar_cf_recipe_data($db,$context['campaignId'],true);$r=pokelar_cf_recipe($data,$cmd['recipeId']??'');
    $groups=$cmd['groups']??[];if(!is_array($groups))throw new DomainException('Ingredienti non validi.',400);
    $inputs=pokelar_cf_ingredients($r,$groups);
    $auth=$authorize($db,$context,$cmd,$r);
    if(!is_array($auth)||($auth['approved']??null)!==true||!is_int($auth['pool']??null)||!is_int($auth['skill']??null)||
        (!empty($r['master_review_required'])&&($auth['specialApproved']??null)!==true))
        throw new DomainException('Ricetta non autorizzata.',403);
    // Capture balls and other special item compatibility must be
    // positively confirmed by canonical policy, not inferred by slug.
    if(($r['category']==='Poké Ball'||$r['is_recycling'])&&($auth['itemCompatibilityConfirmed']??null)!==true)
        throw new DomainException('Compatibilità dei componenti non confermata.',409);
    pokelar_cf_require_station($r,$auth['station']??null);
    $possible=[];foreach($r['outcomes'] as $tier)foreach($tier['outputs'] as $o)$possible[$o['slug']]=true;
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    // Bind this execution to the exact models saved with this recipe.
    foreach($r['_recipeRefs']??[] as $ref)$refs[$ref['slug']]=$ref;
    $inventory=pokelar_cf_inventory_prepare($db,$context,$inputs,$possible,$refs,$auth['bindings']??[],$auth['excludedInventory']??[]);
    return ['costUT'=>$r['time_ut'],'recipe'=>$r,'inputs'=>$inputs,'auth'=>$auth,'inventory'=>$inventory,'mode'=>$cmd['mode']??'digital','evidence'=>$cmd['evidence']??null]+(!empty($cmd['pushFate'])?['pushFate'=>true]:[]);
}
function pokelar_cf_forage_prepare(PDO $db,array $context,array $cmd,callable $authorize):array{
    $auth=$authorize($db,$context,$cmd);
    if(!is_array($auth)||($auth['approved']??null)!==true||!is_int($auth['basePool']??null)||!is_int($cmd['ut']??null)||!array_key_exists('remaining',$auth))
        throw new DomainException('Ricerca non autorizzata.',403);
    $data=pokelar_cf_seed_catalog();$f=pokelar_cf_forage_plan($data,$auth['profile'],$auth['activity'],$cmd['ut'],$cmd['target']??null,$auth['enabledRare']??[],$auth['excluded']??[],$auth['remaining']);
    $possible=[];foreach($f['tiers'] as $tier)foreach($tier as $row)foreach($row['members'] as $slug)$possible[$slug]=true;
    $inventory=pokelar_cf_inventory_prepare($db,$context,[],$possible,array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug'),$auth['bindings']??[]);
    return ['costUT'=>$f['costUT'],'forage'=>$f,'auth'=>$auth,'inventory'=>$inventory,'mode'=>$cmd['mode']??'digital','evidence'=>$cmd['evidence']??null]+(!empty($cmd['pushFate'])?['pushFate'=>true]:[]);
}
function pokelar_cf_craft_apply(PDO $db,array $context,array $plan,?callable $random=null):array{
    $a=$plan['auth'];
    if(!empty($plan['pushFate'])&&$plan['mode']==='no_roll')throw new DomainException('Nessuna prova a cui applicare Pushing Fate.',409);
    $will=pokelar_activity_push_fate($db,['key'=>'activity','trainerId'=>(int)$context['trainerId'],'sourceId'=>(int)$context['trainerId']],$plan['pushFate']??false,$a['pool'],$context['campaignId']);
    $out=pokelar_cf_craft_outcome($plan['recipe'],$plan['inputs'],$plan['mode'],$a['pool'],$plan['evidence'],$a['safeApproved']??false,$a['skill'],$random,$will);
    pokelar_cf_inventory_apply($db,$context,$plan['inventory'],$out['consumed'],$out['outputs']);
    return ['status'=>$out['status'],'result'=>['recipeId'=>$plan['recipe']['recipe_id']]+$out];
}
function pokelar_cf_forage_apply(PDO $db,array $context,array $plan,callable $writeCapacity,?callable $random=null):array{
    $will=pokelar_activity_push_fate($db,['key'=>'activity','trainerId'=>(int)$context['trainerId'],'sourceId'=>(int)$context['trainerId']],$plan['pushFate']??false,$plan['auth']['basePool']+$plan['forage']['timeBonus'],$context['campaignId']);
    $out=pokelar_cf_forage_outcome($plan['forage'],$plan['auth']['basePool']+$plan['forage']['timeBonus'],$plan['mode'],$plan['evidence'],$random,$will);
    if($writeCapacity($db,$context,$plan['auth'],$out['remainingAfter'])!==true)throw new DomainException('Capacità del luogo modificata.',409);
    pokelar_cf_inventory_apply($db,$context,$plan['inventory'],[],$out['outputs']);
    return ['status'=>$out['status'],'result'=>['profile'=>$plan['forage']['profile'],'activity'=>$plan['forage']['activity']]+$out];
}
