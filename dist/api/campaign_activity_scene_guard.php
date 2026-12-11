<?php
declare(strict_types=1);
// Reciprocal guards for scoped CAM writers only. No new combat engine.
function pokelar_as_assert_no_battle(PDO $pdo,string $scope,int $tid,?int $pokemonId=null):void{
    if(!$pdo->inTransaction())throw new LogicException('Scene guard requires CAM transaction');
    // Match Luoghi's canonical scene lifecycle, including ended/open scenes.
    // Membership is also checked for active/paused rows as a conservative
    // guard against inconsistent historical rosters.
    $q=$pdo->prepare("SELECT id,status,state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('active','paused','ended') ORDER BY id FOR UPDATE");
    $q->execute([$scope]);
    $membership=$pdo->prepare('SELECT 1 FROM battle_memberships WHERE battle_id=? AND trainer_id=? LIMIT 1');
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row){
        try{$state=json_decode($row['state_json'],true,512,JSON_THROW_ON_ERROR);}catch(JsonException){throw new DomainException('Scena di combattimento da verificare.',409);}
        if(!is_array($state))throw new DomainException('Scena di combattimento da verificare.',409);
        if($row['status']==='ended'&&($state['sceneEnded']??true)!==false)continue;
        if(!is_array($state['participants']??null))throw new DomainException('Scena di combattimento da verificare.',409);
        foreach($state['participants'] as $m){
            if(!is_array($m)||!in_array($m['kind']??null,['trainer','pokemon'],true)||!is_int($m['sourceId']??null)||$m['sourceId']<1)
                throw new DomainException('Scena di combattimento da verificare.',409);
            if(($m['kind']==='trainer'&&$m['sourceId']===$tid)||(int)($m['trainerId']??0)===$tid||
                ($pokemonId!==null&&$m['kind']==='pokemon'&&$m['sourceId']===$pokemonId))
                throw new DomainException('Partecipante impegnato in combattimento.',409);
        }
        $membership->execute([$row['id'],$tid]);
        if($membership->fetchColumn()!==false)throw new DomainException('Partecipante impegnato in combattimento.',409);
    }
}
function pokelar_as_assert_battle_admission(PDO $pdo,string $scope,array $owners):void{
    if(!$pdo->inTransaction())throw new LogicException('AS guard requires CAM transaction');
    // Before optional offline R05 migration, the existing battle behavior
    // remains unchanged. Partial/corrupt AS schema must not bypass the guard.
    $schema=$pdo->prepare("SELECT TABLE_NAME,ENGINE FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('as_operations','as_participants')");
    $schema->execute();$tables=$schema->fetchAll(PDO::FETCH_KEY_PAIR);
    if(!$tables)return;
    if(count($tables)!==2||strtolower((string)($tables['as_operations']??''))!=='innodb'||
        strtolower((string)($tables['as_participants']??''))!=='innodb')
        throw new DomainException('Registro attività da verificare.',409);
    $ids=array_values(array_unique(array_map('intval',$owners)));sort($ids,SORT_NUMERIC);
    $q=$pdo->prepare("SELECT p.operation_id FROM as_participants p JOIN as_operations o ON o.campaign_id=p.campaign_id AND o.id=p.operation_id WHERE p.campaign_id=? AND p.trainer_id=? AND o.status='started' FOR UPDATE");
    foreach($ids as $id){
        if($id<1)throw new LogicException('Invalid battle owner');
        $q->execute([$scope,$id]);
        if($q->fetchColumn()!==false)throw new DomainException('Un partecipante è impegnato in una Attività Secondaria.',409);
    }
}
