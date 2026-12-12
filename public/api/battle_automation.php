<?php
declare(strict_types=1);

function pokelar_battle_list(PDO $pdo,string $campaign):array{
    $q=$pdo->prepare('SELECT id,name,status FROM battle_encounters WHERE campaign_id=? ORDER BY id DESC');
    $q->execute([$campaign]);
    return $q->fetchAll();
}

function pokelar_action_limit(array $state,string $key):int{
    return isset($state['finishedActions'][$key])?0:($state['combatRules']['actionLimit']??5);
}

function pokelar_round_counts(PDO $pdo,int $id,array $state):array{
    $counts=[];
    foreach(pokelar_battle_round_events($pdo,$id,$state) as $event) pokelar_battle_count_resolution($counts,$event);
    return pokelar_battle_count_pending_actions($state,$counts);
}

function pokelar_digital_command(array $body):array{
    $kind=$body['kind']??'';
    $main=$body['action']==='submit'&&in_array($kind,['move','evade','clash','specialClash','capture'],true);
    if($main) $body['roll']=['mode'=>'digital']+array_intersect_key((array)($body['roll']??[]),['jumpFly'=>true]);
    foreach(['roll','captureRoll','damageRoll','medicineRoll'] as $field){
        if(!is_array($body[$field]??null))continue;
        $body[$field]['mode']='digital';
        unset($body[$field]['faces'],$body[$field]['successes'],$body[$field]['automatic'],$body[$field]['willRerollFace'],$body[$field]['luckyRerollFace']);
    }
    return $body;
}

// Write each receipt before pricing the next step. All steps share the encounter lock and transaction.
function pokelar_battle_record_step(PDO $pdo,array &$row,array &$state,array $actor,array $body):array{
    $id=(int)$row['id'];
    $before=$state;
    $result=pokelar_battle_execute_command($pdo,$row,$state,$actor,$body);
    $row['status']=$result['status'];
    $event=$result['entry'];
    if($body['action']==='roll_damage'&&!empty($state['combatRules']['autoRoll'])){
        $event['trainerId']=$before['pending'][$body['pendingId']]['trainerId']??null;
        $event['roll']=$event['details']['damageRoll']??null;
    }
    $p=$before['pending'][$body['pendingId']??'']??null;
    if($p&&$body['action']==='resolve'&&$p['kind']==='move'&&count($p['originalTargets']??[])>1){
        $key=$body['targetKey']??$p['targets'][0]??'';
        $event['label'].=' → '.($before['participants'][$key]['name']??'Bersaglio');
    }
    $pdo->prepare('INSERT INTO battle_events (battle_id,round_number,request_id,actor_user_id,data_json) VALUES (?,?,?,?,?)')
        ->execute([$id,$result['round'],$body['requestId'],$actor['id'],json_encode($event,JSON_THROW_ON_ERROR)]);
    if(($state['combatRules']['actionLimit']??5)<5||!empty($state['finishedActions'])){
        $counts=pokelar_round_counts($pdo,$id,$state);
        $newCharges=[];
        pokelar_battle_count_resolution($newCharges,$event);
        if(isset($state['pending'][$body['requestId']])){
            $single=$state;
            $single['pending']=[$state['pending'][$body['requestId']]];
            $newCharges=pokelar_battle_count_pending_actions($single,$newCharges);
        }
        foreach($counts as $key=>$count){
            if($count>($state['combatRules']['actionLimit']??5))throw new DomainException('Azioni del round esaurite.');
            if(isset($before['finishedActions'][$key])&&$result['round']===$state['round']){
                if(!empty($newCharges[$key]))
                    throw new DomainException('Hai già terminato le azioni del round.');
            }
        }
    }
    return $event;
}

function pokelar_battle_carried(array $state,string $key):bool{
    foreach($state['combatEffects']??[] as $effect){
        $charge=$effect['charge']??[];
        if(($charge['slug']??null)==='sky-drop'&&in_array($key,$charge['targets'],true))return true;
    }
    return false;
}

