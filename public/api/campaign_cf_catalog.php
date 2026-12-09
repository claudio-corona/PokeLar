<?php
declare(strict_types=1);
// R05.2 catalogue preflight. Read-only, not an item seeder or recipe writer.
// No campaign-specific data or private recipes are contained in the seed.
require_once __DIR__.'/campaign_activities.php';
function pokelar_cf_seed_catalog():array{
    $root=__DIR__.'/../../database/seeds/activities/';
    $pin=json_decode((string)file_get_contents($root.'source.json'),true,512,JSON_THROW_ON_ERROR);
    $files=['CATALOGO_RIFERIMENTI.json','RICETTE.json','FORAGING_TABLES.json','POSTAZIONI.json'];
    $out=[];
    foreach($files as $name){
        $raw=file_get_contents($root.$name);
        if($raw===false||!is_string($pin['sha256'][$name]??null)||!hash_equals($pin['sha256'][$name],hash('sha256',$raw)))
            throw new RuntimeException('CF seed integrity check failed');
        $out[$name]=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
    }
    return $out;
}
/** Diagnostic references are NOT runtime IDs. Resolve only by exact slug
 * inside canonical official/current campaign scope; discrepancies remain
 * blocked for explicit review. Proposed definitions never auto-bind/insert. */
function pokelar_cf_catalog_ref(PDO $pdo,string $scope,array $ref):array{
    if(!$pdo->inTransaction()||!pokelar_cam_valid_id($scope))throw new LogicException('CF preflight requires CAM transaction');
    if(!is_string($ref['slug']??null)||!is_string($ref['name']??null)||!is_string($ref['category']??null)||!array_key_exists('item_id',$ref))
        throw new LogicException('Invalid CF catalogue reference');
    $q=$pdo->prepare("SELECT id,slug,name,category,scope_kind,scope_namespace,campaign_id,is_custom FROM items
        WHERE (scope_namespace='G' OR scope_namespace=? OR campaign_id=?) AND (slug=? OR name=?) ORDER BY id FOR UPDATE");
    $q->execute(['C:'.$scope,$scope,$ref['slug'],$ref['name']]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    $status='missing';$bound=null;
    if(count($rows)>1)$status='collision';
    elseif(count($rows)===1){
        $r=$rows[0];
        $official=$r['scope_kind']==='official'&&$r['scope_namespace']==='G'&&$r['campaign_id']===null&&(int)$r['is_custom']===0;
        $custom=$r['scope_kind']==='campaign'&&$r['scope_namespace']==='C:'.$scope&&$r['campaign_id']===$scope&&(int)$r['is_custom']===1;
        if(!$official&&!$custom)$status='scope_mismatch';
        elseif($r['slug']!==$ref['slug']||$r['name']!==$ref['name']||$r['category']!==$ref['category'])$status='metadata_mismatch';
        elseif($ref['item_id']===null)$status='proposed_match_review';
        elseif(!$official||(string)$r['id']!==(string)$ref['item_id'])$status='diagnostic_id_mismatch';
        else{$status='matched';$bound=(string)$r['id'];}
    }elseif($ref['item_id']===null)$status='proposed_missing';
    return ['slug'=>$ref['slug'],'status'=>$status,'itemId'=>$bound];
}
function pokelar_cf_catalog_preflight(PDO $pdo,array $ctx):array{
    if(($ctx['role']??null)!=='master')throw new DomainException('Preflight Master richiesto.',403);
    $scope=pokelar_as_scope($pdo,$ctx);pokelar_as_root($pdo,$scope);
    $data=pokelar_cf_seed_catalog();$refs=$data['CATALOGO_RIFERIMENTI.json']['items']??null;
    if(!is_array($refs)||count($refs)!==147)throw new RuntimeException('Invalid CF seed catalogue');
    $rows=[];$counts=[];
    foreach($refs as $ref){
        $row=pokelar_cf_catalog_ref($pdo,$scope,$ref);$rows[]=$row;
        $counts[$row['status']]=($counts[$row['status']]??0)+1;
    }
    return ['ok'=>true,'ready'=>($counts['matched']??0)===count($rows),'counts'=>$counts,'rows'=>$rows];
}
