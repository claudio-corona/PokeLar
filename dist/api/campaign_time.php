<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_device.php';

function pokelar_campaign_ready(PDO $pdo): bool
{
    return pokelar_col_exists($pdo,'campaign_config','campaign_hour') && pokelar_table_exists($pdo,'campaign_item_effects');
}

function pokelar_campaign_lock(PDO $pdo,?string $scope=null): ?array
{
    if (!pokelar_campaign_ready($pdo)) return null;
    $q=$pdo->prepare('SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id=? FOR UPDATE');
    $q->execute([$scope??'master']);return $q->fetch()?:null;
}

function pokelar_campaign_cancel_effects(PDO $pdo,array $body,?string $scope):array
{
    if(!$pdo->inTransaction())throw new LogicException('Effect cancellation requires a transaction');
    $ids=$body['ids']??null;
    if(!is_array($ids)||!array_is_list($ids)||!$ids||count($ids)>10000)throw new DomainException('Selezione effetti non valida.');
    foreach($ids as $id)if(!is_int($id)||$id<1)throw new DomainException('Effetto non valido.');
    $clock=pokelar_campaign_lock($pdo,$scope);
    if(!isset($clock['campaign_hour']))throw new DomainException('Imposta prima il tempo della campagna.');
    $hour=(int)$clock['campaign_hour'];
    $marks=implode(',',array_fill(0,count($ids),'?'));
    $q=$pdo->prepare("SELECT * FROM campaign_item_effects WHERE id IN ($marks) AND state='active'
        AND (expire_hour IS NULL OR expire_hour>?) AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))<>'restHealing'".
        ($scope!==null?' AND campaign_id=?':'').' ORDER BY id FOR UPDATE');
    $q->execute([...$ids,$hour,...($scope!==null?[$scope]:[])]);
    $rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if(count($rows)!==count($ids))throw new DomainException('La selezione è cambiata. Aggiorna gli effetti e riprova.');
    foreach($rows as $record)pokelar_vitamin_expire($pdo,$record,$hour,$scope,true);
    $pdo->prepare('UPDATE campaign_config SET campaign_time_revision=campaign_time_revision+1 WHERE id=?')->execute([$scope??'master']);
    return ['ids'=>$ids,'hour'=>$hour];
}