function pokelar_auto_defenses(PDO $pdo,int $id,array $state,array $attack,string $key):array{
    if(!empty($attack['autoResponded'][$key]))return [];
    $member=$state['participants'][$key];
    if(empty($member['active'])||$key===$attack['key']||!empty($attack['chargePreparation'])||
        ($state['ambush']['target']??null)===$key||pokelar_battle_recharge_due($state,$member)>0||
        ($state['combatEffects'][$key]['noGuardRound']??null)===$state['round'])return [];
    $rules=pokelar_battle_move_rules($pdo,$attack['move']);
    if(pokelar_battle_charge_access($state,$member,$rules))return [];
    $card=pokelar_battle_maneuver_card($pdo,$state,$member);
    if(($card['hpCurrent']??0)<=0||pokelar_battle_maneuver_guard($pdo,$state,$member))return [];
    if(($member['readyRound']??0)>$state['round']||pokelar_battle_carried($state,$key))return [];
    $statuses=array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition']??''));
    if(in_array('flinch',$statuses,true))return [];
    $asleep=in_array('sleep',$statuses,true)&&!pokelar_battle_has_ability($card,'comatose','sonno-assoluto');
    $frozen=in_array('freeze',$statuses,true);
    $available=[];
    foreach(pokelar_battle_target_defense_options($attack['move'],$key,pokelar_battle_defense_options($pdo,$attack['move'])) as $kind){
        if($asleep||$frozen)break;
        try{pokelar_battle_check_reaction_rule(['timing'=>'early','number'=>6],$attack['reactionRule']??null);}
        catch(DomainException){break;}
        if(($state['closeout'][$member['pokemonId']??0]['heldMove']['mode']??null)==='bide'&&!pokelar_battle_is_support($attack['move']))break;
        foreach($kind==='evade'?[null]:($card['moves']??[]) as $move){
            if($kind!=='evade'){
                if(empty($move['isLearned'])||!in_array(pokelar_slug($move['category']??''),$kind==='clash'?['physical','fisico','fisica']:['special','speciale'],true))continue;
                if(!pokelar_battle_clash_scope($rules['target']??'',pokelar_battle_move_rules($pdo,$move)['target']??''))continue;
            }
            try{pokelar_battle_check_move_usage($pdo,$id,$state,$key,$kind,$move,$attack['id']);}
            catch(DomainException){continue;}
            $available[]=$kind;
            break;
        }
    }
    foreach($card['moves']??[] as $move){
        if(empty($move['isLearned']))continue;
        $profile=pokelar_battle_move_rules($pdo,$move);
        if($asleep&&!in_array($profile['slug']??'',['snore','sleep-talk'],true))continue;
        if($frozen&&!pokelar_battle_mechanics($profile,'cureCondition'))continue;
        $reaction=pokelar_battle_reaction_rule($profile);
        if(!$reaction)continue;
        try{
            pokelar_battle_check_reaction_rule($reaction,$attack['reactionRule']??null);
            pokelar_battle_check_move_usage($pdo,$id,$state,$key,'move',$move,$attack['id']);
        }catch(DomainException){continue;}
        $available[]='move';
        break;
    }
    return $available;
}

