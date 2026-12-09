<?php
declare(strict_types=1);
require_once __DIR__.'/Runtime.php';

function pokelar_location_preview(PDO $pdo,array $cfg,array $ctx,\Pokelar\Locations\Runtime $live,int $viewer,bool $image):array|string{
    if(($ctx['role']??null)!=='master')throw new \Pokelar\Locations\ApiProblem(403,'MASTER_REQUIRED');
    $p=$live->projection($viewer);$dto=$p['dto'];$plan=$p['plan'];
    if(!$image){
        if($dto['map']!==null)$dto['map']['imageUrl']='/api/admin/location-preview/'.$viewer.'/image';
        // Never expose internal revision, original URL, geometry or source ID.
        return $dto;
    }
    if(!$plan)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $asset=pokelar_cam_http_media($pdo,$ctx,$plan['assetId']);
    if(!$asset)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $size=filesize($path);if(!$size||$size>5*1024*1024)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $bytes=file_get_contents($path,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    return \Pokelar\Locations\MapPngRenderer::render($bytes,$plan['width'],$plan['height'],$plan['coverage'],$plan['areas']);
}
