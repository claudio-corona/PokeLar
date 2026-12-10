<?php
declare(strict_types=1);

// Private by account and campaign; never join to trainer/module/battle logs.
// All writes are serialized under a transaction. No DDL in an HTTP request.
function pokelar_master_workspace_match(string $method,string $route):?string {
    if($method==='GET'&&$route==='/admin/private-workspace')return 'master_read';
    if(($method==='PUT'&&$route==='/admin/private-workspace/notes')||
        ($method==='POST'&&$route==='/admin/private-workspace/roll'))return 'master_write';
    return null;
}
function pokelar_master_roll_input(array $body):array {
    if(array_diff(array_keys($body),['requestId','label','mode','base','modifier','difficulty']))throw new DomainException('Parametri tiro non validi.',400);
    $id=$body['requestId']??null;$label=$body['label']??null;$mode=$body['mode']??null;
    $base=$body['base']??null;$mod=$body['modifier']??null;$difficulty=$body['difficulty']??null;
    if(!is_string($id)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$id)||!is_string($label)||mb_strlen(trim($label))>160||
        !in_array($mode,['test','chance','damage'],true)||!is_int($base)||$base<1||$base>50||!is_int($mod)||$mod< -49||$mod>49||
        $base+$mod<1||$base+$mod>50||!is_int($difficulty)||$difficulty<1||$difficulty>50)throw new DomainException('Riserva, modificatore o difficoltà non validi (1–50 dadi finali).',400);
    return ['requestId'=>$id,'label'=>trim($label)?:'Tiro libero','mode'=>$mode,'base'=>$base,'modifier'=>$mod,'difficulty'=>$difficulty];
}
function pokelar_master_roll_result(array $input,array $dice):array{
    $pool=$input['base']+$input['modifier'];
    if(count($dice)!==$pool||array_filter($dice,static fn($d)=>!is_int($d)||$d<1||$d>6))throw new LogicException('Invalid dice result');
    $success=count(array_filter($dice,static fn($d)=>$d>=4));
    $chance=in_array(6,$dice,true);
    $outcome=match($input['mode']){
        'chance'=>$chance?'triggered':'not_triggered',
        'damage'=>'raw_successes',
        default=>$success>=$input['difficulty']?'success':($input['difficulty']-$success>=3?'critical_failure':'failure'),
    };
    return $input+['pool'=>$pool,'dice'=>array_values($dice),'successes'=>$success,'chanceTriggered'=>$chance,'outcome'=>$outcome];
}
function pokelar_master_workspace_service(PDO $pdo,array $actor,string $scope,string $method,string $route,array $body):array {
    $cap=pokelar_master_workspace_match($method,$route);
    if(!$cap||($actor['role']??null)!=='master'||!isset($actor['id'])||!$pdo->inTransaction())throw new LogicException('Master workspace context required');
    if(!pokelar_table_exists($pdo,'master_private_workspace'))throw new DomainException('Area privata non inizializzata: serve la migrazione R02.4.',409);
    $args=[$scope,$actor['id']];
    if($cap==='master_write'){
        $pdo->prepare('INSERT INTO master_private_workspace(campaign_id,user_id) VALUES (?,?) ON DUPLICATE KEY UPDATE user_id=user_id')->execute($args);
    }
    $q=$pdo->prepare('SELECT notes,notes_revision,rolls_json FROM master_private_workspace WHERE campaign_id=? AND user_id=?'.($cap==='master_write'?' FOR UPDATE':''));
    $q->execute($args);$row=$q->fetch(PDO::FETCH_ASSOC)?:[];
    $notes=(string)($row['notes']??'');$rev=(int)($row['notes_revision']??0);
    $rolls=isset($row['rolls_json'])?json_decode($row['rolls_json'],true,512,JSON_THROW_ON_ERROR):[];
    if(!is_array($rolls)||!array_is_list($rolls))throw new DomainException('Storico privato da verificare.',409);
    if($method==='GET')return [200,['ok'=>true,'notes'=>$notes,'revision'=>$rev,'rolls'=>$rolls]];
    if($route==='/admin/private-workspace/notes'){
        if(array_diff(array_keys($body),['notes','expectedRevision'])||!is_string($body['notes']??null)||mb_strlen($body['notes'])>20000||
            !is_int($body['expectedRevision']??null)||$body['expectedRevision']<0)throw new DomainException('Appunti non validi (massimo 20.000 caratteri).',400);
        if($body['expectedRevision']!==$rev){
            // Exact retry after an acknowledged write lost in transit is safe.
            if($body['notes']===$notes)return [200,['ok'=>true,'notes'=>$notes,'revision'=>$rev]];
            throw new DomainException('Appunti modificati in un’altra sessione. Conserva la bozza e ricarica la versione server.',409);
        }
        if($notes!==$body['notes']){
            $pdo->prepare('UPDATE master_private_workspace SET notes=?,notes_revision=notes_revision+1 WHERE campaign_id=? AND user_id=?')->execute([$body['notes'],...$args]);
            $notes=$body['notes'];$rev++;
        }
        return [200,['ok'=>true,'notes'=>$notes,'revision'=>$rev]];
    }
    $input=pokelar_master_roll_input($body);
    foreach($rolls as $old){
        if(($old['requestId']??null)!==$input['requestId'])continue;
        foreach($input as $k=>$v)if(($old[$k]??null)!==$v)throw new DomainException('Identificativo tiro già usato per altri parametri.',409);
        return [200,['ok'=>true,'roll'=>$old,'rolls'=>$rolls]];
    }
    $r=pokelar_roll_pool($input['base']+$input['modifier']);
    $roll=pokelar_master_roll_result($input,$r['dice'])+['createdAt'=>gmdate('c')];
    $rolls=array_slice([$roll,...$rolls],0,100);
    $pdo->prepare('UPDATE master_private_workspace SET rolls_json=? WHERE campaign_id=? AND user_id=?')->execute([json_encode($rolls,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),...$args]);
    return [200,['ok'=>true,'roll'=>$roll,'rolls'=>$rolls]];
}
