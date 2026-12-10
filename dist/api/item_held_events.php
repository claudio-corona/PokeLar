<?php
declare(strict_types=1);

function pokelar_item_extended_held_valid(array $effect): bool
{
    static $contracts;
    $contracts ??= json_decode(file_get_contents(__DIR__.'/item-held-contracts.json'),true,512,JSON_THROW_ON_ERROR);
    foreach ($contracts[$effect['kind'] ?? ''] ?? [] as $template) {
        if (array_diff_key($effect,$template) || array_diff_key($template,$effect)) continue;
        $valid=true;
        foreach ($template as $key=>$expected) {
            $value=$effect[$key];
            if (in_array($effect['kind'],['surviveMoveKO','afterSoundMoveStat','onSuperEffectiveHitStats'],true) || in_array($key,['maxPerRound','minDamage','remainingHp'],true)) $valid=$valid && $value===$expected;
            elseif (is_int($expected)) $valid=$valid && is_int($value) && abs($value)<=100 && ($expected<0 ? $value<0 : $value>0);
            else $valid=$valid && $value===$expected;
        }
        if ($valid) return true;
    }
    return false;
}

function pokelar_item_held_identity(array $card): string
{
    return implode(':',[$card['heldItemId'] ?? 0,$card['heldInventoryId'] ?? 0,$card['originalHolder'] ?? $card['dbId']]);
}

function pokelar_item_held_traits(array $card): array
{
    $traits=[];
    foreach ($card['_heldEffects'] ?? [] as $e) {
        if ($e['kind']==='chosenStat') {
            $stat=$card['_heldChoice']['stat'] ?? null;
            if (!in_array($stat,['str','dex','vit','spe','ins','tough','cool','beauty','cute','clever','defense','specialDefense'],true) || in_array($stat,$e['excludeStats'],true)) continue;
            $e+=['stat'=>$stat];
        } elseif ($e['kind']!=='stat') continue;
        $stat=$e['stat']; $direction=$e['amount']>0 ? 'up' : 'down';
        $old=$traits[$stat][$direction]['amount'] ?? 0;
        if (abs($e['amount'])>abs($old)) $traits[$stat][$direction]=['amount'=>$e['amount'],'source'=>$card['heldItemName']];
    }
    return $traits;
}

function pokelar_item_unproject_held(array $card): array
{
    foreach ($card['_heldStatBonuses'] ?? [] as $stat=>$amount) {
        $field=isset($card['stats'][$stat]) ? 'stats' : (isset($card['socialStats'][$stat]) ? 'socialStats' : 'derived');
        if (isset($card[$field][$stat])) $card[$field][$stat]-=$amount;
        foreach (match($stat) {'str'=>['physicalClash'],'spe'=>['specialClash'],'dex'=>['evasion','initiative'],default=>[]} as $key) {
            if (isset($card['derived'][$key])) $card['derived'][$key]-=$amount;
        }
    }
    $card['_heldStatBonuses']=[];
    return $card;
}

function pokelar_item_held_choices(array $card): array
{
    $choices=[];
    if (!empty($card['_heldChargeMoves'])) $choices['held-charge']=['label'=>'Vigorerba · conferma Carica necessaria e non già saltata','options'=>$card['_heldChargeMoves']];
    foreach ($card['_heldEffects'] ?? [] as $e) {
        if (in_array($e['kind'],['chosenMovePower','chosenMoveReaction'],true)) {
            $options=[];
            foreach ($card['moves'] ?? [] as $move) {
                $category=pokelar_item_move_category($move);
                if (!empty($move['isLearned']) && (!isset($e['choiceCategory']) || $category===$e['choiceCategory'])) $options[$move['id']]=$move['name'];
            }
            $label=$e['kind']==='chosenMoveReaction' ? ' · scegli la mossa e conferma Reazione '.$e['reaction'].' al posto di un’eventuale Reazione preesistente' : ' · scegli la mossa';
            $choices['held-move']=['label'=>$card['heldItemName'].$label,'options'=>$options];
        }
        if ($e['kind']==='chosenStat') {
            $labels=['str'=>'Forza','dex'=>'Destrezza','vit'=>'Vitalità','spe'=>'Speciale','ins'=>'Intuito','tough'=>'Grinta','cool'=>'Classe','beauty'=>'Bellezza','cute'=>'Grazia','clever'=>'Acume','defense'=>'Difesa','specialDefense'=>'Difesa speciale'];
            $available=array_filter(($card['stats'] ?? [])+($card['socialStats'] ?? [])+($card['derived'] ?? []),static fn($v)=>is_numeric($v));
            $choices['held-stat']=['label'=>$card['heldItemName'].' · scegli il parametro','options'=>array_intersect_key(array_diff_key($labels,array_flip($e['excludeStats'])),$available)];
        }
    }
    return array_filter($choices,static fn($e)=>(bool)$e['options']);
}

