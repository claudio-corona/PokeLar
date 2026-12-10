<?php
declare(strict_types=1);
// R05.1c: immediate CF collaboration only. Trusted domain adapters only;
// no public routes, no duplicated output, no generic grant or debit.
require_once __DIR__.'/campaign_activity_sessions.php';
function pokelar_as_collaboration_ready(PDO $pdo):bool{
    return pokelar_as_operations_ready($pdo)&&strtolower((string)pokelar_cam_schema_table($pdo,'as_collaboration_invites'))==='innodb';
}
function pokelar_as_collaboration_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R05 explicit offline approval required');
    $applied=pokelar_as_sessions_install($pdo,true);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/04_collaboration.sql');
    if($sql===false||!preg_match('/^CREATE TABLE IF NOT EXISTS as_collaboration_invites \(/D',$sql))throw new RuntimeException('Invalid collaboration schema');
    if(!pokelar_cam_schema_table($pdo,'as_collaboration_invites')){$pdo->exec($sql);$applied[]='as_collaboration_invites';}
    if(!pokelar_as_collaboration_ready($pdo))throw new RuntimeException('Invalid collaboration storage');
    $t='as_collaboration_invites';
    pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    foreach(['id','principal_id','principal_user_id','helper_id','window_revision','principal_budget_revision'] as $c)
        pokelar_cam_assert_col($pdo,$t,$c,'bigint unsigned',false);
    foreach(['helper_user_id','helper_budget_revision','operation_id'] as $c)
        pokelar_cam_assert_col($pdo,$t,$c,'bigint unsigned',true);
    foreach(['canonical_day','cost_ut'] as $c)pokelar_cam_assert_col($pdo,$t,$c,'int unsigned',false);
    pokelar_cam_assert_col($pdo,$t,'principal_context_revision','varchar(80)',false,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,$t,'helper_context_revision','varchar(80)',true,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,$t,'request_key','varchar(80)',false,'ascii_bin');
    pokelar_cam_assert_col($pdo,$t,'payload_hash','char(64)',false,'ascii_bin');
    pokelar_cam_schema_index($pdo,$t,'PRIMARY',['id'],true,$applied);
    pokelar_cam_schema_index($pdo,$t,'uq_as_invite_request',['campaign_id','principal_user_id','request_key'],true,$applied);
    pokelar_cam_schema_index($pdo,$t,'uq_as_invite_operation',['campaign_id','operation_id'],true,$applied);
    foreach(['principal','helper'] as $role)pokelar_cam_schema_fk($pdo,$t,'fk_as_invite_'.$role,['campaign_id',$role.'_id'],'trainers',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,$t,'fk_as_invite_operation',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    $q=$pdo->prepare("SELECT CONSTRAINT_NAME FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_TYPE='CHECK'");
    $q->execute([$t]);if(array_diff(['ck_as_invite_cost','ck_as_invite_used','ck_as_invite_consent'],$q->fetchAll(PDO::FETCH_COLUMN)))throw new RuntimeException('Missing collaboration checks');
    return $applied;
}
function pokelar_as_collab_revision(PDO $pdo,string $scope,int $tid,string $uid):string{
    // Caller holds CAM campaign root. Revalidate each consenting account, not
    // merely its trainer, so revocation/reassignment cannot spend another PG's UT.
    $q=$pdo->prepare("SELECT u.auth_revision,m.revision,c.lifecycle_revision FROM app_users u JOIN campaign_memberships m ON m.user_id=u.id JOIN campaign_config c ON c.id=m.campaign_id JOIN trainers t ON t.id=m.trainer_id AND t.campaign_id=c.id WHERE c.id=? AND t.id=? AND u.id=? AND u.status='active' AND u.google_sub IS NOT NULL AND u.google_sub<>'' AND m.status='active' AND m.campaign_role='trainer' AND c.status='active' AND t.trainer_type='PG' AND t.is_archived=0 FOR UPDATE");
    $q->execute([$scope,$tid,$uid]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!pokelar_cam_has_master($pdo,$scope))throw new DomainException('Partecipante non disponibile.',403);
    return $r['auth_revision'].':'.$r['revision'].':'.$r['lifecycle_revision'];
}
function pokelar_as_collab_actor(PDO $pdo,array $ctx):array{
    if(!pokelar_as_collaboration_ready($pdo))throw new DomainException('Collaborazione non inizializzata.',503);
    [$scope,$tid,$actor]=pokelar_as_operation_actor($pdo,$ctx,true);
    if(pokelar_as_collab_revision($pdo,$scope,$tid,$actor)!==($ctx['revision']??null))throw new DomainException('Contesto modificato.',409);
    return [$scope,$tid,$actor];
}
function pokelar_as_collab_row(PDO $pdo,string $scope,string $id):array{
    if(pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Invito non valido.',400);
    $q=$pdo->prepare('SELECT * FROM as_collaboration_invites WHERE campaign_id=? AND id=? FOR UPDATE');
    $q->execute([$scope,$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)throw new DomainException('Invito non disponibile.',404);
    return $r;
}
function pokelar_as_collab_view(array $r):array{
    return ['ok'=>true,'id'=>(string)$r['id'],'kind'=>$r['kind'],'day'=>(int)$r['canonical_day'],
        'principalId'=>(int)$r['principal_id'],'helperId'=>(int)$r['helper_id'],'costUT'=>(int)$r['cost_ut'],
        'status'=>$r['status'],'operationId'=>$r['operation_id']===null?null:(string)$r['operation_id']];
}
function pokelar_as_collab_context(PDO $pdo,string $scope,int $principal,int $helper,int $day,int $cost,string $windowRev,string $principalRev,?string $helperRev=null):array{
    if($principal===$helper||$cost<1||$cost>2147483647)throw new DomainException('Collaborazione non valida.',400);
    pokelar_as_require_current($pdo,$scope,$day);
    $ids=[$principal,$helper];sort($ids,SORT_NUMERIC);
    $budgets=[];$positions=[];
    $q=$pdo->prepare('SELECT location_id FROM location_positions WHERE campaign_id=? AND trainer_id=? FOR UPDATE');
    foreach($ids as $id){
        pokelar_as_trainer($pdo,['role'=>'master'],$scope,$id);
        pokelar_as_assert_idle($pdo,$scope,$id);
        $budgets[$id]=pokelar_as_budget($pdo,$scope,$id,$day);
        $q->execute([$scope,$id]);$pos=$q->fetch(PDO::FETCH_ASSOC);
        if(!$pos||$pos['location_id']===null)throw new DomainException('Presenza non disponibile.',409);
        $positions[$id]=(string)$pos['location_id'];
    }
    // Same location is a minimum condition, not proof of domain-specific
    // proximity/eligibility; the actual domain prepare must validate that too.
    if($positions[$principal]!==$positions[$helper])throw new DomainException('Allenatori in luoghi differenti.',409);
    $window=pokelar_as_window($pdo,$scope,$day);
    if(!$window['enabled']||!$budgets[$principal]['enabled']||!$budgets[$helper]['enabled'])throw new DomainException('Attività Secondarie chiuse.',403);
    if($window['revision']!==$windowRev||$budgets[$principal]['revision']!==$principalRev||
        ($helperRev!==null&&$budgets[$helper]['revision']!==$helperRev))throw new DomainException('Contesto modificato.',409);
    if($budgets[$principal]['remainingUT']<$cost||$budgets[$helper]['remainingUT']<$cost)throw new DomainException('UT insufficienti.',409);
    return $budgets[$helper];
}
/** Internal invite; cost and normalized semantic command are supplied by the
 * domain, not the client. No approval or reservation of UT occurs here. */
function pokelar_as_collab_invite(PDO $pdo,array $ctx,string $kind,string $key,int $helper,int $cost,array $command):array{
    if(!in_array($kind,['crafting','foraging'],true)||isset($command['collaborationId'])||
        !is_int($command['day']??null)||$command['day']<0||
        !is_string($command['windowRevision']??null)||pokelar_cam_uint($command['windowRevision'])===null||
        !is_string($command['budgetRevision']??null)||pokelar_cam_uint($command['budgetRevision'])===null)throw new DomainException('Invito non valido.',400);
    pokelar_as_request_key($key);
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    $hash=pokelar_as_command_hash($kind,$command);
    $q=$pdo->prepare('SELECT * FROM as_collaboration_invites WHERE campaign_id=? AND principal_user_id=? AND request_key=? FOR UPDATE');
    $q->execute([$scope,$actor,$key]);$old=$q->fetch(PDO::FETCH_ASSOC);
    if($old){
        if((int)$old['principal_id']!==$tid||(int)$old['helper_id']!==$helper||(int)$old['cost_ut']!==$cost||!hash_equals($old['payload_hash'],$hash))
            throw new DomainException('Richiesta già utilizzata.',409);
        return pokelar_as_collab_view($old);
    }
    pokelar_as_collab_context($pdo,$scope,$tid,$helper,$command['day'],$cost,$command['windowRevision'],$command['budgetRevision']);
    $pdo->prepare('INSERT INTO as_collaboration_invites(campaign_id,canonical_day,principal_id,principal_user_id,principal_context_revision,helper_id,window_revision,principal_budget_revision,request_key,payload_hash,kind,cost_ut) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([$scope,$command['day'],$tid,$actor,$ctx['revision'],$helper,$command['windowRevision'],$command['budgetRevision'],$key,$hash,$kind,$cost]);
    return pokelar_as_collab_view(pokelar_as_collab_row($pdo,$scope,$pdo->lastInsertId()));
}
function pokelar_as_collab_decide(PDO $pdo,array $ctx,string $id,bool $accept):array{
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    $r=pokelar_as_collab_row($pdo,$scope,$id);
    if((int)$r['helper_id']!==$tid)throw new DomainException('Invito non disponibile.',404);
    if($r['status']==='accepted'&&$accept&&(string)$r['helper_user_id']===$actor&&$r['helper_context_revision']===$ctx['revision'])return pokelar_as_collab_view($r);
    if($r['status']==='declined'&&!$accept&&(string)$r['helper_user_id']===$actor)return pokelar_as_collab_view($r);
    if($r['status']!=='pending'&& !($r['status']==='accepted'&&!$accept))throw new DomainException('Invito non modificabile.',409);
    $budget=null;
    if($accept){
        if(pokelar_as_collab_revision($pdo,$scope,(int)$r['principal_id'],(string)$r['principal_user_id'])!==$r['principal_context_revision'])
            throw new DomainException('Invito non più valido.',409);
        $budget=pokelar_as_collab_context($pdo,$scope,(int)$r['principal_id'],$tid,(int)$r['canonical_day'],(int)$r['cost_ut'],(string)$r['window_revision'],(string)$r['principal_budget_revision']);
    }
    $pdo->prepare('UPDATE as_collaboration_invites SET status=?,helper_user_id=?,helper_context_revision=?,helper_budget_revision=? WHERE campaign_id=? AND id=?')
        ->execute([$accept?'accepted':'declined',$actor,$ctx['revision'],$budget['revision']??null,$scope,$id]);
    return pokelar_as_collab_view(pokelar_as_collab_row($pdo,$scope,$id));
}
function pokelar_as_collab_cancel(PDO $pdo,array $ctx,string $id):array{
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    $r=pokelar_as_collab_row($pdo,$scope,$id);
    if((int)$r['principal_id']!==$tid||(string)$r['principal_user_id']!==$actor)throw new DomainException('Invito non disponibile.',404);
    if($r['status']==='cancelled')return pokelar_as_collab_view($r);
    if(!in_array($r['status'],['pending','accepted'],true))throw new DomainException('Invito non modificabile.',409);
    $pdo->prepare("UPDATE as_collaboration_invites SET status='cancelled' WHERE campaign_id=? AND id=?")->execute([$scope,$id]);
    return pokelar_as_collab_view(pokelar_as_collab_row($pdo,$scope,$id));
}
/** Same existing immediate transaction and receipt. The domain callbacks
 * receive a server-defined +1 die and helper ID; must validate pertinence,
 * specific presence, and policy, and produce ONE canonical output. */
function pokelar_as_execute_cooperative(PDO $pdo,array $ctx,string $kind,string $key,string $inviteId,array $command,callable $prepare,callable $apply):array{
    if(isset($command['collaborationId'])||pokelar_cam_uint($inviteId)===null||$inviteId==='0')throw new DomainException('Invito non valido.',400);
    [$scope,$tid,$actor]=pokelar_as_collab_actor($pdo,$ctx);
    $hash=pokelar_as_command_hash($kind,$command);$validated=null;
    return pokelar_as_execute_immediate($pdo,$ctx,$kind,$key,$command+['collaborationId'=>$inviteId],
        function(PDO $db,array $context,array $ignored)use($scope,$tid,$actor,$inviteId,$kind,$command,$hash,$prepare,&$validated):array{
            $r=pokelar_as_collab_row($db,$scope,$inviteId);
            if((int)$r['principal_id']!==$tid||(string)$r['principal_user_id']!==$actor)throw new DomainException('Invito non disponibile.',404);
            if($r['status']!=='accepted'||$r['kind']!==$kind||!hash_equals($r['payload_hash'],$hash)||
                $r['principal_context_revision']!==$context['revision'])throw new DomainException('Consenso non disponibile.',409);
            $helper=(int)$r['helper_id'];
            if(pokelar_as_collab_revision($db,$scope,$helper,(string)$r['helper_user_id'])!==$r['helper_context_revision'])
                throw new DomainException('Consenso non più valido.',409);
            $budget=pokelar_as_collab_context($db,$scope,$tid,$helper,(int)$r['canonical_day'],(int)$r['cost_ut'],
                (string)$r['window_revision'],(string)$r['principal_budget_revision'],(string)$r['helper_budget_revision']);
            $plan=$prepare($db,$context,$command,1,$helper);
            if(!is_array($plan)||($plan['costUT']??null)!==(int)$r['cost_ut'])throw new DomainException('Costo modificato: nuovo consenso necessario.',409);
            $validated=['id'=>$helper,'budget'=>$budget,'day'=>(int)$r['canonical_day'],'cost'=>(int)$r['cost_ut']];
            return $plan;
        },
        function(PDO $db,array $context,array $plan)use($scope,$actor,$key,$inviteId,$apply,&$validated):array{
            if($validated===null)throw new LogicException('Missing validated collaboration');
            $helper=$validated['id'];$cost=$validated['cost'];$day=$validated['day'];
            $op=pokelar_as_find_operation($db,$scope,$actor,$key);
            if(!$op||$op['status']!=='started')throw new LogicException('Missing collaboration operation');
            pokelar_as_debit_locked($db,$scope,$helper,$day,$validated['budget'],$cost);
            $db->prepare("INSERT INTO as_participants(campaign_id,operation_id,canonical_day,trainer_id,participation_role,debit_ut,open_trainer_id) VALUES(?,?,?,?,'helper',?,?)")
                ->execute([$scope,$op['id'],$day,$helper,$cost,$helper]);
            $out=$apply($db,$context,$plan,1,$helper);
            $q=$db->prepare("UPDATE as_collaboration_invites SET status='used',operation_id=? WHERE campaign_id=? AND id=? AND status='accepted'");
            $q->execute([$op['id'],$scope,$inviteId]);if($q->rowCount()!==1)throw new LogicException('Missing collaboration consent');
            $q=$db->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=? AND open_trainer_id=?');
            $q->execute([$scope,$op['id'],$helper]);if($q->rowCount()!==1)throw new LogicException('Missing helper participation');
            return $out;
        });
}
