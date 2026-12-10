<?php
declare(strict_types=1);

const POKELAR_CLOSEOUT_MOVE_KINDS = ['sceneAbility','sceneStatExchange','sceneTypeExchange','moveRestriction',
    'closeoutHit','closeoutDice','closeoutPool','missRecoil','masterMove','unrestrictedReach','immunityBypass','furiousChain'];

function pokelar_battle_validate_closeout(array $rule): void
{
    $options=match($rule['kind']) {
        'sceneAbility'=>['insomnia','simple','suppress','copy','give','swap','conditionalSuppress'],
        'sceneStatExchange'=>['powerSwap','guardSwap','powerSplit','guardSplit','speedSwap','powerTrick',
            'swapModifiers','copyModifiers','reverseModifiers','stealIncreases'],
        'sceneTypeExchange'=>['copy','randomPrimary','dropFire','dropElectric'],
        'moveRestriction'=>['support','previousRound','knownByOpponent','allOtherMoves'],
        'closeoutHit'=>['willOne','willThree','grounded','growth','transform','clearBurn','transferConditions',
            'chargeElectric','normalElectric','airborne','noDodge','airborneNoDodge','sacrifice','statPenalty',
            'halfHpPower','halfHpAll','strengthKo','freezeDry','fireWeakness','extraDodges','minimize','present','perish','pollen','lifeDew','endure','foresight','autotomize','randomBoost','minimumStat','electrify','lockOn','mindReader','laserFocus',
            'glaive','jealousy','venomDrench','uproar','destiny','miracleEye','clearEvade','nightmare','curse','conversion2','powder','rage','grudge','upperHand','futureSight','physicalShell','bide','shellTrap','encore','sleepTalk'],
        'closeoutDice'=>['firstAction','lastMiss','fusionFire','fusionElectric','misty','psychic','lastRespects','lashOut','retaliate','echo','synchronized'],
        'closeoutPool'=>['targetCurrentPlusFour','targetMax','endeavor','targetAttack','knockout','superEffective','lastPhysical','lastSpecial','lastDamage'],
        'missRecoil'=>[4,5],
        'immunityBypass'=>['all','type'],
        'masterMove','unrestrictedReach','furiousChain'=>null,
    };
    $valid=match($rule['kind']) {
        'masterMove'=>array_keys($rule)===['kind','instruction'] && is_string($rule['instruction']) &&
            mb_strlen($rule['instruction'])>=5 && mb_strlen($rule['instruction'])<=1000,
        'unrestrictedReach','furiousChain'=>array_keys($rule)===['kind'],
        default=>!array_diff(array_keys($rule),['kind','mode']) && in_array($rule['mode'] ?? null,$options,true),
    };
    if (!$valid) throw new DomainException('Profilo del completamento mosse non valido.');
}

function pokelar_battle_closeout_mode(array $rules,string $kind): string|int|null
{
    return pokelar_battle_mechanics($rules,$kind)[0]['mode'] ?? null;
}

function pokelar_battle_closeout_usage(PDO $pdo,array $state,array $member,array $card,array $rules,array $move,?string $scope=null): void
{
    $id=$member['pokemonId'] ?? 0;
    $round=$state['round'];
    $effects=$state['closeout'][$id] ?? [];
    if (($effects['supportUntil'] ?? 0)>=$round && pokelar_battle_is_support($move)) {
        throw new DomainException('Provocazione impedisce di usare mosse di supporto.');
    }
    if (($effects['previousRoundUntil'] ?? 0)>=$round &&
        ($state['closeout'][$id]['attempted'][$rules['slug'] ?? ''] ?? 0)===$round-1) {
        throw new DomainException('Attaccalite impedisce di ripetere una mossa del round precedente.');
    }
    foreach ($state['participants'] as $other) {
        if (empty($other['active']) || $other['team']===$member['team'] ||
            empty($state['closeout'][$other['pokemonId']]['imprison'])) continue;
        $opponent=pokelar_battle_card($pdo,$state,$other['pokemonId'],$scope);
        if (($opponent['hpCurrent'] ?? 0)>0 && array_filter($opponent['moves'],static fn(array $known): bool =>
            !empty($known['isLearned']) && ($known['moveId'] ?? $known['id'])===($move['moveId'] ?? $move['id'] ?? null))) {
            throw new DomainException('Esclusiva impedisce di usare una mossa conosciuta dall’avversario.');
        }
    }
    if (pokelar_battle_closeout_mode($rules,'moveRestriction')==='allOtherMoves') {
        foreach ($card['moves'] ?? [] as $known) {
            if (!empty($known['isLearned']) && $known['id']!==$move['id'] && empty($effects['successful'][$known['id']])) {
                throw new DomainException('Ultimascelta richiede che tutte le altre mosse conosciute siano già riuscite.');
            }
        }
    }
}

