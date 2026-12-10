<?php
declare(strict_types=1);
require_once __DIR__.'/battle_will.php';

// Called inside the existing operation transaction, after replay checks.
function pokelar_activity_push_fate(PDO $pdo,array $member,bool $requested,int $pool,?string $scope=null):?array
{
    if(!$requested)return null;
    if(!$pdo->inTransaction())throw new LogicException('Pushing Fate requires an operation transaction');
    if($pool<1)throw new DomainException('Pushing Fate non è disponibile per i Chance Dice.',409);
    $state=['round'=>0,'participants'=>[$member['key']=>$member]];$battleId=null;
    if(pokelar_table_exists($pdo,'battle_encounters')){
        $query=$pdo->prepare("SELECT b.id,b.state_json FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id WHERE m.trainer_id=? AND b.status IN ('active','paused')".($scope!==null?' AND b.campaign_id=?':'').' FOR UPDATE');
        $query->execute([$member['trainerId'],...($scope!==null?[$scope]:[])]);
        foreach($query->fetchAll(PDO::FETCH_ASSOC) as $battle){
            $candidate=pokelar_json_decode_array($battle['state_json']);
            foreach($candidate['participants']??[] as $participant){
                $matches=!empty($member['pokemonId'])?($participant['pokemonId']??null)===$member['pokemonId']:
                    empty($participant['pokemonId'])&&($participant['trainerId']??null)===$member['trainerId'];
                if($matches){$member=$participant;$state=$candidate;$battleId=(int)$battle['id'];break 2;}
            }
        }
    }
    $vitals=pokelar_battle_vitals($pdo,$member,true,$state,$scope);
    if(!$vitals||$vitals['hpCurrent']<1||$vitals['willCurrent']<1)throw new DomainException('Volontà insufficiente.',409);
    pokelar_battle_write_vitals($pdo,$state,$member,null,$vitals['willCurrent']-1,$scope);
    if($battleId!==null)$pdo->prepare('UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE id=?')->execute([json_encode($state,JSON_THROW_ON_ERROR),$battleId]);
    return ['before'=>$vitals['willCurrent'],'after'=>$vitals['willCurrent']-1,'spent'=>1,'automatic'=>1,'protected'=>true,
        'pokemonId'=>$member['pokemonId']??null,'trainerId'=>$member['trainerId']];
}
function pokelar_activity_fate_roll(array $roll,?array $will):array
{
    if($will===null)return $roll;
    // Use the combat interpretation of a protected automatic success.
    $roll['rawSuccesses']=$roll['successes'];
    $input=['successes'=>$roll['successes'],'automatic'=>1,'willFate'=>true];
    $roll['successes']=pokelar_battle_effective_successes($input);
    $roll['automatic']=1;$roll['willFate']=true;$roll['will']=$will;
    return $roll;
}

