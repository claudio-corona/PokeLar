<?php
declare(strict_types=1);

function pokelar_battle_request_disobedience(PDO $pdo,int $battleId,array &$state,array $participant,array $pokemon,array $body,string $request,?string $scope):?array
{
    $level=pokelar_battle_obedience($pdo,$participant,$pokemon,$scope);
    $key=$participant['key'];
    if($level==='low'&&!array_key_exists($key,$state['obedience']??[]))
        throw new DomainException('Effettua prima la prova di Lealtà: il risultato non è ancora disponibile.');
    if($level!=='high'&&($level!=='low'||$state['obedience'][$key]!==false))return null;
    if(($pokemon['hpCurrent']??0)<=0||($participant['readyRound']??0)>$state['round'])
        throw new DomainException('Il Pokémon non può agire.');
    $reaction=$body['reactionTo']??null;
    foreach($state['pending'] as $pending)
        if($pending['key']===$key&&$pending['kind']==='disobedience'&&($pending['reactionTo']??null)===$reaction)
            throw new DomainException('Questo ordine è già in attesa del Master.');
    $kind=$body['kind'];$move=null;
    if(in_array($kind,['move','clash','specialClash'],true)){
        foreach($pokemon['moves']??[] as $known)
            if($known['id']===($body['moveId']??null)&&!empty($known['isLearned'])){$move=$known;break;}
        if(!$move)throw new DomainException('Seleziona una mossa appresa.');
    }
    if($reaction!==null){
        if(!is_string($reaction))throw new DomainException('Reazione non valida.');
        $attack=$state['pending'][$reaction]??null;
        if(!$attack||$attack['kind']==='disobedience')
            throw new DomainException('Questa reazione non è più disponibile.');
        if(in_array($kind,['evade','clash','specialClash'],true)&&
            (($attack['kind']??null)!=='move'||empty($attack['roll']['passed'])||
            !in_array($key,$attack['targets'],true)||isset($attack['damageByTarget'][$key])||
            isset($attack['responsesByTarget'][$key])||pokelar_battle_pending_responses($state,$reaction,$key)))
            throw new DomainException('Questa difesa non è più disponibile.');
    }
    pokelar_battle_check_move_usage($pdo,$battleId,$state,$key,$kind,$move,$reaction,$body['targets']??[],$scope);
    pokelar_battle_assert_charges($pdo,$battleId,$state,[['key'=>$key,'cost'=>1]],$scope);
    $label='Disobbedienza · '.$pokemon['name'].' · '.($move['name']??$kind);
    $state['pending'][$request]=[
        'id'=>$request,'key'=>$key,'trainerId'=>(int)$participant['trainerId'],'kind'=>'disobedience',
        'label'=>$label,'note'=>pokelar_battle_text($body['note']??'',500),'targets'=>$body['targets']??[],
        'reactionTo'=>$reaction,'move'=>$move,'disobedience'=>['level'=>$level,'nature'=>$pokemon['nature']??null,
            'requestedKind'=>$kind,'round'=>$state['round'],'turn'=>$state['turnSequence']??0],
        'requestedBody'=>$body,'actionKey'=>$key,'actionCharges'=>[],
    ];
    return ['kind'=>'submit','label'=>$label.' · rifiuta l’ordine, in attesa del Master','trainerId'=>(int)$participant['trainerId'],
        'key'=>$key,'public'=>true,'disobedience'=>$level];
}

function pokelar_battle_decide_disobedience(PDO $pdo,int $battleId,array &$state,array $actor,array $body):array
{
    if(($actor['role']??null)!=='master')throw new DomainException('Decisione riservata al Master.',403);
    $id=$body['pendingId']??null;$pending=is_string($id)?($state['pending'][$id]??null):null;
    if(($pending['kind']??null)!=='disobedience')throw new DomainException('Richiesta di disobbedienza non disponibile.');
    $participant=$state['participants'][$pending['key']]??null;
    if(!$participant||empty($participant['active'])||$pending['disobedience']['round']!==$state['round']||
        (empty($pending['reactionTo'])&&$pending['disobedience']['turn']!==($state['turnSequence']??0)))
        throw new DomainException('L’ordine non è più valido.');
    $choice=$body['choice']??null;
    if(!in_array($choice,['execute','replace','lose'],true))throw new DomainException('Scegli la decisione del Master.');
    unset($state['pending'][$id]);
    if($choice==='lose'){
        pokelar_battle_assert_charges($pdo,$battleId,$state,[['key'=>$participant['key'],'cost'=>1]]);
        if(!empty($pending['reactionTo'])){
            $attack=$pending['reactionTo'];
            if(!isset($state['pending'][$attack])||isset($state['pending'][$attack]['responsesByTarget'][$participant['key']]))
                throw new DomainException('Questa reazione non è più disponibile.');
            if(in_array($participant['key'],$state['pending'][$attack]['targets'],true)){
                $state['pending'][$attack]['responsesByTarget'][$participant['key']]=['kind'=>'noDefense','passed'=>false];
                $state['pending'][$attack]['accuracyLocked']=true;
            }
        }
        return ['kind'=>'resolve','label'=>$pending['label'].' · il Master fa perdere l’azione','public'=>true,
            'key'=>$participant['key'],'trainerId'=>$pending['trainerId'],'decision'=>'confirm','countsAction'=>true,
            'actionKey'=>$participant['key'],'actionCost'=>1,'actionKind'=>$pending['disobedience']['requestedKind'],'actionMoveId'=>$pending['move']['id']??null,'actionTargets'=>$pending['targets'],'actionTurn'=>$state['turnSequence']??0,
            'actionReaction'=>!empty($pending['reactionTo']),'disobedienceDecision'=>'lose'];
    }
    $order=$choice==='replace'?($body['replacement']??null):$pending['requestedBody'];
    if(!is_array($order))throw new DomainException('Configura l’azione sostitutiva.');
    $order['key']=$participant['key'];
    // A replacement for a reaction remains tied to that same attack and actor.
    if(!empty($pending['reactionTo']))$order['reactionTo']=$pending['reactionTo'];
    if($choice==='execute'){
        $actor=['role'=>'trainer','trainer_id'=>$pending['trainerId']];
    }
    $entry=pokelar_battle_submit($pdo,$battleId,$state,$participant,$actor,$choice==='replace',$order,$id,null,true);
    $entry['label']=$pending['label'].' · decisione Master: '.($choice==='execute'?'esegui ordine':'azione sostitutiva').' · '.$entry['label'];
    $entry['public']=true;$entry['disobedienceDecision']=$choice;
    return $entry;
}
