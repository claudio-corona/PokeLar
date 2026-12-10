<?php
declare(strict_types=1);
// Ordinary CF collaboration, exact proposal and snapshot; no generic
// authorization, no raw secret profiles or other players' inventory.
require_once __DIR__.'/campaign_cf_api.php';
function pokelar_cf_coop_ready(PDO $pdo):bool{
    return pokelar_cf_config_ready($pdo)&&pokelar_as_collaboration_ready($pdo)&&strtolower((string)pokelar_cam_schema_table($pdo,'cf_invite_proposals'))==='innodb';
}
function pokelar_cf_coop_presence(PDO $pdo,array $helper,array $cmd):void{
    $scene=pokelar_cf_scene($pdo,$helper);$current=$scene['current']??null;
    if(!$current||!empty($scene['suspended']))throw new DomainException('Aiutante non presente.',409);
    // The existing cooperative activity engine still requires both trainers
    // to be co-located; their chosen foraging destination is independent.
    if(($cmd['station']['kind']??null)==='entity'){
        pokelar_cf_station_context($pdo,$helper,$cmd['station']['id'],$cmd['station']['revision'],$cmd['station']['entityRevision'],$current['positionRevision']);
    }
}
function pokelar_cf_coop_proposal(PDO $pdo,string $scope,string $id):array{
    $r=pokelar_as_collab_row($pdo,$scope,$id);
    $q=$pdo->prepare('SELECT command_json,summary_json FROM cf_invite_proposals WHERE campaign_id=? AND invite_id=? FOR UPDATE');
    $q->execute([$scope,$id]);$p=$q->fetch(PDO::FETCH_ASSOC);
    if(!$p)throw new DomainException('Proposta non disponibile.',404);
    $cmd=json_decode($p['command_json'],true,512,JSON_THROW_ON_ERROR);
    if(!hash_equals($r['payload_hash'],pokelar_as_command_hash($r['kind'],$cmd)))throw new LogicException('CF proposal hash mismatch');
    return [$r,$cmd,json_decode($p['summary_json'],true,512,JSON_THROW_ON_ERROR)];
}
function pokelar_cf_coop_invite(PDO $pdo,array $ctx,string $key,int $helper,string $kind,array $cmd,string $token):array{
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    if(($cmd['mode']??null)!=='digital')throw new DomainException('Collaborazione prevista soltanto per una prova.',400);
    $preview=pokelar_cf_preview($pdo,$ctx,$kind,$cmd);
    if(!hash_equals($preview['token'],$token))throw new DomainException('Anteprima modificata.',409);
    $plan=pokelar_cf_plan($pdo,$ctx,$kind,$cmd);
    $summary=['label'=>$kind==='crafting'?$plan['recipe']['name']:$cmd['activity'],'target'=>$cmd['target']??null,'inputs'=>$preview['inputs']??[],
        'pool'=>$preview['pool']+1,'costUT'=>$preview['costUT'],'outputRecipient'=>'principal'];
    $semantic=$cmd+['previewToken'=>$token];
    $pdo->exec('SAVEPOINT cf_coop_invite');
    try{
        $r=pokelar_as_collab_invite($pdo,$ctx,$kind,$key,$helper,$preview['costUT'],$semantic);
        $q=$pdo->prepare('SELECT command_json FROM cf_invite_proposals WHERE campaign_id=? AND invite_id=? FOR UPDATE');$q->execute([$scope,$r['id']]);
        $old=$q->fetchColumn();
        if($old===false)$pdo->prepare('INSERT INTO cf_invite_proposals(campaign_id,invite_id,command_json,summary_json) VALUES(?,?,?,?)')->execute([$scope,$r['id'],json_encode($semantic,JSON_THROW_ON_ERROR),json_encode($summary,JSON_THROW_ON_ERROR)]);
        elseif(!hash_equals(pokelar_as_command_hash($kind,json_decode($old,true,512,JSON_THROW_ON_ERROR)),pokelar_as_command_hash($kind,$semantic)))throw new LogicException('Proposal mismatch');
        $pdo->exec('RELEASE SAVEPOINT cf_coop_invite');return $r;
    }catch(Throwable $e){$pdo->exec('ROLLBACK TO SAVEPOINT cf_coop_invite');$pdo->exec('RELEASE SAVEPOINT cf_coop_invite');throw $e;}
}
function pokelar_cf_coop_resolve(PDO $pdo,array $ctx,string $id,string $key,?callable $random=null):array{
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    [$r,$semantic]=pokelar_cf_coop_proposal($pdo,$scope,$id);
    if((int)$r['principal_id']!==$tid||(string)$r['principal_user_id']!==$actor)throw new DomainException('Proposta non disponibile.',404);
    $kind=$r['kind'];$cmd=$semantic;$token=$cmd['previewToken'];unset($cmd['previewToken']);
    return pokelar_as_execute_cooperative($pdo,$ctx,$kind,$key,$id,$semantic,
        function(PDO $db,array $context,array $ignored,int $bonus,int $helper)use($kind,$cmd,$token,$r):array{
            $p=pokelar_cf_plan($db,$context,$kind,$cmd);
            if(!hash_equals($token,pokelar_cf_preview_token($context,$kind,$cmd,$p)))throw new DomainException('Proposta modificata: nuovo consenso necessario.',409);
            $h=pokelar_entity_op_actor($db,$context['campaignId'],$helper,(string)$r['helper_user_id']);
            pokelar_cf_coop_presence($db,$h,$cmd);
            if($kind==='crafting')$p['auth']['pool']+=$bonus;else $p['auth']['basePool']+=$bonus;
            return $p;
        },
        static function(PDO $db,array $context,array $p,int $bonus,int $helper)use($kind,$random):array{
            $out=$kind==='crafting'?pokelar_cf_craft_apply($db,$context,$p,$random):pokelar_cf_forage_apply($db,$context,$p,'pokelar_cf_resource_spend',$random);
            $out['result']['helperBonus']=$bonus;return $out;
        });
}
function pokelar_cf_coop_catalog(PDO $pdo,array $ctx):array{
    if(!pokelar_cf_coop_ready($pdo))return ['ok'=>true,'ready'=>false,'candidates'=>[],'proposals'=>[]];
    [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,false);
    $out=['ok'=>true,'ready'=>true,'candidates'=>[],'proposals'=>[]];
    $scene=pokelar_cf_scene($pdo,$ctx);$loc=$scene['current']['locationId']??null;
    if($loc!==null&&empty($scene['suspended'])){
        $q=$pdo->prepare("SELECT DISTINCT t.id,t.name FROM trainers t JOIN location_positions p ON p.campaign_id=t.campaign_id AND p.trainer_id=t.id JOIN campaign_memberships m ON m.campaign_id=t.campaign_id AND m.trainer_id=t.id JOIN app_users u ON u.id=m.user_id WHERE t.campaign_id=? AND t.id<>? AND t.trainer_type='PG' AND t.is_archived=0 AND p.location_id=? AND m.campaign_role='trainer' AND m.status='active' AND u.status='active' AND u.google_sub IS NOT NULL AND u.google_sub<>'' ORDER BY t.id");
        $q->execute([$scope,$tid,$loc]);foreach($q->fetchAll(PDO::FETCH_ASSOC) as $p)$out['candidates'][]=['id'=>(int)$p['id'],'name'=>$p['name']];
    }
    $q=$pdo->prepare("SELECT i.id,i.status,i.canonical_day,i.principal_id,i.principal_user_id,i.helper_user_id,p.name AS principal_name,h.name AS helper_name,c.summary_json FROM as_collaboration_invites i JOIN cf_invite_proposals c ON c.campaign_id=i.campaign_id AND c.invite_id=i.id JOIN trainers p ON p.campaign_id=i.campaign_id AND p.id=i.principal_id JOIN trainers h ON h.campaign_id=i.campaign_id AND h.id=i.helper_id WHERE i.campaign_id=? AND ((i.principal_id=? AND i.principal_user_id=?) OR i.helper_id=?) ORDER BY i.id DESC LIMIT 100");
    $q->execute([$scope,$tid,$actor,$tid]);
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r){
        $direction=(int)$r['principal_id']===$tid?'outgoing':'incoming';
        $out['proposals'][]=['id'=>(string)$r['id'],'status'=>$r['status'],'day'=>(int)$r['canonical_day'],'direction'=>$direction,'principalName'=>$r['principal_name'],'helperName'=>$r['helper_name'],'summary'=>json_decode($r['summary_json'],true,512,JSON_THROW_ON_ERROR)];
    }return $out;
}
function pokelar_cf_coop_api(PDO $pdo,array $ctx,string $route,array $body):array{
    if($route==='/activities/cf/collaboration')return pokelar_cf_coop_catalog($pdo,$ctx);
    if(!pokelar_cf_coop_ready($pdo))throw new DomainException('Collaborazione non inizializzata.',503);
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    if($route==='/activities/cf/invite'){
        pokelar_cf_fields($body,['kind','command','token','requestKey','helperId']);
        [$kind,$cmd]=pokelar_cf_command($body);
        if(!is_string($body['token']??null)||!is_string($body['requestKey']??null))throw new DomainException('Invito non valido.',400);
        return pokelar_cf_coop_invite($pdo,$ctx,$body['requestKey'],pokelar_cf_id($body['helperId']??null),$kind,$cmd,$body['token']);
    }
    pokelar_cf_fields($body,$route==='/activities/cf/decide-invite'?['id','accept']:($route==='/activities/cf/execute-invite'?['id','requestKey']:['id']));
    $id=$body['id']??null;if(!is_string($id))throw new DomainException('Invito non valido.',400);
    [$r,$cmd]=pokelar_cf_coop_proposal($pdo,$scope,$id);
    if($route==='/activities/cf/decide-invite'){
        if(!is_bool($body['accept']??null))throw new DomainException('Decisione non valida.',400);
        if((int)$r['helper_id']!==$tid)throw new DomainException('Proposta non disponibile.',404);
        if($body['accept'])pokelar_cf_coop_presence($pdo,$ctx,$cmd);
        return pokelar_as_collab_decide($pdo,$ctx,$id,$body['accept']);
    }
    if($route==='/activities/cf/cancel-invite')return pokelar_as_collab_cancel($pdo,$ctx,$id);
    if($route==='/activities/cf/execute-invite'&&is_string($body['requestKey']??null))return pokelar_cf_coop_resolve($pdo,$ctx,$id,$body['requestKey']);
    throw new DomainException('Invito non valido.',400);
}