function pokelar_activity_training_recovery(PDO $pdo,int $pokemonId,int $trainerId,int $day,array &$pokemonState,?string $scope):array
{
    $query=$pdo->prepare('SELECT progression_json FROM trainers WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $query->execute([$trainerId,...($scope!==null?[$scope]:[])]);
    $trainerState=pokelar_json_decode_array($query->fetchColumn());
    $recovery=[];
    foreach(['pokemon','trainer'] as $subject){
        $state=$subject==='pokemon'?$pokemonState:$trainerState;
        if(isset($state['lastTrainingRecoveryDay'])&&(int)$state['lastTrainingRecoveryDay']>=$day)continue;
        $member=['key'=>'training','trainerId'=>$trainerId,'sourceId'=>$subject==='pokemon'?$pokemonId:$trainerId,'pokemonId'=>$subject==='pokemon'?$pokemonId:null];
        $battle=[];$vitals=pokelar_battle_vitals($pdo,$member,true,$battle,$scope);
        if(!$vitals)throw new DomainException('Volontà non disponibile.',409);
        $after=min($vitals['willMax'],$vitals['willCurrent']+2);
        pokelar_battle_write_vitals($pdo,$battle,$member,null,$after,$scope);
        $recovery[$subject]=['before'=>$vitals['willCurrent'],'after'=>$after,'recovered'=>$after-$vitals['willCurrent'],'day'=>$day];
        if($subject==='pokemon')$pokemonState['lastTrainingRecoveryDay']=$day;
        else $trainerState['lastTrainingRecoveryDay']=$day;
    }
    $pdo->prepare('UPDATE trainers SET progression_json=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([pokelar_json_encode_nullable($trainerState),$trainerId,...($scope!==null?[$scope]:[])]);
    return $recovery;
}

function pokelar_activity_will_summary(array $result):array
{
    $spent=0;$recovered=0;
    array_walk_recursive($result,static function($value,$key)use(&$spent,&$recovered){
        if($key==='spent'&&is_int($value))$spent+=$value;
        if($key==='recovered'&&is_int($value))$recovered+=$value;
    });
    return ['spent'=>$spent,'recovered'=>$recovered];
}

function pokelar_activity_skill_roll(PDO $pdo,array $ctx,array $body):array
{
    $id=$body['requestId']??null;$pool=$body['pool']??null;$kind=$body['kind']??'test';$pid=$body['pokemonId']??null;
    if(!is_string($id)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$id)||!is_int($pool)||$pool<1||$pool>100||!in_array($kind,['test','damage','chance'],true)||($pid!==null&&(!is_int($pid)||$pid<1)))throw new DomainException('Prova non valida.',400);
    if(($body['pushFate']??false)!==true||$kind!=='test')throw new DomainException('Pushing Fate è disponibile solo per le prove, esclusi danni e Chance Dice.',400);
    $scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    $q=$pdo->prepare('SELECT progression_json FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$tid,$scope]);$raw=$q->fetchColumn();
    if($raw===false)throw new DomainException('Allenatore non disponibile.',403);
    $state=pokelar_json_decode_array($raw);$hash=hash('sha256',json_encode($body,JSON_THROW_ON_ERROR));
    if(isset($state['activityRollReceipts'][$id])){
        $old=$state['activityRollReceipts'][$id];
        if($old['hash']!==$hash||$old['actor']!==$ctx['userId'])throw new DomainException('Identificativo già utilizzato.',409);
        return $old['response'];
    }
    if($pid!==null){$q=$pdo->prepare('SELECT id FROM trainer_pokemon WHERE id=? AND trainer_id=? AND campaign_id=? FOR UPDATE');$q->execute([$pid,$tid,$scope]);if(!$q->fetchColumn())throw new DomainException('Pokémon non disponibile.',403);}
    $will=pokelar_activity_push_fate($pdo,['key'=>'skill','trainerId'=>$tid,'sourceId'=>$pid??$tid,'pokemonId'=>$pid],true,$pool,$scope);
    $roll=pokelar_activity_fate_roll(pokelar_roll_pool($pool),$will);
    $pdo->prepare('INSERT INTO dice_roll_logs(trainer_id,user_email,action_name,dice_count,results_json,successes,outcome,campaign_id) VALUES(?,?,?,?,?,?,?,?)')->execute([$tid,'','Prova · Pushing Fate',$pool,json_encode($roll['dice']),$roll['successes'],'1 WP · +1 successo protetto',$scope]);
    $response=['ok'=>true,'id'=>(int)$pdo->lastInsertId(),'roll'=>$roll];
    $state['activityRollReceipts'][$id]=['hash'=>$hash,'actor'=>$ctx['userId'],'response'=>$response];
    $pdo->prepare('UPDATE trainers SET progression_json=? WHERE id=? AND campaign_id=?')->execute([pokelar_json_encode_nullable($state),$tid,$scope]);
    return $response;
}

function pokelar_activity_training_begin(PDO $pdo,string $scope,int $trainerId,string $actor,string $request,array $body):array
{
    $day=pokelar_as_day_from_hour(pokelar_as_root($pdo,$scope)['campaign_hour']);
    if($day===null)throw new DomainException('Imposta il giorno di gioco prima dell’allenamento.',409);
    $budget=pokelar_as_budget($pdo,$scope,$trainerId,$day);$window=pokelar_as_window($pdo,$scope,$day);
    if(!$window['enabled']||!$budget['enabled'])throw new DomainException('Attività non autorizzate dal Master.',403);
    if($budget['remainingUT']<2)throw new DomainException('Servono 2 UT per Pokémon.',409);
    pokelar_as_assert_idle($pdo,$scope,$trainerId,true);
    return ['day'=>$day,'id'=>pokelar_as_begin_locked($pdo,$scope,$trainerId,$actor,$day,$request,hash('sha256',json_encode($body,JSON_THROW_ON_ERROR)),'pokemon_training',$budget,2,true)];
}

function pokelar_activity_training_record(PDO $pdo,string $scope,int $trainerId,string $actor,string $request,array $body,array $training):void
{
    $id=(string)$training['activityOperationId'];
    $row=pokelar_as_session_row($pdo,$scope,$trainerId,$id);
    $last=pokelar_as_session_step_row($pdo,$scope,$id);
    $status=match($training['phase']){'complete'=>'succeeded','failed'=>'failed',default=>'started'};
    $result=$training+['_progressionTraining'=>true];
    if($status!=='started')$pdo->prepare('UPDATE as_operations SET status=?,result_json=? WHERE campaign_id=? AND trainer_id=? AND id=?')->execute([$status,json_encode($result,JSON_THROW_ON_ERROR),$scope,$trainerId,$id]);
    pokelar_as_session_append($pdo,$row,$actor,$request,hash('sha256',json_encode($body,JSON_THROW_ON_ERROR)),$last?(int)$last['step_no']+1:0,$status,$result);
}
