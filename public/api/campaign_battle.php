<?php
declare(strict_types=1);

// D7-D1: verified root, local draft preparation and battle-event logging.
// Never dispatch unfinished combat mechanics into the legacy engine.
function pokelar_cam_battle_match(string $method,string $route):?string{
    if($method==='POST'&&preg_match('~^/battle/[1-9][0-9]*/dex$~D',$route))return 'trainer_write';
    if(!preg_match('~^/battle(?:/(me|capture|[1-9][0-9]*))?$~D',$route,$m))return null;
    $target=$m[1]??'';
    if($method==='GET')return $target==='me'?'read':'master_read';
    if($method==='POST')return $target===''||$target==='capture'?'master_write':'write';
    if($method==='DELETE')return 'master_write';
    return null;
}
function pokelar_cam_battle_row(PDO $pdo,string $scope,int $id):array{
    $q=$pdo->prepare('SELECT * FROM battle_encounters WHERE id=? AND campaign_id=? FOR UPDATE');$q->execute([$id,$scope]);
    if(!($row=$q->fetch()))pokelar_cam_deny(404,'BATTLE_NOT_AVAILABLE');
    return $row;
}
// Guard every persisted participant before reading any child data. A stale
// owner, inconsistent campaign or untrusted participant type blocks the draft.
function pokelar_cam_battle_roster_guard(PDO $pdo,string $scope,array $state,int $battle):void{
    if(!is_array($state['participants']??null)||count($state['participants'])>80)throw new DomainException('Schieramento da verificare.',409);
    $p=$pdo->prepare('SELECT p.id,p.trainer_id,t.trainer_type,t.is_archived FROM trainer_pokemon p
        LEFT JOIN trainers t ON t.id=p.trainer_id AND t.campaign_id=p.campaign_id WHERE p.id=? AND p.campaign_id=? AND (p.trainer_id IS NULL OR t.id IS NOT NULL) FOR UPDATE');
    $t=$pdo->prepare('SELECT id,trainer_type,is_archived FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');
    $represented=[];$ids=[];
    foreach($state['participants'] as $key=>$m){
        if(!is_array($m)||!is_string($key)||($m['key']??null)!==$key||!is_int($m['sourceId']??null)||$m['sourceId']<1||
            !in_array($m['kind']??null,['trainer','pokemon'],true)||!is_bool($m['isPlayer']??null))throw new DomainException('Partecipante da verificare.',409);
        $kind=$m['kind'];$id=$m['sourceId'];$uid=$kind.':'.$id;
        if(isset($ids[$uid]))throw new DomainException('Partecipante duplicato.',409);$ids[$uid]=true;
        if($kind==='pokemon'){
            $p->execute([$id,$scope]);$r=$p->fetch();$owner=$r&&$r['trainer_id']!==null?(int)$r['trainer_id']:null;
            if(!$r||($m['pokemonId']??null)!==$id||($m['trainerId']??null)!==$owner||!empty($r['is_archived']))
                throw new DomainException('Schieramento non più disponibile.',409);
            $player=$r['trainer_type']==='PG';
        }else{
            $t->execute([$id,$scope]);$r=$t->fetch();$owner=$id;
            if(!$r||($m['trainerId']??null)!==$id||($m['pokemonId']??null)!==null||!empty($r['is_archived']))
                throw new DomainException('Schieramento non più disponibile.',409);
            $player=$r['trainer_type']==='PG';
        }
        if($player!==$m['isPlayer'])throw new DomainException('Ruolo partecipante da verificare.',409);
        if(array_key_exists('manualOutOfRange',$m)&&!is_bool($m['manualOutOfRange']))throw new DomainException('Portata partecipante da verificare.',409);
        foreach(['inArena','pendingArena'] as $zone)if(array_key_exists($zone,$m)&&($kind!=='trainer'||!is_bool($m[$zone])))
            throw new DomainException('Zona partecipante da verificare.',409);
        if($player)$represented[$owner]=true;
    }
    $q=$pdo->prepare('SELECT trainer_id FROM battle_memberships WHERE battle_id=? FOR UPDATE');$q->execute([$battle]);
    $members=array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN));sort($members);$expected=array_keys($represented);sort($expected);
    if($members!==$expected)throw new DomainException('Iscrizioni alla lotta da verificare.',409);
}
// Narrow, explicit lifecycle capability. This is not a new game mode:
 // the same engine executes trainer-only scenes while Pokemon hooks remain closed.
