<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_cf_api.php';
function pokelar_cf_review_ready(PDO $pdo):bool{
    return pokelar_cf_config_ready($pdo)&&strtolower((string)pokelar_cam_schema_table($pdo,'cf_reviews'))==='innodb';
}
function pokelar_cf_review_row(PDO $pdo,string $scope,string $id):array{
    if(pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Richiesta non valida.',400);
    $q=$pdo->prepare('SELECT * FROM cf_reviews WHERE campaign_id=? AND id=? FOR UPDATE');$q->execute([$scope,$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)throw new DomainException('Richiesta non disponibile.',404);return $r;
}
function pokelar_cf_review_authorized(PDO $pdo,array $ctx,string $kind,array $cmd):array{
    if(!pokelar_cf_review_ready($pdo))throw new DomainException('Autorizzazioni non inizializzate.',503);
    $r=pokelar_cf_review_row($pdo,$ctx['campaignId'],$cmd['approvalId']);unset($cmd['approvalId']);
    if((string)$r['trainer_id']!==$ctx['trainerId']||(string)$r['actor_user_id']!==$ctx['userId'])throw new DomainException('Richiesta non disponibile.',404);
    if($r['status']!=='approved'||$r['kind']!==$kind||$r['context_revision']!==($ctx['revision']??'')||
        pokelar_as_command_hash($kind,$cmd)!==pokelar_as_command_hash($kind,json_decode($r['command_json'],true,512,JSON_THROW_ON_ERROR)))
        throw new DomainException('Autorizzazione non valida.',403);
    return $r;
}
function pokelar_cf_review_request(PDO $pdo,array $ctx,string $key,string $kind,array $cmd):array{
    [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,true);pokelar_as_request_key($key);
    if(isset($cmd['approvalId']))throw new DomainException('Richiesta non valida.',400);
    $q=$pdo->prepare('SELECT * FROM cf_reviews WHERE campaign_id=? AND actor_user_id=? AND request_key=? FOR UPDATE');$q->execute([$scope,$actor,$key]);$old=$q->fetch(PDO::FETCH_ASSOC);
    if($old){
        if((int)$old['trainer_id']!==$tid||$old['kind']!==$kind||pokelar_as_command_hash($kind,$cmd)!==pokelar_as_command_hash($kind,json_decode($old['command_json'],true,512,JSON_THROW_ON_ERROR)))throw new DomainException('Richiesta già utilizzata.',409);
        return ['ok'=>true,'id'=>(string)$old['id'],'status'=>$old['status']];
    }
    $preview=pokelar_cf_preview($pdo,$ctx,$kind,$cmd,true);
    $plan=pokelar_cf_plan($pdo,$ctx,$kind,$cmd,true);
    // Master sees exact input models and allocated inventory rows, mode and
    // declared physical evidence. A review is not a roll or a reservation.
    $summary=['label'=>$kind==='crafting'?$plan['recipe']['name']:$cmd['activity'],'costUT'=>$preview['costUT'],'pool'=>$preview['pool'],'mode'=>$cmd['mode'],
        'inputs'=>$preview['inputs']??[],'allocation'=>$plan['inventory']['allocations'],'support'=>$plan['auth']['support'],'target'=>$cmd['target']??null,'evidence'=>$cmd['evidence']??null,
        'notes'=>$kind==='crafting'?$plan['recipe']['notes']:null];
    $pdo->prepare('INSERT INTO cf_reviews(campaign_id,trainer_id,actor_user_id,context_revision,kind,canonical_day,request_key,command_json,snapshot,summary_json) VALUES(?,?,?,?,?,?,?,?,?,?)')
        ->execute([$scope,$tid,$actor,$ctx['revision']??'',$kind,$cmd['day'],$key,json_encode($cmd,JSON_THROW_ON_ERROR),$preview['token'],json_encode($summary,JSON_THROW_ON_ERROR)]);
    return ['ok'=>true,'id'=>$pdo->lastInsertId(),'status'=>'pending'];
}
function pokelar_cf_review_decide(PDO $pdo,array $ctx,string $id,string $revision,bool $approve,string $note):array{
    $scope=pokelar_cf_master_scope($pdo,$ctx);$r=pokelar_cf_review_row($pdo,$scope,$id);
    if($r['status']!=='pending'||(string)$r['revision']!==$revision)throw new DomainException('Richiesta modificata.',409);
    if(trim($note)===''||mb_strlen($note)>1000)throw new DomainException('Motivazione obbligatoria.',400);
    if($approve){
        $actor=pokelar_entity_op_actor($pdo,$scope,(int)$r['trainer_id'],(string)$r['actor_user_id']);
        if($actor['revision']!==$r['context_revision'])throw new DomainException('Contesto modificato.',409);
        $cmd=json_decode($r['command_json'],true,512,JSON_THROW_ON_ERROR);
        $preview=pokelar_cf_preview($pdo,$actor,$r['kind'],$cmd,true);
        if(!hash_equals($r['snapshot'],$preview['token']))throw new DomainException('Condizioni modificate.',409);
    }
    $status=$approve?'approved':'declined';
    $pdo->prepare('UPDATE cf_reviews SET status=?,decision_note=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$status,trim($note),$scope,$id]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'cf.review.decide','cf_review',$id,['status'=>$status,'note'=>$note]);
    return ['ok'=>true,'id'=>$id,'status'=>$status];
}
function pokelar_cf_review_catalog(PDO $pdo,array $ctx):array{
    if(!pokelar_cf_review_ready($pdo))return ['ok'=>true,'ready'=>false,'reviews'=>[]];
    $scope=pokelar_as_scope($pdo,$ctx);$root=pokelar_as_root($pdo,$scope);$master=$ctx['role']==='master';
    $sql='SELECT r.*,t.name,p.name AS pokemon_name FROM cf_reviews r JOIN trainers t ON t.campaign_id=r.campaign_id AND t.id=r.trainer_id LEFT JOIN trainer_pokemon p ON p.campaign_id=r.campaign_id AND p.id=JSON_EXTRACT(r.summary_json,\'$.support.pokemonId\') WHERE r.campaign_id=?';
    $args=[$scope];if(!$master){$tid=pokelar_as_trainer($pdo,$ctx,$scope);$sql.=' AND r.trainer_id=? AND r.actor_user_id=?';array_push($args,$tid,$ctx['userId']);}
    $fetch=static function(string $suffix)use($pdo,$sql,$args):array{$q=$pdo->prepare($sql.$suffix);$q->execute($args);return $q->fetchAll(PDO::FETCH_ASSOC);};
    $records=$master?array_merge($fetch(" AND r.status='pending' ORDER BY r.id DESC"),$fetch(" AND r.status<>'pending' ORDER BY r.id DESC LIMIT 100")):$fetch(' ORDER BY r.id DESC LIMIT 100');$rows=[];
    foreach($records as $r){
        $cmd=json_decode($r['command_json'],true,512,JSON_THROW_ON_ERROR);$summary=json_decode($r['summary_json'],true,512,JSON_THROW_ON_ERROR);
        if(!$master)unset($summary['allocation']);
        $rows[]=['id'=>(string)$r['id'],'kind'=>$r['kind'],'status'=>$r['status'],'revision'=>(string)$r['revision'],'trainerName'=>$r['name'],'pokemonName'=>$r['pokemon_name'],'day'=>(int)$r['canonical_day'],'summary'=>$summary,'note'=>$r['decision_note'],
            'command'=>$master?$cmd:($r['status']==='approved'?$cmd+['approvalId'=>(string)$r['id']]:null)];
    }
    return ['ok'=>true,'ready'=>true,'writable'=>$root['status']==='active','reviews'=>$rows];
}
function pokelar_cf_review_api(PDO $pdo,array $ctx,string $route,array $body):array{
    if(in_array($route,['/activities/cf/reviews','/admin/activities/cf/reviews'],true))return pokelar_cf_review_catalog($pdo,$ctx);
    if(!pokelar_cf_review_ready($pdo))throw new DomainException('Autorizzazioni non inizializzate.',503);
    if($route==='/activities/cf/request-review'){
        pokelar_cf_fields($body,['kind','command','requestKey']);[$kind,$cmd]=pokelar_cf_command($body);
        if(!is_string($body['requestKey']??null))throw new DomainException('Richiesta non valida.',400);
        return pokelar_cf_review_request($pdo,$ctx,$body['requestKey'],$kind,$cmd);
    }
    pokelar_cf_fields($body,['id','revision','approve','note']);
    if(!is_string($body['id']??null)||!is_string($body['revision']??null)||!is_bool($body['approve']??null)||!is_string($body['note']??null))throw new DomainException('Decisione non valida.',400);
    return pokelar_cf_review_decide($pdo,$ctx,$body['id'],$body['revision'],$body['approve'],$body['note']);
}
