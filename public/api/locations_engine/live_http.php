<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/Runtime.php';

function pokelar_location_preview(PDO $pdo,array $cfg,array $ctx,\Pokelar\Locations\Runtime $live,int $viewer,bool $image):array|string{
    if(($ctx['role']??null)!=='master')throw new \Pokelar\Locations\ApiProblem(403,'MASTER_REQUIRED');
    $p=$live->projection($viewer);$dto=$p['dto'];$plan=$p['plan'];
    if(!$image){
        if($dto['map']!==null)$dto['map']['imageUrl']='/api/admin/location-preview/'.$viewer.'/image';
        // Use the same viewer ACL for the preview's portrait route.
        $prefix='/api/locations/me/avatar/';
        $preview='/api/admin/location-preview/'.$viewer.'/avatar/';
        if(isset($dto['selfAvatarUrl']))$dto['selfAvatarUrl']=$preview.'self';
        foreach($dto['presences'] as &$marker)if(isset($marker['avatarUrl'])&&str_starts_with($marker['avatarUrl'],$prefix))
            $marker['avatarUrl']=$preview.substr($marker['avatarUrl'],strlen($prefix));
        unset($marker);
        // Never expose internal revision, original URL, geometry or source ID.
        return $dto;
    }
    if(!$plan)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    return pokelar_location_render_plan($pdo,$cfg,$ctx,$plan);
}
function pokelar_location_render_plan(PDO $pdo,array $cfg,array $ctx,array $plan):string{
    // Do not call the legacy generic asset endpoint with an elevated role.
    // The source is selected exclusively by the current authorized projection.
    $q=$pdo->prepare("SELECT storage_path,mime_type FROM media_assets WHERE id=? AND campaign_id=? AND asset_type='location_image'");
    $q->execute([$plan['assetId'],$ctx['campaignId']]);$asset=$q->fetch(PDO::FETCH_ASSOC);
    if(!$asset||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp'],true))throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    // The map's originally verified asset can acquire an alias later. Recheck
    // storage isolation on every read; never serve another campaign's bytes.
    if(!str_starts_with($asset['storage_path'],'locations/'))throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT campaign_id,asset_type FROM media_assets WHERE BINARY storage_path=?');$q->execute([$asset['storage_path']]);
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $alias)
        if($alias['campaign_id']!==$ctx['campaignId']||!in_array($alias['asset_type'],['location_image','general'],true))throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');$q->execute([$asset['storage_path']]);
    if($q->fetchColumn()!==false)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $size=filesize($path);if(!$size||$size>5*1024*1024)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    $bytes=file_get_contents($path,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size)throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
    return \Pokelar\Locations\MapPngRenderer::render($bytes,$plan['width'],$plan['height'],$plan['coverage'],$plan['areas']);
}

function pokelar_location_player_read(PDO $pdo,array $cfg,array $ctx,\Pokelar\Locations\Runtime $live,?string $imageVersion=null):array|string{
    if(($ctx['role']??null)!=='trainer'||!isset($ctx['trainerId']))throw new \Pokelar\Locations\ApiProblem(403,'TRAINER_REQUIRED');
    $viewer=(int)$ctx['trainerId'];$p=$live->projection($viewer);$dto=$p['dto'];$plan=$p['plan'];
    // Separate image version from movement/status revision: no needless image
    // downloads on movement alone, no global revision or hidden IDs disclosed.
    $imageToken=$plan===null?null:hash_hmac('sha256',json_encode([$ctx['campaignId'],$viewer,$plan],JSON_THROW_ON_ERROR),$cfg['SESSION_SECRET']);
    if($imageVersion!==null){
        if(!$plan||!hash_equals($imageToken,$imageVersion))throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
        return pokelar_location_render_plan($pdo,$cfg,$ctx,$plan);
    }
    if($dto['map']!==null)$dto['map']['imageUrl']='/api/locations/me/image/'.$imageToken;
    $dto['version']=hash_hmac('sha256',json_encode([$ctx['campaignId'],$viewer,$dto],JSON_THROW_ON_ERROR),$cfg['SESSION_SECRET']);
    return $dto;
}

function pokelar_location_history_read(PDO $pdo,array $cfg,array $ctx,\Pokelar\Locations\Runtime $live,?int $mapId=null,?string $token=null):array|string{
    if($mapId===null)return ['ok'=>true]+$live->mapHistory();
    $p=$live->mapHistory($mapId);$map=$p['map'];$plan=$p['plan'];
    $version=hash_hmac('sha256',json_encode(['map-module',$ctx['campaignId'],$ctx['trainerId'],$mapId,$map['current'],$plan],JSON_THROW_ON_ERROR),$cfg['SESSION_SECRET']);
    if($token!==null){
        if(!hash_equals($version,$token))throw new \Pokelar\Locations\ApiProblem(404,'MAP_NOT_AVAILABLE');
        return pokelar_location_render_plan($pdo,$cfg,$ctx,$plan);
    }
    $map['imageUrl']='/api/locations/map-history/'.$mapId.'/image/'.$version;
    return ['ok'=>true,'map'=>$map];
}


// The projection grants access to the pictured trainer only, not to the generic
// media endpoint. Reuse its ownership, alias and cross-domain checks.
function pokelar_location_portrait(PDO $pdo,array $cfg,array $ctx,\Pokelar\Locations\Runtime $live,int $viewer,string $key,?array $broadcast=null):array{
    $ref=$live->portraitAsset($viewer,$key,$broadcast);
    if(!$ref)throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
    $asset=pokelar_cam_personal_media($pdo,['campaignId'=>$ctx['campaignId'],'role'=>'trainer','trainerId'=>(string)$ref['trainerId']],$ref['assetId']);
    if(!$asset||$asset['asset_type']!=='trainer_avatar'||!in_array($asset['mime_type'],['image/png','image/jpeg','image/webp','image/gif'],true))
        throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
    $path=pokelar_resolve_safe_upload_path($cfg,$asset['storage_path']);$base=realpath($cfg['UPLOADS_DIR']);
    if(!$path||!$base||substr($path,strlen($base)+1)!==$asset['storage_path'])throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
    $size=filesize($path);
    if(!$size||$size>5*1024*1024)throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
    $bytes=file_get_contents($path,false,null,0,5*1024*1024+1);
    if($bytes===false||strlen($bytes)!==$size)throw new \Pokelar\Locations\ApiProblem(404,'MEDIA_NOT_AVAILABLE');
    return ['mime'=>$asset['mime_type'],'bytes'=>$bytes];
}
