<?php
declare(strict_types=1);
// Scoped CAM preview. Ordinary activities use server-calculated pools and
// server dice. Special compatibility, manual and situational no-roll approval
// remain closed until the Master approval contract is mounted.
require_once __DIR__.'/campaign_cf_config.php';
require_once __DIR__.'/progression.php';
require_once __DIR__.'/campaign_device.php';
require_once __DIR__.'/campaign_activity_support.php';
require_once __DIR__.'/campaign_camera.php';
function pokelar_cf_api_match(string $method,string $route):?string{
    if($method==='GET'&&($route==='/activities/cf/reviews'||$route==='/activities/cf/collaboration'||$route==='/activities/cf'||preg_match('~^/activities/cf/receipt/[A-Za-z0-9_-]{16,80}$~D',$route)))return 'read';
    if($method==='POST'&&in_array($route,['/activities/cf/preview','/activities/cf/resolve','/activities/cf/invite','/activities/cf/decide-invite','/activities/cf/cancel-invite','/activities/cf/execute-invite','/activities/cf/request-review'],true))return 'trainer_write';
    if($method==='GET'&&in_array($route,['/admin/activities/cf','/admin/activities/cf/reviews','/admin/activities/cf/recipes'],true))return 'master_read';
    if($method==='POST'&&$route==='/admin/activities/cf/decide-review')return 'master_write';
    if($method==='PUT'&&in_array($route,['/admin/activities/cf/materials','/admin/activities/cf/station','/admin/activities/cf/resources','/admin/activities/cf/recipes'],true))return 'master_write';
    return null;
}
function pokelar_cf_fields(array $body,array $keys):void{
    if(array_diff(array_keys($body),$keys))throw new DomainException('Campi non validi.',400);
}
function pokelar_cf_uint(mixed $v):int{
    if(!is_int($v)||$v<0||$v>2147483647)throw new DomainException('Valore non valido.',400);return $v;
}
function pokelar_cf_id(mixed $v):int{
    return pokelar_entity_id($v);
}
function pokelar_cf_revision_value(mixed $v):string{
    if(!is_string($v)||pokelar_cam_uint($v)===null)throw new DomainException('Revisione non valida.',400);return $v;
}
function pokelar_cf_sheet(PDO $pdo,array $ctx,string $attribute,string $skill):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,true);
    if(!in_array($attribute,['dexterity','insight','clever'],true)||!in_array($skill,['crafts','science','cooking','medicine','nature','alert'],true))
        throw new LogicException('Unmapped CF skill');
    $q=$pdo->prepare('SELECT * FROM trainers WHERE campaign_id=? AND id=? FOR UPDATE');$q->execute([$scope,$tid]);$row=$q->fetch(PDO::FETCH_ASSOC);
    $skills=pokelar_own_skills($pdo,$tid);
    $a=(int)$row[$attribute];$s=$skills[$skill]??0;
    if($a<0||$a>100||$s<0||$s>100)throw new DomainException('Scheda da riconciliare.',409);
    return ['attribute'=>$attribute,'attributeValue'=>$a,'skill'=>$skill,'skillValue'=>$s,'base'=>$a+$s];
}
function pokelar_cf_module(PDO $pdo,array $ctx,mixed $choice,array $allowed):array{
    if($choice===null)return ['module'=>null,'moduleBonus'=>0];
    if(!is_string($choice)||!isset($allowed[$choice]))throw new DomainException('Modulo non pertinente.',403);
    if(!pokelar_equipped_module_level($pdo,(int)$ctx['trainerId'],$choice,$ctx['campaignId']))throw new DomainException('Modulo non equipaggiato o PokéLar spento.',409);
    return ['module'=>$choice,'moduleBonus'=>$allowed[$choice]];
}
function pokelar_cf_scene(PDO $pdo,array $ctx):array{
    try{return (new \Pokelar\Locations\Runtime($pdo,$ctx))->projection((int)$ctx['trainerId'])['dto'];}
    catch(\Pokelar\Locations\ApiProblem){throw new DomainException('Luogo non accessibile.',403);}
}
function pokelar_cf_scene_require(PDO $pdo,array $ctx,int $revision):array{
    $scene=pokelar_cf_scene($pdo,$ctx);
    if(!$scene['current']||!empty($scene['suspended'])||$scene['current']['positionRevision']!==$revision)
        throw new DomainException('Posizione modificata o non accessibile.',409);
    return $scene;
}
function pokelar_cf_portable(PDO $pdo,array $ctx,array $recipe,int $id,array $bindings):array{
    $data=pokelar_cf_seed_catalog();$spec=array_column($data['POSTAZIONI.json']['specializations'],null,'key')[$recipe['station']['specialization']]??null;
    $slug=$spec['portable_level_1_item']??null;
    if(!$slug)throw new DomainException('Nessuna postazione portatile prevista.',409);
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    $m=pokelar_cf_model($pdo,$ctx['campaignId'],$slug,$refs,$bindings);
    pokelar_lock_trainer_inventory($pdo,(int)$ctx['trainerId'],$ctx['campaignId']);
    $q=$pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? AND item_id=? AND quantity>0 FOR UPDATE');
    $q->execute([$id,$ctx['trainerId'],$m['id']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    $capacity=$m['default_max_uses']??$m['healing_units']??null;
    if(!$r||(int)$r['used_count']!==0||pokelar_json_decode_array($r['units_json'])||
        ($r['max_uses']===null?null:(int)$r['max_uses'])!==($capacity===null?null:(int)$capacity)||
        pokelar_inventory_reserved($pdo,$id,0,$ctx['campaignId'])!==0)
        throw new DomainException('Kit portatile non disponibile.',409);
    return ['available'=>true,'specialization'=>$recipe['station']['specialization'],'level'=>1,'capabilities'=>[]];
}
function pokelar_cf_canonical_craft_auth(PDO $pdo,array $ctx,array $cmd,array $recipe,bool $review=false):array{
    pokelar_cf_scene_require($pdo,$ctx,$cmd['positionRevision']);
    // No blanket approval for special balls, reviewed recipes or nuclei.
    if(!$review&&(!empty($recipe['master_review_required'])||$recipe['category']==='Poké Ball'||!empty($cmd['support'])))
        throw new DomainException('Serve una specifica autorizzazione del Master.',403);
    $mode=$cmd['mode']??null;$policy=$recipe['roll_policy']['mode'];
    if(($policy==='automatic'&&$mode!=='no_roll')||($policy==='required'&&$mode==='no_roll')||(!$review&&$mode!==($policy==='automatic'?'no_roll':'digital')))throw new DomainException('Modalità di prova non autorizzata.',403);
    $bindings=pokelar_cf_bindings($pdo,$ctx['campaignId']);$station=null;$excluded=[];
    $choice=$cmd['station']??null;
    if($choice!==null){
        if(!is_array($choice))throw new DomainException('Postazione non valida.',400);
        if(($choice['kind']??null)==='entity'){
            pokelar_cf_fields($choice,['kind','id','revision','entityRevision']);
            $station=pokelar_cf_station_context($pdo,$ctx,pokelar_cf_id($choice['id']??null),pokelar_cf_revision_value($choice['revision']??null),
                pokelar_cf_revision_value($choice['entityRevision']??null),$cmd['positionRevision']);
        }elseif(($choice['kind']??null)==='portable'){
            pokelar_cf_fields($choice,['kind','id']);$id=pokelar_cf_id($choice['id']??null);
            $station=pokelar_cf_portable($pdo,$ctx,$recipe,$id,$bindings);$excluded[]=$id;
        }else throw new DomainException('Postazione non valida.',400);
    }
    $sheet=pokelar_cf_sheet($pdo,$ctx,$recipe['attribute_key'],$recipe['skill_key']);
    $allowed=$mode!=='no_roll'&&$recipe['module_id']!==null?[$recipe['module_id']=>$recipe['module_bonus_dice']]:[];
    $module=pokelar_cf_module($pdo,$ctx,$cmd['module']??null,$allowed);
    $support=pokelar_cf_review_support($pdo,$ctx,$cmd,$review,$recipe,$station);
    if($support['substitution']!==null)$station['capabilities'][]=$support['substitution'];
    $pool=$sheet['base']+$module['moduleBonus']+$support['bonusDice'];
    if($mode==='no_roll'&&$policy==='situational'&&$sheet['skillValue']<($recipe['roll_policy']['automatic_min_skill']??1))throw new DomainException('Skill insufficiente per prova automatica.',409);
    if(in_array($mode,['manual','successes'],true))pokelar_cf_roll($pool,$mode,$cmd['evidence']??null);
    return ['approved'=>true,'pool'=>$pool,'skill'=>$sheet['skillValue'],'breakdown'=>$sheet+$module+['pokemonBonus'=>$support['bonusDice']],
        'station'=>$station,'bindings'=>$bindings,'excludedInventory'=>$excluded,'itemCompatibilityConfirmed'=>true,'safeApproved'=>$review,'specialApproved'=>$review,'support'=>$support];
}
function pokelar_cf_canonical_forage_auth(PDO $pdo,array $ctx,array $cmd,bool $review=false):array{
    if(($cmd['mode']??null)==='no_roll'||(!$review&&(($cmd['mode']??null)!=='digital'||!empty($cmd['support']))))throw new DomainException('Modalità di prova non autorizzata.',403);
    $auth=pokelar_cf_resource_context($pdo,$ctx,$cmd['locationId'],$cmd['activity'],$cmd['resourceRevision'],$cmd['positionRevision']);
    $rule=pokelar_cf_seed_catalog()['FORAGING_TABLES.json']['activity_rules'][$auth['activity']];
    $sheet=pokelar_cf_sheet($pdo,$ctx,$rule['attribute'],$rule['skill']);
    // Explicit, conservative mapping of the approved pertinent bonuses.
    // Indirect MAP/MED and tool support still require case-specific policy.
    $allowed=['SCAN'=>2];
    if(in_array($auth['profile'],['industrial_recover','industrial_recycle','lab_recover'],true))$allowed['REPAIR']=2;
    $module=pokelar_cf_module($pdo,$ctx,$cmd['module']??null,$allowed);
    $support=pokelar_cf_review_support($pdo,$ctx,$cmd,$review,null,null);
    $pool=$sheet['base']+$module['moduleBonus']+$support['bonusDice'];
    if(in_array($cmd['mode'],['manual','successes'],true))pokelar_cf_roll($pool+pokelar_cf_seed_catalog()['FORAGING_TABLES.json']['time_bonus_by_ut'][$cmd['ut']],$cmd['mode'],$cmd['evidence']??null);
    return ['approved'=>true,'basePool'=>$pool,'breakdown'=>$sheet+$module+['pokemonBonus'=>$support['bonusDice']],'support'=>$support]+$auth;
}
function pokelar_cf_command(array $body):array{
    $kind=$body['kind']??null;$cmd=$body['command']??null;
    if(!in_array($kind,['crafting','foraging'],true)||!is_array($cmd))throw new DomainException('Attività non valida.',400);
    if(isset($cmd['pushFate'])&&!is_bool($cmd['pushFate']))throw new DomainException('Pushing Fate non valido.',400);
    $common=['day','windowRevision','budgetRevision','positionRevision','mode','module','support','evidence','pushFate','approvalId'];
    pokelar_cf_fields($cmd,array_merge($common,$kind==='crafting'?['recipeId','groups','station']:['locationId','activity','resourceRevision','ut','target']));
    foreach(['day','positionRevision'] as $k)pokelar_cf_uint($cmd[$k]??null);
    foreach(['windowRevision','budgetRevision'] as $k)pokelar_cf_revision_value($cmd[$k]??null);
    if(!in_array($cmd['mode']??null,['digital','no_roll','manual','successes'],true)||(!empty($cmd['support'])&&!is_array($cmd['support']))||(isset($cmd['approvalId'])&&!is_string($cmd['approvalId']))|| (in_array($cmd['mode'],['digital','no_roll'],true)&&isset($cmd['evidence'])))throw new DomainException('Modalità non valida.',400);
    if($kind==='crafting'){
        if(!is_string($cmd['recipeId']??null)||!is_array($cmd['groups']??[]))throw new DomainException('Ricetta non valida.',400);
    }else{
        pokelar_cf_id($cmd['locationId']??null);pokelar_cf_uint($cmd['ut']??null);pokelar_cf_revision_value($cmd['resourceRevision']??null);
        if(!is_string($cmd['activity']??null)||(($cmd['target']??null)!==null&&!is_string($cmd['target'])))throw new DomainException('Ricerca non valida.',400);
    }
    return [$kind,$cmd];
}
function pokelar_cf_review_support(PDO $pdo,array $ctx,array $cmd,bool $review,?array $recipe,?array $station):array{
    $selection=$cmd['support']??[];
    if(!$selection)return ['pokemonId'=>null,'bonusDice'=>0,'substitution'=>null];
    if(!$review||!is_array($selection))throw new DomainException('Supporto da autorizzare.',403);
    if(($selection['mode']??null)==='die'&&$cmd['mode']==='no_roll')throw new DomainException('Nessuna prova a cui aggiungere un dado.',400);
    return pokelar_as_pokemon_support($pdo,$ctx,$selection,null,static function($db,$context,$pokemon,$mode,$req)use($recipe,$station){
        // CUC-011 explicitly permits a suitable Pokémon instead of cooling.
        // No other requirement, ingredient, level or permission is waived.
        if($mode==='requirement'&&(($recipe['recipe_id']??null)!=='CUC-011'||$req!=='cooling'||!$station))return ['approved'=>false];
        return ['approved'=>true,'requirementClass'=>'noncritical_capability'];
    });
}
function pokelar_cf_plan(PDO $pdo,array $ctx,string $kind,array $cmd,bool $review=false):array{
    $approved=null;$full=$cmd;
    if(isset($cmd['approvalId'])){
        if($review)throw new DomainException('Autorizzazione non valida.',400);
        require_once __DIR__.'/campaign_cf_reviews.php';
        $approved=pokelar_cf_review_authorized($pdo,$ctx,$kind,$cmd);
        unset($cmd['approvalId']);$review=true;
    }
    $p=$kind==='crafting'?pokelar_cf_craft_prepare($pdo,$ctx,$cmd,static fn($db,$c,$command,$r)=>pokelar_cf_canonical_craft_auth($db,$c,$command,$r,$review)):
        pokelar_cf_forage_prepare($pdo,$ctx,$cmd,static fn($db,$c,$command)=>pokelar_cf_canonical_forage_auth($db,$c,$command,$review));
    if($approved){
        if(!hash_equals($approved['snapshot'],pokelar_cf_preview_token($ctx,$kind,$cmd,$p)))throw new DomainException('Condizioni modificate: nuova autorizzazione necessaria.',409);
        $p['reviewId']=$full['approvalId'];
    }
    return $p;
}
function pokelar_cf_preview_token(array $ctx,string $kind,array $cmd,array $plan):string{
    // Optimistic snapshot, not an authorization credential. All checks
    // are repeated inside the same transaction before RNG and debit.
    return hash('sha256',json_encode([$ctx['campaignId'],$ctx['trainerId'],$ctx['userId'],$ctx['revision']??null,$kind,pokelar_as_normalize_command($cmd),$plan],JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE));
}
function pokelar_cf_preview(PDO $pdo,array $ctx,string $kind,array $cmd,bool $review=false):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,true);
    pokelar_as_require_current($pdo,$scope,$cmd['day']);
    $w=pokelar_as_window($pdo,$scope,$cmd['day']);$b=pokelar_as_budget($pdo,$scope,$tid,$cmd['day']);
    if(!$w['enabled']||!$b['enabled'])throw new DomainException('Attività Secondarie chiuse.',403);
    if($w['revision']!==$cmd['windowRevision']||$b['revision']!==$cmd['budgetRevision'])throw new DomainException('Contesto attività modificato.',409);
    pokelar_as_assert_idle($pdo,$scope,$tid);
    $p=pokelar_cf_plan($pdo,$ctx,$kind,$cmd,$review);
    if($p['costUT']>$b['remainingUT'])throw new DomainException('UT insufficienti.',409);
    $breakdown=$p['auth']['breakdown'];
    $summary=['ok'=>true,'kind'=>$kind,'costUT'=>$p['costUT'],'mode'=>$p['mode'],'breakdown'=>$breakdown,
        'token'=>pokelar_cf_preview_token($ctx,$kind,$cmd,$p)];
    if($kind==='crafting')return $summary+['pool'=>$p['mode']==='no_roll'?null:$p['auth']['pool'],'difficulty'=>$p['recipe']['difficulty'],'inputs'=>$p['inputs']];
    return $summary+['pool'=>$p['auth']['basePool']+$p['forage']['timeBonus'],'timeBonus'=>$p['forage']['timeBonus'],'targetMinimum'=>$p['forage']['targetMinimum']];
}
function pokelar_cf_resolve(PDO $pdo,array $ctx,string $kind,array $cmd,string $key,string $token,?callable $random=null):array{
    if(!preg_match('/^[a-f0-9]{64}$/D',$token))throw new DomainException('Anteprima non valida.',400);
    // Token in the semantic command binds exact replay to original preview.
    return pokelar_as_execute_immediate($pdo,$ctx,$kind,$key,$cmd+['previewToken'=>$token],
        function(PDO $db,array $context,array $ignored)use($kind,$cmd,$token):array{
            $p=pokelar_cf_plan($db,$context,$kind,$cmd);
            if(!hash_equals($token,pokelar_cf_preview_token($context,$kind,$cmd,$p)))throw new DomainException('Anteprima modificata: aggiornala.',409);
            return $p;
        },
        static fn(PDO $db,array $context,array $p)=>$kind==='crafting'?pokelar_cf_craft_apply($db,$context,$p,$random):pokelar_cf_forage_apply($db,$context,$p,'pokelar_cf_resource_spend',$random));
}
// Advisory read-only presentation of normal recipes and the current trainer's
// intact ingredients. No locks, provisioning, inventory mutation or authority.
function pokelar_cf_crafting_presentation(PDO $pdo,array $ctx,array $catalog,array $data):array{
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    $q=$pdo->prepare('SELECT slug,item_id FROM cf_material_bindings WHERE campaign_id=?');$q->execute([$scope]);$bindings=$q->fetchAll(PDO::FETCH_KEY_PAIR);
    $q=$pdo->prepare('SELECT * FROM trainers WHERE campaign_id=? AND id=?');$q->execute([$scope,$tid]);$owner=$q->fetch(PDO::FETCH_ASSOC);
    if(!$owner)return ['items'=>(object)[],'recipes'=>(object)[],'availableByStation'=>(object)[]];
    $visible=array_fill_keys(array_column($catalog['recipes'],'id'),true);$needed=[];$recipes=[];
    foreach($data['RICETTE.json']['recipes'] as $r){
        if(!isset($visible[$r['recipe_id']]))continue;
        foreach($r['ingredients'] as $g){
            if(isset($g['slug']))$needed[$g['slug']]=true;
            foreach($g['allowed_items']??[] as $a)$needed[$a['slug']]=true;
        }
        // Display possible positive outputs only. Do not expose success thresholds
        // or use this data as an execution quote.
        $options=[];
        foreach($r['outcomes'] as $tier){
            $outputs=[];
            foreach($tier['outputs'] as $o){
                $needed[$o['slug']]=true;
                $outputs[]=['slug'=>$o['slug'],'name'=>$o['name'],'quantity'=>$o['quantity']];
            }
            if($outputs&&!in_array($outputs,$options,true))$options[]=$outputs;
        }
        $main=$r['main_item']['slug']??($options[0][0]['slug']??null);
        if($main!==null)$needed[$main]=true;
        $recipes[$r['recipe_id']]=['mainSlug'=>$main,'outputs'=>$options];
    }
    $specs=array_column($data['POSTAZIONI.json']['specializations'],null,'key');$portableSlugs=[];
    foreach($catalog['portable'] as $st){
        $slug=$specs[$st['specialization']]['portable_level_1_item']??null;
        if($slug!==null){$needed[$slug]=true;$portableSlugs['portable:'.$st['id']]=$slug;}
    }
    $items=[];$counts=[];$eligibleRows=[];$models=[];
    $q=$pdo->prepare('SELECT i.* FROM trainer_inventory i JOIN trainers t ON t.id=i.trainer_id WHERE t.campaign_id=? AND t.id=? AND i.quantity>0 ORDER BY i.id');
    $q->execute([$scope,$tid]);$inventory=$q->fetchAll(PDO::FETCH_ASSOC);$byModel=[];
    foreach($inventory as $row)$byModel[(string)$row['item_id']][]=$row;
    foreach(array_keys($needed) as $slug){
        try{$m=pokelar_cf_model($pdo,$scope,$slug,$refs,$bindings,true);}
        catch(DomainException $e){continue;} // Unresolved/unauthorized is unknown, never zero.
        $models[$slug]=$m;
        $items[$slug]=['name'=>$m['name'],'description'=>$m['description']??'','imageUrl'=>$m['image_url']??null];
        $counts[$slug]=0;
        foreach($byModel[(string)$m['id']]??[] as $row){
            if(!pokelar_cf_ingredient_eligible($pdo,$scope,$owner,$m,$row))continue;
            $counts[$slug]+=(int)$row['quantity'];
            $eligibleRows[(string)$row['id']]=['slug'=>$slug,'quantity'=>(int)$row['quantity']];
        }
    }
    $stock=['free'=>(object)$counts];$stations=[];$portable=[];
    foreach($catalog['stations'] as $st)$stock['entity:'.$st['id']]=(object)$counts;
    foreach($catalog['portable'] as $st){
        $key='portable:'.$st['id'];$slug=$portableSlugs[$key]??null;$m=$models[$slug]??null;
        if(!$m)continue;
        $row=null;foreach($byModel[(string)$m['id']]??[] as $candidate)if((int)$candidate['id']===$st['id']){$row=$candidate;break;}
        $cap=$m['default_max_uses']??$m['healing_units']??null;
        if(!$row||(int)$row['used_count']!==0||pokelar_json_decode_array($row['units_json'])||
            ($row['max_uses']===null?null:(int)$row['max_uses'])!==($cap===null?null:(int)$cap)||
            pokelar_inventory_reserved($pdo,(int)$row['id'],0,$scope)!==0)continue;
        $portable[]=$st;$stations[$key]=['itemSlug'=>$slug];
        $available=$counts;$excluded=$eligibleRows[(string)$st['id']]??null;
        if($excluded)$available[$excluded['slug']]-=$excluded['quantity'];
        $stock[$key]=(object)$available;
    }
    return ['items'=>(object)$items,'recipes'=>(object)$recipes,'stations'=>(object)$stations,'availableByStation'=>(object)$stock,'portable'=>$portable];
}
function pokelar_cf_player_catalog(PDO $pdo,array $ctx):array{
    [$scope,$tid]=pokelar_as_operation_actor($pdo,$ctx,false);
    $day=pokelar_as_read_day($pdo,$ctx);$scene=pokelar_cf_scene($pdo,$ctx);
    $out=['ok'=>true,'ready'=>true,'day'=>$day,'current'=>$scene['current']?['locationId'=>$scene['current']['locationId'],'positionRevision'=>$scene['current']['positionRevision']]:null,'recipes'=>[],'stations'=>[],'portable'=>[],'resources'=>null,'foragingLocations'=>[],'suspended'=>!empty($scene['suspended']),'modules'=>[],'items'=>[],'supportPokemon'=>[]];
    $q=$pdo->prepare('SELECT will_current FROM trainers WHERE id=? AND campaign_id=?');$q->execute([$tid,$scope]);$out['willCurrent']=max(0,(int)$q->fetchColumn());
    if($out['suspended'])return $out;
    $data=pokelar_cf_recipe_data($pdo,$scope,false);
    foreach($data['CATALOGO_RIFERIMENTI.json']['items'] as $item)$out['items'][]=['slug'=>$item['slug'],'name'=>$item['name']];
    // Master enabling a resource explicitly authorizes this limited activity
    // projection, not discovery, movement, maps, or access to the actual room.
    $q=$pdo->prepare("SELECT r.location_id,r.revision,r.remaining_ut,r.activities_json,l.name,l.public_name,l.description,l.cover_asset_id
        FROM cf_location_resources r JOIN locations l ON l.campaign_id=r.campaign_id AND l.id=r.location_id
        WHERE r.campaign_id=? AND r.enabled=1 ORDER BY COALESCE(NULLIF(l.public_name,''),l.name),l.id");
    $q->execute([$scope]);
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r){
        $policies=json_decode($r['activities_json'],true,512,JSON_THROW_ON_ERROR);
        $activities=array_keys($policies);
        if(!$activities)continue;
        $materials=[];$refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
        foreach($policies as $activity=>$policy){
            try{$rows=pokelar_cf_profile_materials($data,$policy['profile'],$activity,$policy['enabledRare'],$policy['excluded']);}
            catch(DomainException $e){$rows=[];}
            $materials[$activity]=array_map(static fn($m)=>['slug'=>$m['slug'],'name'=>$refs[$m['slug']]['name']],$rows);
        }
        $entry=['locationId'=>(int)$r['location_id'],'name'=>$r['public_name']?:$r['name'],'revision'=>(string)$r['revision'],'remaining'=>$r['remaining_ut']===null?null:(int)$r['remaining_ut'],'activities'=>$activities,'materials'=>$materials];
        if(!empty($r['description']))$entry['description']=$r['description'];
        if($r['cover_asset_id']!==null)$entry['imageUrl']='/api/media/cover/'.$entry['locationId'].'/'.$r['cover_asset_id'];
        $out['foragingLocations'][]=$entry;
        if($entry['locationId']===($out['current']['locationId']??null))$out['resources']=$entry;
    }
    foreach(['MED','REPAIR','SCAN'] as $mod)if(pokelar_equipped_module_level($pdo,$tid,$mod,$scope))$out['modules'][]=$mod;
    // Crafting stations and physically present Pokémon remain location-bound.
    if(!$out['current'])return $out;
    $q=$pdo->prepare("SELECT p.id,p.name FROM trainer_pokemon p JOIN location_positions pos ON pos.campaign_id=p.campaign_id AND pos.pokemon_id=p.id WHERE p.campaign_id=? AND p.trainer_id=? AND p.is_reserve=0 AND p.hp_current>0 AND pos.location_id=? AND pos.pokemon_mode IN ('follow','stay') ORDER BY p.id");
    $q->execute([$scope,$tid,$out['current']['locationId']]);foreach($q->fetchAll(PDO::FETCH_ASSOC) as $p)$out['supportPokemon'][]=['id'=>(int)$p['id'],'name'=>$p['name']];
    foreach($data['RICETTE.json']['recipes'] as $r){
        if($r['visibility']!=='normal')continue;
        $out['recipes'][]=['id'=>$r['recipe_id'],'name'=>$r['name'],'category'=>$r['category'],'costUT'=>$r['time_ut'],'station'=>$r['station'],
            'ingredients'=>$r['ingredients'],'module'=>$r['module_id'],'mode'=>$r['roll_policy']['mode']==='automatic'?'no_roll':'digital',
            'masterReview'=>!empty($r['master_review_required'])||$r['category']==='Poké Ball','situational'=>$r['roll_policy']['mode']==='situational'];
    }
    foreach($scene['pois'] as $poi){
        $e=$poi['entity']??null;if(!$e)continue;
        $q=$pdo->prepare('SELECT s.*,e.revision AS entity_revision,e.state_json,e.category FROM cf_stations s JOIN entity_instances e ON e.campaign_id=s.campaign_id AND e.id=s.entity_id WHERE s.campaign_id=? AND s.entity_id=? AND s.enabled=1');
        $q->execute([$scope,$e['id']]);$s=$q->fetch(PDO::FETCH_ASSOC);if(!$s)continue;
        $state=pokelar_entity_state($s['category'],json_decode($s['state_json'],true,512,JSON_THROW_ON_ERROR));
        if($state['integrity']!=='intact'||(isset($state['power'])&&$state['power']!=='on'))continue;
        $out['stations'][]=['kind'=>'entity','id'=>(int)$s['entity_id'],'name'=>$poi['name'],'specialization'=>$s['specialization'],'level'=>(int)$s['station_level'],'revision'=>(string)$s['revision'],'entityRevision'=>(string)$s['entity_revision'],'capabilities'=>json_decode($s['capabilities_json'],true,512,JSON_THROW_ON_ERROR)];
    }
    foreach($data['POSTAZIONI.json']['specializations'] as $spec){
        if(!$spec['portable_level_1_item'])continue;
        $q=$pdo->prepare('SELECT i.id,m.id AS model_id,m.name FROM trainer_inventory i JOIN items m ON m.id=i.item_id WHERE i.trainer_id=? AND m.slug=? AND i.quantity>0 ORDER BY i.id');
        $q->execute([$tid,$spec['portable_level_1_item']]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r)if(pokelar_cam_item_access($pdo,$ctx,$r['model_id']))$out['portable'][]=['kind'=>'portable','id'=>(int)$r['id'],'name'=>$r['name'],'specialization'=>$spec['key'],'level'=>1,'capabilities'=>[]];
    }
    $presentation=pokelar_cf_crafting_presentation($pdo,$ctx,$out,$data);
    $out['portable']=$presentation['portable']??$out['portable'];
    unset($presentation['portable']);
    $out['craftingPresentation']=$presentation;
    return $out;
}
function pokelar_cf_api(PDO $pdo,array $ctx,string $method,string $route,array $body=[]):array{
    $cap=pokelar_cf_api_match($method,$route);
    if($cap===null)throw new DomainException('Operazione non disponibile.',404);
    $master=str_starts_with($route,'/admin/');
    if(($ctx['role']??null)!==($master?'master':'trainer')||($cap!=='read'&&$cap!=='master_read'&&empty($ctx['write'])))throw new DomainException('Accesso non disponibile.',403);
    if(in_array($route,['/activities/cf/reviews','/activities/cf/request-review','/admin/activities/cf/reviews','/admin/activities/cf/decide-review'],true)){
        require_once __DIR__.'/campaign_cf_reviews.php';return pokelar_cf_review_api($pdo,$ctx,$route,$body);
    }
    if(in_array($route,['/activities/cf/collaboration','/activities/cf/invite','/activities/cf/decide-invite','/activities/cf/cancel-invite','/activities/cf/execute-invite'],true)){
        require_once __DIR__.'/campaign_cf_cooperation.php';return pokelar_cf_coop_api($pdo,$ctx,$route,$body);
    }
    if(!pokelar_cf_config_ready($pdo)){
        if($method==='GET'&&in_array($route,['/activities/cf','/admin/activities/cf'],true))return ['ok'=>true,'ready'=>false];
        throw new DomainException('Crafting e Foraging non inizializzati.',503);
    }
    if($route==='/admin/activities/cf/recipes'){
        if($method==='GET')return pokelar_cf_master_recipe_catalog($pdo,$ctx);
        return pokelar_cf_save_recipe($pdo,$ctx,$body);
    }
    if($route==='/activities/cf')return pokelar_cf_player_catalog($pdo,$ctx);
    if(str_starts_with($route,'/activities/cf/receipt/')){
        [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,false);
        $key=substr($route,strlen('/activities/cf/receipt/'));pokelar_as_request_key($key);
        $row=pokelar_as_find_operation($pdo,$scope,$actor,$key);
        if(!$row||(int)$row['trainer_id']!==$tid||!in_array($row['kind'],['crafting','foraging'],true))throw new DomainException('Ricevuta non disponibile.',404);
        return pokelar_as_public_receipt($row);
    }
    if(!$master){
        pokelar_cf_fields($body,$route==='/activities/cf/preview'?['kind','command']:['kind','command','requestKey','token']);
        [$kind,$cmd]=pokelar_cf_command($body);
        if($route==='/activities/cf/preview')return pokelar_cf_preview($pdo,$ctx,$kind,$cmd);
        if(!is_string($body['requestKey']??null)||!is_string($body['token']??null))throw new DomainException('Richiesta non valida.',400);
        return pokelar_cf_resolve($pdo,$ctx,$kind,$cmd,$body['requestKey'],$body['token']);
    }
    if($method==='GET'){
        $scope=pokelar_as_scope($pdo,$ctx);pokelar_as_root($pdo,$scope);
        $data=pokelar_cf_seed_catalog();
        $q=$pdo->prepare('SELECT id,name,cover_asset_id FROM locations WHERE campaign_id=? ORDER BY name,id');$q->execute([$scope]);$locations=$q->fetchAll(PDO::FETCH_ASSOC);foreach($locations as &$l){$l['imageUrl']=$l['cover_asset_id']===null?null:'/api/media/cover/'.$l['id'].'/'.$l['cover_asset_id'];unset($l['cover_asset_id']);}unset($l);
        $q=$pdo->prepare("SELECT e.id,p.name,p.location_id,e.category FROM entity_instances e JOIN location_pois p ON p.campaign_id=e.campaign_id AND p.id=e.poi_id WHERE e.campaign_id=? AND e.category IN ('machine','other') ORDER BY e.id");$q->execute([$scope]);$entities=$q->fetchAll(PDO::FETCH_ASSOC);
        $q=$pdo->prepare('SELECT * FROM cf_stations WHERE campaign_id=? ORDER BY entity_id');$q->execute([$scope]);$stations=$q->fetchAll(PDO::FETCH_ASSOC);
        $q=$pdo->prepare('SELECT * FROM cf_location_resources WHERE campaign_id=? ORDER BY location_id');$q->execute([$scope]);$resources=$q->fetchAll(PDO::FETCH_ASSOC);
        $forage=$data['FORAGING_TABLES.json'];$refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
        $rareBySlug=[];foreach($forage['rare_families'] as $family=>$def){$members=$def['slugs'];foreach($def['groups'] as $g)$members=array_merge($members,$forage['groups'][$g]);foreach($members as $slug)$rareBySlug[$slug][]=$family;}
        $profiles=[];foreach($forage['profiles'] as $key=>$profile){
            try{$rows=pokelar_cf_profile_materials($data,$key,$profile['activity'],array_keys($forage['rare_families']));}catch(DomainException $e){$rows=[];}
            foreach($rows as &$row){$row['name']=$refs[$row['slug']]['name'];$row['rareFamilies']=array_values(array_unique($rareBySlug[$row['slug']]??[]));}unset($row);
            $profiles[$key]=$rows;
        }
        $bindings=pokelar_cf_bindings($pdo,$scope);
        $report=pokelar_cf_catalog_preflight($pdo,$ctx);
        foreach($report['rows'] as &$row){
            $row['name']=$refs[$row['slug']]['name'];$row['usable']=false;$row['category']=$refs[$row['slug']]['category']??null;
            if($row['status']==='matched'||isset($bindings[$row['slug']])){
                try{$model=pokelar_cf_model($pdo,$scope,$row['slug'],$refs,$bindings);$row['usable']=true;$row['imageUrl']=$model['image_url']??null;$row['category']=$model['category']??$row['category'];}
                catch(DomainException $e){$row['issue']=$e->getMessage();}
            }
        }unset($row);
        return ['ok'=>true,'ready'=>true,'foragingProfiles'=>$profiles,'locations'=>$locations,'entities'=>$entities,'stations'=>$stations,'resources'=>$resources,'bindings'=>$bindings,
            'references'=>$report,'specializations'=>$data['POSTAZIONI.json']['specializations'],'biomes'=>$data['FORAGING_TABLES.json']['biome_defaults'],'rareFamilies'=>array_keys($data['FORAGING_TABLES.json']['rare_families']),'profiles'=>array_map(static fn($p)=>$p['activity'],$data['FORAGING_TABLES.json']['profiles'])];
    }
    if($route==='/admin/activities/cf/materials'){
        pokelar_cf_fields($body,['slugs','createMissing']);
        if(!is_array($body['slugs']??null)||!is_bool($body['createMissing']??null))throw new DomainException('Materiali non validi.',400);
        return ['ok'=>true,'bindings'=>pokelar_cf_prepare_materials($pdo,$ctx,$body['slugs'],$body['createMissing'])];
    }
    $expected=$body['expectedRevision']??null;if($expected!==null)pokelar_cf_revision_value($expected);
    if(!is_bool($body['enabled']??null))throw new DomainException('Configurazione non valida.',400);
    if($route==='/admin/activities/cf/station'){
        pokelar_cf_fields($body,['entityId','specialization','level','capabilities','enabled','expectedRevision']);
        if(!is_string($body['specialization']??null)||!is_array($body['capabilities']??null))throw new DomainException('Postazione non valida.',400);
        return ['ok'=>true]+pokelar_cf_station_configure($pdo,$ctx,pokelar_cf_id($body['entityId']??null),$body['specialization'],pokelar_cf_uint($body['level']??null),$body['capabilities'],$body['enabled'],$expected);
    }
    pokelar_cf_fields($body,['locationId','biome','capacity','activities','enabled','restock','expectedRevision','prepareMaterials']);
    if(!array_key_exists('capacity',$body)||($body['capacity']!==null&&!is_int($body['capacity']))||!is_string($body['biome']??null)||!is_array($body['activities']??null)||!is_bool($body['restock']??null))
        throw new DomainException('Risorse non valide.',400);
    if(isset($body['prepareMaterials'])&&!is_bool($body['prepareMaterials']))throw new DomainException('Configurazione materiali non valida.',400);
    return ['ok'=>true]+pokelar_cf_resource_configure($pdo,$ctx,pokelar_cf_id($body['locationId']??null),$body['biome'],$body['capacity'],$body['activities'],$body['enabled'],$body['restock'],$expected,$body['prepareMaterials']??false);
}