function pokelar_battle_closeout_attempt(array &$state,array $source,array $pending,array $rules): void
{
    if (empty($source['pokemonId']) || !empty($pending['counted'])) return;
    $entry=&$state['closeout'][$source['pokemonId']];
    if (!empty($rules['slug'])) $entry['attempted'][$rules['slug']]=$state['round'];
    $entry['lastMiss']=isset($pending['roll']) && empty($pending['roll']['passed']);
    $entry['actionRound']=$state['round'];
    if (($rules['slug'] ?? '')==='echoed-voice') $entry['echo']=($entry['echo'] ?? 0)+1;
    else unset($entry['echo']);
    if (!pokelar_battle_is_support($pending['move'])) unset($entry['laserFocus'],$entry['electrify']);
    if (!empty($entry['electricCharge']) && !pokelar_battle_is_support($pending['move']) &&
        (!empty($pending['move']['closeoutElectricCharge']) || pokelar_type_key((string)($pending['move']['type'] ?? ''))==='electric')) {
        unset($entry['electricCharge']);
    }
}

function pokelar_battle_closeout_card(array $state,array $pokemon): array
{
    $effect=$state['closeout'][$pokemon['dbId'] ?? 0] ?? [];
    if (!empty($effect['grounded'])) {
        $pokemon['_battleGroundVulnerable']=true;
        $pokemon['_battleGrounded']=true;
    } elseif (!empty($effect['airborne']) || ($effect['airborneUntil'] ?? 0)>=($state['round'] ?? 1)) {
        $pokemon['_battleAirborne']=true;
    }
    if (!empty($effect['fireWeakness'])) $pokemon['_battleFireWeakness']=true;
    if (!empty($effect['minimized'])) $pokemon['_battleMinimized']=true;
    if (!empty($effect['halfWeight']) && isset($pokemon['weightKg'])) $pokemon['weightKg']/=2;
    if (!empty($effect['minimized']) && isset($pokemon['heightM'])) $pokemon['heightM']/=2;
    return $pokemon;
}

function pokelar_battle_closeout_stats(array $state,array $pokemon): array
{
    foreach ($state['closeout'][$pokemon['dbId'] ?? 0]['statOffsets'] ?? [] as $stat=>$offset) {
        if (isset($pokemon['stats'][$stat])) {
            $before=$pokemon['stats'][$stat];
            $pokemon['stats'][$stat]=max(1,$before+$offset);
            $delta=$pokemon['stats'][$stat]-$before;
            foreach (match ($stat) {
                'str'=>['physicalClash'],'dex'=>['evasion','initiative'],'spe'=>['specialClash'],default=>[],
            } as $key) if (isset($pokemon['derived'][$key])) $pokemon['derived'][$key]+=$delta;
        } elseif (isset($pokemon['derived'][$stat])) {
            $pokemon['derived'][$stat]=max(1,$pokemon['derived'][$stat]+$offset);
        }
    }
    return $pokemon;
}

function pokelar_battle_closeout_stat_effect(array &$state,array $source,array $target,array $user,array $victim,string $mode): void
{
    $a=$source['key'];
    $b=$target['key'];
    $x=$state['statEffects'][$a] ?? [];
    $y=$state['statEffects'][$b] ?? [];
    if ($mode==='swapModifiers') {
        [$state['statEffects'][$a],$state['statEffects'][$b]]=[$y,$x];
    } elseif ($mode==='copyModifiers') {
        $state['statEffects'][$a]=$y;
    } elseif ($mode==='reverseModifiers') {
        foreach ($y as &$directions) {
            $reversed=[];
            foreach ($directions as $direction=>$effect) {
                $effect['amount']=-$effect['amount'];
                $reversed[$direction==='up' ? 'down' : 'up']=$effect;
            }
            $directions=$reversed;
        }
        $state['statEffects'][$b]=$y;
    } elseif ($mode==='stealIncreases') {
        foreach ($y as $stat=>$directions) {
            $up=$directions['up'] ?? [];
            if (empty($up)) continue;
            if ($up['amount']>($x[$stat]['up']['amount'] ?? 0)) $state['statEffects'][$a][$stat]['up']=$up;
            unset($state['statEffects'][$b][$stat]['up']);
        }
    } else {
        $stats=match ($mode) {
            'powerSwap','powerSplit'=>['str','spe'],
            'guardSwap','guardSplit'=>['defense','specialDefense'],
            'speedSwap'=>['dex'],
            'powerTrick'=>['str','spe','defense','specialDefense'],
        };
        $first=$user['stats']+$user['derived'];
        $second=$victim['stats']+$victim['derived'];
        $own=&$state['closeout'][$source['pokemonId']]['statOffsets'];
        $opposing=&$state['closeout'][$target['pokemonId']]['statOffsets'];
        $pairs=['str'=>'defense','spe'=>'specialDefense','defense'=>'str','specialDefense'=>'spe'];
        foreach ($stats as $stat) {
            if ($mode==='powerTrick') {
                $own[$stat]=($own[$stat] ?? 0)+$first[$pairs[$stat]]-$first[$stat];
            } else {
                $split=str_ends_with($mode,'Split');
                $mean=intdiv($first[$stat]+$second[$stat],2);
                $own[$stat]=($own[$stat] ?? 0)+($split ? $mean : $second[$stat])-$first[$stat];
                $opposing[$stat]=($opposing[$stat] ?? 0)+($split ? $mean : $first[$stat])-$second[$stat];
            }
        }
    }
}