function pokelar_item_move_rules(array $rules,array $move,array $card): array
{
    foreach ($card['_heldEffects'] ?? [] as $e) {
        if (isset($e['moveCategories']) && !in_array(pokelar_item_move_category($move),$e['moveCategories'],true)) continue;
        if ($e['kind']==='grantMoveProperty' && $e['property']==='recoil' && !pokelar_battle_has_move_property($rules,'contraccolpo','recoil')) $rules['properties_text']=($rules['properties_text'] ?? '').', Contraccolpo';
        if (!in_array($e['kind'],['chosenMovePower','chosenMoveReaction'],true)) continue;
        $choice=$card['_heldChoice']['move'] ?? null;
        if (!$choice || !array_filter($card['moves'] ?? [],static fn($m)=>(int)$m['id']===(int)$choice && !empty($m['isLearned']) && (!isset($e['choiceCategory']) || pokelar_item_move_category($m)===$e['choiceCategory']))) throw new DomainException('Scegli prima la mossa dello strumento tenuto.');
        $chosen=(int)($move['id'] ?? 0)===(int)$choice;
        if ($e['kind']==='chosenMoveReaction' && $chosen) {
            if (!empty($rules['reaction']) && pokelar_slug($rules['reaction'])!=='reazione-'.$e['reaction'] && empty($card['_heldChoice']['confirmReactionOverride'])) throw new DomainException('Il Master deve risolvere le Reazioni incompatibili.');
            $rules['reaction']='Reazione '.$e['reaction'];
        } elseif (!pokelar_battle_is_support($move)) {
            $power=trim((string)($rules['power'] ?? ''));
            if (!ctype_digit($power)) {$rules['heldPowerNeedsMaster']=true;$rules['power']=null;continue;}
            $delta=$e['kind']==='chosenMovePower' ? ($chosen ? $e['chosenAmount'] : $e['otherAmount']) : $e['otherPowerAmount'];
            if ((int)$power+$delta<=0 && $delta<0) {$rules['heldPowerNeedsMaster']=true;$rules['power']=null;continue;}
            $rules['power']=(string)((int)$power+$delta);
            $rules['heldPowerDelta']=($rules['heldPowerDelta'] ?? 0)+$delta;
        }
    }
    return $rules;
}

function pokelar_item_chance_dice(int $dice,array $source): int
{
    return $dice>0 ? $dice+pokelar_item_held_bonus($source,'chanceDiceBonus') : 0;
}

function pokelar_item_blocks_added(array $target,array $rules): bool
{
    if (!pokelar_item_held_bonus($target,'addedEffectImmunity')) return false;
    return (bool)preg_match('/(?:^|-)(spore|spora|spore|powder|polvere|polveri|pollen|polline)(?:-|$)/',pokelar_slug(($rules['slug'] ?? '').'-'.($rules['properties_text'] ?? '')));
}