// Version 2 is a persisted validation contract, not a game mode.
// It is used only by the existing isolated CAM preview. The remaining
// legacy domains stay closed until their own scoped mutations are verified.
function pokelar_cam_battle_has_pokemon(array $state):bool{
    foreach($state['participants']??[] as $m)if(($m['kind']??null)==='pokemon')return true;
    return false;
}
// Use only the scoped canonical catalog and validated capture contracts.
// Never infer a special ball from a client-provided name or dice pool.
function pokelar_cam_battle_capture_catalog(PDO $pdo,string $scope,int $id,string $name):array{
    $item=pokelar_pokeball_catalog_item($pdo,$id,$scope);
    $pool=pokelar_battle_capture_seal($name);
    $profile=pokelar_item_trigger_profile($pdo,$id,'capture',$scope);
    if(!$item||($profile===null&&$pool===null)||
        ($pool!==null?pokelar_battle_capture_seal($item['name'])!==$pool:trim($item['name'])!==trim($name)))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    return ['pool'=>$pool,'profile'=>$profile,'hash'=>hash('sha256',json_encode([$item['name'],$pool,$profile],JSON_THROW_ON_ERROR))];
}
function pokelar_cam_battle_capture_stock(PDO $pdo,string $scope,int $owner,int $inventory,bool $quick):array{
    pokelar_lock_trainer_inventory($pdo,$owner,$scope);
    $q=$pdo->prepare('SELECT ti.* FROM trainer_inventory ti JOIN trainers t ON t.id=ti.trainer_id WHERE ti.id=? AND ti.trainer_id=? AND t.campaign_id=? AND t.is_archived=0 FOR UPDATE');
    $q->execute([$inventory,$owner,$scope]);$ball=$q->fetch(PDO::FETCH_ASSOC);
    if(!$ball||($quick&&$ball['section']!=='TASCA')||!empty($ball['max_uses'])||!empty($ball['units_json'])||!empty($ball['used_count']))
        throw new DomainException('Poké Ball non disponibile.',409);
    if(empty($ball['item_id']))throw new DomainException('Poké Ball senza catalogo.',409);
    $catalog=pokelar_cam_battle_capture_catalog($pdo,$scope,(int)$ball['item_id'],$ball['item_name']);
    pokelar_inventory_require_free($pdo,$ball,1,$scope);
    return $ball+['captureProfileHash'=>$catalog['hash']];
}
function pokelar_cam_battle_capture_guard(array $state,string $id,array $p):void{
    $source=$state['participants'][$p['key']??'']??[];
    $targets=$p['targets']??null;
    $roll=$p['roll']??null;
    if(($p['id']??null)!==$id||($p['kind']??null)!=='capture'||count($state['pending'])!==1||
        array_diff(array_keys($p),['id','key','actionKey','actionOpportunity','trainerId','kind','label','note','targets','roll','move','chargeRelease','chargePreparation','chargeActions','consumeCharge','skipCharge','module','inventoryId','medicineRoll','heldBerry','quantity','reactionTo','reactionRoot','reactionRule','originalTargets','captureBall','captureItemId','captureSection','captureProfileHash'])||
        ($source['kind']??null)!=='trainer'||empty($source['active'])||!is_int($p['trainerId']??null)||$source['trainerId']!==$p['trainerId']||
        ($p['actionKey']??null)!==$p['key']||($p['actionOpportunity']??null)!==($state['turnSequence']??0)||
        !is_array($targets)||!array_is_list($targets)||count($targets)!==1||!is_string($targets[0])||($p['originalTargets']??null)!==$targets||
        !is_int($p['inventoryId']??null)||$p['inventoryId']<1||($p['quantity']??null)!==1||
        !is_int($p['captureItemId']??null)||$p['captureItemId']<1||!in_array($p['captureSection']??null,['TASCA','BORSA','HEALING'],true)||
        !is_string($p['captureBall']??null)||($p['captureBall']==='')||
        (isset($p['captureProfileHash'])?(!is_string($p['captureProfileHash'])||!preg_match('/^[a-f0-9]{64}$/D',$p['captureProfileHash'])):pokelar_battle_capture_seal($p['captureBall'])===null)||
        !is_array($roll)||!is_int($roll['pool']??null)||!is_int($roll['successes']??null)||$roll['successes']<0||$roll['successes']>$roll['pool']||!is_bool($roll['passed']??null))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $target=$state['participants'][$targets[0]]??[];
    if(empty($target['active'])||empty($target['pokemonId'])||($target['trainerId']??null)!==null||$target['team']===$source['team'])
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach(['move','chargeRelease','chargePreparation','chargeActions','consumeCharge','skipCharge','module','medicineRoll','heldBerry','reactionTo','reactionRoot','reactionRule'] as $field)
        if(!empty($p[$field]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
}
function pokelar_cam_battle_flee_guard(array $state,string $id,array $p):void{
    $member=$state['participants'][$p['key']??'']??[];
    $roll=$p['roll']??null;
    if(($p['id']??null)!==$id||($p['kind']??null)!=='flee'||count($state['pending'])!==1||
        array_diff(array_keys($p),['id','key','trainerId','kind','label','targets','roll','maneuver','maneuverParent','maneuverHour','closeoutEncore'])||
        ($p['targets']??null)!==[]||($p['maneuver']??null)!==true||!empty($p['maneuverParent'])||!empty($p['maneuverHour'])||!empty($p['closeoutEncore'])||
        empty($member['active'])||(int)($member['trainerId']??0)!==($p['trainerId']??null)||!is_array($roll)||
        !is_int($roll['pool']??null)||!is_int($roll['successes']??null)||$roll['successes']<0||$roll['successes']>$roll['pool']||!is_bool($roll['passed']??null))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
}
function pokelar_cam_battle_pokemon_state_guard(PDO $pdo,array $row,string $scope,array $state):void{
    if($row['status']!=='draft'&&($state['_camLifecycle']??null)!==2)
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $keys=array_keys($state['participants']);$ids=[];$owners=[];
    foreach($state['participants'] as $key=>$m){
        if(!is_bool($m['active']??null)||!is_string($m['team']??null)||$m['team']===''||
            array_diff(array_keys($m),['key','team','trainerId','sourceId','kind','isPokemon','isPlayer','pokemonId','name','owner','photo','visible','publicName','initiative','active','appearance','modifiers','inArena','pendingArena','outOfRange','manualOutOfRange','initiativeBase','turnOrder','abilityInitiative','readyRound','pokemon'])||
            (isset($m['pokemon'])&&$row['status']!=='ended'))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        if(!empty($m['trainerId']))$owners[$m['trainerId']]=true;
        if($m['kind']!=='pokemon')continue;
        $ids[$m['pokemonId']]=$key;
        pokelar_battle_scoped_condition_card($pdo,$state,$key,$scope);
        if(!pokelar_battle_selected_abilities($state,$m['pokemonId']))
            throw new DomainException('Completa prima la scelta delle abilità.',409);
    }
    foreach($state['abilitySelections']??[] as $id=>$record){
        if(!is_int($id)||!is_array($record)||array_diff(array_keys($record),['ability','selectedBy'])||
            !is_int($record['selectedBy']??null)||!is_int($record['ability']['id']??null))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        if(!isset($ids[$id])){
            $q=$pdo->prepare('SELECT trainer_id FROM trainer_pokemon WHERE id=? AND campaign_id=? AND is_reserve=0 FOR UPDATE');
            $q->execute([$id,$scope]);$owner=$q->fetchColumn();
            if($owner===false||!isset($owners[(int)$owner]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        }
        $canonical=null;
        foreach(pokelar_battle_ability_options($pdo,$id) as $candidate)
            if($candidate['id']===$record['ability']['id']){$canonical=array_replace($candidate,['isActive'=>true]);break;}
        if(!$canonical||$canonical!==$record['ability'])pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        if(isset($ids[$id])&&!pokelar_battle_has_ability(['abilities'=>[$canonical]],'pressure','pressione'))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    if(!is_int($state['round']??null)||$state['round']<1||
        (($state['activeKey']??null)!==null&&!in_array($state['activeKey'],$keys,true)))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    pokelar_cam_battle_location_context_guard($state);
    $scalar=['round','activeKey','allowNormal','location','description','notes','outcome','registerDex','official','sceneBattleId','sceneEnded','turnSequence','_camLifecycle','locationOriginId','airLock','terrainSuppressed'];
    $memberMaps=['will','conditions','combatEffects','statEffects','healing','lastMove','flinchRound','obedience'];
    $idMaps=['firstPokemonRound','closeout'];
    $safeArrays=['participants','environment','moduleRules','locationContext','abilitySelections','pending','closeoutFaints','lineupChanges','maneuverUses','recoverableBalls',...$memberMaps,...$idMaps];
    $emptyTree=function($v)use(&$emptyTree):bool{if(is_array($v)){foreach($v as $x)if(!$emptyTree($x))return false;return true;}return $v===null;};
    foreach($state as $k=>$v){
        if(in_array($k,$scalar,true)){if($v!==null&&!is_scalar($v))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');continue;}
        if(in_array($k,$safeArrays,true)){if(!is_array($v))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');continue;}
        if(!$emptyTree($v))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    if(!empty($state['airLock'])||!empty($state['terrainSuppressed']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    foreach($memberMaps as $domain)
        foreach($state[$domain]??[] as $key=>$record)
            if(!in_array($key,$keys,true))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($idMaps as $domain)
        foreach($state[$domain]??[] as $id=>$record)
            if(!isset($ids[$id]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['combatEffects']??[] as $record)
        if(!is_array($record)||array_diff(array_keys($record),['actedRound','damageThisTurn','hasEntered','enteredRound','switchGeneration','pressure','escapePriorHp','heldItemObserved','ingressGeneration','inheritanceHandled','damageTaken']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['closeout']??[] as $record)
        if(!is_array($record)||array_diff(array_keys($record),['actionRound','attempted','successful','incoming','lastIncomingType','loweredRound','lastMiss']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['conditions']??[] as $record){
        if(!is_array($record)||array_diff(array_keys($record),array_keys(POKELAR_BATTLE_CONDITIONS)))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        foreach($record as $condition)if(!is_array($condition))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    foreach($state['will']??[] as $v)
        if(!is_array($v)||array_diff(array_keys($v),['painIgnored','spentLast','roundMode','round'])||
            (isset($v['round'])&&!is_int($v['round']))||(isset($v['painIgnored'])&&!is_int($v['painIgnored']))||
            (isset($v['spentLast'])&&!is_bool($v['spentLast']))||
            !in_array($v['roundMode']??null,[null,'pain','reroll','fate'],true))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['lineupChanges']??[] as $owner=>$changes)
        if(!isset($owners[$owner])||!is_int($changes)||$changes<0) pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['maneuverUses']??[] as $key=>$uses)
        if(!in_array($key,$keys,true)||!is_array($uses)||array_diff(array_keys($uses),['flee'])||!is_int($uses['flee']??null)||$uses['flee']<1||$uses['flee']>$state['round'])
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    if(!array_is_list($state['recoverableBalls']??[]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['recoverableBalls']??[] as $ball){
        if(!is_array($ball)||!is_numeric($ball['id']??null)||!isset($owners[(int)($ball['trainer_id']??0)])||!is_numeric($ball['item_id']??null)||
            !is_string($ball['item_name']??null)||!empty($ball['max_uses'])||!empty($ball['units_json'])||!empty($ball['used_count']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        pokelar_cam_battle_capture_catalog($pdo,$scope,(int)$ball['item_id'],$ball['item_name']);
    }
    foreach($state['pending']??[] as $id=>$p){
        if(($p['kind']??null)==='capture'){
            if(!is_string($id)||!is_array($p))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            pokelar_cam_battle_capture_guard($state,$id,$p);continue;
        }
        if(($p['kind']??null)==='flee'){
            if(!is_string($id)||!is_array($p))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            pokelar_cam_battle_flee_guard($state,$id,$p);continue;
        }
        if(in_array($p['kind']??null,['deploy','withdraw','switch'],true)){
            if(!is_string($id)||($p['id']??null)!==$id||count($state['pending'])!==1||
                array_diff(array_keys($p),['id','key','trainerId','kind','label','note','targets','recallKey','deployPokemonId','lineupOperations','actionCharges','actionKey'])||
                ($p['targets']??null)!==[]||($p['actionKey']??null)!==($p['key']??null)||
                ($p['lineupOperations']??null)!==($p['kind']==='switch'?2:1)||!is_array($p['actionCharges']??null))
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            $m=$state['participants'][$p['key']??'']??[];
            if(($m['kind']??null)!=='trainer'||empty($m['active'])||!is_int($p['trainerId']??null)||$m['trainerId']!==$p['trainerId'])
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            if($p['kind']!=='deploy'){
                $old=$state['participants'][$p['recallKey']??'']??[];
                if(empty($old['pokemonId'])||empty($old['active'])||$old['trainerId']!==$m['trainerId']||$old['team']!==$m['team'])
                    pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            }
            if($p['kind']!=='withdraw'){
                $pid=$p['deployPokemonId']??null;
                if(!is_int($pid)||$pid<1||!pokelar_battle_selected_abilities($state,$pid))
                    pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
                if(isset($ids[$pid])){
                    $candidate=$state['participants'][$ids[$pid]];
                    if(!empty($candidate['active'])||$candidate['trainerId']!==$m['trainerId']||$candidate['team']!==$m['team'])
                        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
                }else{
                    // The pending references a selected team member, not an
                    // inserted participant. A failed approval can be cancelled.
                    $q=$pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE id=? AND campaign_id=? AND trainer_id=? AND is_reserve=0');
                    $q->execute([$pid,$scope,$m['trainerId']]);
                    if(!$q->fetchColumn()||!pokelar_battle_has_ability(['abilities'=>pokelar_battle_selected_abilities($state,$pid)],'pressure','pressione'))
                        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
                }
            }elseif(!empty($p['deployPokemonId']))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            if(pokelar_battle_deploy_quote($state,$m,false,$p['lineupOperations'])!==$p['actionCharges'])
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            continue;
        }
        if(!is_string($id)||!is_array($p)||($p['id']??null)!==$id||!in_array($p['kind']??null,['move','evade','clash','specialClash'],true)||
            !is_string($p['key']??null)||!isset($state['participants'][$p['key']])||
            (int)($state['participants'][$p['key']]['trainerId']??0)!==($p['trainerId']??null)||
            !is_array($p['targets']??null)||!array_is_list($p['targets'])||
            array_diff($p['targets'],$keys)||!is_array($p['originalTargets']??null)||array_diff($p['originalTargets'],$keys))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        foreach(['chargeRelease','chargePreparation','consumeCharge','skipCharge','module','inventoryId','medicineRoll','heldBerry','captureBall','deferredSkill','freeDance','maneuver','actionCharges','closeoutEncore','closeoutEncoreOverride','sleepTalkChoice'] as $field)
            if(!empty($p[$field]))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(!empty($p['reactionTo'])&&!isset($state['pending'][$p['reactionTo']]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        if($p['kind']!=='evade'){
            $card=pokelar_battle_card($pdo,$state,$state['participants'][$p['key']]['pokemonId'],$scope);
            $found=false;
            foreach($card['moves']??[] as $known)
                if(!empty($known['isLearned'])&&($known['id']??null)===($p['move']['id']??null)&&($known['moveId']??null)===($p['move']['moveId']??null)){$found=true;break;}
            if(!$found)throw new DomainException('Mossa appresa non più disponibile.',409);
            pokelar_battle_scoped_plain_move_guard(pokelar_battle_move_rules($pdo,$p['move']),$p['move']);
        }
        foreach($p['responsesByTarget']??[] as $key=>$response)
            if(!in_array($key,$p['originalTargets'],true)||!is_array($response)||!in_array($response['kind']??null,['noDefense','evade','clash','specialClash'],true)||!is_bool($response['passed']??null))
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        foreach($p['damageByTarget']??[] as $key=>$damage)
            if(!in_array($key,$p['targets'],true)||!is_array($damage)||!is_int($damage['damage']??null))
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
}
function pokelar_cam_battle_lifecycle_guard(PDO $pdo,array $row,string $scope,array $state):void{
    if($row['campaign_id']!==$scope)throw new LogicException('Wrong battle root');
    pokelar_cam_battle_roster_guard($pdo,$scope,$state,(int)$row['id']);
    if(pokelar_cam_battle_has_pokemon($state)||($state['_camLifecycle']??null)===2){
        pokelar_cam_battle_pokemon_state_guard($pdo,$row,$scope,$state);return;
    }
    if($row['status']!=='draft'&&($state['_camLifecycle']??null)!==1)pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $keys=array_keys($state['participants']);
    foreach($state['participants'] as $m){
        if($m['kind']!=='trainer'||!empty($m['pokemonId']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(array_diff(array_keys($m),['key','team','trainerId','sourceId','kind','isPokemon','isPlayer','pokemonId','name','owner','photo','visible','publicName','initiative','active','appearance','modifiers','inArena','pendingArena','outOfRange','manualOutOfRange','initiativeBase','turnOrder','abilityInitiative']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    if(!is_int($state['round']??null)||$state['round']<1||($state['activeKey']??null)!==null&&!in_array($state['activeKey'],$keys,true))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $scalar=['round','activeKey','allowNormal','location','description','notes','outcome','registerDex','official','sceneBattleId','sceneEnded','turnSequence','_camLifecycle','locationOriginId'];
    $safeArrays=['participants','environment','moduleRules','will','locationContext'];
    pokelar_cam_battle_location_context_guard($state);
    // Hooks create empty maps; reject every other nonempty domain, including
    // pending actions, effects, held overrides and arbitrary historical JSON.
    $emptyTree=function($v)use(&$emptyTree):bool{
        if(is_array($v)){foreach($v as $x)if(!$emptyTree($x))return false;return true;}
        return $v===null;
    };
    foreach($state as $k=>$v){
        // The standard entry hooks explicitly set these two flags false
        // when no Pokemon ability can affect weather or terrain.
        if(in_array($k,['airLock','terrainSuppressed'],true)&&$v===false)continue;
        if(!in_array($k,[...$scalar,...$safeArrays],true)&&!$emptyTree($v))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    foreach($scalar as $k)if(isset($state[$k])&&!is_scalar($state[$k]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach($state['will']??[] as $key=>$v){
        if(!in_array($key,$keys,true)||!is_array($v)||array_diff(array_keys($v),['painIgnored','spentLast','roundMode','round'])||
            !is_int($v['round']??null)||!is_int($v['painIgnored']??null)||!is_bool($v['spentLast']??null)||
            !in_array($v['roundMode']??null,[null,'pain','reroll','fate'],true))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
}

// D14: a subject (or its controlling trainer) cannot occupy two open
// battle scenes. Recheck at start/resume, not only when preparing Luoghi.
function pokelar_cam_battle_assert_exclusive_scene(PDO $pdo,string $scope,int $id,array $state):void{
    if(!$pdo->inTransaction())throw new LogicException('Scoped scene requires context lock');
    $subjects=[];$owners=[];
    foreach($state['participants'] as $m){
        $subjects[$m['kind'].':'.$m['sourceId']]=true;
        if(!empty($m['trainerId']))$owners[(int)$m['trainerId']]=true;
    }
    $q=$pdo->prepare("SELECT status,state_json FROM battle_encounters WHERE campaign_id=? AND id<>? AND status IN ('active','paused','ended') ORDER BY id FOR UPDATE");
    $q->execute([$scope,$id]);
    foreach($q->fetchAll() as $row){
        $other=pokelar_json_decode_array($row['state_json']);
        if($row['status']==='ended'&&($other['sceneEnded']??true)!==false)continue;
        if(!is_array($other['participants']??null))throw new DomainException('Scena di combattimento da verificare.',409);
        foreach($other['participants'] as $m){
            if(!is_array($m)||!in_array($m['kind']??null,['trainer','pokemon'],true)||!is_int($m['sourceId']??null))
                throw new DomainException('Scena di combattimento da verificare.',409);
            if(isset($subjects[$m['kind'].':'.$m['sourceId']])||(!empty($m['trainerId'])&&isset($owners[(int)$m['trainerId']])))
                throw new DomainException('Un partecipante è già impegnato in una scena di combattimento.',409);
        }
    }
}

// D13: Luoghi-origin drafts must still have their selected participants
// physically present in the originating room when actually started.
// Tactical arena flags and coordinates are deliberately irrelevant.
function pokelar_cam_battle_assert_location_origin(PDO $pdo,string $scope,array $state):void{
    if(!array_key_exists('locationOriginId',$state))return;
    if(!$pdo->inTransaction())throw new LogicException('Scoped scene requires context lock');
    $room=$state['locationOriginId'];
    if(!is_int($room)||$room<1||!pokelar_table_exists($pdo,'location_positions'))
        throw new DomainException('Origine della scena non disponibile.',409);
    $q=$pdo->prepare('SELECT id FROM locations WHERE campaign_id=? AND id=? FOR UPDATE');
    $q->execute([$scope,$room]);
    if(!$q->fetchColumn())throw new DomainException('Origine della scena non disponibile.',409);
    $trainer=$pdo->prepare('SELECT location_id FROM location_positions WHERE campaign_id=? AND trainer_id=? FOR UPDATE');
    $pokemon=$pdo->prepare("SELECT location_id FROM location_positions WHERE campaign_id=? AND pokemon_id=? AND pokemon_mode IN ('follow','stay') FOR UPDATE");
    foreach($state['participants'] as $m){
        $q=$m['kind']==='trainer'?$trainer:$pokemon;$q->execute([$scope,$m['sourceId']]);
        if((int)$q->fetchColumn()!==$room)throw new DomainException('Un partecipante non è più presente nel luogo dello scontro.',409);
    }
}

// COM-25: immutable server-owned proposal, never projected to PG.
function pokelar_cam_battle_location_context_guard(array $state):void{
    if(!array_key_exists('locationContext',$state))return;
    $c=$state['locationContext'];
    if(!is_int($state['locationOriginId']??null)||$state['locationOriginId']<1||!is_array($c)||
        count($c)!==2||!array_key_exists('naturalEnvironments',$c)||!array_key_exists('campaignHour',$c)||
        ($c['campaignHour']!==null&&(!is_int($c['campaignHour'])||$c['campaignHour']<0))||
        ($c['naturalEnvironments']!==null&&(!is_array($c['naturalEnvironments'])||!array_is_list($c['naturalEnvironments'])||
            $c['naturalEnvironments']!==pokelar_battle_v6_natural_ids($c['naturalEnvironments']))))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
}
function pokelar_cam_battle_draft(PDO $pdo,array $row,string $scope):array{
    if($row['status']!=='draft')pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $state=pokelar_json_decode_array($row['state_json']);
    $allowed=[...array_keys(pokelar_battle_initial_state()),'environment','registerDex','official','abilitySelections','gasTeams','abilityAwaitingEntry','sceneBattleId','locationOriginId','locationContext'];
    pokelar_cam_battle_location_context_guard($state);
    if(array_diff(array_keys($state),$allowed)||!empty($state['pending'])||!empty($state['effects'])||!empty($state['moduleGrants'])||!empty($state['awards'])||
        ($state['round']??null)!==1||($state['activeKey']??null)!==null||!empty($state['outcome'])||!empty($state['allowNormal']))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    pokelar_cam_battle_roster_guard($pdo,$scope,$state,(int)$row['id']);
    return $state;
}
// No raw pending JSON is ever published. This projection covers only
// the converted lineup commands; other action domains stay unavailable.
function pokelar_cam_battle_lineup_pending_projection(array $state,bool $master,int $trainer):array{
    $out=[];
    foreach($state['pending']??[] as $id=>$p){
        if(!is_array($p)||!in_array($p['kind']??null,['deploy','withdraw','switch'],true)||
            !is_string($id)||($p['id']??null)!==$id||!is_int($p['trainerId']??null)||
            !isset($state['participants'][$p['key']??''])||
            ($state['participants'][$p['key']]['trainerId']??null)!==$p['trainerId'])continue;
        if(!$master&&($trainer<1||$p['trainerId']!==$trainer))continue;
        $out[$id]=array_intersect_key($p,array_flip(['id','key','trainerId','kind','label','targets','recallKey','deployPokemonId','lineupOperations','actionCharges','actionKey']));
    }
    return $out;
}
// Only safe, purpose-built action DTOs; incoming attacks are visible
// to their target so a player can submit a defensive response.
function pokelar_cam_battle_combat_pending_projection(array $state,bool $master,int $trainer):array{
    $out=pokelar_cam_battle_lineup_pending_projection($state,$master,$trainer);
    foreach($state['pending']??[] as $id=>$p){
        if(!in_array($p['kind']??null,['move','evade','clash','specialClash','capture','flee'],true))continue;
        $own=$trainer>0&&($p['trainerId']??null)===$trainer;
        $incoming=false;
        foreach($p['targets']??[] as $key)if($trainer>0&&($state['participants'][$key]['trainerId']??null)===$trainer)$incoming=true;
        if(!$master&&!$own&&!$incoming)continue;
        $dto=array_intersect_key($p,array_flip(['id','key','kind','label','targets','reactionTo','originalTargets']));
        if($master||$own)$dto+=array_intersect_key($p,array_flip(['trainerId','actionKey','note','captureBall','inventoryId','quantity','maneuver']));
        if(is_array($p['roll']??null))$dto['roll']=array_intersect_key($p['roll'],array_flip($master||$own?['mode','pool','difficulty','automatic','faces','successes','passed','formula']:['automatic','successes','passed']));
        if(is_array($p['move']??null))$dto['move']=array_intersect_key($p['move'],array_flip($master||$own?['id','moveId','name','type','category','accuracyFormula','damageFormula']:['name','type','category']));
        foreach($p['responsesByTarget']??[] as $key=>$r)
            if($master||$own||($state['participants'][$key]['trainerId']??null)===$trainer)
                $dto['responsesByTarget'][$key]=array_intersect_key($r,array_flip(['kind','passed']));
        if($master)foreach($p['damageByTarget']??[] as $key=>$d)$dto['damageByTarget'][$key]=['damage'=>$d['damage']];
        $out[$id]=$dto;
    }
    return $out;
}
function pokelar_cam_battle_draft_projection(PDO $pdo,array $row,string $scope,bool $master,int $trainer):array{
    if($row['status']==='draft')$state=pokelar_cam_battle_draft($pdo,$row,$scope);
    else{$state=pokelar_json_decode_array($row['state_json']);pokelar_cam_battle_lifecycle_guard($pdo,$row,$scope,$state);}
    $out=array_intersect_key($state,array_flip(['round','activeKey','allowNormal','location','description','official','registerDex','environment','moduleRules','outcome','sceneEnded','turnSequence']));
    if($master){$out['notes']=$state['notes']??'';if(isset($state['locationContext']))$out['locationContext']=$state['locationContext'];}
    $out['participants']=[];
    $fields=['key','team','active','initiative','turnOrder','publicName','visible','appearance','isPokemon','manualOutOfRange','inArena'];
    foreach($state['participants'] as $m){
        $own=$trainer>0&&($m['trainerId']??null)===$trainer;
        if(!$master&&!$own&&!$m['active'])continue;
        $visible=$master||$own?[...$fields,'trainerId','sourceId','kind','isPlayer','pokemonId','name','owner','modifiers','inArena','pendingArena']:$fields;
        $p=array_intersect_key($m,array_flip($visible));$p['photo']=null;$p['own']=$own;
        if(($master||$own)&&!empty($m['pokemonId'])){
            $card=$row['status']==='draft'
                ? pokelar_admin_fetch_single_pokemon($pdo,(int)$m['pokemonId'],[],$scope)
                : pokelar_battle_card($pdo,$state,(int)$m['pokemonId'],$scope);
            if(!$card)throw new DomainException('Scheda non disponibile.',409);
            $p['pokemon']=array_intersect_key($card,array_flip(['name','species','formName','dexNumber','types','rank','hpCurrent','hpMax','willCurrent','willMax','statusCondition','stats','skills','moves','abilities','derived','trainingPoints']));
            if($row['status']!=='draft'){
                $p['conditions']=pokelar_battle_condition_cards($state,$m['key'],$card);
                $v=pokelar_battle_vitals($pdo,$m,false,$state,$scope);
                if($v)$p['will']=pokelar_battle_will_state($state,$m['key'])+['current'=>$v['willCurrent'],'max'=>$v['willMax'],'pain'=>pokelar_battle_pain($v),'able'=>$v['hpCurrent']>0];
            }
        }
        if(($master||$own)&&$m['kind']==='trainer'){
            $v=pokelar_battle_vitals($pdo,$m,false,$state,$scope);
            if($v){$p['hp']=['current'=>$v['hpCurrent'],'max'=>$v['hpMax']];$p['will']=pokelar_battle_will_state($state,$m['key'])+['current'=>$v['willCurrent'],'max'=>$v['willMax'],'pain'=>pokelar_battle_pain($v),'able'=>$v['hpCurrent']>0];}
            $p['trainerSkills']=pokelar_battle_trainer_skills($pdo,(int)$m['trainerId'],$scope);
        }
        $out['participants'][]=$p;
    }
    $out['abilitySelectionReady']=pokelar_battle_abilities_ready($state);
    $out['abilitySelection']=pokelar_battle_ability_selection_view($pdo,$state,$master,$trainer,$row['status'],$scope);
    $out['pending']=pokelar_cam_battle_combat_pending_projection($state,$master,$trainer);$out['effects']=[];$out['moduleGrants']=[];
    if($master){
        $byKey=array_column($out['participants'],null,'key');
        foreach($out['pending'] as $pid=>&$pending)if(($pending['kind']??null)==='capture'){
            $target=$state['participants'][$pending['targets'][0]??'']??null;
            if(!$target)continue;
            $victim=pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope);
            if(!$victim)continue;
            $live=pokelar_battle_live_pokemon($pdo,$state,$target,$victim,$scope);
            $profile=null;$stale=false;
            try{
                $catalog=pokelar_cam_battle_capture_catalog($pdo,$scope,$state['pending'][$pid]['captureItemId'],$pending['captureBall']);
                $stale=isset($state['pending'][$pid]['captureProfileHash'])&&$state['pending'][$pid]['captureProfileHash']!==$catalog['hash'];
                if(!$stale)$profile=$catalog['profile'];
            }catch(DomainException|PokelarCamDenied $e){$stale=true;}
            $pending['capture']=pokelar_battle_capture_preview($victim)+['pool'=>pokelar_battle_capture_seal($pending['captureBall']),
                'itemProfile'=>$profile,'targetDex'=>$live['stats']['dex']??null,'targetWeightKg'=>$live['weightKg']??null,
                'round'=>$state['round'],'runAway'=>false,'catalogChanged'=>$stale];
        }
        unset($pending);
    }
    // Only the converted draft features are projected. Do not expose arbitrary
    // nested JSON, old journal snapshots or unconverted tactical predictions.
    $out['unavailableDomains']=['combat','battleInventory','mega','battleDex','fullJournal'];
    $q=$pdo->prepare('SELECT round_number,data_json,created_at FROM battle_events WHERE battle_id=? ORDER BY id');$q->execute([$row['id']]);$events=[];
    foreach($q->fetchAll() as $r){
        $e=pokelar_json_decode_array($r['data_json']);
        if(!in_array($e['kind']??null,['settings','add','select_ability','module_rules','participant','reorder','start','pause','resume','end','close_scene','advance_turn','next','will','module_roll','submit','roll_accuracy','roll_damage','resolve'],true))continue;
        if(!$master&&empty($e['public'])&&($e['trainerId']??null)!==$trainer)continue;
        $events[]=array_intersect_key($e,array_flip(['kind','label','public','trainerId','key']))+['round'=>(int)$r['round_number'],'time'=>$r['created_at']];
    }
    return ['id'=>(int)$row['id'],'name'=>$row['name'],'status'=>$row['status'],'revision'=>(int)$row['revision'],'state'=>$out,'events'=>$events];
}
function pokelar_cam_battle_service(PDO $pdo,array $ctx,array $actor,string $method,string $route,array $body):array{
    if(!$pdo->inTransaction())throw new LogicException('Scoped battle requires context lock');
    $scope=$ctx['campaignId'];$master=$ctx['role']==='master';$trainer=(int)$ctx['trainerId'];
    if($method==='POST'&&preg_match('~^/battle/([1-9][0-9]*)/dex$~D',$route,$m))
        return [200,pokelar_battle_dex_service($pdo,$actor,(int)$m[1],$body,$scope)];
    $target=substr($route,strlen('/battle'));$target=ltrim($target,'/');
    if($method==='GET'&&$target===''){
        $q=$pdo->prepare('SELECT id,name,status FROM battle_encounters WHERE campaign_id=? ORDER BY id DESC');$q->execute([$scope]);
        return [200,['battles'=>$q->fetchAll()]];
    }
    if($target==='capture'){
        if($method!=='POST'||!$master)pokelar_cam_deny(403,'MASTER_REQUIRED');
        $pid=pokelar_battle_int($body['pokemonId']??null,1,PHP_INT_MAX);
        $tid=pokelar_battle_int($body['trainerId']??null,1,PHP_INT_MAX);
        pokelar_battle_capture($pdo,$pid,$tid,!empty($body['reserve']),
            isset($body['happiness'])?pokelar_battle_int($body['happiness'],0,5):null,
            isset($body['loyalty'])?pokelar_battle_int($body['loyalty'],0,5):null,
            isset($body['pokeballItemId'])?pokelar_battle_int($body['pokeballItemId'],1,PHP_INT_MAX):null,$scope);
        if(pokelar_table_exists($pdo,'location_runtime')){
            $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
            if($q->fetchColumn()!==false){require_once __DIR__.'/locations/Runtime.php';(new \Pokelar\Locations\Runtime($pdo,$ctx))->captured($pid,$tid);}
        }
        pokelar_log_operation($pdo,$actor,'battle_capture','trainer_pokemon',(string)$pid,['trainerId'=>$tid],true,$scope);
        return [200,['ok'=>true]];
    }
    if($method==='GET'&&$target==='me'){
        if($master||!$trainer)pokelar_cam_deny(403,'TRAINER_REQUIRED');
        $q=$pdo->prepare("SELECT b.* FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id WHERE b.campaign_id=? AND m.trainer_id=? AND b.status IN ('draft','active','paused') ORDER BY CASE WHEN b.status='draft' THEN 1 ELSE 0 END,b.id DESC LIMIT 1 FOR UPDATE");
        $q->execute([$scope,$trainer]);$row=$q->fetch();
        if(!$row)return [200,['battle'=>null]];
        $projection=pokelar_cam_battle_draft_projection($pdo,$row,$scope,false,$trainer);
        if(($row['id'].'-'.$row['revision'])===($_GET['version']??''))return [200,['unchanged'=>true]];
        return [200,['battle'=>$projection]];
    }
    if($target===''&&$method==='POST'){
        $name=pokelar_battle_text($body['name']??'',120);if(!$name)throw new DomainException('Indica il nome del combattimento.',400);
        $pdo->prepare('INSERT INTO battle_encounters(name,state_json,campaign_id) VALUES(?,?,?)')->execute([$name,json_encode(pokelar_battle_initial_state(),JSON_THROW_ON_ERROR),$scope]);
        $id=(int)$pdo->lastInsertId();
        pokelar_log_operation($pdo,$actor,'create_battle','battle_encounters',(string)$id,[],true,$scope);
        return [201,['id'=>$id]];
    }
    $id=(int)$target;
    if(!$id)throw new DomainException('Combattimento non disponibile.',404);
    $row=pokelar_cam_battle_row($pdo,$scope,$id);
    if($method==='GET')return [200,['battle'=>pokelar_cam_battle_draft_projection($pdo,$row,$scope,true,$trainer)]];
    if($method==='DELETE'){
        if($row['status']!=='ended')throw new DomainException('Puoi eliminare solo i combattimenti conclusi.',409);
        $state=pokelar_json_decode_array($row['state_json']);
        if(($state['sceneEnded']??true)===false)throw new DomainException('Chiudi la scena prima di eliminare questo combattimento.',409);
        $q=$pdo->prepare('SELECT 1 FROM battle_memberships bm LEFT JOIN trainers t ON t.id=bm.trainer_id AND t.campaign_id=? WHERE bm.battle_id=? AND t.id IS NULL LIMIT 1');
        $q->execute([$scope,$id]);if($q->fetchColumn())throw new DomainException('Iscrizioni alla lotta da verificare.',409);
        $pdo->prepare('DELETE FROM battle_encounters WHERE id=? AND campaign_id=?')->execute([$id,$scope]);
        pokelar_log_operation($pdo,$actor,'delete_battle','battle_encounters',(string)$id,[],true,$scope);
        return [200,['ok'=>true]];
    }
    $action=$body['action']??null;
    if($row['status']==='draft')$state=pokelar_cam_battle_draft($pdo,$row,$scope);
    else{$state=pokelar_json_decode_array($row['state_json']);pokelar_cam_battle_lifecycle_guard($pdo,$row,$scope,$state);}
    if(!$master){
        $q=$pdo->prepare('SELECT 1 FROM battle_memberships WHERE battle_id=? AND trainer_id=?');$q->execute([$id,$trainer]);
        if(!$q->fetchColumn()||!in_array($action,['select_ability','spend_will','submit'],true))
            pokelar_cam_deny(403,'BATTLE_ACTION_DENIED');
    }
    $combatAction=in_array($action,['submit','roll_accuracy','roll_damage','resolve'],true);
    if($combatAction&&$action!=='submit'&&!$master)pokelar_cam_deny(403,'BATTLE_ACTION_DENIED');
    if(!in_array($action,['settings','add','select_ability','module_rules','participant','reorder','start','pause','resume','end','close_scene','advance_turn','next','spend_will','submit','roll_accuracy','roll_damage','resolve'],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $request=$body['requestId']??null;
    if(!is_string($request)||!preg_match('/^[a-zA-Z0-9_-]{12,64}$/D',$request))throw new DomainException('Richiesta senza identificativo.',400);
    $stamp=hash('sha256',json_encode($body,JSON_THROW_ON_ERROR));
    $q=$pdo->prepare('SELECT data_json FROM battle_events WHERE battle_id=? AND actor_user_id=? AND request_id=?');
    $q->execute([$id,$actor['id'],$request]);
    if(($prior=$q->fetchColumn())!==false){
        if((pokelar_json_decode_array($prior)['_camRequestHash']??null)!==$stamp)throw new DomainException('Identificativo già utilizzato.',409);
        return [200,['ok'=>true,'duplicate'=>true]];
    }
    // A receipt acknowledges an already committed action; it must work
    // after that action ends the encounter. Fresh commands remain gated.
    if(!$master&&(($action==='select_ability'&&!in_array($row['status'],['draft','active','paused'],true))||
        (in_array($action,['spend_will','submit'],true)&&$row['status']!=='active')))
        pokelar_cam_deny(403,'BATTLE_ACTION_DENIED');
    if($combatAction&&(($state['_camLifecycle']??null)!==2||!in_array($row['status'],['active','paused'],true)))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    if(isset($body['expectedRevision'])&&(!is_int($body['expectedRevision'])||$body['expectedRevision']!==(int)$row['revision']))
        throw new DomainException('Combattimento cambiato. Aggiorna la scheda.',409);
    $entry=['kind'=>$action,'label'=>'Controlli tattici aggiornati','public'=>false];$round=(int)$state['round'];$status=$row['status'];
    if($status==='ended'&&$action!=='close_scene')throw new DomainException('Combattimento concluso.',409);
    $engine=$status!=='draft'||in_array($action,['start','pause','resume','end','close_scene','advance_turn','next','spend_will'],true);
    if($action==='select_ability'&&$status!=='draft'){
        // Keep ability selection immutable for existing participants, but
        // allow a player to prepare their not-yet-entered team member.
        if($master||($state['_camLifecycle']??null)!==2||!in_array($status,['active','paused'],true)||
            array_diff(array_keys($body),['action','requestId','expectedRevision','pokemonId','abilityId']))
            throw new DomainException('Selezione non disponibile.',403);
        if(!empty($state['pending']))throw new DomainException('Risolvi prima le azioni in attesa.',409);
        $pid=$body['pokemonId']??null;
        if(!is_int($pid)||$pid<1)throw new DomainException('Pokémon non valido.',400);
        foreach($state['participants'] as $member)if(($member['pokemonId']??null)===$pid)
            throw new DomainException('Abilità già bloccata nella lotta.',409);
        $q=$pdo->prepare('SELECT 1 FROM trainer_pokemon WHERE id=? AND campaign_id=? AND trainer_id=? AND is_reserve=0 FOR UPDATE');
        $q->execute([$pid,$scope,$trainer]);if(!$q->fetchColumn())throw new DomainException('Pokémon non disponibile.',409);
        $entry=pokelar_battle_select_ability($pdo,$state,$actor,$status,$body,$scope);
        if(!pokelar_battle_has_ability(['abilities'=>pokelar_battle_selected_abilities($state,$pid)],'pressure','pressione'))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        pokelar_cam_battle_lifecycle_guard($pdo,$row,$scope,$state);
    }elseif($engine){
        // The shared lifecycle guard certifies the supported roster before
        // any entry effects; unsupported Pokemon domains still fail closed.
        if($action==='start')pokelar_cam_battle_assert_location_origin($pdo,$scope,$state);
        if(in_array($action,['start','resume'],true))pokelar_cam_battle_assert_exclusive_scene($pdo,$scope,$id,$state);
        $result=pokelar_battle_execute_command($pdo,$row,$state,$actor,$body,$scope);
        $status=$result['status'];$entry=$result['entry'];$round=$result['round'];
        $state['_camLifecycle']=pokelar_cam_battle_has_pokemon($state)||($state['_camLifecycle']??null)===2?2:1;
        $candidate=$row;$candidate['status']=$status;
        pokelar_cam_battle_lifecycle_guard($pdo,$candidate,$scope,$state);
        // Fresh canonical outcomes only. Existing lifecycle gates still
        // reject unconverted Pokemon actions before any engine mutations.
        if((!empty($entry['details']['locationExits'])||!empty($entry['details']['locationEntries']))&&pokelar_table_exists($pdo,'location_runtime')){
            $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
            if($q->fetchColumn()!==false){
                require_once __DIR__.'/locations/Runtime.php';
                $runtime=new \Pokelar\Locations\Runtime($pdo,$ctx);
                $runtime->applyResolvedBattleExits($state,$entry);
                $runtime->applyResolvedBattleEntries($state,$entry);
            }
        }
    }elseif($action==='participant'){
        if(array_diff(array_keys($body),['action','requestId','expectedRevision','key','publicName','appearance','inArena','active','visible','outOfRange','manualOutOfRange','initiative','rollInitiative','modifier','modifiers']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $key=pokelar_battle_text($body['key']??'',50);
        pokelar_battle_configure_participant($pdo,$state,'draft',$body,$key,$state['participants'][$key]??null,$entry,$master,$scope);
    }elseif($action==='reorder')pokelar_battle_configure_order($state,$body,$entry,'draft');
    elseif($action==='settings')pokelar_battle_setup_settings($row,$state,'draft',$body);
    elseif($action==='add'){
        pokelar_battle_setup_add($pdo,$state,'draft',$body,$entry,$scope);
        $q=$pdo->prepare('INSERT IGNORE INTO battle_memberships(battle_id,trainer_id) VALUES(?,?)');
        foreach($state['participants'] as $m)if($m['isPlayer'])$q->execute([$id,$m['trainerId']]);
    }elseif($action==='select_ability')$entry=pokelar_battle_select_ability($pdo,$state,$actor,'draft',$body,$scope);
    elseif($action==='module_rules'){
        $module=strtoupper(pokelar_battle_text($body['module']??'',32));$rule=$body['rule']??null;
        if(!$module||!in_array($rule,['free','action','check','approval','blocked'],true))throw new DomainException('Regola modulo non valida.',400);
        $state['moduleRules'][$module]=$rule;$entry['label']='Autorizzazione modulo aggiornata';
    }
    pokelar_cam_battle_roster_guard($pdo,$scope,$state,$id);
    // D14: freeze already pending exploration requests at actual start/resume.
    // The CAM root lock serializes this with all location actions.
    if(in_array($action,['start','resume'],true)&&pokelar_table_exists($pdo,'location_runtime')){
        $q=$pdo->prepare('SELECT revision FROM location_runtime WHERE campaign_id=? FOR UPDATE');$q->execute([$scope]);
        if($q->fetchColumn()!==false){
            $owners=[];foreach($state['participants'] as $m)if($m['isPlayer']&&!empty($m['trainerId']))$owners[(int)$m['trainerId']]=true;
            foreach(array_keys($owners) as $tid)$pdo->prepare("UPDATE location_action_requests SET status='cancelled',resolved_at=CURRENT_TIMESTAMP(6) WHERE campaign_id=? AND requester_trainer_id=? AND status='pending'")->execute([$scope,$tid]);
            $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
        }
    }
    $pdo->prepare('UPDATE battle_encounters SET name=?,status=?,state_json=?,revision=revision+1 WHERE id=? AND campaign_id=?')
        ->execute([$row['name'],$status,json_encode($state,JSON_THROW_ON_ERROR),$id,$scope]);
    $entry['_camRequestHash']=$stamp;
    $pdo->prepare('INSERT INTO battle_events(battle_id,round_number,request_id,actor_user_id,data_json) VALUES(?,?,?,?,?)')
        ->execute([$id,$round,$request,$actor['id'],json_encode($entry,JSON_THROW_ON_ERROR)]);
    pokelar_log_operation($pdo,$actor,'battle_'.$action,'battle_encounters',(string)$id,['requestId'=>$request],true,$scope);
    return [200,['ok'=>true]];
}