function pokelar_battle_closeout_die(int $pool,?callable $roller,string $label): array
{
    return pokelar_battle_roll($roller ? ['mode'=>'physical','faces'=>$roller($pool),'pool'=>$pool] :
        ['mode'=>'digital','pool'=>$pool,'formula'=>$label]);
}

function pokelar_battle_closeout_sacrifice(PDO $pdo,array &$state,array $source,?string $scope=null): array
{
    $hp=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope)['hpCurrent'] ?? 0;
    return $hp>0 ? pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$hp,$state,false,false,false,0,null,$scope) : [];
}

function pokelar_battle_closeout_apply(PDO $pdo,array &$state,array $rules,array $source,array $target,?callable $roller): array
{
    $id=$source['pokemonId'];
    $other=$target['pokemonId'];
    $round=$state['round'];
    $notes=[];
    $mode=pokelar_battle_closeout_mode($rules,'closeoutHit');
    $ability=pokelar_battle_closeout_mode($rules,'sceneAbility');
    $stats=pokelar_battle_closeout_mode($rules,'sceneStatExchange');
    $type=pokelar_battle_closeout_mode($rules,'sceneTypeExchange');
    $restriction=pokelar_battle_closeout_mode($rules,'moveRestriction');
    if (!$mode && !$ability && !$stats && !$type && !$restriction) return [];
    $user=pokelar_battle_card($pdo,$state,$id);
    $card=pokelar_battle_card($pdo,$state,$other);
    if (!$user || !$card) return [];
    if ($restriction==='knownByOpponent') $state['closeout'][$id]['imprison']=true;
    if (in_array($restriction,['support','previousRound'],true) && $card['hpCurrent']>0 &&
        !pokelar_battle_ally_status_blocked($pdo,$state,$target,$source,$restriction==='support' ? 'taunt' : 'torment')) {
        $state['closeout'][$other][$restriction.'Until']=max($round+3,
            $state['closeout'][$other][$restriction.'Until'] ?? 0);
        $notes[]='Uso delle mosse limitato per quattro round';
    }
    if ($ability && $card['hpCurrent']>0) {
        $previous=pokelar_battle_copyable_ability($card);
        $own=pokelar_battle_copyable_ability($user);
        $replacement=match($ability) {
            'insomnia'=>['name'=>'Insonnia','nameEn'=>'Insomnia','isActive'=>true],
            'simple'=>['name'=>'Disinvoltura','nameEn'=>'Simple','isActive'=>true],
            'copy','swap'=>$previous,'give'=>$own,default=>null,
        };
        if (in_array($ability,['insomnia','simple','suppress','conditionalSuppress'],true)) {
            $trigger=$ability!=='conditionalSuppress' || ($state['combatEffects'][$source['key']]['damageThisTurn'][$other]['round'] ?? 0)===$round;
            if ($trigger && $previous) $state['abilityOverrides'][$other]=$replacement ? [$replacement] : [];
        } elseif ($ability==='copy' && $previous && $own) {
            $state['abilityOverrides'][$id]=[$previous];
        } elseif ($ability==='give' && $previous && $own) {
            $state['abilityOverrides'][$other]=[$own];
        } elseif ($ability==='swap' && $previous && $own) {
            $state['abilityOverrides'][$id]=[$previous];
            $state['abilityOverrides'][$other]=[$own];
        }
        pokelar_battle_sync_gas($pdo,$state);
    }
    if ($stats && $stats!=='stealIncreases') pokelar_battle_closeout_stat_effect($state,$source,$target,
        pokelar_battle_live_pokemon($pdo,$state,$source,$user),pokelar_battle_live_pokemon($pdo,$state,$target,$card),$stats);
    if ($type) {
        $types=pokelar_battle_type_list($user['types'] ?? '');
        if ($type==='copy') $types=pokelar_battle_type_list($card['types'] ?? '');
        elseif ($type==='randomPrimary') {
            $options=array_values(array_diff(array_keys(pokelar_type_chart()),$types));
            $types[0]=$options[array_rand($options)];
        } else {
            $lost=$type==='dropFire' ? 'fire' : 'electric';
            $types=array_diff($types,[$lost]);
            $state['closeout'][$id]['powerZero'][$lost]=true;
        }
        $state['moveTypeChanges'][$id]=['replace'=>implode('/',$types),'allowTypeless'=>true];
    }
    if (in_array($mode,['willOne','willThree'],true)) {
        $will=pokelar_battle_vitals($pdo,$target,true,$state)['willCurrent'] ?? 0;
        $after=$mode==='willOne' ? min(1,$will) : max(0,$will-3);
        pokelar_battle_write_vitals($pdo,$state,$target,null,$after);
        if ($mode==='willOne') unset($state['will'][$target['key']]);
        $notes[]='Volontà residua: '.$after;
    }
    if (in_array($mode,['extraDodges','minimize'],true)) $state['closeout'][$id]['extraDodges']=true;
    if ($mode==='minimize') {
        $state['closeout'][$id]['minimized']=true;
        $state['closeout'][$id]['halfWeight']=true;
    }
    if ($mode==='autotomize') {
        $state['closeout'][$id]['halfWeight']=true;
        pokelar_battle_stat_move($pdo,$state,$rules,$source,$source,['dex',2,true,'Destrezza',0],$roller);
    }
    if ($mode==='perish') $state['closeout'][$other]['perishAt'] ??= $round+3;
    if ($mode==='foresight') $state['closeout'][$other]['identifiedBy'][$id]=true;
    if ($mode==='endure') $state['closeout'][$id]['endure']=['round'=>$round,'consumedTurn'=>null];
    if ($mode==='present' && $card['hpCurrent']>0) {
        $die=pokelar_battle_closeout_die(1,$roller,$rules['name_it']);
        if ($die['faces'][0]>=4) pokelar_battle_field_heal($pdo,$state,$target,2);
        else pokelar_battle_apply_hp($pdo,$other,-2,$state);
    }
    if ($mode==='lifeDew' && ($state['closeout'][$id]['lifeDewUntil'] ?? 0)<$round) {
        pokelar_battle_field_spend($pdo,$state,$source);
        $state['closeout'][$id]['lifeDewUntil']=$round+3;
        foreach ($state['participants'] as $ally) {
            if ($ally['team']===$source['team'] && !empty($ally['active']) && !empty($ally['pokemonId'])) {
                $state['closeout'][$ally['pokemonId']]['lifeDew'] ??= $round+3;
            }
        }
    }
    if ($mode==='pollen' && $source['team']===$target['team']) {
        pokelar_battle_field_spend($pdo,$state,$source);
        pokelar_battle_field_heal($pdo,$state,$target,2);
    }
    if ($mode==='nightmare') $state['closeout'][$other]['nightmare']=true;
    if ($mode==='powder') $state['closeout'][$other]['powder']=true;
    if ($mode==='rage') $state['closeout'][$id]['rageRound']=$round;
    if ($mode==='grudge') {
        pokelar_battle_write_vitals($pdo,$state,$target,null,0);
        unset($state['will'][$target['key']]);
        $state['closeout'][$other]['grudgeDifficulty']=1;
        pokelar_battle_closeout_sacrifice($pdo,$state,$source);
    }
    if ($mode==='curse') {
        if (!pokelar_battle_has_type($user,'ghost')) throw new DomainException('Questa versione di Maledizione richiede il tipo Spettro.');
        $pool=intdiv($user['hpCurrent'],2);
        if ($pool) {
            $damage=pokelar_battle_closeout_die($pool,$roller,$rules['name_it'])['successes'];
            if ($damage) pokelar_battle_apply_hp($pdo,$id,-$damage,$state,false);
        }
        $state['closeout'][$other]['curse']=true;
    }
    if ($mode==='conversion2') {
        $last=$state['closeout'][$id]['lastIncomingType'] ?? '';
        $types=array_keys(array_filter(pokelar_type_chart(),static fn(array $type): bool => in_array($last,$type['resist'],true)));
        if (!$types) throw new DomainException('Conversione2 richiede una mossa subita con un tipo resistibile.');
        $old=pokelar_battle_type_list($user['types'] ?? '');
        $old[0]=$types[array_rand($types)];
        $state['moveTypeChanges'][$id]=['replace'=>implode('/',array_unique($old))];
    }
    if ($mode==='electrify') $state['closeout'][$other]['electrify']=true;
    if ($mode==='lockOn') $state['closeout'][$id]['lockOn']=true;
    if ($mode==='mindReader') $state['closeout'][$id]['mindReader'][$other]=true;
    if ($mode==='laserFocus') $state['closeout'][$id]['laserFocus']=true;
    if ($mode==='glaive') $state['closeout'][$id]['glaive']=true;
    if ($mode==='destiny') $state['closeout'][$id]['destiny']=$round;
    if ($mode==='miracleEye') $state['closeout'][$id]['miracleEye']=true;
    if ($mode==='clearEvade') unset($state['closeout'][$other]['extraDodges'],$state['closeout'][$other]['minimized']);
    if ($mode==='uproar') {
        $state['closeoutField']['uproar']=$round;
        foreach ($state['participants'] as $member) {
            if (!empty($member['active']) && !empty($member['pokemonId'])) pokelar_battle_v6_cure($pdo,$state,$member,'sleep');
        }
    }
    if ($mode==='jealousy' && (pokelar_battle_live_pokemon($pdo,$state,$target,$card)['_battleRaisedAttributes'] ?? 0)>0) {
        pokelar_battle_extra_status($pdo,$state,['id'=>$rules['id'] ?? 0],$target,$source,[POKELAR_BATTLE_CONDITIONS['burn'][0],0],$roller,$rules);
    }
    if ($mode==='venomDrench') {
        $state['closeout'][$other]['venomDrench']=['round'=>$round,'source'=>$source['key'],'rules'=>$rules];
        pokelar_battle_closeout_venom($pdo,$state,$target,$card);
    }
    if ($mode==='randomBoost' || $mode==='minimumStat') {
        $labels=['str'=>'Forza','dex'=>'Destrezza','spe'=>'Speciale','defense'=>'Difesa','specialDefense'=>'Difesa speciale',
            'accuracyDice'=>'Precisione','evasion'=>'Schivata'];
        $key=$source['key'];
        if ($mode==='randomBoost') {
            $prior=$state['closeout'][$id]['randomBoost'] ?? null;
            if ($prior && ($state['statEffects'][$key][$prior]['up']['source'] ?? '')===$rules['name_it']) {
                unset($state['statEffects'][$key][$prior]['up']);
            }
            $stat=array_rand($labels);
            $state['closeout'][$id]['randomBoost']=$stat;
        } else {
            unset($labels['accuracyDice'],$labels['evasion']);
            $labels+=['vit'=>'Vitalità','ins'=>'Intuito','tough'=>'Grinta','cool'=>'Classe','beauty'=>'Bellezza','cute'=>'Grazia','clever'=>'Acume'];
            $live=pokelar_battle_live_pokemon($pdo,$state,$source,$user);
            $scores=array_intersect_key($live['stats']+$live['derived']+($live['socialStats'] ?? []),$labels);
            if (!$scores || max($scores)>=6) return $notes;
            asort($scores);
            $stat=array_key_first($scores);
        }
        pokelar_battle_stat_move($pdo,$state,$rules,$source,$source,[$stat,$mode==='randomBoost' ? 1 : 2,true,$labels[$stat],0],$roller);
    }
    if ($mode==='transform') pokelar_battle_imposter($pdo,$state,$source,$user,$target['key'],false);
    if ($mode==='grounded') $state['closeout'][$other]['grounded']=true;
    if ($mode==='airborne') $state['closeout'][$other]['airborne']=true;
    if ($mode==='noDodge') $state['closeout'][$other]['noDodge']=true;
    if ($mode==='airborneNoDodge') {
        $until=$state['closeout'][$other]['airborneUntil'] ?? 0;
        if ($until<$round) $state['closeout'][$other]['airborneUntil']=$round+1;
    }
    if ($mode==='fireWeakness') {
        $state['closeout'][$other]['fireWeakness']=true;
        pokelar_battle_stat_move($pdo,$state,$rules,$source,$target,['dex',-1,false,'Destrezza',0],$roller);
    }
    if ($mode==='growth') {
        $amount=in_array(pokelar_battle_weather($state,$user),['sole-cocente','desertico'],true) ? 2 : 1;
        foreach (['str'=>'Forza','spe'=>'Speciale'] as $stat=>$label) {
            pokelar_battle_stat_move($pdo,$state,$rules,$source,$source,[$stat,$amount,true,$label,0],$roller);
        }
    }
    if ($mode==='statPenalty' || ($mode==='strengthKo' && $card['hpCurrent']<=0)) {
        $penalty=$mode==='statPenalty';
        pokelar_battle_stat_move($pdo,$state,$rules,$source,$penalty ? $target : $source,
            [$penalty ? 'accuracySuccesses' : 'str',$penalty ? -5 : 2,!$penalty,$penalty ? 'Precisione' : 'Forza',0],$roller);
    }
    if ($mode==='clearBurn') foreach (['burn','majorBurn','severeBurn'] as $burn) pokelar_battle_v6_cure($pdo,$state,$target,$burn);
    if ($mode==='chargeElectric') $state['closeout'][$id]['electricCharge']=true;
    if ($mode==='normalElectric') $state['closeout'][$id]['normalElectric']=true;
    if (in_array($mode,['halfHpPower','halfHpAll'],true)) {
        $pool=intdiv($mode==='halfHpAll' ? $user['hpMax'] : $user['hpCurrent'],2);
        if ($pool) {
            $damage=pokelar_battle_closeout_die($pool,$roller,$rules['name_it'])['successes'];
            if ($damage) pokelar_battle_apply_hp($pdo,$id,-$damage,$state,false);
        }
        $changes=$mode==='halfHpPower' ? ['str'=>'Forza'] :
            ['str'=>'Forza','dex'=>'Destrezza','spe'=>'Speciale','defense'=>'Difesa','specialDefense'=>'Difesa speciale'];
        foreach ($changes as $stat=>$label) pokelar_battle_stat_move($pdo,$state,$rules,$source,$source,
            [$stat,$mode==='halfHpPower' ? 3 : 1,true,$label,0],$roller);
    }
    if ($mode==='transferConditions') {
        foreach (POKELAR_V6_AILMENTS as $status) {
            $present=array_map('pokelar_battle_status_key',pokelar_battle_statuses($user['statusCondition']));
            if (!in_array($status,$present,true)) continue;
            $result=pokelar_battle_extra_status($pdo,$state,['id'=>$rules['id'] ?? 0],$target,$source,
                [POKELAR_BATTLE_CONDITIONS[$status][0],0],$roller,$rules);
            if (!empty($result['applied'])) pokelar_battle_v6_cure($pdo,$state,$source,$status);
        }
    }
    return $notes;
}