function pokelar_item_held_round(PDO $pdo,array &$state,?string $scope=null): array
{
    if($scope!==null)foreach($state['participants'] as $member){
        if(!empty($member['active'])&&!empty($member['pokemonId']))pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true);
    }
    $messages=[];
    foreach ($state['participants'] as $member) {
        if (empty($member['active']) || empty($member['pokemonId'])) continue;
        $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (!$card || $card['hpCurrent']<=0) continue;
        // A Pokemon without a held item cannot consume a round trigger.
        // Do not create a synthetic item receipt for an empty equipment slot.
        if($scope!==null&&!pokelar_battle_held_item($card))continue;
        $token=pokelar_item_held_identity($card);
        if (!empty($state['heldRoundResolved'][$state['round']][$token])) continue;
        $state['heldRoundResolved'][$state['round']][$token]=true;
        $healed=pokelar_item_leftovers($pdo,$state,$member,$card,$scope);
        if ($healed!==null) $messages[]=$healed;
        $amount=pokelar_item_held_bonus($card,'roundEndDamage');
        if ($amount && pokelar_battle_manual_damage_allowed($card,'indirect')) {
            pokelar_battle_apply_hp($pdo,$card['dbId'],-$amount,$state,true,false,false,0,null,$scope);
            $messages[]=$member['name'].' · '.$card['heldItemName'].' · '.$amount.' danni';
        }
    }
    return $messages;
}

function pokelar_item_held_on_hit(PDO $pdo,array &$state,array $source,array $victim,array $attacker,array $target,array $move,array $rules,array $applied): array
{
    $messages=[];
    foreach ($target['_heldEffects'] ?? [] as $e) {
        if (isset($e['moveCategories']) && !in_array(pokelar_item_move_category($move),$e['moveCategories'],true)) continue;
        if (!empty($e['requiresNonRanged']) && !pokelar_battle_is_close_physical($move,$rules,$attacker)) continue;
        if (($e['event'] ?? '')==='damage_received' && $applied['delta']>=0) continue;
        switch ($e['kind']) {
            case 'reactiveDamage':
                if (pokelar_battle_manual_damage_allowed($attacker,'indirect')) {
                    pokelar_battle_apply_hp($pdo,$attacker['dbId'],-$e['amount'],$state);
                    $messages[]=$target['heldItemName'].' · '.$e['amount'].' danni alla fonte';
                }
                break;
            case 'transferHeldOnHit':
                if ($source['team']===$victim['team']) break;
                if (pokelar_battle_held_item($attacker) || pokelar_battle_has_ability($target,'sticky-hold','antifurto') ||
                    pokelar_catalog_mega_equipment($pdo,(int)$target['heldItemId'],(string)$target['heldItemName'])) {
                    $messages[]=$target['heldItemName'].' · trasferimento non possibile, risoluzione Master';break;
                }
                $state['heldOverrides'][$attacker['dbId']]=pokelar_battle_held_item($target);
                $state['heldOverrides'][$target['dbId']]=[];
                $messages[]=$target['heldItemName'].' · trasferito';
                break;
            case 'switcher':
                $message=pokelar_item_queue_switch($pdo,$state,$victim,$target,$e,$source);
                if ($message) $messages[]=$message;
                break;
        }
    }
    return $messages;
}

function pokelar_item_replacements(PDO $pdo,array $state,array $member): array
{
    $options=[];
    if (!empty($member['trainerId'])) {
        $q=$pdo->prepare('SELECT id,name FROM trainer_pokemon WHERE trainer_id=? AND hp_current>0 AND is_reserve=0');
        $q->execute([$member['trainerId']]);$options=array_column($q->fetchAll(),'name','id');
        foreach ($state['participants'] as $entry) if (!empty($entry['active'])) unset($options[$entry['pokemonId'] ?? 0]);
    } else foreach ($state['participants'] as $entry) {
        if (!empty($entry['active']) || empty($entry['pokemonId']) || $entry['team']!==$member['team']) continue;
        $card=pokelar_battle_card($pdo,$state,$entry['pokemonId']);
        if (($card['hpCurrent'] ?? 0)>0) $options[$entry['key']]=$entry['name'];
    }
    return $options;
}

function pokelar_item_added_groups(array $groups,array $card,array $move): array
{
    $bonus=0;
    foreach ($card['_heldEffects'] ?? [] as $e) if ($e['kind']==='addedConditionChance' &&
        in_array(pokelar_item_move_category($move),$e['moveCategories'],true)) $bonus+=$e['chanceDice'];
    if (!$bonus || pokelar_battle_is_support($move)) return $groups;
    foreach ($groups as &$g) {
        if ($g['recipient']!=='resolved_target') continue;
        foreach ($g['effects'] as $e) if ($e['kind']==='condition' && $e['condition']==='flinch') {
            if ($g['chanceDice']>0) $g['chanceDice']+=$bonus;
            return $groups;
        }
    }
    unset($g);
    $groups[]=['id'=>'held_flinch','recipient'=>'resolved_target','rollScope'=>'per_recipient','chanceDice'=>$bonus,'effects'=>[['kind'=>'condition','condition'=>'flinch']]];
    return $groups;
}

