<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_activity_training.php';
function pokelar_as_training_route(string $method,string $route):?string{
    if($method==='GET'&&$route==='/activities/training')return 'read';
    if($method==='GET'&&$route==='/admin/activities/training')return 'master_read';
    if($method==='POST'&&in_array($route,['/activities/training/request','/activities/training/start','/activities/training/roll'],true))return 'trainer_write';
    if($method==='POST'&&in_array($route,['/admin/activities/training/decide','/admin/activities/training/reconcile'],true))return 'master_write';
    return null;
}
function pokelar_as_training_catalog(PDO $pdo,array $ctx,bool $summaryOnly=false):array{
    $master=$ctx['role']==='master';
    try{
        $scope=pokelar_as_scope($pdo,$ctx);$root=pokelar_as_root($pdo,$scope);
        pokelar_as_training_ready($pdo,$scope);
    }catch(DomainException $e){if($e->getCode()===503){
        $requests=[];$sessions=[];
        $q=$pdo->prepare('SELECT id,name,progression_json FROM trainer_pokemon WHERE campaign_id=? AND trainer_id IS NOT NULL'.($master?'':' AND trainer_id=?'));
        $q->execute([$ctx['campaignId'],...($master?[]:[(int)($ctx['trainerId']??0)])]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row){
            $state=pokelar_json_decode_array($row['progression_json']);$request=$state['trainingRequest']??null;
            if($master&&$request)$requests[]=['pokemonId'=>(int)$row['id'],'name'=>$row['name'],'activity'=>$request['activity']];
            $training=$state['training']??null;
            if($training&&empty($training['dismissed']))$sessions[]=['pokemonId'=>(int)$row['id'],'phase'=>$training['phase'],'revision'=>hash('sha256',json_encode($training,JSON_THROW_ON_ERROR))];
        }
        return ['ok'=>true,'ready'=>false,'requests'=>$requests,'sessions'=>$sessions];
    }throw $e;}
    $tid=$master?null:pokelar_as_trainer($pdo,$ctx,$scope);
    $day=pokelar_as_day_from_hour($root['campaign_hour']);
    $out=['ok'=>true,'ready'=>true,'day'=>$day,'writable'=>$root['status']==='active','entries'=>[],'pokemon'=>[],
        'budget'=>$master?null:pokelar_as_read_day($pdo,$ctx)];
    if(!$master&&$day!==null){
        $q=$pdo->prepare('SELECT id,name,species_name,dex_number,types,rank_label FROM trainer_pokemon WHERE campaign_id=? AND trainer_id=? AND is_reserve=0 AND hp_current>0 ORDER BY id');$q->execute([$scope,$tid]);
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $p){
            try{pokelar_as_training_subject($pdo,$scope,$tid,(int)$p['id']);pokelar_as_training_unused($pdo,$scope,(int)$p['id'],$day);}
            catch(DomainException){continue;}
            $out['pokemon'][]=['id'=>(int)$p['id'],'name'=>$p['name'],'species'=>$p['species_name'],'dexNumber'=>$p['dex_number'],'types'=>$p['types'],'rank'=>$p['rank_label']];
        }
    }
    $sql="SELECT e.*,b.trainer_id,b.actor_user_id,b.context_revision,b.description,p.name AS pokemon_name,p.will_current AS pokemon_will,t.will_current AS trainer_will,t.name AS trainer_name,o.status AS operation_status
        FROM as_training_entries e JOIN as_training_batches b ON b.campaign_id=e.campaign_id AND b.id=e.batch_id
        JOIN trainer_pokemon p ON p.campaign_id=e.campaign_id AND p.id=e.pokemon_id
        JOIN trainers t ON t.campaign_id=b.campaign_id AND t.id=b.trainer_id
        LEFT JOIN as_operations o ON o.campaign_id=e.campaign_id AND o.id=e.operation_id
        WHERE e.campaign_id=? AND (e.canonical_day=? OR o.status='started')";
    $args=[$scope,$day];
    if(!$master){$sql.=' AND b.trainer_id=? AND b.actor_user_id=?';array_push($args,$tid,$ctx['userId']);}
    $fetch=static function(string $suffix)use($pdo,$sql,$args):array{$q=$pdo->prepare($sql.$suffix);$q->execute($args);return $q->fetchAll(PDO::FETCH_ASSOC);};
    $records=$master?array_merge($fetch(" AND (e.status='requested' OR o.status='started') ORDER BY e.id DESC"),$fetch(" AND e.status<>'requested' AND (o.status IS NULL OR o.status<>'started') ORDER BY e.id DESC LIMIT 100")):$fetch(' ORDER BY e.id DESC LIMIT 100');
    foreach($records as $r){
        $v=['id'=>(string)$r['id'],'pokemonId'=>(int)$r['pokemon_id'],'pokemonName'=>$r['pokemon_name'],'trainerName'=>$r['trainer_name'],
            'will'=>['pokemon'=>max(0,(int)$r['pokemon_will']),'trainer'=>max(0,(int)$r['trainer_will'])],'day'=>(int)$r['canonical_day'],'status'=>$r['status'],'revision'=>(string)$r['revision'],'description'=>$r['description'],
            'approval'=>$r['approval_json']===null?null:json_decode($r['approval_json'],true,512,JSON_THROW_ON_ERROR),'session'=>null];
        if($r['operation_id']!==null){
            $id=(string)$r['operation_id'];
            $op=pokelar_as_session_row($pdo,$scope,(int)$r['trainer_id'],$id);$step=pokelar_as_session_step_row($pdo,$scope,$id);
            if(!$step||$op['kind']!=='pokemon_training'||$step['status']!==$op['status'])throw new DomainException('Sessione da riconciliare.',409);
            $v['session']=pokelar_as_session_projection($op,$step);
            $control=pokelar_as_control_row($pdo,$scope,$id);
            $v['session']['suspended']=$op['status']==='started'&&(!$control||pokelar_as_control_blocked($pdo,$scope,(int)$r['trainer_id'],$control));
        }
        if($master&&!$summaryOnly&&$r['status']==='requested'){
            try{
                $s=pokelar_as_training_subject($pdo,$scope,(int)$r['trainer_id'],(int)$r['pokemon_id']);
                $p=pokelar_pokemon_traits(pokelar_campaign_project($pdo,$s['pokemon'],true),$s['species']);
                $t=pokelar_trainer_traits(pokelar_campaign_project($pdo,$s['trainer'],false),pokelar_own_skills($pdo,(int)$r['trainer_id']));
                $v['choices']=['pokemon'=>['attributes'=>$p['attributes']+$p['social'],'skills'=>pokelar_progression_skill_keys(true)],
                    'trainer'=>['attributes'=>$t['attributes']+$t['social'],'skills'=>pokelar_progression_skill_keys(false)]];
            }catch(DomainException){$v['choices']=null;}
        }
        $out['entries'][]=$v;
    }
    return $out;
}
function pokelar_as_training_api(PDO $pdo,array $ctx,string $method,string $route,array $body=[]):array{
    $cap=pokelar_as_training_route($method,$route);if($cap===null)throw new DomainException('Operazione non disponibile.',404);
    $master=str_starts_with($route,'/admin/');
    if(($ctx['role']??null)!==($master?'master':'trainer')||($method!=='GET'&&empty($ctx['write'])))throw new DomainException('Accesso non disponibile.',403);
    if($method==='POST'&&$route==='/activities/training/request'&&!pokelar_as_training_cutover_done($pdo,$ctx['campaignId'])){
        $ids=$body['command']['pokemonIds']??null;$description=$body['command']['description']??null;$key=$body['requestKey']??null;
        if(!is_array($ids)||!array_is_list($ids)||!$ids||count($ids)>40||count(array_unique($ids))!==count($ids)||!is_string($key)||!is_string($description))throw new DomainException('Richiesta non valida.',400);
        $actor=['id'=>$ctx['userId'],'email'=>'','role'=>'trainer','trainer_id'=>$ctx['trainerId']];
        foreach($ids as $id){
            if(!is_int($id)||$id<1)throw new DomainException('Pokémon non valido.',400);
            pokelar_progression_service($pdo,$actor,'POST',['','pokemon',(string)$id],['action'=>'train_request','requestId'=>hash('sha256',$key.':'.$id),'activity'=>$description],$ctx['campaignId']);
        }
        return ['ok'=>true,'pokemonIds'=>$ids,'costUT'=>2*count($ids)];
    }
    if($method==='GET')return pokelar_as_training_catalog($pdo,$ctx);
    if($master){
        if($route==='/admin/activities/training/reconcile'){
            if(array_diff(array_keys($body),['sessionId','requestKey','command'])||!is_string($body['sessionId']??null)||!is_string($body['requestKey']??null)||!is_array($body['command']??null))throw new DomainException('Decisione non valida.',400);
            return pokelar_as_training_reconcile($pdo,$ctx,$body['sessionId'],$body['requestKey'],$body['command']);
        }
        if(array_diff(array_keys($body),['entryId','revision','approval'])||!is_string($body['entryId']??null)||!is_string($body['revision']??null)||!array_key_exists('approval',$body)||($body['approval']!==null&&!is_array($body['approval'])))throw new DomainException('Decisione non valida.',400);
        return pokelar_as_training_decide($pdo,$ctx,$body['entryId'],$body['revision'],$body['approval']);
    }
    if(array_diff(array_keys($body),$route==='/activities/training/roll'?['requestKey','sessionId','command']:['requestKey','command'])||!is_string($body['requestKey']??null)||!is_array($body['command']??null))throw new DomainException('Richiesta non valida.',400);
    $cmd=$body['command'];$key=$body['requestKey'];
    if($route==='/activities/training/request')return pokelar_as_training_request($pdo,$ctx,$key,$cmd);
    if($route==='/activities/training/start')return pokelar_as_training_start($pdo,$ctx,$key,$cmd);
    if(!is_string($body['sessionId']??null))throw new DomainException('Sessione non valida.',400);
    return pokelar_as_training_roll($pdo,$ctx,$body['sessionId'],$key,$cmd);
}
