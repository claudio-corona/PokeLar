<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

use Pokelar\Locations\ApiProblem;
use Pokelar\Locations\ArchiveInput;
use Pokelar\Locations\Runtime;

function pokelar_silph_live_status(PDO $pdo,string $scope):array{
    $status=['ok'=>true,'ready'=>pokelar_table_exists($pdo,'location_live_broadcast'),'active'=>false,'revision'=>'0','presentation'=>'0'];
    if(!$status['ready'])return $status;
    $q=$pdo->prepare('SELECT location_id,map_id,revision,presentation FROM location_live_broadcast WHERE campaign_id=?');
    $q->execute([$scope]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)return $status;
    $status['revision']=(string)$row['revision'];
    $status['presentation']=(string)$row['presentation'];
    if($row['location_id']===null||$row['map_id']===null)return $status;

    // Existing installs can have different collations in the broadcast and
    // location tables. Scope each lookup by the authenticated campaign.
    $q=$pdo->prepare('SELECT name,public_name FROM locations WHERE campaign_id=? AND id=?');
    $q->execute([$scope,$row['location_id']]);$location=$q->fetch(PDO::FETCH_ASSOC);
    $q=$pdo->prepare('SELECT name,asset_id,width_px,height_px FROM location_maps WHERE campaign_id=? AND id=?');
    $q->execute([$scope,$row['map_id']]);$map=$q->fetch(PDO::FETCH_ASSOC);
    if(!$location||!$map||!$map['asset_id']||!$map['width_px']||!$map['height_px'])return $status;
    return array_replace($status,['active'=>true,'locationId'=>(int)$row['location_id'],'mapId'=>(int)$row['map_id'],
        'locationName'=>$location['public_name']?:$location['name'],'mapName'=>$map['name']]);
}

function pokelar_silph_live_write(PDO $pdo,array $ctx,array $body):array{
    if(($ctx['role']??null)!=='master'||empty($ctx['write']))throw new ApiProblem(403,'MASTER_REQUIRED');
    $action=$body['action']??null;
    $fields=['action','expectedRevision'];
    if($action==='share')$fields=array_merge($fields,['locationId','mapId']);
    if(!in_array($action,['share','present','stop'],true)||array_diff(array_keys($body),$fields)||
        !is_string($body['expectedRevision']??null)||!ctype_digit($body['expectedRevision']))
        throw new InvalidArgumentException('INVALID_INPUT');
    $runtime=new Runtime($pdo,$ctx); // Serialize with the scene and archive writers.
    $scope=$ctx['campaignId'];
    $status=pokelar_silph_live_status($pdo,$scope);
    if(!$status['ready'])throw new ApiProblem(409,'SILPH_LIVE_NOT_READY');
    if($status['revision']!==$body['expectedRevision'])throw new ApiProblem(409,'STALE_SCENE');
    if($action==='share'){
        $locationId=ArchiveInput::id($body['locationId']??null);
        $mapId=ArchiveInput::id($body['mapId']??null);
        $runtime->validateBroadcast($locationId,$mapId);
        $pdo->prepare('INSERT INTO location_live_broadcast(campaign_id,location_id,map_id,revision) VALUES(?,?,?,1)
            ON DUPLICATE KEY UPDATE location_id=VALUES(location_id),map_id=VALUES(map_id),revision=revision+1')
            ->execute([$scope,$locationId,$mapId]);
    }elseif($status['active']&&$action==='present'){
        $pdo->prepare('UPDATE location_live_broadcast SET presentation=revision+1,revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    }elseif($action==='stop'){
        $pdo->prepare('UPDATE location_live_broadcast SET location_id=NULL,map_id=NULL,presentation=0,revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    }
    return pokelar_silph_live_status($pdo,$scope);
}

function pokelar_silph_live_read(PDO $pdo,array $cfg,array $ctx,?string $image,?string $avatar):array|string{
    if(($ctx['role']??null)!=='trainer'||!isset($ctx['trainerId']))throw new ApiProblem(403,'TRAINER_REQUIRED');
    $runtime=new Runtime($pdo,$ctx);
    $broadcast=pokelar_silph_live_status($pdo,$ctx['campaignId']);
    if(!$broadcast['active']){
        if($image!==null||$avatar!==null)throw new ApiProblem(404,'MAP_NOT_AVAILABLE');
        return ['ok'=>true,'scene'=>null];
    }
    $viewer=(int)$ctx['trainerId'];
    if($avatar!==null)return pokelar_location_portrait($pdo,$cfg,$ctx,$runtime,$viewer,$avatar,$broadcast);
    $projection=$runtime->sharedProjection($viewer,$broadcast);
    $scene=$projection['dto'];$plan=$projection['plan'];
    $token=$plan===null?null:hash_hmac('sha256',json_encode(
        ['silph-live',$ctx['campaignId'],$viewer,$broadcast['locationId'],$broadcast['mapId'],$plan],JSON_THROW_ON_ERROR),$cfg['SESSION_SECRET']);
    if($image!==null){
        if($token===null||!hash_equals($token,$image))throw new ApiProblem(404,'MAP_NOT_AVAILABLE');
        return pokelar_location_render_plan($pdo,$cfg,$ctx,$plan);
    }
    if($scene['map']!==null)$scene['map']['imageUrl']='/api/locations/silph-live/image/'.$token;
    $scene['version']=hash_hmac('sha256',json_encode(['silph-live',$ctx['campaignId'],$viewer,$scene],JSON_THROW_ON_ERROR),$cfg['SESSION_SECRET']);
    return ['ok'=>true,'scene'=>$scene];
}