function pokelar_item_restore_lowered(PDO $pdo,array &$state,array $member,?string $scope=null): bool
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped held restoration requires context lock');
        if(($state['participants'][$member['key']??'']??null)!==$member||
            ($member['kind']??null)!=='pokemon'||empty($member['active']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
    if (!$card || !pokelar_item_held_bonus($card,'restoreLoweredTraits')) return false;
    if($scope!==null){
        $card=pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true);
        if($card['hpCurrent']<=0||pokelar_battle_item_restricted($state,$member)||
            !pokelar_battle_held_effects_allowed($pdo,$card,$scope)||
            !pokelar_item_held_bonus($card,'restoreLoweredTraits'))return false;
        $item=pokelar_battle_held_item($card);
        if(!$item)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $lowered=[];
        foreach($state['statEffects'][$member['key']]??[] as $stat=>$directions)
            if(!empty($directions['down']['amount']))$lowered[]=$stat;
        if(!$lowered)return false;
        // Consume the verified unit before removing the reductions.
        pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,$item,null,true,$scope);
        foreach($lowered as $stat)unset($state['statEffects'][$member['key']][$stat]['down']);
        return true;
    }
    $found=false;
    foreach ($state['statEffects'][$member['key']] ?? [] as $stat=>$directions) {
        if (!empty($directions['down']['amount'])) {unset($state['statEffects'][$member['key']][$stat]['down']);$found=true;}
    }
    if ($found) pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,pokelar_battle_held_item($card));
    return $found;
}

function pokelar_item_leftovers(PDO $pdo,array &$state,array $member,array &$card,?string $scope=null): ?string
{
    if($scope!==null)$card=pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true);
    $rules=array_values(array_filter($card['_heldEffects'] ?? [],static fn($e)=>$e['kind']==='roundEndHeal'));
    if (!$rules) return null;
    $e=$rules[0];$missing=max(0,$card['hpMax']-$card['hpCurrent']);
    $amount=min($e['amount'],$missing-($state['combatEffects'][$member['key']]['lethalHp'] ?? 0),max(0,3-($state['healing'][$member['key']] ?? 0)));
    $amount=min($amount,pokelar_battle_hp_room($pdo,$state,$member,$card,$scope));
    if ($amount<=0 || $card['hpCurrent']<=0) return null;
    $item=pokelar_battle_held_item($card);
    if (empty($item['heldInventoryId']) || empty($item['inventoryOwner'])) return $member['name'].' · Avanzi: collega l’esemplare all’inventario; contatore manuale Master';
    pokelar_lock_trainer_inventory($pdo,(int)$item['inventoryOwner'],$scope);
    $q=$pdo->prepare('SELECT * FROM trainer_inventory WHERE id=? AND trainer_id=? AND quantity>0 FOR UPDATE');
    $q->execute([$item['heldInventoryId'],$item['inventoryOwner']]);$row=$q->fetch();
    if (!$row) throw new DomainException('Esemplare di Avanzi non disponibile.');
    $units=pokelar_json_decode_array($row['units_json']);
    if ((int)$row['quantity']>1) {
        if (!$units && (int)$row['used_count']>0) return $member['name'].' · Avanzi: utilizzi della pila ambigui, separazione da verificare con il Master';
        $unit=$units ? [array_shift($units)] : null;
        $single=$row;$single['used_count']=$unit ? (int)$unit[0]['usedCount'] : 0;
        $remaining=$units ? array_sum(array_column($units,'usedCount')) : 0;
        $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1,units_json=?,used_count=? WHERE id=?'.($scope!==null?' AND trainer_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''))->execute([pokelar_json_encode_nullable($units ?: null),$remaining,$row['id'],...($scope!==null?[$item['inventoryOwner'],$scope]:[])]);
        pokelar_append_inventory($pdo,(int)$item['inventoryOwner'],$single,1,$row['section'],$unit,$scope);
        $new=(int)$pdo->lastInsertId();
        $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id=? WHERE id=? AND held_inventory_id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$new,$item['originalHolder'],$row['id'],...($scope!==null?[$scope]:[])]);
        $item['heldInventoryId']=$new;
        $card['heldInventoryId']=$new;
        if (isset($state['heldOverrides'][$card['dbId']])) $state['heldOverrides'][$card['dbId']]['heldInventoryId']=$new;
        $q->execute([$new,$item['inventoryOwner']]);$row=$q->fetch();
        $units=pokelar_json_decode_array($row['units_json']);
        $state['heldRoundResolved'][$state['round']][pokelar_item_held_identity($card)]=true;
    }
    $used=(int)$row['used_count'];
    if ($used>=$e['lifetimeHealedLimit']) return $member['name'].' · Avanzi esauriti, risoluzione Master';
    $amount=min($amount,$e['lifetimeHealedLimit']-$used);
    $applied=pokelar_battle_apply_hp($pdo,$card['dbId'],$amount,$state,true,false,false,0,null,$scope);
    $actual=max(0,$applied['delta']);
    if (!$actual) return null;
    $used+=$actual;$state['healing'][$member['key']]=($state['healing'][$member['key']] ?? 0)+$actual;
    if ($units) $units[0]['usedCount']=$used;
    $pdo->prepare('UPDATE trainer_inventory SET used_count=?,units_json=? WHERE id=?'.($scope!==null?' AND trainer_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''))->execute([$used,pokelar_json_encode_nullable($units ?: null),$row['id'],...($scope!==null?[$item['inventoryOwner'],$scope]:[])]);
    if ($used>=$e['lifetimeHealedLimit']) pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,$item,null,true,$scope);
    return $member['name'].' · Avanzi · cura '.$actual.' · totale '.$used.'/'.$e['lifetimeHealedLimit'];
}