function pokelar_battle_closeout_dice(array $state,array $source,array $rules,array $move,array $card=[]): int
{
    $round=$state['round'];
    $effects=$state['closeout'][$source['pokemonId'] ?? 0] ?? [];
    $fusion=static function(string $slug) use ($state,$round): bool {
        foreach ($state['closeout'] ?? [] as $record) if (($record['attempted'][$slug] ?? 0)===$round) return true;
        return false;
    };
    $allies=array_filter($state['closeoutFaints'][$source['team'] ?? ''] ?? [],static fn(array $faint): bool =>
        $faint['id']!==($source['pokemonId'] ?? 0));
    $recent=array_filter($allies,static fn(array $faint): bool => $faint['round']>=$round-1 &&
        empty($effects['retaliated'][$faint['id']]));
    $dice=match(pokelar_battle_closeout_mode($rules,'closeoutDice')) {
        'firstAction'=>($effects['actionRound'] ?? 0)!==$round ? 2 : 0,
        'lastMiss'=>!empty($effects['lastMiss']) ? 2 : 0,
        'fusionFire'=>$fusion('fusion-flare') ? 4 : 0,
        'fusionElectric'=>$fusion('fusion-bolt') ? 4 : 0,
        'misty'=>pokelar_battle_terrain_type($state)==='fairy' ? 4 : 0,
        'lastRespects'=>min(8,2*count($allies)),
        'retaliate'=>$recent ? min(5,(int)($card['loyalty'] ?? 0)) : 0,
        'lashOut'=>($effects['loweredRound'] ?? 0)===$round ? 3 : 0,
        'synchronized'=>!empty($move['closeoutSynchronized']) ? 3 : 0,
        'echo'=>min(8,1+($effects['echo'] ?? 0)),
        'psychic'=>pokelar_battle_terrain_type($state)==='psychic' ? 2 : 0,
        default=>0,
    };
    if ((!empty($effects['electricCharge']) || !empty($move['closeoutElectricCharge'])) && pokelar_type_key((string)($move['type'] ?? ''))==='electric') $dice+=2;
    return $dice;
}

