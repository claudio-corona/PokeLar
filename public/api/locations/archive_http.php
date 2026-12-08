<?php
declare(strict_types=1);
require_once __DIR__.'/archive.php';
require_once __DIR__.'/../location_foundation.php';

// A verified private uploaded file only. The client never supplies path,
// dimensions or visibility assertions. No network, no remote URL fetching.
function pokelar_location_archive_inspect(PDO $pdo,array $cfg,array $ctx,int $id,string $scope):array{
    if($scope!==$ctx['campaignId'])throw new LogicException('Scope mismatch');
    $r=pokelar_cam_http_media($pdo,$ctx,$id);
    if(!$r||!in_array($r['mime_type'],['image/png','image/jpeg','image/webp'],true))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $p=pokelar_resolve_safe_upload_path($cfg,$r['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$p||!$base||substr($p,strlen($base)+1)!==$r['storage_path'])throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $size=filesize($p);if($size===false||$size<1||$size>5*1024*1024)throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $info=@getimagesize($p);
    if(!$info||$info[0]<1||$info[1]<1||$info[0]>8192||$info[1]>8192||$info[0]*$info[1]>12000000||($info['mime']??null)!==$r['mime_type']||!extension_loaded('gd'))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    $bytes=file_get_contents($p,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size||!($image=@imagecreatefromstring($bytes)))throw new \Pokelar\Locations\ApiProblem(409,'INVALID_PRIVATE_ASSET');
    unset($image);
    return ['private'=>true,'width'=>$info[0],'height'=>$info[1]];
}
function pokelar_location_archive_http(PDO $pdo,array $cfg,array $ctx,string $method,array $body):array{
    if(!pokelar_table_exists($pdo,'location_runtime'))throw new \Pokelar\Locations\ApiProblem(409,'RUNTIME_NOT_READY');
    $a=\Pokelar\Locations\archiveForContext($pdo,$ctx,fn(int $id,string $scope)=>pokelar_location_archive_inspect($pdo,$cfg,$ctx,$id,$scope));
    $kinds=['location','map','area','poi','link'];
    if($method==='GET'){
        $out=['ok'=>true];foreach($kinds as $kind){$list=$a->list($kind);$out['revision']=$list['revision'];$out[$kind]=$list['items'];}return $out;
    }
    if(array_diff(array_keys($body),['kind','id','expectedRevision','operation','fields'])||!in_array($body['kind']??null,$kinds,true)||!is_int($body['expectedRevision']??null)||$body['expectedRevision']<0)throw new InvalidArgumentException('INVALID_INPUT');
    $kind=$body['kind'];$id=$body['id']??null;$rev=$body['expectedRevision'];$op=$body['operation']??null;
    if($id!==null)\Pokelar\Locations\ArchiveInput::id($id);
    if($op==='delete'){
        if($id===null||!empty($body['fields']))throw new InvalidArgumentException('INVALID_INPUT');
        $out=$a->delete($kind,$id,$rev);
    }else{
        if(!in_array($op,['create','patch'],true)||($op==='create')!==($id===null)||!is_array($body['fields']??null))throw new InvalidArgumentException('INVALID_INPUT');
        $out=$a->save($kind,$id,$body['fields'],$rev,$op==='patch');
    }
    return ['ok'=>true]+$out;
}
