<?php
declare(strict_types=1);

// Called only inside the Master roster transaction, after locking the trainer.
function pokelar_delete_trainer(PDO $pdo,string $scope,array $trainer,array $body):array
{
    if(!$pdo->inTransaction())throw new LogicException('Trainer deletion requires a transaction');
    $tid=(int)$trainer['id'];
    $run=static function(string $sql,array $params)use($pdo):PDOStatement{
        $q=$pdo->prepare($sql);
        $q->execute($params);
        return $q;
    };
    $owner=[$scope,$tid];
    $ids=array_map('intval',$run('SELECT id FROM trainer_pokemon WHERE campaign_id=? AND trainer_id=? ORDER BY id FOR UPDATE',$owner)->fetchAll(PDO::FETCH_COLUMN));
    if(($body['confirmTrainerId']??null)!==$tid || ($body['pokemonIds']??null)!==$ids ||
        ($body['name']??null)!==$trainer['name']){
        throw new DomainException('Scheda cambiata. Riapri l’allenatore e verifica la squadra prima di eliminare.',409);
    }
    $run('SELECT id FROM trainer_inventory WHERE trainer_id=? ORDER BY id FOR UPDATE',[$tid])->fetchAll();
    $items=pokelar_fetch_trainer_inventory($pdo,$tid,$scope);
    pokelar_require_inventory_snapshot($tid,$items,$body['inventoryToken']??null);
    if($run('SELECT 1 FROM trainer_pokemon p JOIN trainer_inventory i ON i.id=p.held_inventory_id
        WHERE i.trainer_id=? AND NOT (p.trainer_id <=> ?) LIMIT 1',[$tid,$tid])->fetchColumn()){
        throw new DomainException('Equipaggiamento collegato a un altro personaggio. Controlla la Borsa.',409);
    }
    foreach($ids as $id)pokelar_cam_admin_pokemon_guard($pdo,$scope,$id,true);

    $tables=array_flip($pdo->query('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE()')->fetchAll(PDO::FETCH_COLUMN));
    if(isset($tables['as_operations'])){
        $active=$run("SELECT o.id FROM as_operations o LEFT JOIN as_participants p
            ON p.campaign_id=o.campaign_id AND p.operation_id=o.id
            WHERE o.campaign_id=? AND (o.trainer_id=? OR p.trainer_id=?) AND o.status='started' LIMIT 1 FOR UPDATE",[$scope,$tid,$tid]);
        if($active->fetchColumn())throw new DomainException('Concludi le attività in corso del personaggio prima di eliminarlo.',409);
    }
    if(isset($tables['as_collaboration_invites'])){
        if(isset($tables['cf_invite_proposals']))$run('DELETE p FROM cf_invite_proposals p
            JOIN as_collaboration_invites i ON i.campaign_id=p.campaign_id AND i.id=p.invite_id
            WHERE i.campaign_id=? AND (i.principal_id=? OR i.helper_id=?)',[$scope,$tid,$tid]);
        $run('DELETE FROM as_collaboration_invites WHERE campaign_id=? AND (principal_id=? OR helper_id=?)',[$scope,$tid,$tid]);
    }
    if(isset($tables['as_training_entries']))$run('DELETE e FROM as_training_entries e
        JOIN as_training_batches b ON b.campaign_id=e.campaign_id AND b.id=e.batch_id
        WHERE b.campaign_id=? AND b.trainer_id=?',$owner);
    // Keep other trainers' operations and spent time, including collaborations.
    foreach(['as_repair_links','as_session_control','as_session_steps','as_participants'] as $table){
        if(isset($tables[$table]))$run("DELETE d FROM $table d JOIN as_operations o
            ON o.campaign_id=d.campaign_id AND o.id=d.operation_id WHERE o.campaign_id=? AND o.trainer_id=?",$owner);
    }
    foreach(['as_training_batches','as_participants','as_operations','as_trainer_days','cf_reviews','master_module_responses','synergy_responses'] as $table){
        if(isset($tables[$table]))$run("DELETE FROM $table WHERE campaign_id=? AND trainer_id=?",$owner);
    }
    if(isset($tables['entity_operations']))$run("UPDATE entity_operations SET status='cancelled',open_key=NULL
        WHERE campaign_id=? AND trainer_id=? AND status='pending'",$owner);
    if(isset($tables['location_positions'])){
        $run('DELETE r FROM location_action_requests r JOIN location_positions p ON p.campaign_id=r.campaign_id AND p.id=r.subject_position_id
            WHERE r.campaign_id=? AND (r.requester_trainer_id=? OR p.trainer_id=?)',[$scope,$tid,$tid]);
        $run("UPDATE location_positions l JOIN trainer_pokemon p ON p.campaign_id=l.campaign_id AND p.id=l.pokemon_id
            SET l.pokemon_mode='stay',l.revision=l.revision+1 WHERE p.campaign_id=? AND p.trainer_id=? AND l.pokemon_mode='follow'",$owner);
        $run('DELETE FROM location_positions WHERE campaign_id=? AND trainer_id=?',$owner);
        $run('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?',[$scope]);
    }
    // Preserve documents and account identities. Never widen document visibility.
    if(isset($tables['archive_documents'])){
        if($run('SELECT 1 FROM archive_documents WHERE owner_trainer_id=? AND NOT(campaign_id <=> ?) LIMIT 1',[$tid,$scope])->fetchColumn())
            throw new DomainException('Collegamenti ARCHIVE da verificare.',409);
        $run("UPDATE archive_documents SET owner_trainer_id=NULL,visibility='restricted' WHERE campaign_id=? AND owner_trainer_id=?",$owner);
    }
    $run("UPDATE campaign_memberships SET trainer_id=NULL,status='revoked',revision=revision+1
        WHERE campaign_id=? AND trainer_id=? AND campaign_role='trainer'",$owner);

    // Both legacy and composite owner FKs can cascade. Release first.
    $ball=pokelar_cam_schema_col($pdo,'trainer_pokemon','pokeball_item_id')?',pokeball_item_id=NULL':'';
    $released=$run("UPDATE trainer_pokemon SET trainer_id=NULL,is_reserve=0,slot_number=1,
        held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL$ball WHERE campaign_id=? AND trainer_id=?",$owner);
    if($released->rowCount()!==count($ids))throw new DomainException('Squadra cambiata. Riapri la scheda.',409);
    $run('DELETE FROM trainer_inventory WHERE trainer_id=?',[$tid]);
    if($run('DELETE FROM trainers WHERE campaign_id=? AND id=?',$owner)->rowCount()!==1)
        throw new DomainException('Allenatore non disponibile.',409);
    return ['released'=>count($ids),'removedItems'=>array_sum(array_column($items,'quantity'))];
}