// Preview the identical protected success without spending Will or changing the pending roll.
function pokelar_fate_outcome(PDO $pdo,array $state,array $pending): ?string
{
    $roll=$pending['roll'];
    $boosted=pokelar_battle_fate_roll($roll);
    if ($pending['kind']!=='move') {
        return !$roll['passed'] && $boosted['passed'] ? 'Reazione riuscita' : null;
    }
    $preview=$pending;
    $preview['roll']=$boosted;
    $hits=[];
    foreach ($pending['targets'] as $key) {
        if (pokelar_battle_target_accuracy($preview,$key)<$roll['difficulty']) continue;
        if (pokelar_battle_target_accuracy($pending,$key)<$roll['difficulty']) return 'Precisione riuscita';
        $hits[]=$key;
    }
    if (!$hits || !empty($pending['chargePreparation'])) return null;
    $source=$state['participants'][$pending['key']];
    $attacker=empty($source['pokemonId']) ? [] : pokelar_battle_card($pdo,$state,$source['pokemonId']);
    $rules=pokelar_battle_move_rules($pdo,$pending['move']);
    $move=pokelar_battle_effective_move($state,$pending['move'],$rules,$attacker);
    if (pokelar_battle_fixed_damage($rules)!==null ||
        pokelar_battle_damage_bonuses($move,$rules,$attacker,$roll)['critical'] ||
        !pokelar_battle_damage_bonuses($move,$rules,$attacker,$boosted)['critical']) return null;
    foreach ($hits as $key) {
        $target=$state['participants'][$key];
        $card=pokelar_battle_maneuver_card($pdo,$state,$target);
        $immunity=null;
        if (pokelar_battle_attack_effect($move,$card,$attacker,$immunity,$rules,$source['team']!==$target['team'])===null ||
            !empty($state['combatEffects'][$key]['v6LuckyChant']) ||
            pokelar_battle_infatuated($state,$pending['key'],$key) ||
            pokelar_battle_critical_blocked($card) ||
            pokelar_battle_forced_critical($attacker,$card,$source,$target,$move,$rules)) continue;
        return 'Colpo critico';
    }
    return null;
}

function pokelar_auto_fate(PDO $pdo,array $state,array $p,?string &$outcome=null):bool{
    if(!empty($p['declinedFate'])||empty($p['roll'])||!empty($p['roll']['willFate'])||!empty($p['roll']['chanceDie'])||
        !empty($p['accuracyLocked'])||!empty($p['damageByTarget'])||!empty($p['counted'])||
        pokelar_battle_will_state($state,$p['key'])['roundMode']==='reroll')return false;
    if (($p['fatePrompt']??true)===false) return false;
    $outcome=pokelar_fate_outcome($pdo,$state,$p);
    if ($outcome===null) return false;
    $v=pokelar_battle_vitals($pdo,$state['participants'][$p['key']],false,$state);
    return ($v['willCurrent']??0)>0&&($v['hpCurrent']??0)>0;
}

