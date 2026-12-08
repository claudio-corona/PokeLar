<?php
declare(strict_types=1);

// CAM-E7: the only authorized cross-campaign copy is a custom item model.
// No copy of stock, inventory, grants, receipts, media or other entities.
function pokelar_cam_copy_contexts(PDO $pdo,array $claims,string $source,string $destination):array{
    if($source===$destination||!pokelar_cam_valid_id($source)||!pokelar_cam_valid_id($destination))
        pokelar_cam_deny(422,'COPY_CAMPAIGNS_INVALID');
    pokelar_cam_platform($pdo,$claims);
    $ids=[$source,$destination];sort($ids,SORT_STRING);
    $roots=[];
    foreach($ids as $id)$roots[$id]=pokelar_cam_admin_root($pdo,$id);
    $actor=pokelar_cam_platform($pdo,$claims,true);
    $contexts=[];
    foreach($ids as $id){
        $q=$pdo->prepare("SELECT campaign_role,status,trainer_id,revision FROM campaign_memberships WHERE campaign_id=? AND user_id=? FOR UPDATE");
        $q->execute([$id,$actor['id']]);$m=$q->fetch(PDO::FETCH_ASSOC);
        if(!$m||$m['campaign_role']!=='master'||$m['status']!=='active'||$m['trainer_id']!==null)
            pokelar_cam_deny(404,'COPY_CONTEXT_NOT_AVAILABLE');
        if($roots[$id]['status']!=='active')pokelar_cam_deny(409,'COPY_CAMPAIGN_INACTIVE');
        $contexts[$id]=pokelar_cam_context($pdo,$claims,$id,pokelar_cam_context_revision($actor,$m,$roots[$id]),'master_write',true);
    }
    return [$actor,$contexts[$source],$contexts[$destination]];
}
function pokelar_cam_copy_source(PDO $pdo,array $ctx,string $id):array{
    if(!pokelar_cam_item_access($pdo,$ctx,$id,true,true))pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT * FROM items WHERE id=? FOR UPDATE');$q->execute([$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)pokelar_cam_deny(404,'ITEM_NOT_AVAILABLE');
    return $r;
}
function pokelar_cam_copy_dependencies(array $r):array{
    $issues=[];
    // Never carry private/external image references to another campaign.
    if(isset($r['image_url'])&&trim((string)$r['image_url'])!=='')$issues[]='imageUrl';
    // Profiles are copied only if their existing validators fully recognize
    // them. Free-form or unknown extension keys must not be silently dropped.
    foreach(['use_profile_json'=>'useProfile','effect_definitions_json'=>'effectDefinitions'] as $col=>$name){
        if(!isset($r[$col])||$r[$col]==='')continue;
        // Conservative initial gate: nonempty structured definitions require
        // a dependency-specific review before copying them cross-campaign.
        $issues[]=$name;
    }
    return $issues;
}
function pokelar_cam_item_copy_http(PDO $pdo,array $claims,string $method,string $route,array $body):?array{
    $m=[];
    $preview=$method==='GET'&&preg_match('~^/platform/item-model-copies/(master|[a-f0-9]{32})/(master|[a-f0-9]{32})/([1-9][0-9]*)$~D',$route,$m);
    if(!$preview&&!($method==='POST'&&$route==='/platform/item-model-copies'))return null;
    pokelar_cam_platform($pdo,$claims);
    if($preview){
        $source=$m[1];$destination=$m[2];$id=pokelar_cam_admin_http_id($m[3]);
        return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$source,$destination,$id){
            [, $src,]=pokelar_cam_copy_contexts($pdo,$claims,$source,$destination);
            $r=pokelar_cam_copy_source($pdo,$src,$id);
            $dependencies=pokelar_cam_copy_dependencies($r);
            return ['ok'=>true,'sourceItemId'=>$id,'sourceCampaign'=>$source,'destinationCampaign'=>$destination,
                'name'=>$r['name'],'slug'=>$r['slug'],'category'=>$r['category'],
                'sourceRevision'=>pokelar_cam_item_model_revision($r),'dependencies'=>$dependencies,'copyAllowed'=>!$dependencies];
        });
    }
    pokelar_cam_admin_http_fields($body,['sourceItemId','sourceCampaign','destinationCampaign','newSlug','expectedSourceRevision','requestKey']);
    $source=pokelar_cam_admin_http_string($body,'sourceCampaign');$destination=pokelar_cam_admin_http_string($body,'destinationCampaign');
    $id=pokelar_cam_admin_http_id($body['sourceItemId']??null);
    $slug=pokelar_cam_admin_http_string($body,'newSlug');$expected=pokelar_cam_admin_http_string($body,'expectedSourceRevision');
    $key=pokelar_cam_admin_http_string($body,'requestKey');
    if(strlen($slug)>128||!preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/D',$slug)||
        !preg_match('/^[a-f0-9]{64}$/D',$expected)||!preg_match('/^[A-Za-z0-9_-]{16,128}$/D',$key))
        pokelar_cam_deny(422,'COPY_INPUT_INVALID');
    $fingerprint=hash('sha256',json_encode([$source,$destination,$id,$slug,$expected],JSON_THROW_ON_ERROR));
    $receiptKey=hash('sha256',$key);
    return pokelar_cam_admin_tx($pdo,function()use($pdo,$claims,$source,$destination,$id,$slug,$expected,$fingerprint,$receiptKey){
        [$actor,$src,$dst]=pokelar_cam_copy_contexts($pdo,$claims,$source,$destination);
        // Actor account lock serializes receipts even for different root pairs.
        // This is a new copy receipt, never a copy of the source's game history.
        $q=$pdo->prepare("SELECT details_json FROM operation_logs WHERE actor_user_id=? AND scope_kind='global'
            AND campaign_id IS NULL AND action='cam.item.copy.receipt' AND entity_id=? LIMIT 2 FOR UPDATE");
        $q->execute([$actor['id'],$receiptKey]);$receipts=$q->fetchAll(PDO::FETCH_COLUMN);
        if(count($receipts)>1)pokelar_cam_deny(409,'COPY_RECEIPT_AMBIGUOUS');
        if($receipts){
            $r=json_decode($receipts[0],true,512,JSON_THROW_ON_ERROR);
            if(!is_string($r['fingerprint']??null)||!hash_equals($r['fingerprint'],$fingerprint))
                pokelar_cam_deny(409,'COPY_REQUEST_CONFLICT');
            return ['ok'=>true,'dbId'=>$r['dbId'],'replayed'=>true];
        }
        $r=pokelar_cam_copy_source($pdo,$src,$id);
        if(!hash_equals(pokelar_cam_item_model_revision($r),$expected))pokelar_cam_deny(409,'ITEM_MODEL_STALE');
        if(pokelar_cam_copy_dependencies($r))pokelar_cam_deny(409,'COPY_DEPENDENCIES_UNRESOLVED');
        $q=$pdo->prepare("SELECT 1 FROM items WHERE slug=? AND scope_namespace IN ('G',?) LIMIT 1 FOR UPDATE");
        $q->execute([$slug,'C:'.$destination]);if($q->fetchColumn()!==false)pokelar_cam_deny(409,'ITEM_SLUG_CONFLICT');
        // Explicit definition-only allowlist; do not copy unknown columns,
        // primary keys, timestamps, stock or any historical row.
        $fields=['name','category','description','effect','cost','is_healing_item','default_max_uses',
            'is_consumable','is_stackable','healing_units','special_properties'];
        $data=['slug'=>$slug,'scope_kind'=>'campaign','scope_namespace'=>'C:'.$destination,'campaign_id'=>$destination,'is_custom'=>1];
        foreach($fields as $field)$data[$field]=$r[$field];
        try{$pdo->prepare('INSERT INTO items('.implode(',',array_keys($data)).') VALUES('.implode(',',array_fill(0,count($data),'?')).')')->execute(array_values($data));}
        catch(PDOException $e){if((int)($e->errorInfo[1]??0)===1062)pokelar_cam_deny(409,'ITEM_SLUG_CONFLICT');throw $e;}
        $new=(int)$pdo->lastInsertId();
        pokelar_cam_admin_audit($pdo,$actor['id'],$source,'cam.item.copy.out','items',$id,[]);
        pokelar_cam_admin_audit($pdo,$actor['id'],$destination,'cam.item.copy.in','items',(string)$new,[]);
        pokelar_cam_admin_audit($pdo,$actor['id'],null,'cam.item.copy.receipt','item_copy',$receiptKey,['fingerprint'=>$fingerprint,'dbId'=>$new]);
        return ['ok'=>true,'dbId'=>$new,'replayed'=>false];
    });
}
