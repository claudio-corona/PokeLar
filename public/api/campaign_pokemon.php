<?php
declare(strict_types=1);

// Shared domain writers: all scoped callers hold the campaign root and
// membership transaction. Legacy routes retain their existing contract.
function pokelar_pokemon_owner_row(PDO $pdo,int $tid,int $pid,?string $scope):array{
    $q=$pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=? AND trainer_id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $q->execute([$pid,$tid,...($scope!==null?[$scope]:[])]);
    if(!($r=$q->fetch()))throw new DomainException('Pokémon non trovato nella tua squadra.',404);
    return $r;
}
function pokelar_trainer_vitals_service(PDO $pdo,int $tid,array $b,?string $scope=null):array{
    if($scope!==null){
        if(array_diff(array_keys($b),['hpCurrent','willCurrent','hpMax','willMax','publicNotes','porygonInsideIds']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        foreach(['hpCurrent','willCurrent'] as $f)if(array_key_exists($f,$b)&&!is_int($b[$f]))throw new DomainException('Parametro vitale non valido.',400);
        if(array_key_exists('publicNotes',$b)&&$b['publicNotes']!==null&&!is_string($b['publicNotes']))throw new DomainException('Note non valide.',400);
    }
    pokelar_sync_trainer_vitals($pdo,$tid,$b,$scope);
    if(array_key_exists('porygonInsideIds',$b))pokelar_porygon_write($pdo,$tid,$b['porygonInsideIds'],$scope);
    if(array_key_exists('publicNotes',$b))
        $pdo->prepare('UPDATE trainers SET public_notes=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$b['publicNotes']?:null,$tid,...($scope!==null?[$scope]:[])]);
    return ['ok'=>true];
}
function pokelar_pokemon_vitals_service(PDO $pdo,array $user,int $tid,int $pid,array $b,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('Pokemon requires transaction');
    if($scope!==null){
        if(array_diff(array_keys($b),['hpCurrent','hpDelta','willCurrent','willDelta','statusCondition','hungerPercent','happinessPercent','notes','heldInventoryId','heldItemId','heldItemName']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        foreach(['hpCurrent','willCurrent','hpDelta','willDelta','hungerPercent','happinessPercent'] as $f)
            if(array_key_exists($f,$b)&&!is_int($b[$f])&&!(in_array($f,['hungerPercent','happinessPercent'],true)&&$b[$f]===null))throw new DomainException('Parametro vitale non valido.',400);
        foreach(['statusCondition','notes'] as $f)if(array_key_exists($f,$b)&&!is_string($b[$f])&&!($f==='notes'&&$b[$f]===null))throw new DomainException('Testo non valido.',400);
    }
    foreach(['hpDelta'=>'hpCurrent','willDelta'=>'willCurrent'] as $delta=>$absolute)
        if(array_key_exists($delta,$b)&&(!in_array($b[$delta],[-1,1],true)||array_key_exists($absolute,$b)))throw new DomainException('Variazione dei parametri vitali non valida.',400);
    $equipment=array_key_exists('heldInventoryId',$b);
    if(!$equipment&&array_intersect(['heldItemId','heldItemName'],array_keys($b)))throw new DomainException('Seleziona uno strumento dalla Borsa.',400);
    if($equipment&&$b['heldInventoryId']!==null&&(!is_int($b['heldInventoryId'])||$b['heldInventoryId']<1))throw new DomainException('Riga della Borsa non valida.',400);
    if($scope!==null)pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    $row=pokelar_pokemon_owner_row($pdo,$tid,$pid,$scope);
    if($equipment){
        if($scope!==null){
            foreach([$b['heldInventoryId'],$row['held_inventory_id']] as $inv)if($inv!==null)pokelar_cam_inventory_guard($pdo,$tid,(int)$inv,$scope);
        }
        pokelar_set_held_inventory($pdo,$tid,$pid,$b['heldInventoryId'],$scope);
    }
    if(array_intersect(['hpCurrent','hpDelta','willCurrent','willDelta','statusCondition'],array_keys($b))&&
        pokelar_mega_active($pdo,$tid,$pid,$scope))throw new DomainException('Per la Megaevoluzione usa i controlli del Battle Organizer.',409);
    $species=pokelar_progression_species($pdo,isset($row['species_id'])?(int)$row['species_id']:null);
    $derived=pokelar_pokemon_derived($scope!==null?pokelar_campaign_project($pdo,$row,true):$row,$species,pokelar_defense_mode($pdo,$scope));
    $hpMax=$derived['maxHp']??(int)$row['hp_max'];$willMax=$derived['maxWill']??(int)$row['will_max'];
    $hp=(int)$row['hp_current'];$will=(int)$row['will_current'];$healingOverride=null;
    if(array_key_exists('hpCurrent',$b)||isset($b['hpDelta'])){
        $hp=max(0,min($hpMax,isset($b['hpDelta'])?min($hp,$hpMax)+$b['hpDelta']:(int)$b['hpCurrent']));
        if($hp>(int)$row['hp_current']&&($block=pokelar_campaign_heal_block($pdo,$pid,$scope))!==null){
            if(($user['role']??'')!=='master')throw new DomainException(pokelar_campaign_heal_block_message($block),409);
            $healingOverride='Forzatura del Master · '.pokelar_campaign_heal_block_message($block);
        }
    }
    if(($hp>0)!==((int)$row['hp_current']>0)&&isset(pokelar_json_decode_array($row['battle_profile_json']??null)['potionStabilization']))
        pokelar_clear_potion_stabilization($pdo,$pid,$scope);
    if(array_key_exists('willCurrent',$b)||isset($b['willDelta']))
        $will=max(0,min($willMax,isset($b['willDelta'])?min($will,$willMax)+$b['willDelta']:(int)$b['willCurrent']));
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=?,will_current=?,status_condition=?,hunger_percent=?,happiness_percent=?,notes=? WHERE id=? AND trainer_id=?'.
        ($scope!==null?' AND campaign_id=?':''))->execute([$hp,$will,
        array_key_exists('statusCondition',$b)?(string)$b['statusCondition']:(string)$row['status_condition'],
        array_key_exists('hungerPercent',$b)?($b['hungerPercent']!==null?max(0,min(100,(int)$b['hungerPercent'])):null):$row['hunger_percent'],
        array_key_exists('happinessPercent',$b)?($b['happinessPercent']!==null?max(0,min(100,(int)$b['happinessPercent'])):null):$row['happiness_percent'],
        array_key_exists('notes',$b)?($b['notes']?:null):$row['notes'],$pid,$tid,...($scope!==null?[$scope]:[])]);
    if($scope!==null){
        if($equipment)pokelar_log_operation($pdo,$user,'set_held_inventory','trainer_pokemon',(string)$pid,['inventoryId'=>$b['heldInventoryId']],true,$scope);
        if(array_diff(array_keys($b),['heldInventoryId','heldItemId','heldItemName']))pokelar_log_operation($pdo,$user,'update_pokemon_vitals','trainer_pokemon',(string)$pid,['fields'=>array_keys($b)],true,$scope);
    }
    return ['ok'=>true,'hpCurrent'=>max(0,min($hpMax,$hp)),'hpMax'=>$hpMax,'willCurrent'=>max(0,min($willMax,$will)),'willMax'=>$willMax,'healingOverride'=>$healingOverride];
}
function pokelar_pokemon_transfer_service(PDO $pdo,array $user,int $tid,int $pid,array $b,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('Pokemon requires transaction');
    if($scope!==null&&(!is_bool($b['isReserve']??null)||(isset($b['slotNumber'])&&(!is_int($b['slotNumber'])||$b['slotNumber']<1))||array_diff(array_keys($b),['isReserve','slotNumber'])))
        throw new DomainException('Destinazione non valida.',400);
    pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    $row=pokelar_pokemon_owner_row($pdo,$tid,$pid,$scope);
    if($scope!==null&&($block=pokelar_evolution_battle_block($pdo,$row))!==null)throw new DomainException($block,409);
    $reserve=!empty($b['isReserve'])?1:0;$where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    if(!$reserve){
        $q=$pdo->prepare('SELECT COUNT(*) FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=0 AND id<>?'.$where);
        $q->execute([$tid,$pid,...$args]);if((int)$q->fetchColumn()>=6)throw new DomainException('Squadra piena (max 6 Pokémon attivi).',400);
    }
    $q=$pdo->prepare('SELECT COALESCE(MAX(slot_number),0)+1 FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=?'.$where);
    $q->execute([$tid,$reserve,...$args]);$next=(int)$q->fetchColumn();
    $slot=isset($b['slotNumber'])&&(int)$b['slotNumber']>0?(int)$b['slotNumber']:$next;
    if($scope!==null){
        if(!$reserve&&$slot>12)throw new DomainException('Slot squadra non disponibile.',409);
        $q=$pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=? AND slot_number=? AND id<>?'.$where);
        $q->execute([$tid,$reserve,$slot,$pid,...$args]);if($q->fetchColumn())throw new DomainException('Slot già occupato.',409);
    }
    $pdo->prepare('UPDATE trainer_pokemon SET is_reserve=?,slot_number=? WHERE id=? AND trainer_id=?'.$where)->execute([$reserve,$slot,$pid,$tid,...$args]);
    if($scope!==null)pokelar_porygon_prune($pdo,$tid,$scope);
    if($scope!==null)pokelar_log_operation($pdo,$user,'move_pokemon_slot','trainer_pokemon',(string)$pid,['isReserve'=>(bool)$reserve,'slotNumber'=>$slot],true,$scope);
    return ['ok'=>true,'trainer'=>pokelar_fetch_trainer_bundle($pdo,$tid,$user['role']==='master',$scope===null,$scope)];
}
function pokelar_pokemon_available_slots(PDO $pdo,int $tid,?string $scope=null):array{
    $q=$pdo->prepare('SELECT p.slot_number FROM trainers t LEFT JOIN trainer_pokemon p ON p.trainer_id=t.id AND p.is_reserve=0'.
        ($scope!==null?' AND p.campaign_id=t.campaign_id':'').' WHERE t.id=? AND t.is_archived=0'.($scope!==null?' AND t.campaign_id=?':''));
    $q->execute([$tid,...($scope!==null?[$scope]:[])]);$slots=$q->fetchAll(PDO::FETCH_COLUMN);
    if(!$slots)throw new DomainException('Allenatore destinatario non disponibile.',404);
    if($scope!==null&&count(array_filter($slots,static fn($s)=>$s!==null))>=6)return [];
    return array_values(array_diff(range(1,12),array_map('intval',$slots)));
}
function pokelar_pokemon_gift_service(PDO $pdo,array $user,int $source,int $pid,array $b,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('Pokemon requires transaction');
    $target=(int)($b['targetTrainerId']??0);$slot=(int)($b['slotNumber']??0);
    if(!$source||!$target||$source===$target||$slot<1||$slot>12||($scope!==null&&(!is_int($b['targetTrainerId']??null)||!is_int($b['slotNumber']??null))))
        throw new DomainException('Destinatario o slot non valido.',400);
    if($scope!==null){
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? AND is_archived=0');$q->execute([$target,$scope]);
        if(!$q->fetchColumn())throw new DomainException('Allenatore destinatario non disponibile.',404);
    }
    pokelar_lock_trainer_inventory($pdo,min($source,$target),$scope);pokelar_lock_trainer_inventory($pdo,max($source,$target),$scope);
    $row=pokelar_pokemon_owner_row($pdo,$source,$pid,$scope);
    if(!in_array($slot,pokelar_pokemon_available_slots($pdo,$target,$scope),true))throw new DomainException('Allenatore o slot non disponibile.',409);
    if($scope!==null){
        if(($block=pokelar_evolution_battle_block($pdo,$row))!==null)throw new DomainException($block,409);
        if($row['held_inventory_id']!==null)pokelar_cam_inventory_guard($pdo,$source,(int)$row['held_inventory_id'],$scope);
    }elseif(pokelar_mega_equipped_locked($pdo,$pid))throw new DomainException('La Megapietra resta equipaggiata durante la lotta.',409);
    $q=$pdo->prepare('UPDATE trainer_pokemon SET trainer_id=?,slot_number=?,is_reserve=0,held_item_id=NULL,held_item_name=NULL,held_inventory_id=NULL WHERE id=? AND trainer_id=?'.($scope!==null?' AND campaign_id=?':''));
    $q->execute([$target,$slot,$pid,$source,...($scope!==null?[$scope]:[])]);
    if($q->rowCount()!==1)throw new DomainException('Pokémon non trovato nella tua squadra.',404);
    if($scope!==null){pokelar_porygon_prune($pdo,$source,$scope);pokelar_porygon_prune($pdo,$target,$scope);}
    pokelar_log_operation($pdo,$user,'transfer_pokemon','trainer_pokemon',(string)$pid,['targetTrainerId'=>$target],$scope!==null,$scope);
    return ['ok'=>true];
}
function pokelar_pokemon_routes(PDO $pdo,array $user,string $method,string $route,array $body,?string $scope=null):?array{
    $tid=(int)($user['trainer_id']??0);
    if($method==='GET'&&preg_match('~^/trainers/peers/([1-9][0-9]*)/slots$~D',$route,$m))
        return ['ok'=>true,'available'=>pokelar_pokemon_available_slots($pdo,(int)$m[1],$scope)];
    if($method==='PATCH'&&$route==='/trainers/me/vitals'){
        if(!$tid)throw new DomainException('Nessun allenatore collegato.',404);
        $r=pokelar_trainer_vitals_service($pdo,$tid,$body,$scope);
        if($scope!==null)pokelar_log_operation($pdo,$user,'update_trainer_vitals','trainers',(string)$tid,['fields'=>array_keys($body)],true,$scope);
        return $r;
    }
    if(preg_match('~^/trainers/me/pokemon/([1-9][0-9]*)/(vitals|transfer|gift)$~D',$route,$m)&&$method===($m[2]==='vitals'?'PATCH':'POST')){
        if(!$tid)throw new DomainException('Nessun allenatore collegato.',404);
        return match($m[2]){
            'vitals'=>pokelar_pokemon_vitals_service($pdo,$user,$tid,(int)$m[1],$body,$scope),
            'transfer'=>pokelar_pokemon_transfer_service($pdo,$user,$tid,(int)$m[1],$body,$scope),
            'gift'=>pokelar_pokemon_gift_service($pdo,$user,$tid,(int)$m[1],$body,$scope)
        };
    }
    return null;
}
function pokelar_is_pokemon_route(string $method,string $route):bool{
    return ($method==='GET'&&preg_match('~^/trainers/peers/[1-9][0-9]*/slots$~D',$route))||
        ($method==='PATCH'&&($route==='/trainers/me/vitals'||preg_match('~^/trainers/me/pokemon/[1-9][0-9]*/vitals$~D',$route)))||
        ($method==='POST'&&preg_match('~^/trainers/me/pokemon/[1-9][0-9]*/(transfer|gift)$~D',$route));
}