function pokelar_auto_move_step(PDO $pdo,int $id,array &$state):?array{
    foreach(array_reverse($state['pending'],true) as $pid=>$p){
        // A late response resolves only after its triggering move.
        if(isset($p['reactionRule'])){
            try{pokelar_battle_check_reaction_order($state,$p);}
            catch(DomainException){continue;}
        }
        if(!empty($p['freeDance']))return null;
        if($p['kind']==='pass'||$p['kind']==='recharge')return ['pendingId'=>$pid,'action'=>'resolve','decision'=>'confirm'];
        if(!in_array($p['kind'],['move','evade','clash','specialClash'],true)||empty($p['roll']))return null;
        if(pokelar_auto_fate($pdo,$state,$p,$outcome)){
            $state['pending'][$pid]['fateOutcome']=$outcome;
            $state['pending'][$pid]['askFate']=true;
            return null;
        }
        unset($state['pending'][$pid]['askFate'],$state['pending'][$pid]['fateOutcome']);
        $base=['pendingId'=>$pid];
        if($p['kind']!=='move')return $base+['action'=>'resolve','decision'=>'confirm'];
        if(!$p['targets'])return null;
        $source=$state['participants'][$p['key']];
        $rules=pokelar_battle_move_rules($pdo,$p['move']);
        $attacker=empty($source['pokemonId'])?[]:pokelar_battle_card($pdo,$state,$source['pokemonId']);
        $move=pokelar_battle_effective_move($state,$p['move'],$rules,$attacker);
        $critical=pokelar_battle_damage_bonuses($move,$rules,$attacker,$p['roll'])['critical'];
        $order=[];
        foreach($p['targets'] as $key){
            $target=$state['participants'][$key];
            $hit=$p['roll']['passed']&&pokelar_battle_target_accuracy($p,$key)>=$p['roll']['difficulty'];
            if(!$hit&&pokelar_battle_mechanics($rules,'heldThrow'))return null;
            if(!$hit)return $base+['action'=>'resolve','targetKey'=>$key,'decision'=>'fail'];
            if(!isset($p['responsesByTarget'][$key])&&!isset($p['damageByTarget'][$key])){
                $options=pokelar_auto_defenses($pdo,$id,$state,$p,$key);
                if($options&&!pokelar_battle_pending_responses($state,$pid,$key,true))return null;
            }
            $order[$key]=!empty($p['responsesByTarget'][$key]['passed'])?PHP_INT_MIN:
                pokelar_battle_damage_order_defense($pdo,$state,$source,$target,$move,$rules,$attacker,empty($target['pokemonId'])?pokelar_battle_maneuver_card($pdo,$state,$target):pokelar_battle_card($pdo,$state,$target['pokemonId']),$critical);
        }
        arsort($order);
        $key=array_key_first($order);
        $base['targetKey']=$key;
        $victim=$state['participants'][$key];
        $card=pokelar_battle_maneuver_card($pdo,$state,$victim);
        $immunity=null;
        if(!empty($victim['pokemonId']))pokelar_battle_attack_effect($move,$card,$attacker,$immunity,$rules,$source['team']!==$victim['team']);
        if(pokelar_battle_absorbs_damage($immunity)||pokelar_battle_contact_damage_ability($move,$rules,$attacker,$card)||
            pokelar_battle_has_ability($card,'oblivious','indifferenza')&&!pokelar_battle_breaks_effects($attacker)&&pokelar_battle_is_support($move))return null;
        $response=$p['responsesByTarget'][$key]??[];
        if(!empty($response['passed'])&&!empty($response['move'])){
            $counterRules=pokelar_battle_move_rules($pdo,$response['move']);
            $counter=pokelar_battle_effective_move($state,$response['move'],$counterRules,$card);
            $counterImmunity=null;
            pokelar_battle_attack_effect($counter,$attacker,$card,$counterImmunity,$counterRules);
            if(pokelar_battle_absorbs_damage($counterImmunity)||pokelar_battle_contact_damage_ability($counter,$counterRules,$card,$attacker))return null;
        }
        if(pokelar_battle_mechanics($rules,'masterMove')||pokelar_battle_field_choices($rules)||
            !empty($p['sleepTalkChoice'])||pokelar_battle_mechanics($rules,'switcher')||
            pokelar_battle_mechanics($rules,'heldThrow'))return null;
        if(empty($p['responsesByTarget'][$key]['passed'])&&!isset($p['damageByTarget'][$key])&&
            !pokelar_battle_is_support($move)&&empty($p['chargePreparation'])){
            if(empty($p['damageLadder'])&&(pokelar_battle_sheer_force_available($move,$rules,$attacker)||
                pokelar_battle_sheer_force_available($move,$rules,$attacker,true)))return null;
            if(pokelar_battle_damage_base($state,$move,$rules,$attacker)===null&&pokelar_battle_fixed_damage($rules)===null)return null;
            return $base+['action'=>'roll_damage','roll'=>['mode'=>'digital']];
        }
        return $base+['action'=>'resolve','decision'=>'confirm'];
    }
    return null;
}