function pokelar_battle_closeout_round(PDO $pdo,array &$state,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped closeout requires context lock');
        // Venom Drench uses the unconverted stat-move pipeline.
        foreach($state['participants'] as $member)
            if(isset($state['closeout'][$member['pokemonId']??0]['venomDrench']))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    $results=[];
    foreach ($state['participants'] as $member) {
        $id=$member['pokemonId'] ?? 0;
        if (!$id || !isset($state['closeout'][$id])) continue;
        pokelar_battle_closeout_end_fury($pdo,$state,$member,$scope);
        $effects=&$state['closeout'][$id];
        $round=$state['round'];
        if (!empty($effects['perishAt']) && empty($member['active'])) unset($effects['perishAt']);
        if (($effects['perishAt'] ?? 0)===$round+1) {
            $results[]=['name'=>'Ultimocanto','key'=>$member['key'],'applied'=>pokelar_battle_closeout_sacrifice($pdo,$state,$member,$scope)];
            unset($effects['perishAt']);
        }
        if (isset($effects['venomDrench'])) {
            $card=pokelar_battle_card($pdo,$state,$id,$scope);
            if ($card) pokelar_battle_closeout_venom($pdo,$state,$member,$card);
            unset($effects['venomDrench']);
        }
        if (!empty($effects['grudgeDifficulty']) && !empty($member['active'])) {
            $card=pokelar_battle_card($pdo,$state,$id,$scope);
            if (($card['hpCurrent'] ?? 0)>0) {
                $roll=pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,(int)($card['loyalty'] ?? 0)),
                    'difficulty'=>$effects['grudgeDifficulty'],'formula'=>'Rancore · Lealtà']);
                $result=['name'=>'Rancore','key'=>$member['key'],'roll'=>$roll];
                if (!$roll['passed']) {
                    $result['applied']=pokelar_battle_closeout_sacrifice($pdo,$state,$member,$scope);
                    unset($effects['grudgeDifficulty']);
                } else $effects['grudgeDifficulty']++;
                $results[]=$result;
            }
        }
        if (isset($effects['lifeDew']) && $effects['lifeDew']>=$round && !empty($member['active'])) {
            $results[]=['name'=>'Goccia Vitale','key'=>$member['key'],'applied'=>pokelar_battle_field_heal($pdo,$state,$member,1,$scope)];
        }
        if (($effects['lifeDew'] ?? 0)<=$round) unset($effects['lifeDew']);
        unset($effects);
    }
    return $results;
}

