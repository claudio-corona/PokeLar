<?php
declare(strict_types=1);
// R04.6: one action/target, existing response templates, no demo telemetry.
// Use the same hosted/active/owned validation for capability and individual rolls.
function pokelar_entity_hosted_porygon_ids(PDO $pdo,int $tid,string $scope):array{
    $q=$pdo->prepare("SELECT porygon_state_json FROM trainers WHERE id=? AND campaign_id=? AND trainer_type='PG' AND is_archived=0");
    $q->execute([$tid,$scope]);
    $saved=pokelar_json_decode_array($q->fetchColumn()?:null,[]);
    if(!$saved)return [];
    $allowed=pokelar_porygon_allowed($pdo,$tid,$scope);
    $ids=[];
    foreach($saved as $id)if(is_string($id)&&in_array($id,$allowed,true))$ids[]=(int)substr($id,8);
    return array_values(array_unique($ids));
}
function pokelar_entity_module_level(PDO $pdo,int $tid,string $scope,string $type):int{
    if(!pokelar_device_powered($pdo,$tid,$scope))return 0;
    if($type==='ACCESS')return pokelar_device_access_level($pdo,$tid,$scope)??0;
    // PORYGON is a capability of the hosted active squad, not a hardware slot.
    if($type==='PORYGON')return pokelar_entity_hosted_porygon_ids($pdo,$tid,$scope)?1:0;
    if($type==='NERO'){
        if(!pokelar_can_use_rocket($pdo,$tid,false,$scope))return 0;
        return max(pokelar_equipped_module_level($pdo,$tid,'ROCKET',$scope),pokelar_equipped_module_level($pdo,$tid,'NERO',$scope));
    }
    return pokelar_equipped_module_level($pdo,$tid,$type,$scope);
}
function pokelar_entity_module_response(PDO $pdo,string $scope,int $tid,string $type,?array $result,string $outcome):?array{
    if(!in_array($type,['REPAIR','SCAN','TRACE'],true))return null;
    // Only the actually earned tier after Master approval; no secret row,
    // foreign trainer, unearned threshold or notes from a failed roll.
    if($outcome!=='success'||($result['outcome']??null)!=='success'||!is_int($result['successes']??null))
        return ['title'=>'Esito registrato','description'=>'Nessuna informazione aggiuntiva autorizzata.'];
    $q=$pdo->prepare("SELECT r.successes,r.success_label,r.title,r.description,r.telemetry FROM master_module_responses r WHERE r.campaign_id=? AND r.module_id=? AND r.is_active=1 AND r.is_secret=0 AND r.successes<=? AND ((r.trainer_id IS NULL AND r.trainer_scope_id=0) OR (r.trainer_id=? AND r.trainer_scope_id=?)) ORDER BY r.successes DESC,r.trainer_scope_id DESC LIMIT 1");
    $q->execute([$scope,$type,$result['successes'],$tid,$tid]);$r=$q->fetch(PDO::FETCH_ASSOC);
    return $r?['tier'=>(int)$r['successes'],'label'=>$r['success_label'],'title'=>$r['title'],'description'=>$r['description'],'telemetry'=>$r['telemetry']]:null;
}
function pokelar_entity_module_roll(array $input,mixed $raw):array{
    $pool=$input['base']+$input['modifier'];
    if($raw===null)$raw=['mode'=>'digital'];
    if(!is_array($raw)||!in_array($raw['mode']??null,['digital','physical','successes'],true))throw new DomainException('Modalità prova non valida.',400);
    $mode=$raw['mode'];
    if($mode==='digital'){
        if(array_diff(array_keys($raw),['mode']))throw new DomainException('Risultato digitale non valido.',400);
        return pokelar_master_roll_result($input,array_map(fn()=>random_int(1,6),range(1,$pool)))+['rollMode'=>'digital'];
    }
    if($mode==='physical'){
        $dice=$raw['dice']??null;
        if(array_diff(array_keys($raw),['mode','dice'])||!is_array($dice)||!array_is_list($dice)||count($dice)!==$pool||array_filter($dice,fn($n)=>!is_int($n)||$n<1||$n>6))throw new DomainException('Facce dei dadi non valide.',400);
        return pokelar_master_roll_result($input,$dice)+['rollMode'=>'physical','reported'=>true];
    }
    $n=$raw['successes']??null;
    if(array_diff(array_keys($raw),['mode','successes'])||!is_int($n)||$n<0||$n>$pool)throw new DomainException('Successi dichiarati non validi.',400);
    return $input+['pool'=>$pool,'dice'=>[],'successes'=>$n,'outcome'=>$n>=$input['difficulty']?'success':($input['difficulty']-$n>=3?'critical_failure':'failure'),'rollMode'=>'successes','reported'=>true];
}
