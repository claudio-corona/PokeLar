<?php
declare(strict_types=1);
// Optional, campaign-local recipe overrides. The pinned seed remains immutable.
// No online DDL. Old deployments keep the original catalog until migration 09.
require_once __DIR__.'/campaign_cf_catalog.php';
function pokelar_cf_recipe_edits_ready(PDO $pdo):bool{
    return strtolower((string)pokelar_cam_schema_table($pdo,'cf_recipe_edits'))==='innodb';
}
function pokelar_cf_recipe_data(PDO $pdo,string $scope,bool $lock=false):array{
    $data=pokelar_cf_seed_catalog();
    if(!pokelar_cf_recipe_edits_ready($pdo))return $data;
    $q=$pdo->prepare('SELECT recipe_id,recipe_json,revision FROM cf_recipe_edits WHERE campaign_id=? ORDER BY recipe_id'.($lock?' FOR UPDATE':''));
    $q->execute([$scope]);
    $recipes=array_column($data['RICETTE.json']['recipes'],null,'recipe_id');
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row){
        $r=json_decode($row['recipe_json'],true,512,JSON_THROW_ON_ERROR);
        if(($r['recipe_id']??null)!==$row['recipe_id'])throw new RuntimeException('Invalid recipe override');
        $r['recipe_revision']=(string)$row['revision'];$recipes[$r['recipe_id']]=$r;
    }
    $data['RICETTE.json']['recipes']=array_values($recipes);
    $refs=array_column($data['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');
    // Only public recipes contribute new references to the player projection.
    foreach($recipes as $r)if($r['visibility']==='normal')
        foreach($r['_recipeRefs']??[] as $ref)if(!isset($refs[$ref['slug']]))$refs[$ref['slug']]=$ref;
    $data['CATALOGO_RIFERIMENTI.json']['items']=array_values($refs);
    return $data;
}
function pokelar_cf_recipe_editable_formula(array $r):bool{
    return !$r['is_recycling']&&empty($r['master_review_required'])&&$r['category']!=='Poké Ball'
        &&$r['roll_policy']['mode']==='required'&&!array_filter($r['ingredients'],static fn($g)=>isset($g['group']));
}
function pokelar_cf_master_recipe_catalog(PDO $pdo,array $ctx):array{
    $scope=pokelar_as_scope($pdo,$ctx);pokelar_as_root($pdo,$scope);
    $data=pokelar_cf_recipe_data($pdo,$scope);
    $recipes=$data['RICETTE.json']['recipes'];
    foreach($recipes as &$r){$r['formula_editable']=pokelar_cf_recipe_editable_formula($r);unset($r['_recipeRefs']);}unset($r);
    // Shared universal catalog: its models are already readable by every campaign.
    // Seed-backed references still use the existing exact binding checks at save.
    $items=$pdo->query('SELECT id,slug,name,category,description,image_url FROM items ORDER BY name,id')->fetchAll(PDO::FETCH_ASSOC);
    $items=array_map(static fn($r)=>['slug'=>$r['slug'],'name'=>$r['name'],'category'=>$r['category'],'description'=>$r['description'],'imageUrl'=>$r['image_url']],$items);
    return ['ok'=>true,'editable'=>pokelar_cf_recipe_edits_ready($pdo),'recipes'=>$recipes,'items'=>$items,'specializations'=>$data['POSTAZIONI.json']['specializations']];
}
function pokelar_cf_recipe_text(mixed $v,int $max,bool $required=false):string{
    if(!is_string($v)||mb_strlen($v)>$max||($required&&trim($v)===''))throw new DomainException('Testo ricetta non valido.',400);
    return trim($v);
}
function pokelar_cf_recipe_int(mixed $v,int $min,int $max):int{
    if(!is_int($v)||$v<$min||$v>$max)throw new DomainException('Valore ricetta fuori intervallo.',400);
    return $v;
}
function pokelar_cf_recipe_item(PDO $pdo,string $scope,mixed $slug,array $seedRefs,array $bindings,array &$extra,bool $output=false):array{
    if(!is_string($slug)||$slug===''||strlen($slug)>128)throw new DomainException('Articolo ricetta non valido.',400);
    if(isset($seedRefs[$slug])){
        $ref=$seedRefs[$slug];$m=pokelar_cf_model($pdo,$scope,$slug,$seedRefs,$bindings);
    }else{
        $q=$pdo->prepare('SELECT id,slug,name,category FROM items WHERE slug=? FOR UPDATE');$q->execute([$slug]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
        if(count($rows)!==1||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$rows[0]['id']))throw new DomainException('Articolo non disponibile: '.$slug,409);
        $m=$rows[0];$ref=['slug'=>$m['slug'],'name'=>$m['name'],'category'=>$m['category'],'item_id'=>(int)$m['id'],'recipe_model'=>true];$extra[$slug]=$ref;
    }
    // Preserve the approved special Ball/nucleus and evolutionary-stone policy.
    if($m['category']==='Poké Ball'||str_starts_with($slug,'nucleo-di-cattura-')||($output&&$m['category']==='Pietre evolutive'))
        throw new DomainException('Articolo speciale: occorre la ricetta canonica dedicata.',409);
    return ['slug'=>$ref['slug'],'name'=>$ref['name'],'item_id'=>$ref['item_id']];
}
function pokelar_cf_recipe_rows(PDO $pdo,string $scope,mixed $rows,array $refs,array $bindings,array &$extra,bool $output=false):array{
    if(!is_array($rows)||!array_is_list($rows)||!$rows||count($rows)>20)throw new DomainException('Elenco articoli non valido.',400);
    $out=[];$seen=[];
    foreach($rows as $row){
        if(!is_array($row))throw new DomainException('Articolo non valido.',400);
        pokelar_cf_fields($row,['slug','quantity']);
        $item=pokelar_cf_recipe_item($pdo,$scope,$row['slug']??null,$refs,$bindings,$extra,$output);
        if(isset($seen[$item['slug']]))throw new DomainException('Articolo duplicato: '.$item['name'],400);
        $seen[$item['slug']]=true;$out[]=$item+['quantity'=>pokelar_cf_recipe_int($row['quantity']??null,1,100)];
    }
    return $out;
}
function pokelar_cf_recipe_loss(mixed $loss,array $inputs):array{
    if(!is_array($loss)||!in_array($loss['mode']??null,['all_inputs','none','specified'],true))throw new DomainException('Perdita materiali non valida.',400);
    if($loss['mode']!=='specified')return ['mode'=>$loss['mode']];
    $items=$loss['items']??null;
    if(!is_array($items)||!array_is_list($items)||!$items||count($items)>20)throw new DomainException('Seleziona i materiali persi.',400);
    $limits=array_column($inputs,'quantity','slug');$seen=[];$out=[];
    foreach($items as $item){
        if(!is_array($item)||!is_string($item['slug']??null)||!isset($limits[$item['slug']])||isset($seen[$item['slug']]))throw new DomainException('Materiale perso non presente negli ingredienti.',400);
        $seen[$item['slug']]=true;$out[]=['slug'=>$item['slug'],'quantity'=>pokelar_cf_recipe_int($item['quantity']??null,1,$limits[$item['slug']])];
    }
    return ['mode'=>'specified','items'=>$out];
}
function pokelar_cf_recipe_loss_text(array $loss,array $inputs):string{
    if($loss['mode']==='none')return 'Nessun ingrediente';
    if($loss['mode']==='all_inputs')return 'Tutti gli ingredienti';
    $names=array_column($inputs,'name','slug');
    return implode('; ',array_map(static fn($r)=>$r['quantity'].' × '.($names[$r['slug']]??$r['slug']),$loss['items']));
}
function pokelar_cf_save_recipe(PDO $pdo,array $ctx,array $body):array{
    $scope=pokelar_cf_master_scope($pdo,$ctx);
    if(!pokelar_cf_recipe_edits_ready($pdo))throw new DomainException('Installare prima la migrazione 09 del ricettario.',409);
    pokelar_cf_fields($body,['recipeId','expectedRevision','name','notes','timeUT','visibility','stationLevel','formula']);
    $id=$body['recipeId']??null;$expected=$body['expectedRevision']??null;
    if($id!==null&&(!is_string($id)||strlen($id)>64))throw new DomainException('Ricetta non valida.',400);
    if($expected!==null)pokelar_cf_revision_value($expected);
    $data=pokelar_cf_recipe_data($pdo,$scope,true);
    $current=$id===null?null:(array_column($data['RICETTE.json']['recipes'],null,'recipe_id')[$id]??null);
    if($id!==null&&(!is_string($id)||!$current))throw new DomainException('Ricetta non disponibile.',404);
    if(($current['recipe_revision']??null)!==$expected)throw new DomainException('Ricetta modificata. Aggiorna il ricettario.',409);
    $formula=$body['formula']??null;
    if(!$current&&!is_array($formula))throw new DomainException('Configura la formula della nuova ricetta.',400);
    if($formula!==null&&$current&&!pokelar_cf_recipe_editable_formula($current))throw new DomainException('Formula speciale protetta: modifica solo i dati generali.',409);
    $name=pokelar_cf_recipe_text($body['name']??null,160,true);$notes=pokelar_cf_recipe_text($body['notes']??'',3000);
    $ut=pokelar_cf_recipe_int($body['timeUT']??null,1,8);$lv=pokelar_cf_recipe_int($body['stationLevel']??null,0,3);
    $visibility=$body['visibility']??null;
    if(!in_array($visibility,['normal','hidden'],true))throw new DomainException('Visibilità non valida.',400);
    if($current&&$formula===null&&$lv!==(int)$current['station']['min_level']&&($lv===0||$current['category']==='Poké Ball'||$current['is_recycling']||!empty($current['master_review_required'])))throw new DomainException('Livello protetto per questa formula.',409);
    $r=$current??['recipe_id'=>'CUS-'.bin2hex(random_bytes(10)),'is_recycling'=>false];
    $r['name']=$name;$r['notes']=$notes;$r['time_ut']=$ut;$r['visibility']=$visibility;
    if($formula!==null){
        if(!is_array($formula))throw new DomainException('Formula non valida.',400);
        pokelar_cf_fields($formula,['specialization','attribute','skill','module','bonus','difficulty','ingredients','tiers','loss','criticalLoss','cooling']);
        $specs=['crafts'=>'Artigianato','medicine'=>'Medicina','technology'=>'Tecnologia','cooking'=>'Cucina','chemistry'=>'Chimica'];
        $attrs=['dexterity'=>'Destrezza','clever'=>'Acume','insight'=>'Intuito'];
        $skills=['crafts'=>'Artigianato','science'=>'Scienza','cooking'=>'Cucina','medicine'=>'Medicina'];
        $sp=$formula['specialization']??null;$attr=$formula['attribute']??null;$skill=$formula['skill']??null;$module=$formula['module']??null;
        if(!is_string($sp)||!isset($specs[$sp])||!is_string($attr)||!isset($attrs[$attr])||!is_string($skill)||!isset($skills[$skill])||!in_array($module,[null,'MED','REPAIR','SCAN'],true)||!is_bool($formula['cooling']??null))throw new DomainException('Parametri prova non validi.',400);
        $bonus=pokelar_cf_recipe_int($formula['bonus']??null,0,3);
        if(($module===null&&$bonus!==0)||($module!==null&&$bonus===0)||($lv===0&&$formula['cooling']))throw new DomainException('Modulo o postazione non validi.',400);
        $diff=pokelar_cf_recipe_int($formula['difficulty']??null,1,5);
        $seed=array_column(pokelar_cf_seed_catalog()['CATALOGO_RIFERIMENTI.json']['items'],null,'slug');$bindings=pokelar_cf_bindings($pdo,$scope);$extra=[];
        $inputs=pokelar_cf_recipe_rows($pdo,$scope,$formula['ingredients']??null,$seed,$bindings,$extra);
        $tiers=$formula['tiers']??null;
        if(!is_array($tiers)||!array_is_list($tiers)||!$tiers||count($tiers)>10)throw new DomainException('Risultati non validi.',400);
        $outcomes=[['min_successes'=>0,'outputs'=>[]]];$previous=0;
        foreach($tiers as $tier){
            if(!is_array($tier))throw new DomainException('Risultato non valido.',400);
            pokelar_cf_fields($tier,['successes','outputs']);
            $n=pokelar_cf_recipe_int($tier['successes']??null,$diff,20);
            if($n<=$previous)throw new DomainException('Ordina i risultati per successi crescenti.',400);
            $previous=$n;$outcomes[]=['min_successes'=>$n,'outputs'=>pokelar_cf_recipe_rows($pdo,$scope,$tier['outputs']??null,$seed,$bindings,$extra,true)];
        }
        $loss=pokelar_cf_recipe_loss($formula['loss']??null,$inputs);$critical=pokelar_cf_recipe_loss($formula['criticalLoss']??null,$inputs);
        if(!$current||$sp!==$current['station']['specialization'])$r['category']=$specs[$sp];
        $main=$outcomes[1]['outputs'][0];unset($main['quantity']);
        $r=array_replace($r,['ingredients'=>$inputs,'attribute_key'=>$attr,'attribute_name'=>$attrs[$attr],'skill_key'=>$skill,'skill_name'=>$skills[$skill],
            'difficulty'=>$diff,'module_id'=>$module,'module_bonus_dice'=>$bonus,'outcomes'=>$outcomes,'consume_on_product'=>'all_inputs','consume_on_failure'=>$loss,
            'consume_on_critical_failure'=>$critical,'failure_text'=>pokelar_cf_recipe_loss_text($loss,$inputs),'critical_text'=>pokelar_cf_recipe_loss_text($critical,$inputs),
            'main_item'=>$main,'station'=>['specialization'=>$sp,'min_level'=>$lv,'extra_capabilities'=>$formula['cooling']?['cooling']:[]],
            'roll_policy'=>['mode'=>'required'],'_recipeRefs'=>array_values($extra)]);
    }else{$r['station']['min_level']=$lv;}
    unset($r['recipe_revision'],$r['formula_editable']);
    $key=$r['recipe_id'];$json=json_encode($r,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
    if($expected===null)$pdo->prepare('INSERT INTO cf_recipe_edits(campaign_id,recipe_id,recipe_json) VALUES(?,?,?)')->execute([$scope,$key,$json]);
    else{
        $q=$pdo->prepare('UPDATE cf_recipe_edits SET recipe_json=?,revision=revision+1 WHERE campaign_id=? AND recipe_id=? AND revision=?');$q->execute([$json,$scope,$key,$expected]);
        if($q->rowCount()!==1)throw new DomainException('Ricetta modificata. Aggiorna il ricettario.',409);
    }
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,$current?'cf.recipe.update':'cf.recipe.create','cf_recipe',$key,['name'=>$name,'visibility'=>$visibility,'formulaChanged'=>$formula!==null]);
    return ['ok'=>true,'recipeId'=>$key];
}