function pokelar_item_auto_berry(PDO $pdo,array &$state,array $member,bool $condition=false,?string $scope=null): void
{
    if (pokelar_battle_item_restricted($state,$member)) return;
    $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
    if (!$card || $card['hpCurrent']<=0 || pokelar_battle_held_berry_blocked($pdo,$state,$member,$scope) || !pokelar_battle_held_effects_allowed($pdo,$card,$scope)) return;
    $rule=pokelar_battle_berry_rule($card['heldItemName']);
    if (!$rule) return;
    if (!empty($rule['hp'])) {
        if ($condition || $card['hpCurrent']>=intdiv($card['hpMax'],2) || pokelar_battle_hp_room($pdo,$state,$member,$card,$scope)<=0) return;
        if (min(3-($state['healing'][$member['key']] ?? 0),$card['hpMax']-$card['hpCurrent']-($state['combatEffects'][$member['key']]['lethalHp'] ?? 0)+(pokelar_slug($card['heldItemName'])==='baccacedro' ? min(1,$state['combatEffects'][$member['key']]['lethalHp'] ?? 0) : 0))<=0) return;
    } else {
        if (!$condition) return;
        $statuses=array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition']));
        if (!array_intersect($statuses,$rule['conditions'] ?? [])) return;
    }
    if (pokelar_battle_has_ability($card,'ripen','maturazione') && !isset($state['combatEffects'][$member['key']]['ripenHealing']) && !empty($rule['hp'])) return; // Existing guided Maturazione choice.
    pokelar_battle_use_held_berry($pdo,$state,$member,$card,null,$scope);
}

function pokelar_item_queue_switch(PDO $pdo,array &$state,array $holder,array $card,array $effect,?array $origin=null): ?string
{
    $member=$effect['recipient']==='attacker' ? $origin : $holder;
    if (!$member || empty($member['pokemonId']) || ($effect['recipient']==='attacker' && $member['team']===$holder['team'])) return null;
    $token=pokelar_item_held_identity($card).':'.$effect['recipient'];
    if (($state['heldTriggers'][$token] ?? null)===$state['round'] || pokelar_battle_cannot_switch($pdo,$state,$member)) return null;
    $recipient=pokelar_battle_card($pdo,$state,$member['pokemonId']);
    if (!$recipient || $recipient['hpCurrent']<=0) return null;
    if ($effect['recipient']==='attacker' && (pokelar_battle_has_ability($recipient,'suction-cups','ventose','guard-dog','cane-da-guardia') || !empty($state['combatEffects'][$member['key']]['commanderBlocked']))) return null;
    $options=pokelar_item_replacements($pdo,$state,$member);
    if (!$options) return null;
    $state['heldTriggers'][$token]=$state['round'];
    $state['combatEffects'][$member['key']]['escapeOptions']=$options;
    return $card['heldItemName'].' · scegli il sostituto';
}

