<?php
declare(strict_types=1);

function pokelar_campaign_ready(PDO $pdo): bool
{
    return pokelar_col_exists($pdo,'campaign_config','campaign_hour') && pokelar_table_exists($pdo,'campaign_item_effects');
}

function pokelar_campaign_lock(PDO $pdo): ?array
{
    if (!pokelar_campaign_ready($pdo)) return null;
    return $pdo->query("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master' FOR UPDATE")->fetch() ?: null;
}

function pokelar_campaign_effects(PDO $pdo,int $trainer,?int $pokemon): array
{
    if (!pokelar_campaign_ready($pdo)) return [];
    $query=$pdo->prepare("SELECT * FROM campaign_item_effects WHERE state='active' AND ".
        ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL')." ORDER BY id");
    $query->execute([$pokemon ?? $trainer]);
    return array_map(static function(array $row): array {
        return ['id'=>(int)$row['id'],'item'=>$row['item_name'],'effect'=>json_decode($row['effect_json'],true,512,JSON_THROW_ON_ERROR),
            'expires'=>$row['expire_hour']===null ? null : (int)$row['expire_hour']];
    },$query->fetchAll());
}

// Read projection only. Callers saving progression continue to use the database base values.
function pokelar_campaign_project(PDO $pdo,array $row,bool $pokemon): array
{
    $effects=pokelar_campaign_effects($pdo,(int)($pokemon ? $row['trainer_id'] : $row['id']),$pokemon ? (int)$row['id'] : null);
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

function pokelar_campaign_activate(PDO $pdo,array $record,int $hour,bool $strict=false): void
{
    $effect=json_decode($record['effect_json'],true,512,JSON_THROW_ON_ERROR);
    $pokemon=$record['pokemon_id'] !== null;
    $table=$pokemon ? 'trainer_pokemon' : 'trainers';
    $query=$pdo->prepare("SELECT * FROM $table WHERE id=? FOR UPDATE");
    $query->execute([$pokemon ? $record['pokemon_id'] : $record['trainer_id']]);
    $row=$query->fetch();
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
                    ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL')." AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='satiety' ORDER BY expire_hour DESC LIMIT 1 FOR UPDATE");
                $same->execute([$record['id'],$pokemon ? $record['pokemon_id'] : $record['trainer_id']]);
                if ($active=$same->fetch()) {
                    $pdo->prepare('UPDATE campaign_item_effects SET expire_hour=GREATEST(expire_hour,?) WHERE id=?')->execute([$record['expire_hour'],$active['id']]);
                    $pdo->prepare("UPDATE campaign_item_effects SET state='resolved',processed_hour=?,result_json=? WHERE id=?")
                        ->execute([$hour,json_encode(['Sazietà prolungata']),$record['id']]);
                    return;
                }
            }
            if ($effect['type']==='rareCandy') {
                $pdo->prepare("UPDATE campaign_item_effects SET state='cancelled',ended_hour=? WHERE pokemon_id=? AND id<>? AND state='active' AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='rareCandy'")
                    ->execute([$hour,$record['pokemon_id'],$record['id']]);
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
    $pdo->prepare('UPDATE campaign_item_effects SET state=?,processed_hour=?,result_json=? WHERE id=?')
        ->execute([$state,$hour,json_encode($result,JSON_THROW_ON_ERROR),$record['id']]);
}

function pokelar_campaign_schedule(PDO $pdo,int $trainer,?int $pokemon,array $item,array $effect,string $request,int $index,int $hour): void
{
    $activate=$hour+($effect['delayHours'] ?? 0);
    $expire=isset($effect['durationHours']) ? $activate+$effect['durationHours'] : null;
    if ($effect['type']==='campaignTrait') {
        $query=$pdo->prepare("SELECT effect_json FROM campaign_item_effects WHERE state IN ('pending','active') AND (item_id=? OR item_name=?) AND ".
            ($pokemon ? 'pokemon_id=?' : 'trainer_id=? AND pokemon_id IS NULL')." AND activate_hour<? AND expire_hour>?");
        $query->execute([$item['item_id'] ?? null,$item['item_name'],$pokemon ?? $trainer,$expire,$activate]);
        foreach ($query as $row) {
            $old=json_decode($row['effect_json'],true,512,JSON_THROW_ON_ERROR);
            if (($old['stat'] ?? null)===$effect['stat']) throw new DomainException('Bonus della stessa fonte e parametro già presente. Serve la decisione del Master prima di consumarne un altro.');
        }
    }
    $pdo->prepare('INSERT INTO campaign_item_effects(trainer_id,request_id,effect_index,pokemon_id,item_id,item_name,effect_json,used_hour,activate_hour,expire_hour) VALUES(?,?,?,?,?,?,?,?,?,?)')
        ->execute([$trainer,$request,$index,$pokemon,$item['item_id'] ?? null,$item['item_name'],json_encode($effect,JSON_THROW_ON_ERROR),$hour,$activate,$expire]);
    if ($activate===$hour) {
        $q=$pdo->prepare('SELECT * FROM campaign_item_effects WHERE id=?');
        $q->execute([$pdo->lastInsertId()]);
        pokelar_campaign_activate($pdo,$q->fetch(),$hour,true);
    }
}

function pokelar_campaign_hunger(PDO $pdo,int $boundary): void
{
    foreach (['trainers','trainer_pokemon'] as $table) {
        $target=$table==='trainers' ? 'e.trainer_id=t.id AND e.pokemon_id IS NULL' : 'e.pokemon_id=t.id';
        $pdo->prepare("UPDATE $table t SET hunger_percent=GREATEST(0,LEAST(100,CAST(hunger_percent AS SIGNED))-33)
            WHERE hunger_percent IS NOT NULL AND NOT EXISTS(SELECT 1 FROM campaign_item_effects e
                WHERE $target AND e.state='active' AND e.activate_hour<? AND e.expire_hour>=?
                AND JSON_UNQUOTE(JSON_EXTRACT(e.effect_json,'$.type'))='satiety')")
            ->execute([$boundary,$boundary]);
    }
}

function pokelar_campaign_change(PDO $pdo,array $body,bool $feed=false): array
{
    $pdo->beginTransaction();
    try {
        if (!pokelar_campaign_ready($pdo)) throw new DomainException('Applicare prima lo schema del tempo campagna.');
        $pdo->exec("INSERT IGNORE INTO campaign_config(id) VALUES('master')");
        $clock=pokelar_campaign_lock($pdo);
        if (!is_int($body['expectedRevision'] ?? null) || (int)$clock['campaign_time_revision']!==$body['expectedRevision']) throw new DomainException('Tempo aggiornato da un altro operatore. Ricarica.');
        $old=$clock['campaign_hour']===null ? null : (int)$clock['campaign_hour'];
        if ($feed) {
            if ($old===null) throw new DomainException('Imposta prima il tempo della campagna.');
            $trainers=$pdo->query("SELECT id FROM trainers WHERE trainer_type='PG' AND is_archived=0 ORDER BY id")->fetchAll(PDO::FETCH_COLUMN);
            foreach ($trainers as $trainer) {
                pokelar_lock_trainer_inventory($pdo,(int)$trainer);
                $pdo->prepare('UPDATE trainers SET hunger_percent=100 WHERE id=?')->execute([$trainer]);
                $pdo->prepare('UPDATE trainer_pokemon SET hunger_percent=100 WHERE trainer_id=?')->execute([$trainer]);
                $q=$pdo->prepare('SELECT id FROM trainer_pokemon WHERE trainer_id=? ORDER BY id');
                $q->execute([$trainer]);
                $targets=[null,...array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN))];
                foreach ($targets as $pokemon) {
                    $uuid=bin2hex(random_bytes(16));
                    $request=substr($uuid,0,8).'-'.substr($uuid,8,4).'-'.substr($uuid,12,4).'-'.substr($uuid,16,4).'-'.substr($uuid,20);
                    pokelar_campaign_schedule($pdo,(int)$trainer,$pokemon,['item_name'=>'Pasto collettivo del Master'],
                        ['type'=>'satiety','durationHours'=>8,'delayHours'=>0],$request,0,$old);
                }
            }
            $new=$old;
        } else {
            if (!is_int($body['day'] ?? null) || $body['day']<0 || $body['day']>intdiv(PHP_INT_MAX,24) ||
                !is_int($body['phase'] ?? null) || !in_array($body['phase'],[0,1,2],true)) throw new DomainException('Giorno o fase non validi.');
            $new=$body['day']*24+$body['phase']*8;
            if ($old!==null && $new<$old) throw new DomainException('Il tempo non può arretrare.');
            if ($pdo->query("SELECT 1 FROM battle_encounters WHERE status IN ('active','paused') LIMIT 1")->fetchColumn()) throw new DomainException('Concludi le lotte attive o sospese prima di cambiare il tempo.');
            if ($old!==null && $new>$old) {
                $boundary=(intdiv($old,8)+1)*8;
                while (true) {
                    // Query the next event again because Sazietà can extend an existing expiry.
                    $q=$pdo->prepare("SELECT *,CASE WHEN state='pending' THEN activate_hour ELSE expire_hour END AS event_hour
                        FROM campaign_item_effects
                        WHERE (state='pending' AND activate_hour<=?) OR (state='active' AND expire_hour<=?)
                        ORDER BY event_hour,CASE WHEN state='active' THEN 0 ELSE 1 END,id LIMIT 1 FOR UPDATE");
                    $q->execute([$new,$new]);
                    $event=$q->fetch();
                    if ($boundary<=$new && (!$event || $boundary<=(int)$event['event_hour'])) {
                        pokelar_campaign_hunger($pdo,$boundary);
                        $boundary+=8;
                        continue;
                    }
                    if (!$event) break;
                    $hour=(int)$event['event_hour'];
                    if ($event['state']==='active') {
                        pokelar_vitamin_expire($pdo,$event,$hour);
                    } else pokelar_campaign_activate($pdo,$event,$hour);
                }
            }
        }
        if ($feed || $old!==$new) $pdo->prepare("UPDATE campaign_config SET campaign_hour=?,campaign_time_revision=campaign_time_revision+1 WHERE id='master'")->execute([$new]);
        $pdo->commit();
        return ['hour'=>$new];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}


function pokelar_campaign_permanent(PDO $pdo,array &$row,bool $pokemon,array $effect): void
{
    $owner=$pokemon ? (int)$row['trainer_id'] : (int)$row['id'];
    $trainer=$row;
    if ($pokemon) {
        $q=$pdo->prepare('SELECT * FROM trainers WHERE id=? FOR UPDATE');
        $q->execute([$owner]);
        $trainer=$q->fetch();
    }
    $species=$pokemon ? pokelar_progression_species($pdo,(int)$row['species_id']) : [];
    $payload=pokelar_progression_payload($pdo,$trainer,$pokemon ? $row : null,$species,false);
    $rank=pokelar_rank_index($row['rank_label']);
    if ($rank===null) throw new DomainException('Imposta prima il rango per applicare un incremento permanente.');
    $state=pokelar_progression_state($row);
    $bucket=in_array($effect['stat'],POKELAR_SOCIAL,true) ? 'social' : 'attributes';
    $traits=pokelar_apply_distribution($state,$payload['values'],$payload['limits'],$rank,
        [$bucket=>[$effect['stat']=>$effect['amount']]],false,$pokemon);
    pokelar_write_traits($pdo,$owner,$pokemon ? $row : null,$traits);
    $table=$pokemon ? 'trainer_pokemon' : 'trainers';
    $pdo->prepare("UPDATE $table SET progression_json=? WHERE id=?")->execute([json_encode($state,JSON_THROW_ON_ERROR),$row['id']]);
    // Subsequent effects must see the newly saved base.
    $q=$pdo->prepare("SELECT * FROM $table WHERE id=?");
    $q->execute([$row['id']]);
    $row=$q->fetch();
}

function pokelar_campaign_heal_block(PDO $pdo,int $pokemon): ?int
{
    if ($pokemon <= 0 || !pokelar_campaign_ready($pdo)) return null;
    $query = $pdo->prepare("SELECT MAX(e.expire_hour) FROM campaign_item_effects e
        JOIN campaign_config c ON c.id='master'
        WHERE e.pokemon_id=? AND e.state='active' AND (c.campaign_hour IS NULL OR e.expire_hour>c.campaign_hour)
            AND JSON_UNQUOTE(JSON_EXTRACT(e.effect_json,'$.type'))='healingBlock'");
    $query->execute([$pokemon]);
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

function pokelar_campaign_record_heal_block(PDO $pdo,int $trainer,int $pokemon,array $item,string $request,int $hour): int
{
    $existing = pokelar_campaign_heal_block($pdo,$pokemon);
    if ($existing !== null) return $existing;
    $expiry = (intdiv($hour,24)+1)*24;
    $pdo->prepare("INSERT INTO campaign_item_effects
        (trainer_id,request_id,effect_index,pokemon_id,item_id,item_name,effect_json,used_hour,activate_hour,expire_hour,state,processed_hour)
        VALUES (?,?,0,?,?,?,?,?,?,?,'active',?)")
        ->execute([$trainer,$request,$pokemon,$item['item_id'],$item['item_name'],
            json_encode(['type'=>'healingBlock'],JSON_THROW_ON_ERROR),$hour,$hour,$expiry,$hour]);
    return $expiry;
}