// A record's persisted campaign is authoritative, never a body field. A
// missing target is handled by the existing skipped/expired history rules.
function pokelar_campaign_target(PDO $pdo,array $record,?string $scope=null):?array
{
    $pokemon=$record['pokemon_id']!==null;$table=$pokemon?'trainer_pokemon':'trainers';
    if($scope!==null){
        if(($record['campaign_id']??null)!==$scope)throw new LogicException('Effect outside locked campaign');
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');
        $q->execute([$record['trainer_id'],$scope]);if(!$q->fetchColumn())return null;
    }
    $q=$pdo->prepare("SELECT * FROM $table WHERE id=?".($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $q->execute([$record['pokemon_id']??$record['trainer_id'],...($scope!==null?[$scope]:[])]);
    $row=$q->fetch()?:null;
    if($scope!==null&&$row&&$pokemon&&$row['trainer_id']!==null){
        $q=$pdo->prepare('SELECT id FROM trainers WHERE id=? AND campaign_id=? FOR UPDATE');
        $q->execute([$row['trainer_id'],$scope]);if(!$q->fetchColumn())return null;
    }
    return $row;
}

function pokelar_campaign_effects(PDO $pdo,int $trainer,?int $pokemon,?string $scope=null): array
{
    if (!pokelar_campaign_ready($pdo)) return [];
    $query=$pdo->prepare("SELECT * FROM campaign_item_effects WHERE state='active' AND ".
        ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL').
        ($scope!==null?' AND campaign_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=campaign_item_effects.trainer_id AND t.campaign_id=campaign_item_effects.campaign_id)':'')." ORDER BY id");
    $query->execute([$pokemon ?? $trainer,...($scope!==null?[$scope]:[])]);
    return array_map(static function(array $row): array {
        return ['id'=>(int)$row['id'],'item'=>$row['item_name'],'effect'=>json_decode($row['effect_json'],true,512,JSON_THROW_ON_ERROR),
            'expires'=>$row['expire_hour']===null ? null : (int)$row['expire_hour']];
    },$query->fetchAll());
}

// Read projection only. Callers saving progression continue to use the database base values.
function pokelar_campaign_project(PDO $pdo,array $row,bool $pokemon): array
{
    $effects=pokelar_campaign_effects($pdo,(int)($pokemon ? $row['trainer_id'] : $row['id']),$pokemon ? (int)$row['id'] : null,$row['campaign_id']??null);
    $row['_campaignEffects']=$effects;
    $row['_baseStats']=$pokemon ? pokelar_json_decode_array($row['stats_json']) : array_map('intval',array_intersect_key($row,array_flip([...array_values(POKELAR_ATTRIBUTES),'accuracy'])));
    $row['_baseSocial']=$pokemon ? pokelar_json_decode_array($row['social_stats_json']) : array_map('intval',array_intersect_key($row,array_flip(POKELAR_SOCIAL)));
    $row['_campaignDerived']=[];
    $restricted=[];
    $deltas=[];
    foreach ($effects as $record) {
        $effect=$record['effect'];
        if (!in_array($effect['type'],['campaignTrait','rareCandy'],true)) continue;
        if ($pokemon && in_array($effect['stat'],POKELAR_VITAMIN_TRAITS,true)) continue;
        if ($pokemon && !empty($effect['respectAttributeLimit'])) $restricted[$effect['stat']]=($restricted[$effect['stat']] ?? 0)+$effect['amount'];
        else $deltas[$effect['stat']]=($deltas[$effect['stat']] ?? 0)+$effect['amount'];
    }
    foreach ($restricted as $stat=>$amount) $deltas[$stat]=$deltas[$stat] ?? 0;
    foreach ($deltas as $stat=>$amount) {
        if ($pokemon) {
            $field=in_array($stat,POKELAR_SOCIAL,true) ? 'social_stats_json' : 'stats_json';
            $stats=pokelar_json_decode_array($row[$field]);
            $value=$stats[$stat] ?? null;
            if ($value===null && $field==='social_stats_json') {
                $short=['tough'=>'tou','cool'=>'coo','beauty'=>'bea','cute'=>'cut','clever'=>'cle'][$stat];
                $value=pokelar_json_decode_array($row['stats_json'])[$short] ?? null;
            }
            if ($value===null && !empty($row['species_id'])) {
                $species=pokelar_progression_species($pdo,(int)$row['species_id']);
                $value=pokelar_pokemon_traits($row,$species)[in_array($stat,POKELAR_SOCIAL,true) ? 'social' : 'attributes'][$stat] ?? null;
            }
            if (!is_numeric($value)) continue;
            $limited=$restricted[$stat] ?? 0;
            if ($limited && empty($row['_battleMega'])) {
                $limit=pokelar_vitamin_limit($pdo,$row,$stat);
                $limited=$limit===null ? 0 : min($limited,max(0,$limit-(int)$value));
            }
            $stats[$stat]=max(1,(int)$value+$limited+$amount);
            $row[$field]=json_encode($stats,JSON_THROW_ON_ERROR);
        } else {
            $field=POKELAR_ATTRIBUTES[$stat] ?? $stat;
            if (!isset($row[$field])) continue;
            $row[$field]=max(1,(int)$row[$field]+$amount);
        }
    }
    return $pokemon ? pokelar_vitamin_project($pdo,$row,$effects) : $row;
}

function pokelar_campaign_activate(PDO $pdo,array $record,int $hour,bool $strict=false,?string $scope=null): void
{
    $effect=json_decode($record['effect_json'],true,512,JSON_THROW_ON_ERROR);
    $pokemon=$record['pokemon_id'] !== null;
    $row=pokelar_campaign_target($pdo,$record,$scope);
    $where=$scope!==null?' AND campaign_id=?':'';
    $args=$scope!==null?[$scope]:[];
    $state='resolved';
    try {
        if (!$row) throw new DomainException('Destinatario non più disponibile.');
        if (in_array($effect['type'],['campaignTrait','rareCandy','satiety','campaignFlag','restHealing'],true)) {
            if (in_array($effect['type'],['campaignTrait','rareCandy'],true)) {
                $stat=$effect['stat'];
                $traits=$pokemon ? pokelar_pokemon_traits($row,pokelar_progression_species($pdo,(int)$row['species_id'])) : pokelar_trainer_traits($row,[]);
                if ($pokemon && (in_array($stat,POKELAR_VITAMIN_TRAITS,true) || !empty($effect['respectAttributeLimit']))) {
                    pokelar_vitamin_validate($pdo,$row,$effect);
                } elseif (!isset(($traits['attributes']+$traits['social'])[$stat])) throw new DomainException('Parametro non supportato dal destinatario.');
            } elseif ($effect['type']==='satiety') {
                $same=$pdo->prepare("SELECT id,expire_hour FROM campaign_item_effects WHERE state='active' AND id<>? AND ".
                    ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL')." AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='satiety'".$where." ORDER BY expire_hour DESC LIMIT 1 FOR UPDATE");
                $same->execute([$record['id'],$pokemon ? $record['pokemon_id'] : $record['trainer_id'],...$args]);
                if ($active=$same->fetch()) {
                    $pdo->prepare('UPDATE campaign_item_effects SET expire_hour=GREATEST(expire_hour,?) WHERE id=?'.$where)->execute([$record['expire_hour'],$active['id'],...$args]);
                    $pdo->prepare("UPDATE campaign_item_effects SET state='resolved',processed_hour=?,result_json=? WHERE id=?".$where)
                        ->execute([$hour,json_encode(['Sazietà prolungata']),$record['id'],...$args]);
                    return;
                }
            }
            if ($effect['type']==='rareCandy') {
                $pdo->prepare("UPDATE campaign_item_effects SET state='cancelled',ended_hour=? WHERE pokemon_id=? AND id<>? AND state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='rareCandy'".$where)
                    ->execute([$hour,$record['pokemon_id'],$record['id'],...$args]);
            }
            $state='active';
            $result=['Effetto attivo'];
        } else {
            $result=pokelar_apply_item_effects($pdo,['effects'=>[$effect]],$row,$pokemon);
        }
    } catch (DomainException $e) {
        if ($strict) throw $e;
        $state='skipped';
        $result=[$e->getMessage()];
    }
    $pdo->prepare('UPDATE campaign_item_effects SET state=?,processed_hour=?,result_json=? WHERE id=?'.$where)
        ->execute([$state,$hour,json_encode($result,JSON_THROW_ON_ERROR),$record['id'],...$args]);
}

function pokelar_campaign_schedule(PDO $pdo,int $trainer,?int $pokemon,array $item,array $effect,string $request,int $index,int $hour,?string $scope=null): void
{
    pokelar_mc08_assert_profile(['effects'=>[$effect]]);
    $args=$scope!==null?[$scope]:[];
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped schedule requires transaction');
        $target=pokelar_campaign_target($pdo,['trainer_id'=>$trainer,'pokemon_id'=>$pokemon,'campaign_id'=>$scope],$scope);
        if(!$target||($pokemon!==null&&(int)$target['trainer_id']!==$trainer))throw new DomainException('Destinatario non disponibile.');
        if(isset($item['item_id'])&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$item['item_id']))throw new DomainException('Strumento non disponibile.');
    }
    $activate=$hour+($effect['delayHours'] ?? 0);
    $expire=isset($effect['durationHours']) ? $activate+$effect['durationHours'] : null;
    if ($effect['type']==='campaignTrait') {
        $query=$pdo->prepare("SELECT effect_json FROM campaign_item_effects WHERE state IN ('pending','active') AND (item_id=? OR item_name=?) AND ".
            ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL')." AND activate_hour<? AND expire_hour>?".($scope!==null?' AND campaign_id=?':''));
        $query->execute([$item['item_id'] ?? null,$item['item_name'],$pokemon ?? $trainer,$expire,$activate,...$args]);
        foreach ($query as $row) {
            $old=json_decode($row['effect_json'],true,512,JSON_THROW_ON_ERROR);
            if (($old['stat'] ?? null)===$effect['stat']) throw new DomainException('Bonus della stessa fonte e parametro già presente. Serve la decisione del Master prima di consumarne un altro.');
        }
    }
    $pdo->prepare('INSERT INTO campaign_item_effects(trainer_id,request_id,effect_index,pokemon_id,item_id,item_name,effect_json,used_hour,activate_hour,expire_hour'.($scope!==null?',campaign_id':'').') VALUES(?,?,?,?,?,?,?,?,?,?'.($scope!==null?',?':'').')')
        ->execute([$trainer,$request,$index,$pokemon,$item['item_id'] ?? null,$item['item_name'],json_encode($effect,JSON_THROW_ON_ERROR),$hour,$activate,$expire,...$args]);
    if ($activate===$hour) {
        $q=$pdo->prepare('SELECT * FROM campaign_item_effects WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
        $q->execute([$pdo->lastInsertId(),...$args]);
        pokelar_campaign_activate($pdo,$q->fetch(),$hour,true,$scope);
    }
}

function pokelar_campaign_hunger(PDO $pdo,int $boundary,?string $scope=null): void
{
    foreach (['trainers','trainer_pokemon'] as $table) {
        $target=$table==='trainers' ? 'e.trainer_id=t.id AND e.pokemon_id IS NULL' : 'e.pokemon_id=t.id';
        $local=$scope!==null;
        $outer=$local?' AND t.campaign_id=?':'';
        if($local&&$table==='trainer_pokemon')$outer.=' AND (t.trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers o WHERE o.id=t.trainer_id AND o.campaign_id=t.campaign_id))';
        $inner=$local?' AND e.campaign_id=t.campaign_id AND EXISTS(SELECT 1 FROM trainers owner WHERE owner.id=e.trainer_id AND owner.campaign_id=e.campaign_id)':'';
        // Avoid selecting from the table being updated in the trainer branch.
        if($table==='trainers'&&$local)$inner=' AND e.campaign_id=t.campaign_id';
        $pdo->prepare("UPDATE $table t SET hunger_percent=GREATEST(0,LEAST(100,CAST(hunger_percent AS SIGNED))-33)
            WHERE hunger_percent IS NOT NULL".$outer." AND NOT EXISTS(SELECT 1 FROM campaign_item_effects e
                WHERE $target".$inner." AND e.state='active' AND e.activate_hour<? AND e.expire_hour>=?
                AND JSON_UNQUOTE(JSON_EXTRACT(e.effect_json,'$.type'))='satiety')")
            ->execute([...($local?[$scope]:[]),$boundary,$boundary]);
    }
}

function pokelar_campaign_pokemon_center(PDO $pdo,?string $scope): int
{
    if(!$pdo->inTransaction())throw new LogicException('Pokémon Center requires a locked campaign');
    $where=$scope===null?'':' AND campaign_id=?';
    $args=$scope===null?[]:[$scope];
    $q=$pdo->prepare("SELECT 1 FROM battle_encounters WHERE status IN ('active','paused')".$where.' LIMIT 1');
    $q->execute($args);
    if($q->fetchColumn())throw new DomainException('Concludi le lotte attive o sospese prima di usare il Centro Pokémon.');

    $q=$pdo->prepare("SELECT p.* FROM trainers t JOIN trainer_pokemon p ON p.trainer_id=t.id
        WHERE t.trainer_type='PG' AND t.is_archived=0".
        ($scope===null?'':' AND t.campaign_id=? AND p.campaign_id=t.campaign_id').' ORDER BY p.id FOR UPDATE');
    $q->execute($args);
    $team=$q->fetchAll(PDO::FETCH_ASSOC);
    $mode=pokelar_defense_mode($pdo,$scope);
    $save=$pdo->prepare("UPDATE trainer_pokemon SET hp_current=?,will_current=?,status_condition='Sano',
        battle_conditions_json=NULL WHERE id=?".$where);
    $species=[];
    foreach($team as $row){
        $id=(int)$row['id'];
        $sid=(int)($row['species_id']??0);
        $species[$sid]??=pokelar_progression_species($pdo,$sid);
        $stats=pokelar_pokemon_derived(pokelar_campaign_project($pdo,$row,true),$species[$sid],$mode);
        if(isset(pokelar_json_decode_array($row['battle_profile_json']??null)['potionStabilization'])){
            pokelar_clear_potion_stabilization($pdo,$id,$scope);
        }
        $save->execute([$stats['maxHp']??$row['hp_max'],$stats['maxWill']??$row['will_max'],$id,...$args]);
    }
    return count($team);
}

function pokelar_campaign_change(PDO $pdo,array $body,bool $feed=false,?string $scope=null,bool $center=false): array
{
    $own=$scope===null;
    if($own)$pdo->beginTransaction();elseif(!$pdo->inTransaction())throw new LogicException('Scoped clock requires locked context');
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    try {
        if (!pokelar_campaign_ready($pdo)) throw new DomainException('Applicare prima lo schema del tempo campagna.');
        if($own)$pdo->exec("INSERT IGNORE INTO campaign_config(id) VALUES('master')");
        $clock=pokelar_campaign_lock($pdo,$scope);
        if(!$clock)throw new DomainException('Campagna non disponibile.');
        if (!is_int($body['expectedRevision'] ?? null) || (int)$clock['campaign_time_revision']!==$body['expectedRevision']) throw new DomainException('Tempo aggiornato da un altro operatore. Ricarica.');
        $old=$clock['campaign_hour']===null ? null : (int)$clock['campaign_hour'];
        if ($center) {
            $count=pokelar_campaign_pokemon_center($pdo,$scope);
            $pdo->prepare('UPDATE campaign_config SET campaign_time_revision=campaign_time_revision+1 WHERE id=?')->execute([$scope??'master']);
            if($own)$pdo->commit();
            return ['hour'=>$old,'pokemonCount'=>$count];
        }
        if ($feed) {
            if ($old===null) throw new DomainException('Imposta prima il tempo della campagna.');
            $q=$pdo->prepare("SELECT id FROM trainers WHERE trainer_type='PG' AND is_archived=0".$where.' ORDER BY id');
            $q->execute($args);$trainers=$q->fetchAll(PDO::FETCH_COLUMN);
            foreach ($trainers as $trainer) {
                pokelar_lock_trainer_inventory($pdo,(int)$trainer);
                $pdo->prepare('UPDATE trainers SET hunger_percent=100 WHERE id=?'.$where)->execute([$trainer,...$args]);
                $pdo->prepare('UPDATE trainer_pokemon SET hunger_percent=100 WHERE trainer_id=?'.$where)->execute([$trainer,...$args]);
                $q=$pdo->prepare('SELECT id FROM trainer_pokemon WHERE trainer_id=?'.$where.' ORDER BY id');
                $q->execute([$trainer,...$args]);
                $targets=[null,...array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN))];
                foreach ($targets as $pokemon) {
                    $uuid=bin2hex(random_bytes(16));
                    $request=substr($uuid,0,8).'-'.substr($uuid,8,4).'-'.substr($uuid,12,4).'-'.substr($uuid,16,4).'-'.substr($uuid,20);
                    pokelar_campaign_schedule($pdo,(int)$trainer,$pokemon,['item_name'=>'Pasto collettivo del Master'],
                        ['type'=>'satiety','durationHours'=>8,'delayHours'=>0],$request,0,$old,$scope);
                }
            }
            $new=$old;
        } else {
            if (!is_int($body['day'] ?? null) || $body['day']<0 || $body['day']>intdiv(PHP_INT_MAX,24) ||
                !is_int($body['phase'] ?? null) || !in_array($body['phase'],[0,1,2],true)) throw new DomainException('Giorno o fase non validi.');
            $new=$body['day']*24+$body['phase']*8;
            if ($old!==null && $new<$old) throw new DomainException('Il tempo non può arretrare.');
            $q=$pdo->prepare("SELECT 1 FROM battle_encounters WHERE status IN ('active','paused')".$where.' LIMIT 1');
            $q->execute($args);
            if($q->fetchColumn())throw new DomainException('Concludi le lotte attive o sospese prima di cambiare il tempo.');
            if ($old!==null && $new>$old) {
                $boundary=(intdiv($old,8)+1)*8;
                while (true) {
                    // Query the next event again because Sazietà can extend an existing expiry.
                    $q=$pdo->prepare("SELECT *,CASE WHEN state='pending' THEN activate_hour ELSE expire_hour END AS event_hour
                        FROM campaign_item_effects
                        WHERE ((state='pending' AND activate_hour<=?) OR (state='active' AND expire_hour<=?))".$where."
                        ORDER BY event_hour,CASE WHEN state='active' THEN 0 ELSE 1 END,id LIMIT 1 FOR UPDATE");
                    $q->execute([$new,$new,...$args]);
                    $event=$q->fetch();
                    if ($boundary<=$new && (!$event || $boundary<=(int)$event['event_hour'])) {
                        pokelar_campaign_hunger($pdo,$boundary,$scope);
                        $boundary+=8;
                        continue;
                    }
                    if (!$event) break;
                    $hour=(int)$event['event_hour'];
                    if ($event['state']==='active') {
                        pokelar_vitamin_expire($pdo,$event,$hour,$scope);
                    } else pokelar_campaign_activate($pdo,$event,$hour,false,$scope);
                }
            }
        }
        if(!$feed&&$scope!==null&&$old!==null&&$new>$old)pokelar_device_advance($pdo,$scope,$old,$new);
        if ($feed || $old!==$new) $pdo->prepare('UPDATE campaign_config SET campaign_hour=?,campaign_time_revision=campaign_time_revision+1 WHERE id=?')->execute([$new,$scope??'master']);
        // Invalidate authorization on leaving a narrative day, even if the
        // Master later returns to that day. No budget or flag reset.
        if($old!==null&&$new!==null&&intdiv($old,24)!==intdiv($new,24)&&pokelar_table_exists($pdo,'as_windows')){
            $pdo->prepare('UPDATE as_windows SET revision=revision+1 WHERE campaign_id=? AND canonical_day=?')->execute([$scope??'master',intdiv($old,24)]);
        }
        if($own)$pdo->commit();
        return ['hour'=>$new];
    } catch (Throwable $e) {
        if ($own&&$pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}


function pokelar_campaign_permanent(PDO $pdo,array &$row,bool $pokemon,array $effect): void
{
    $scope=$row['campaign_id']??null;$where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    $owner=$pokemon ? (int)$row['trainer_id'] : (int)$row['id'];
    $trainer=$row;
    if ($pokemon) {
        $q=$pdo->prepare('SELECT * FROM trainers WHERE id=?'.$where.' FOR UPDATE');
        $q->execute([$owner,...$args]);
        $trainer=$q->fetch();
        if(!$trainer)throw new DomainException('Allenatore non disponibile.');
    }
    $species=$pokemon ? pokelar_progression_species($pdo,(int)$row['species_id']) : [];
    $payload=pokelar_progression_payload($pdo,$trainer,$pokemon ? $row : null,$species,false,$scope);
    $rank=pokelar_rank_index($row['rank_label']);
    if ($rank===null) throw new DomainException('Imposta prima il rango per applicare un incremento permanente.');
    $state=pokelar_progression_state($row);
    $bucket=in_array($effect['stat'],POKELAR_SOCIAL,true) ? 'social' : 'attributes';
    $traits=pokelar_apply_distribution($state,$payload['values'],$payload['limits'],$rank,
        [$bucket=>[$effect['stat']=>$effect['amount']]],false,$pokemon);
    pokelar_write_traits($pdo,$owner,$pokemon ? $row : null,$traits,$scope);
    $table=$pokemon ? 'trainer_pokemon' : 'trainers';
    $pdo->prepare("UPDATE $table SET progression_json=? WHERE id=?".$where)->execute([json_encode($state,JSON_THROW_ON_ERROR),$row['id'],...$args]);
    // Subsequent effects must see the newly saved base.
    $q=$pdo->prepare("SELECT * FROM $table WHERE id=?".$where);
    $q->execute([$row['id'],...$args]);
    $row=$q->fetch();
}

function pokelar_campaign_heal_block(PDO $pdo,int $pokemon,?string $scope=null): ?int
{
    if ($pokemon <= 0 || !pokelar_campaign_ready($pdo)) return null;
    $query = $pdo->prepare("SELECT MAX(e.expire_hour) FROM campaign_item_effects e
        JOIN campaign_config c ON c.id=?
        WHERE e.pokemon_id=? AND e.state='active' AND (c.campaign_hour IS NULL OR e.expire_hour>c.campaign_hour)
            AND JSON_UNQUOTE(JSON_EXTRACT(e.effect_json,'$.type'))='healingBlock'".
        ($scope!==null?' AND e.campaign_id=c.id AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=e.trainer_id AND t.campaign_id=c.id)':''));
    $query->execute([$scope??'master',$pokemon]);
    $hour = $query->fetchColumn();
    return $hour === null || $hour === false ? null : (int)$hour;
}

function pokelar_campaign_heal_block_message(int $expiry): string
{
    return 'Cure bloccate fino al giorno '.intdiv($expiry,24).'.';
}

function pokelar_campaign_require_healing_day(?array $clock): int
{
    if (!isset($clock['campaign_hour'])) {
        throw new DomainException('Imposta il tempo di campagna prima di consumare questo strumento.');
    }
    return (int)$clock['campaign_hour'];
}

function pokelar_campaign_record_heal_block(PDO $pdo,int $trainer,int $pokemon,array $item,string $request,int $hour,?string $scope=null): int
{
    if($scope!==null){
        $r=pokelar_campaign_target($pdo,['trainer_id'=>$trainer,'pokemon_id'=>$pokemon,'campaign_id'=>$scope],$scope);
        if(!$r||(int)$r['trainer_id']!==$trainer)throw new DomainException('Bersaglio non disponibile.');
    }
    $existing = pokelar_campaign_heal_block($pdo,$pokemon,$scope);
    if ($existing !== null) return $existing;
    $expiry = (intdiv($hour,24)+1)*24;
    $pdo->prepare("INSERT INTO campaign_item_effects
        (trainer_id,request_id,effect_index,pokemon_id,item_id,item_name,effect_json,used_hour,activate_hour,expire_hour,state,processed_hour".($scope!==null?',campaign_id':'').")
        VALUES (?,?,0,?,?,?,?,?,?,?,'active',?".($scope!==null?',?':'').")")
        ->execute([$trainer,$request,$pokemon,$item['item_id'],$item['item_name'],
            json_encode(['type'=>'healingBlock'],JSON_THROW_ON_ERROR),$hour,$hour,$expiry,$hour,...($scope!==null?[$scope]:[])]);
    return $expiry;
}