function pokelar_item_entry_condition(PDO $pdo,array &$state,array $member,array $card,?string $scope=null): ?string
{
    $statuses = array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition']));
    foreach ($card['_heldEffects'] ?? [] as $effect) {
        if ($effect['kind'] !== 'entryCondition') continue;
        $condition = $effect['condition'];
        $family = $condition === 'burn' ? ['burn','majorBurn','severeBurn'] : ['poison','toxic'];
        // A later entry can restore a cured condition, but must never increase its severity.
        if (array_intersect($statuses,$family) || pokelar_battle_team_protected_in_scope($pdo,$state,$member,$scope,'flower-veil','fiorvelo')) continue;
        if (pokelar_battle_ability_condition($pdo,$state,$member,$member,$card,0,[$condition],$card['heldItemName'],$scope)) {
            $state['heldV5Activations'][$member['pokemonId']]['entryCondition'] = $card['heldItemName'];
            return $card['heldItemName'].' · '.POKELAR_BATTLE_CONDITIONS[$condition][0];
        }
    }
    return null;
}

// Resolve only a server-recorded sound activation, after the entire
// move has left the pending queue. Public scoped move resolution is
// separately gated until its upstream effects are converted.
function pokelar_item_finish_sound_move(PDO $pdo,array &$state,string $id,array &$entry,?string $scope=null): void
{
    if(isset($state['pending'][$id])||!isset($state['heldSoundMoves'][$id]))return;
    $candidate=$state['heldSoundMoves'][$id];
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped sound trigger requires context lock');
        if(!is_array($candidate)||!is_string($candidate['key']??null)||
            !is_string($candidate['identity']??null)||!isset($state['participants'][$candidate['key']]))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    if(($entry['decision']??null)==='cancel'){
        unset($state['heldSoundMoves'][$id]);return;
    }
    $member=$state['participants'][$candidate['key']]??[];
    $card=!empty($member['active'])&&!empty($member['pokemonId'])?pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope):null;
    if(($card['hpCurrent']??0)>0&&pokelar_item_held_identity($card)===$candidate['identity']){
        if($scope!==null){
            $card=pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true);
            if(pokelar_battle_item_restricted($state,$member)||!pokelar_battle_held_effects_allowed($pdo,$card,$scope)){
                unset($state['heldSoundMoves'][$id]);return;
            }
        }
        $item=pokelar_item_v5_trigger($pdo,$state,$member,$card,'afterSoundMoveStat',$scope);
        if($item!==null)$entry['details']['effectMessages'][]=$item.' · Speciale aumenta';
    }
    unset($state['heldSoundMoves'][$id]);
}

function pokelar_item_v5_trigger(PDO $pdo,array &$state,array $member,array $card,string $kind,?string $scope=null): ?string
{
    $id = $member['pokemonId'];
    if (isset($state['heldV5Activations'][$id][$kind])) return null;
    foreach ($card['_heldEffects'] ?? [] as $effect) {
        if ($effect['kind'] !== $kind) continue;
        $item = pokelar_battle_held_item($card);
        if (!$item) return null;
        if($scope!==null)pokelar_battle_scoped_held_card($pdo,$state,$member,$item,$scope);
        $stats = $effect['stats'] ?? (isset($effect['stat']) ? [$effect['stat']] : []);
        foreach ($stats as $stat) {
            pokelar_battle_apply_trait($state,$member,$card,$stat,$effect['amount'],$item['heldItemName'],false);
        }
        $state['heldV5Activations'][$id][$kind] = $item['heldItemName'];
        pokelar_battle_consume_equipped_berry($pdo,$state,$member,$card,$item,null,true,$scope);
        return $item['heldItemName'];
    }
    return null;
}