function pokelar_battle_closeout_pool(array $state,array $rules,array $user,array $target): ?int
{
    $mode=pokelar_battle_closeout_mode($rules,'closeoutPool');
    return match ($mode) {
        'targetCurrentPlusFour'=>isset($target['hpCurrent']) ? $target['hpCurrent']+4 : null,
        'targetMax'=>$target['hpMax'] ?? null,
        'endeavor'=>isset($target['hpMax'],$user['hpCurrent']) ? min(10,max(0,$target['hpMax']-$user['hpCurrent'])) : null,
        'lastPhysical','lastSpecial','lastDamage'=>pokelar_battle_closeout_counter_pool(
            $state['closeout'][$user['dbId'] ?? 0]['incoming'][$target['dbId'] ?? 0] ?? [],$mode),
        default=>null,
    };
}

function pokelar_battle_closeout_counter_pool(array $last,string $mode): ?int
{
    if (!isset($last['pool']) || ($mode==='lastPhysical' && $last['special']) ||
        ($mode==='lastSpecial' && !$last['special'])) return null;
    return $last['pool']+2;
}

function pokelar_battle_closeout_venom(PDO $pdo,array &$state,array $member,array $card): void
{
    $record=$state['closeout'][$member['pokemonId']]['venomDrench'] ?? [];
    if (($record['round'] ?? 0)!==$state['round'] || !array_intersect(['poison','toxic'],
        array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'])))) return;
    unset($state['closeout'][$member['pokemonId']]['venomDrench']);
    foreach (['str'=>'Forza','spe'=>'Speciale','dex'=>'Destrezza'] as $stat=>$label) {
        pokelar_battle_stat_move($pdo,$state,$record['rules'],$state['participants'][$record['source']],$member,[$stat,-1,false,$label,0]);
    }
}

function pokelar_battle_closeout_end_fury(PDO $pdo,array &$state,array $member,?string $scope=null): void
{
    $id = $member['pokemonId'] ?? 0;
    $fury = $state['closeout'][$id]['fury'] ?? null;
    if($scope!==null&&($fury||!empty($state['closeout'][$id]['furyAttempts']))){
        if(($state['participants'][$member['key']]??null)!==$member||empty($member['active']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope);
    }
    unset($state['closeout'][$id]['fury'],$state['closeout'][$id]['furyAttempts'],$state['closeout'][$id]['furyAttemptMove']);
    if (!$fury) return;
    $state['closeout'][$id]['furyEnded'][$fury] = $state['round'];
    $card = pokelar_battle_card($pdo,$state,$id,$scope);
    if (($card['hpCurrent'] ?? 0)>0 && !pokelar_battle_new_condition_blocked($state,$card,'confusion')) {
        pokelar_battle_edit_condition($pdo,$state,$member,['condition'=>'confusion'],'Furia',$member['key'],false,$scope);
    }
}

function pokelar_battle_closeout_fury_use(PDO $pdo,array &$state,array $member,array $rules,bool $clash,bool $accuracyPassed,?string $scope=null): void
{
    if($scope!==null){
        if(($state['participants'][$member['key']]??null)!==$member||empty($member['active']))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope);
    }
    $chain = &$state['closeout'][$member['pokemonId']];
    $slug = $rules['slug'];
    if ($clash && ($chain['fury'] ?? null)!==$slug) return;
    if (($chain['furyAttemptMove'] ?? null)!==$slug) $chain['furyAttempts'] = 0;
    $chain['furyAttemptMove'] = $slug;
    if (!$clash && $accuracyPassed) $chain['fury'] = $slug;
    $chain['furyAttempts'] = ($chain['furyAttempts'] ?? 0)+1;
    if ($chain['furyAttempts']>=3) pokelar_battle_closeout_end_fury($pdo,$state,$member,$scope);
}

function pokelar_battle_closeout_start_round(PDO $pdo,array &$state,?string $scope=null): array
{
    $results=[];
    foreach ($state['closeoutDelayed'] ?? [] as $key=>$effect) {
        if ($effect['round']>$state['round']) continue;
        unset($state['closeoutDelayed'][$key]);
        $member=$state['participants'][$effect['target']] ?? [];
        if (empty($member['active']) || $member['pokemonId']!==$effect['id']) {
            $choices=array_filter($state['participants'],static fn(array $other): bool =>
                !empty($other['active']) && !empty($other['pokemonId']) && $other['team']===$effect['team']);
            $choices=array_filter($choices,static fn(array $other): bool =>
                (pokelar_battle_vitals($pdo,$other,false,$state,$scope)['hpCurrent'] ?? 0)>0);
            $member=reset($choices) ?: [];
        }
        if (!$member || !$effect['damage']) continue;
        $results[]=['name'=>$effect['name'],'key'=>$member['key'],'applied'=>pokelar_battle_apply_hp($pdo,
            $member['pokemonId'],-$effect['damage'],$state,false,$effect['lethal'],false,0,null,$scope)];
    }
    return $results;
}

function pokelar_battle_closeout_partner(array $state,array $member): ?string
{
    foreach ($state['pending'] as $id=>$action) {
        $other=$state['participants'][$action['key']] ?? [];
        if ($action['key']!==$member['key'] && ($other['team'] ?? null)===$member['team'] &&
            !empty($action['move']['closeoutRound']) && empty($action['move']['closeoutSynchronized']) &&
            empty($action['damageByTarget'])) return $id;
    }
    return null;
}

function pokelar_battle_closeout_arm(array &$state,array $source,array $pending,string $mode): void
{
    $state['closeout'][$source['pokemonId']]['heldMove'] ??= ['mode'=>$mode,'pending'=>$pending,
        'generation'=>$state['combatEffects'][$source['key']]['switchGeneration'] ?? 0,'hits'=>0,'loss'=>0];
}

function pokelar_battle_closeout_trigger(PDO $pdo,array &$state,array $source,array $victim,array $impact,array $rules,int $loss): void
{
    $id=$victim['pokemonId'];
    $record=$state['closeout'][$id]['heldMove'] ?? null;
    if (!$record || pokelar_battle_is_support($impact['move']) || $impact['id']===$record['pending']['id']) return;
    if (($state['combatEffects'][$victim['key']]['switchGeneration'] ?? 0)!==$record['generation']) {
        unset($state['closeout'][$id]['heldMove']);
        return;
    }
    if ($record['mode']==='shellTrap') {
        $attacker=pokelar_battle_card($pdo,$state,$source['pokemonId']) ?? [];
        if (!pokelar_battle_is_close_physical($impact['move'],$rules,$attacker)) return;
    } else {
        $record['hits']++;
        $record['loss']+=$loss;
        $state['closeout'][$id]['heldMove']=$record;
        if ($record['hits']<2) return;
    }
    unset($state['closeout'][$id]['heldMove']);
    if (($fresh=pokelar_battle_vitals($pdo,$victim,false,$state)) && $fresh['hpCurrent']>0) {
        $pending=$record['pending'];
        $chosen=$state['participants'][$pending['targets'][0] ?? ''] ?? [];
        if (empty($chosen['active']) || (pokelar_battle_vitals($pdo,$chosen,false,$state)['hpCurrent'] ?? 0)<=0) {
            $chosen=$source;
        }
        $pending['targets']=$pending['originalTargets']=[$chosen['key']];
        unset($pending['responseByTarget'],$pending['responsesByTarget'],$pending['move']['closeoutPreparation'],$pending['reactionTo']);
        $pending['move']=pokelar_battle_catalog_move($pending['move'],pokelar_battle_move_rules($pdo,$pending['move']));
        $pending['move']['closeoutRelease']=true;
        if ($record['mode']==='bide') $pending['move']['closeoutBidePool']=min(100,2*$record['loss']);
        $pending['counted']=true;
        $pending['accuracyLocked']=true;
        $state['pending'][$pending['id'].'-rilascio']=array_replace($pending,['id'=>$pending['id'].'-rilascio']);
    }
}

function pokelar_battle_closeout_encore(PDO $pdo,array &$state,int $battleId,array $target): bool
{
    $record=&$state['closeout'][$target['pokemonId']]['encore'];
    if (($record['round'] ?? 0)===$state['round']) return true;
    $sequence=[];
    foreach (pokelar_battle_round_events($pdo,$battleId,['round'=>$state['round']-1]) as $event) {
        if (($event['key'] ?? null)!==$target['key'] || empty($event['countsAction']) || ($event['decision'] ?? '')==='cancel') continue;
        $sequence[]=['kind'=>$event['actionKind'],'move'=>$event['actionMoveId'] ?? null,'reaction'=>!empty($event['actionReaction'])];
    }
    if (!$sequence) return false;
    $record=['round'=>$state['round'],'sequence'=>$sequence];
    return true;
}

function pokelar_battle_closeout_enforce_encore(array $state,array $member,string $kind,?int $move,mixed $reaction,bool $override): bool
{
    $record=$state['closeout'][$member['pokemonId'] ?? 0]['encore'] ?? [];
    if (($record['round'] ?? 0)!==$state['round'] || empty($record['sequence'][0])) return false;
    if ($kind==='noDefense') return false;
    if ($override) return true;
    $next=$record['sequence'][0];
    if ([$kind,$move,(bool)$reaction]!==[$next['kind'],$next['move'],$next['reaction']]) {
        throw new DomainException('Ripeti impone la prossima azione del round precedente. Il Master può annotare un’azione divenuta impossibile.');
    }
    return true;
}

function pokelar_battle_closeout_sleep_options(PDO $pdo,array $state,array $member,array $card,array $rules,?string $scope=null): array
{
    $moves=array_values(array_filter($card['moves'] ?? [],static fn(array $move): bool =>
        !empty($move['isLearned']) && (int)($move['moveId'] ?? $move['id'])!==(int)$rules['id']));
    $enemies=array_filter($state['participants'],static fn(array $target): bool =>
        !empty($target['active']) && !empty($target['pokemonId']) && $target['team']!==$member['team']);
    $enemies=array_filter($enemies,static fn(array $target): bool => (pokelar_battle_vitals($pdo,$target,false,$state,$scope)['hpCurrent'] ?? 0)>0);
    if (!$moves || !$enemies) throw new DomainException('Sonnolalia richiede una mossa conosciuta e un nemico disponibile.');
    $move=$moves[array_rand($moves)];
    return ['move'=>$move['name'],'target'=>$enemies[array_rand($enemies)]['name']];
}