function pokelar_battle_continue(PDO $pdo,array &$row,array &$state,array $actor,array $body,array $event):void{
    $rules=$state['combatRules']??[];
    $roll=!empty($rules['autoRoll']);
    $pass=!empty($rules['autoPass']);
    if((!$roll&&!$pass)||$row['status']!=='active')return;
    if(!in_array($body['action'],['start','resume','submit','finish_actions','decline_fate','push_fate','roll_accuracy','roll_damage','resolve','advance_turn','next','disobedience_decision','release_grapple'],true))return;
    $id=(int)$row['id'];
    $round=$state['round'];
    $previous=$body['action'];
    $advance=false;
    unset($state['autoNotice']);
    // One resolution per target, optionally preceded by a damage step, then at most one tour of initiative.
    $bound=4+count($state['participants']);
    foreach($state['pending'] as $p)$bound+=2*max(1,count($p['targets']??[]));
    for($i=0;$i<$bound&&$row['status']==='active';$i++){
        $step=null;
        $backup=$state;
        $oldRow=$row;
        $pdo->exec('SAVEPOINT battle_auto_step');
        try{
            if($state['pending']){
                if(!$roll)return;
                $step=pokelar_auto_move_step($pdo,$id,$state);
                if(!$step)return;
            }else{
                $order=pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']));
                $counts=pokelar_round_counts($pdo,$id,$state);
                $eligible=[];$livingTeams=[];
                foreach($order as $key){
                    $m=$state['participants'][$key];
                    $v=pokelar_battle_vitals($pdo,$m,false,$state);
                    if(!$v||$v['hpCurrent']<=0)continue;
                    $livingTeams[$m['team']]=true;
                    if(($m['readyRound']??0)>$round)continue;
                    $effects=$state['combatEffects'][$key]??[];
                    if(!empty($effects['escapeOptions'])||!empty($effects['dance']))return;
                    if(($counts[$key]??0)>=pokelar_action_limit($state,$key))continue;
                    if($pass&&pokelar_battle_carried($state,$key))continue;
                    $eligible[]=$key;
                    if($pass&&$key===$state['activeKey']&&!empty($m['pokemonId'])&&!pokelar_battle_recharge_due($state,$m)){
                        $card=pokelar_battle_card($pdo,$state,$m['pokemonId']);
                        $statuses=array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition']??''));
                        // The normal advance command consumes flinch. Never skip a condition check to infer its outcome.
                        if(in_array('flinch',$statuses,true)||(!empty($effects['truantBlocked'])&&pokelar_battle_has_ability($card,'truant','pigrone')))$advance=true;
                    }
                }
                if(!$eligible){
                    if(!$order||!$livingTeams)return;
                    $state['roundComplete']=true;
                    if(!$roll||$previous==='next'||$body['action']==='next'||count($livingTeams)<2)return;
                    $step=['action'=>'next'];
                }else{
                    unset($state['roundComplete']);
                    if(!$advance&&(!$pass||in_array($state['activeKey'],$eligible,true)))return;
                    $step=['action'=>'advance_turn'];
                    $advance=false;
                }
            }
            $pending=$state['pending'][$step['pendingId']??'']??null;
            $step['requestId']=bin2hex(random_bytes(16));
            $event=pokelar_battle_record_step($pdo,$row,$state,$actor,$step);
            $previous=$step['action'];
            if($previous==='resolve'&&$pending&&($pending['kind']??'')==='move'&&isset($pending['reactionTo'],$state['pending'][$pending['reactionTo']])){
                $state['pending'][$pending['reactionTo']]['autoResponded'][$pending['key']]=true;
            }
            if($previous==='next')return;

            if($previous==='resolve'&&$pending&&empty($pending['reactionTo'])&&$pending['key']===$state['activeKey']
                &&!isset($state['pending'][$pending['id']])){
                $props=pokelar_slug(pokelar_battle_move_rules($pdo,$pending['move']??[])['properties_text']??'');
                $advance=!preg_match('/azione-doppia|azione-tripla|azioni-successive|successive-actions/',$props)
                    &&empty($state['combatEffects'][$pending['key']]['gorillaMove'])&&empty($state['closeout'][$state['participants'][$pending['key']]['pokemonId']??0]['fury']);
            }
        }catch(DomainException $e){
            // Preserve the submitted decision and any previous rolls, but never half-apply a failed step.
            $pdo->exec('ROLLBACK TO SAVEPOINT battle_auto_step');
            $state=$backup;
            $row=$oldRow;
            $state['autoNotice']=$e->getMessage();
            return;
        }
    }
}
