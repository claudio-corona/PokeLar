<?php
declare(strict_types=1);

// One COM domain service for legacy single-campaign and scoped HTTP. A
// campaign context is obtained only by the router, never from request JSON.
function pokelar_com_route(string $method,string $route):?array{
    if($method==='DELETE'&&preg_match('#^/admin/com/messages/([1-9][0-9]*)$#D',$route,$m))
        return ['master'=>true,'op'=>'delete','id'=>$m[1]];
    if($method==='GET'&&$route==='/com/unread')return ['master'=>false,'op'=>'unread'];
    if($method==='POST'&&$route==='/com/messages/read')return ['master'=>false,'op'=>'mark'];
    if(in_array($route,['/admin/com/messages','/com/messages'],true)&&in_array($method,['GET','POST'],true))
        return ['master'=>$route==='/admin/com/messages','op'=>$method==='GET'?'list':'send'];
    return null;
}
function pokelar_com_audit(PDO $pdo,array $actor,?string $scope,string $action,?string $id,array $details):void{
    if($scope===null){
        if($action==='delete_com_message')pokelar_log_operation($pdo,$actor,$action,'com_messages',$id);
        return;
    }
    $q=$pdo->prepare("INSERT INTO operation_logs(actor_user_id,actor_role,action,entity_type,entity_id,details_json,campaign_id,scope_kind)
        VALUES(?,?,?,'com_messages',?,?,?,'campaign')");
    $q->execute([$actor['id'],$actor['role'],$action,$id,json_encode($details,JSON_THROW_ON_ERROR),$scope]);
}
function pokelar_com_service(PDO $pdo,array $actor,array $route,array $body,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('COM requires transaction');
    $master=$route['master'];$op=$route['op'];$trainerId=(int)($actor['trainer_id']??0);
    if(!$master)pokelar_device_require_power($pdo,$trainerId,$scope);
    $local=$scope!==null;$args=$local?[$scope]:[];
    $scopeWhere=$local?' AND campaign_id=?':'';
    if($op==='delete'){
        $q=$pdo->prepare('DELETE FROM com_messages WHERE id=?'.$scopeWhere);
        $q->execute([$route['id'],...$args]);
        if($q->rowCount()>0)pokelar_com_audit($pdo,$actor,$scope,'delete_com_message',$route['id'],[]);
        elseif($local)pokelar_cam_deny(404,'COM_NOT_AVAILABLE');
        return [200,['ok'=>true]];
    }
    $find=$pdo->prepare('SELECT id,name,trainer_type FROM trainers WHERE id=? AND is_archived=0'.$scopeWhere.($local?' FOR UPDATE':''));
    $sender=null;
    if(!$master){
        $find->execute([$trainerId,...$args]);$sender=$find->fetch(PDO::FETCH_ASSOC);
        if(!$sender||$sender['trainer_type']!=='PG'||($local&&$actor['role']!=='trainer')){
            if($local)pokelar_cam_deny(403,'TRAINER_REQUIRED');
            return [403,['ok'=>false,'error'=>'Serve un PG attivo collegato all’account.']];
        }
    }
    $joins=' LEFT JOIN trainers r ON r.id=m.recipient_trainer_id'.($local?' AND r.campaign_id=m.campaign_id':'');
    $filter='';
    if($local){
        $joins.=' LEFT JOIN trainers s ON s.id=m.sender_trainer_id AND s.campaign_id=m.campaign_id';
        $filter='m.campaign_id=? AND (m.recipient_trainer_id IS NULL OR r.id IS NOT NULL) AND (m.sender_trainer_id IS NULL OR s.id IS NOT NULL) AND ';
    }
    if($op==='unread'){
        $q=$pdo->prepare("SELECT COUNT(*) AS total,COALESCE(SUM(m.recipient_is_base=1 OR m.sender_trainer_id IS NULL),0) AS base
            FROM com_messages m $joins WHERE ".$filter.'m.recipient_trainer_id=? AND m.recipient_has_read=0');
        $q->execute([...$args,$trainerId]);$c=$q->fetch();$base=(int)$c['base'];
        return [200,['ok'=>true,'base'=>$base,'direct'=>(int)$c['total']-$base]];
    }
    if($op==='mark'){
        $ids=$body['messageIds']??null;
        if(!is_array($ids)||!array_is_list($ids)||!$ids||count($ids)>120||array_filter($ids,static fn($id)=>!is_int($id)||$id<=0))
            throw new DomainException('Seleziona messaggi COM validi.');
        $ids=array_values(array_unique($ids));sort($ids,SORT_NUMERIC);$marks=implode(',',array_fill(0,count($ids),'?'));
        if($local){
            $q=$pdo->prepare("SELECT m.id FROM com_messages m $joins WHERE ".$filter."m.recipient_trainer_id=? AND m.id IN ($marks) ORDER BY m.id FOR UPDATE");
            $q->execute([...$args,$trainerId,...$ids]);
            if(count($q->fetchAll(PDO::FETCH_COLUMN))!==count($ids))pokelar_cam_deny(404,'COM_NOT_AVAILABLE');
        }
        $q=$pdo->prepare("UPDATE com_messages SET recipient_has_read=1 WHERE recipient_trainer_id=? AND recipient_has_read=0 AND id IN ($marks)".$scopeWhere);
        $q->execute([$trainerId,...$ids,...$args]);
        if($q->rowCount()>0)pokelar_com_audit($pdo,$actor,$scope,'read_com_messages',null,['ids'=>$ids]);
        return [200,['ok'=>true]];
    }
    if($op==='list'){
        $channel=is_string($_GET['channel']??null)?trim($_GET['channel']):'';
        $projection=$local?'m.id,m.channel,m.sender_trainer_id,m.recipient_trainer_id,m.recipient_is_base,m.sender_name,m.message,m.recipient_has_read,m.created_at':'m.*';
        $q=$pdo->prepare("SELECT $projection,r.name AS recipient_name FROM com_messages m $joins WHERE ".$filter.
            "(?='' OR m.channel=?) AND (?=1 OR m.recipient_trainer_id=? OR
             (m.sender_trainer_id=? AND (m.recipient_trainer_id IS NOT NULL OR m.recipient_is_base=1)))
             ORDER BY CASE WHEN m.recipient_trainer_id=? AND m.recipient_has_read=0 THEN 1 ELSE 0 END DESC,m.id DESC LIMIT 120");
        $q->execute([...$args,$channel,$channel,(int)$master,$trainerId,$trainerId,$master?null:$trainerId]);
        $rows=$q->fetchAll(PDO::FETCH_ASSOC);
        foreach($rows as &$row)if($master||(int)$row['recipient_trainer_id']!==$trainerId)unset($row['recipient_has_read']);
        unset($row);usort($rows,static fn($a,$b)=>$a['id']<=>$b['id']);
        return [200,['ok'=>true,'messages'=>$rows]];
    }
    if($op!=='send')throw new LogicException('Unknown COM operation');
    $message=is_string($body['message']??null)?trim($body['message']):'';
    if($message===''||mb_strlen($message)>4000)throw new DomainException('Scrivi un messaggio tra 1 e 4.000 caratteri.');
    $positiveId=static fn($id)=>(is_int($id)||is_string($id))?filter_var($id,FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]):false;
    if(isset($body['radioChannel']))throw new DomainException('Seleziona Campo Base o un PG come destinatario.');
    $base=!$master&&($body['recipientIsBase']??false)===true;
    $recipients=$master?($body['recipientTrainerIds']??[]):[$body['recipientTrainerId']??null];
    if($base&&isset($body['recipientTrainerId']))throw new DomainException('Seleziona un solo destinatario.');
    if($base)$recipients=[null];
    if(!is_array($recipients)||!array_is_list($recipients)||!$recipients||count($recipients)>120)
        throw new DomainException('Seleziona da 1 a 120 destinatari.');
    if(!$base){
        $recipients=array_map($positiveId,$recipients);
        if(in_array(false,$recipients,true))throw new DomainException('Seleziona un destinatario valido.');
        $recipients=array_values(array_unique($recipients));
    }
    if($master&&isset($body['senderTrainerId'])){
        $find->execute([$positiveId($body['senderTrainerId'])?:0,...$args]);$sender=$find->fetch(PDO::FETCH_ASSOC);
        if(!$sender)throw new DomainException('Mittente non disponibile.');
    }
    $channel=$body['channel']??'COM Diretto';
    if(!is_string($channel)||trim($channel)===''||mb_strlen($channel)>120)throw new DomainException('Canale COM non valido.');
    // Validate every member of a broadcast before the first insert.
    foreach($recipients as $id)if($id!==null){
        $find->execute([$id,...$args]);$r=$find->fetch(PDO::FETCH_ASSOC);
        if(!$r||$r['trainer_type']!=='PG'||(!$master&&$id===$trainerId))
            throw new DomainException('Uno dei destinatari non è un PG disponibile.');
    }
    $q=$pdo->prepare('INSERT INTO com_messages(channel,sender_trainer_id,recipient_trainer_id,recipient_is_base,sender_name,message,recipient_has_read'.
        ($local?',campaign_id':'').') VALUES(?,?,?,?,?,?,?'.($local?',?':'').')');
    $ids=[];
    foreach($recipients as $id){
        $q->execute([trim($channel),$sender['id']??null,$id,(int)$base,mb_substr($sender['name']??'Campo Base',0,120),$message,(int)($id===null),...$args]);
        $ids[]=(int)$pdo->lastInsertId();
    }
    pokelar_com_audit($pdo,$actor,$scope,'send_com_messages',(string)$ids[0],['ids'=>$ids]);
    return [201,['ok'=>true,'id'=>$ids[0],'ids'=>$ids]];
}
function pokelar_handle_com(PDO $pdo,array $cfg,string $method,string $route):void{
    $match=pokelar_com_route($method,$route);if(!$match)return;
    $actor=$match['master']?pokelar_require_master($pdo,$cfg):pokelar_require_auth($pdo,$cfg);
    $body=$method==='POST'?pokelar_read_json_body():[];
    $pdo->beginTransaction();
    try{
        [$status,$payload]=pokelar_com_service($pdo,$actor,$match,$body);
        $pdo->commit();
    }catch(Throwable $e){
        if($pdo->inTransaction())$pdo->rollBack();
        if($e instanceof DomainException)pokelar_json(400,['ok'=>false,'error'=>$e->getMessage()]);
        throw $e;
    }
    pokelar_json($status,$payload);
}
