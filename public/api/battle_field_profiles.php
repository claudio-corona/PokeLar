<?php
declare(strict_types=1);

function pokelar_battle_field_preset_catalog(): array
{
    static $catalog;
    return $catalog ??= array_column(json_decode(file_get_contents(__DIR__.'/battle-field-presets.json'),true,512,JSON_THROW_ON_ERROR),null,'id');
}

// Administrative climate changes use the same singleton setters as moves.
// Reapplying an identical active effect never renews its duration or changes
// its visibility. Removing it also clears stale legacy duplicates.
function pokelar_battle_manual_climate(PDO $pdo,array &$state,array $body): array
{
    $kind=$body['kind'] ?? '';
    if (!in_array($kind,['Meteo','Terreno'],true)) throw new DomainException('Categoria climatica non valida.');
    $catalog=pokelar_battle_field_preset_catalog();
    $preset=$body['presetId'] ?? null;
    if ($preset===null) {
        $slug=pokelar_slug(pokelar_battle_text($body['name'] ?? '',120));
        foreach ($catalog as $id=>$row) if ($row['category']===$kind &&
            ($slug===pokelar_slug($row['label']) || in_array($slug,$row['aliases'],true))) {$preset=$id;break;}
    }
    $row=is_string($preset) ? ($catalog[$preset] ?? null) : null;
    if (!$row || $row['category']!==$kind) throw new DomainException('Scegli un meteo o terreno dal catalogo.');
    $rounds=isset($body['rounds']) ? pokelar_battle_int($body['rounds'],1,100) : null;
    $secret=!empty($body['secret']);
    $name=$row['label'];
    $key=$kind==='Meteo' ? 'managed-weather' : 'managed-terrain';
    $existing=null;
    foreach (array_reverse($state['effects'] ?? [],true) as $record) {
        if (($record['kind'] ?? '')===$kind) {$existing=$record;break;}
    }
    if (!empty($state['terrainSuppressed']) || ($kind==='Meteo' && !empty($state['airLock'])))
        throw new DomainException('Le condizioni attuali impediscono di attivare questo effetto.');
    if ($existing && pokelar_slug($existing['name'])===pokelar_slug($name)) {
        foreach ($state['effects'] as $id=>$record) if (($record['kind'] ?? '')===$kind) unset($state['effects'][$id]);
        $existing['key']=$key;
        $state['effects'][$key]=$existing;
        return ['label'=>'Effetto già attivo: durata e visibilità invariate','public'=>false];
    }
    if ($kind==='Meteo') {
        if (!pokelar_battle_set_weather($state,$name,$rounds,null))
            throw new DomainException('Il meteo esistente impedisce l’attivazione.');
    } else {
        $heal=$preset==='terrain-grass' && ($body['terrainHealing'] ?? false)===true;
        $team=$heal ? pokelar_battle_text($body['team'] ?? '',40) : '';
        if ($heal && ($team==='' || !in_array($team,array_column($state['participants'],'team'),true)))
            throw new DomainException('Seleziona il lato beneficiario di Campo Erboso.');
        pokelar_battle_set_terrain($state,$name,$rounds,$team);
        $state['effects'][$key]['healingActive']=$heal;
        pokelar_battle_apply_terrain_conditions($pdo,$state);
    }
    $state['effects'][$key]['secret']=$secret;
    return ['label'=>'Effetto campo registrato','public'=>!$secret];
}

// Guided Master effects configure the existing encounter state without
// pretending that a Pokémon used a move or charging its HP/Will/actions.
function pokelar_battle_manual_preset(PDO $pdo,array &$state,array $body,string $request): array
{
    $id=$body['presetId'] ?? null;
    $preset=is_string($id) ? (pokelar_battle_field_preset_catalog()[$id] ?? null) : null;
    if (!$preset || $preset['category']!==($body['kind'] ?? null)) throw new DomainException('Preset non valido.');
    if (in_array($preset['adapter'],['weather','terrain'],true)) return pokelar_battle_manual_climate($pdo,$state,$body);
    $scope=$body['scope'] ?? '';
    if (!in_array($scope,$preset['scopes'],true)) throw new DomainException('Ambito non valido per questo effetto.');
    $team='';$target=null;
    if ($scope==='team') {
        $team=pokelar_battle_text($body['team'] ?? '',40);
        if ($team==='' || !in_array($team,array_column(array_filter($state['participants'],static fn($p)=>!empty($p['active'])),'team'),true))
            throw new DomainException('Seleziona uno schieramento attivo.');
    } elseif ($scope==='participant') {
        $target=$state['participants'][$body['protectedKey'] ?? ''] ?? null;
        if (!$target || empty($target['active'])) throw new DomainException('Seleziona un partecipante attivo.');
        $team=$target['team'];
    }
    $rounds=isset($body['rounds']) ? pokelar_battle_int($body['rounds'],1,100) : null;
    $secret=!empty($body['secret']);
    $record=['key'=>$request,'kind'=>$preset['category'],'name'=>$preset['label'],'rounds'=>$rounds,
        'team'=>$team,'secret'=>$secret,'presetId'=>$id,'origin'=>'master'];
    if ($target) $record['protectedKey']=$target['key'];
    $manual=false;
    switch ($preset['adapter']) {
        case 'screen':
            $record['key']=$id.':'.$team;
            $record['fieldRule']=['kind'=>'fieldEffect','effect'=>'forceField','categories'=>[$id==='reflect'?'physical':'special'],'reduction'=>1];
            break;
        case 'hazard':
            $record['key']=$id.':'.$team;
            $record['fieldRule']=['kind'=>'fieldEffect','effect'=>'entryHazard','hazard'=>$id];
            break;
        case 'trick-room':
            $record['key']='trick-room';
            $record['fieldRule']=['kind'=>'fieldEffect','effect'=>'initiativeReverse'];
            break;
        case 'substitute':
            if (empty($target['pokemonId']) || pokelar_battle_substitute_key($state,$target)) throw new DomainException('Seleziona un Pokémon attivo senza sostituto.');
            $card=pokelar_battle_card($pdo,$state,$target['pokemonId']);
            if (($card['hpCurrent'] ?? 0)<=0) throw new DomainException('Sostituto richiede un Pokémon cosciente.');
            $live=pokelar_battle_live_pokemon($pdo,$state,$target,$card);
            $record['key']='substitute:'.$target['key'];
            $record['hp']=2;
            $record['targetPokemonId']=$target['pokemonId'];
            $record['defenses']=array_intersect_key($live['derived'],array_flip(['defense','specialDefense']));
            $record['fieldRule']=['kind'=>'substituteDecoy'];
            break;
        case 'block':
            if ($target && empty($target['pokemonId'])) throw new DomainException('Il blocco di ritiro richiede un Pokémon.');
            break;
        case 'protection':
            $record['protectionStage']=$id==='protect-target'?'target':'effect';
            break;
        case 'visibility':
            $record['penalty']=pokelar_battle_int($body['penalty'] ?? 1,1,6);
            break;
        case 'cover':
            if ($id==='cover-full' && empty($target['pokemonId'])) {
                // Trainer cover is owned by COM06: never install a second
                // independent protection or grant a free change of zone.
                if (empty($target['coverRef'])) throw new DomainException('Usa Cerca/Raggiungi copertura per questo Allenatore.');
                $record['kind']='Altro';$record['name']='Riparo integrale · '.$target['coverRef'];
                $manual=true;
            } elseif ($id==='cover-full') {
                $record['name']='Copertura completa';
                $record['protectionStage']='target';
            } else {
                $record['kind']='Altro';$manual=true;
            }
            break;
        case 'annotation':
            $record['kind']='Altro';
            $record['name']=pokelar_battle_text($body['name'] ?? '',120);
            if ($record['name']==='') throw new DomainException('Inserisci l’annotazione.');
            $manual=true;
            break;
        default: throw new DomainException('Preset non disponibile.');
    }
    if (!$manual && !empty($state['terrainSuppressed']) && in_array($preset['adapter'],['screen','hazard','trick-room','substitute','block','protection'],true))
        throw new DomainException('Zeroformazione impedisce questo effetto.');
    if (isset($state['effects'][$record['key']])) throw new DomainException('Effetto già attivo: rimuovilo prima di sostituirlo.');
    $state['effects'][$record['key']]=$record;
    return ['label'=>$manual?'Annotazione campo registrata':'Effetto campo registrato','public'=>!$secret];
}

function pokelar_battle_remove_manual_field(array &$state,string $key): bool
{
    $record=$state['effects'][$key] ?? null;
    if (!$record) return false;
    $kind=$record['kind'] ?? '';
    $public=empty($record['secret']);
    if (in_array($kind,['Meteo','Terreno'],true)) {
        foreach ($state['effects'] as $id=>$effect) if (($effect['kind'] ?? '')===$kind) {
            if (!empty($effect['secret'])) $public=false;
            unset($state['effects'][$id]);
        }
    } else unset($state['effects'][$key]);
    return $public;
}

// V4 uses the encounter's existing effects, turn order and HP/trait pipelines.
function pokelar_battle_field_records(array $state, ?string $effect = null, ?array $member = null): array
{
    if (!empty($state['terrainSuppressed'])) return [];
    return array_filter($state['effects'] ?? [],static function(array $record) use ($effect,$member): bool {
        return isset($record['fieldRule']) && ($effect === null || ($record['fieldRule']['effect'] ?? '') === $effect) &&
            ($member === null || (($record['team'] ?? '') === '' || $record['team'] === $member['team']) &&
                (empty($record['protectedKey']) || $record['protectedKey'] === $member['key']));
    });
}

function pokelar_battle_field_has(array $state, string $effect, ?array $member = null): bool
{
    return (bool)pokelar_battle_field_records($state,$effect,$member);
}

function pokelar_battle_field_choices(array $rules): array
{
    $choices=[];
    foreach (pokelar_battle_mechanics($rules) as $rule) {
        if (isset($rule['requiresEnvironment'])) $choices['environment']='L’ambiente permette questo meteo';
        if (($rule['effect'] ?? '')==='terrain' && ($rule['terrain'] ?? '')==='grass') $choices['healing']='Attiva la cura del lato · 1 Volontà';
        if ($rule['kind']==='leechSeed') $choices['seed']='Attiva Parassiseme · 1 Volontà';
        if ($rule['kind']==='substituteDecoy') $choices['replaceDecoy']='Autorizza sostituzione esca o costo che causa KO';
        if ($rule['kind']==='fieldRemove' && ($rule['scope'] ?? '')==='userAndUserSide') $choices['removeGlobalTerrain']='Conferma rimozione del terreno globale';
        if ($rule['kind']==='initiativePlacement') $choices['placementOverridesRoom']='Conferma precedenza rispetto a Distortozona';
    }
    return $choices;
}

function pokelar_battle_field_spend(PDO $pdo, array &$state, array $source): void
{
    $card=pokelar_battle_vitals($pdo,$source,true,$state);
    if (($card['hpCurrent'] ?? 0)<=0 || ($card['willCurrent'] ?? 0)<1) throw new DomainException('Attivazione di campo: serve 1 punto Volontà e un Pokémon cosciente.');
    pokelar_battle_write_vitals($pdo,$state,$source,null,$card['willCurrent']-1);
    $state['will'][$source['key']]['spentLast']=$card['willCurrent']===1;
}

function pokelar_battle_field_apply(PDO $pdo, array &$state, array $pending, array $rules, array $source, array $target, array $choices=[]): ?string
{
    $messages=[];
    foreach (pokelar_battle_mechanics($rules) as $rule) {
        $kind=$rule['kind'];
        if (!in_array($kind,['fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile','substituteDecoy','initiativePlacement','leechSeed','redirectToAlly'],true)) continue;
        $scope=$rule['scope'] ?? 'battlefield';
        $personal=in_array($scope,['resolvedRecipients','resolved_target'],true) || $kind==='leechSeed';
        $token=($pending['id'] ?? '').':'.$kind.':'.($personal ? $target['key'] : 'action');
        if (isset($state['fieldActions'][$token])) continue;
        if (!empty($state['terrainSuppressed']) && $kind!=='resetBattleModifiers') { $messages[]='Zeroformazione · effetto sospeso'; continue; }
        if ($kind==='fieldEffect') {
            $type=$rule['effect'];
            $team=$scope==='userSide' ? $source['team'] : ($scope==='foeSide' ? $target['team'] : '');
            if ($scope==='foeSide' && $team===$source['team']) throw new DomainException('Seleziona un destinatario del lato avversario.');
            $key=match($type) {
                'weather'=>'managed-weather','terrain'=>'managed-terrain',
                'entryHazard'=>($rule['hazard']).($team!=='' ? ':'.$team : ''),
                'initiativeReverse'=>'trick-room',default=>($rules['slug'].($team!=='' ? ':'.$team : '').($personal ? ':'.$target['key'] : '')),
            };
            if (in_array(pokelar_battle_v6_move($rules),['baddy-bad','glitzy-glow'],true)) {
                $key=(($rule['categories'][0] ?? '')==='physical' ? 'reflect:' : 'light-screen:').$team;
            }
            // Identical effects, including natural permanent weather, never renew.
            $existing=$state['effects'][$key] ?? [];
            $same=$existing && (($existing['fieldRule'] ?? null)===$rule ||
                ($type==='weather' && pokelar_battle_weather($state)===pokelar_battle_field_weather($rule['weather'])) ||
                ($type==='terrain' && pokelar_battle_terrain_type($state)===$rule['terrain']) ||
                in_array($type,['forceField','entryHazard','initiativeReverse'],true));
            if ($same && $type==='terrain' && $rule['terrain']==='grass' && ($choices['healing'] ?? false)===true && ($existing['healingActive'] ?? true)===false) {
                pokelar_battle_field_spend($pdo,$state,$source);
                $state['effects'][$key]['healingActive']=true;$state['effects'][$key]['team']=$team;
            }
            if (!$same) {
                if (isset($rule['requiresEnvironment'])) {
                    $environment=$state['environment'][$rule['requiresEnvironment']] ?? $choices['environment'] ?? null;
                    if ($environment!==true) throw new DomainException('Il Master deve confermare che l’ambiente permetta il meteo.');
                }
                if (!empty($rule['requiresWeather']) && !in_array(pokelar_battle_weather($state),array_map('pokelar_battle_field_weather',$rule['requiresWeather']),true)) {
                    $messages[]='Velaurora richiede neve o grandine';$state['fieldActions'][$token]=true;continue;
                }
                if ($type==='weather') {
                    if (!pokelar_battle_set_weather($state,pokelar_battle_field_weather_name($rule['weather']),$rule['durationRounds'],null)) {
                        $messages[]='Il meteo esistente impedisce l’attivazione';$state['fieldActions'][$token]=true;continue;
                    }
                } elseif ($type==='terrain') {
                    $healing=($rule['terrain']==='grass') && ($choices['healing'] ?? false)===true;
                    if ($healing) pokelar_battle_field_spend($pdo,$state,$source);
                    pokelar_battle_set_terrain($state,match($rule['terrain']) {'electric'=>'Campo Elettrico','grass'=>'Campo Erboso','fairy'=>'Campo Nebbioso','psychic'=>'Campo Psichico'},$rule['durationRounds'],$healing ? $team : '');
                }
                $state['effects'][$key]=array_merge($state['effects'][$key] ?? [],[
                    'key'=>$key,'name'=>$rules['name_it'],'kind'=>match($type) {'weather'=>'Meteo','terrain'=>'Terreno','entryHazard'=>'Pericolo','forceField'=>'Barriera','block'=>'Blocco',default=>'Altro'},
                    'rounds'=>$rule['durationRounds'],'team'=>$type==='terrain' ? ($healing ?? false ? $team : '') : $team,
                    'secret'=>false,'fieldRule'=>$rule,'sourcePokemonId'=>$source['pokemonId'],'installedRound'=>$state['round'],
                ]);
                if ($type==='weather') $state['effects'][$key]['name']=pokelar_battle_field_weather_name($rule['weather']);
                if ($type==='terrain') {
                    $state['effects'][$key]['name']=match($rule['terrain']) {'electric'=>'Campo Elettrico','grass'=>'Campo Erboso','fairy'=>'Campo Nebbioso','psychic'=>'Campo Psichico'};
                    $state['effects'][$key]['healingActive']=$healing ?? false;
                    pokelar_battle_apply_terrain_conditions($pdo,$state);
                }
                if ($personal) $state['effects'][$key]['protectedKey']=$target['key'];
            }
        } elseif ($kind==='fieldRemove') {
            pokelar_battle_field_remove($state,$rule,$source,$target,$choices);
        } elseif ($kind==='fieldSwap') {
            $other=$target['team'];
            if ($other===$source['team']) throw new DomainException('Cambiocampo richiede due lati distinti.');
            $swapped=[];
            foreach ($state['effects'] ?? [] as $id=>$record) {
                $effect=$record['fieldRule']['effect'] ?? match($record['kind'] ?? '') {'Barriera'=>'forceField','Pericolo'=>'entryHazard',default=>''};
                $side=$record['team'] ?? '';
                if (in_array($side,[$source['team'],$other],true) && in_array($effect,['forceField','entryHazard','sideStat','sideTerrainHealing','sidePledge','terrain'],true)) {
                    $newTeam=$side===$source['team'] ? $other : $source['team'];
                    $newId=str_ends_with($id,':'.$side) ? substr($id,0,-strlen($side)).$newTeam : $id;
                    $record['team']=$newTeam;$record['key']=$newId;$swapped[$newId]=$record;unset($state['effects'][$id]);
                }
            }
            $state['effects']=array_merge($state['effects'],$swapped);
        } elseif ($kind==='resetBattleModifiers') {
            $keys=$scope==='battlefield' ? array_keys($state['participants']) : [$target['key']];
            foreach ($keys as $key) {
                foreach (array_keys($state['statEffects'][$key] ?? []) as $stat) if ($rule['stats']==='attributesAndTraits' || in_array($stat,['str','dex','vit','spe','ins'],true)) unset($state['statEffects'][$key][$stat]);
                // Recorded battle bonuses are removed; passive abilities and held items are projected again.
                foreach (['abilityStats','competitive','defiant','speedBoost'] as $field) unset($state['combatEffects'][$key][$field]);
            }
        } elseif ($kind==='shieldProfile') {
            $shield=['round'=>$state['round'],'rule'=>$rule,'name'=>$rules['name_it']];
            $contact=pokelar_battle_mechanics($rules,'shieldContact')[0] ?? null;
            if ($contact) $shield+=['contact'=>$contact,'move'=>$pending['move'],'contactId'=>$pending['id']];
            $state['combatEffects'][$target['key']]['profileShield']=$shield;
        } elseif ($kind==='substituteDecoy') {
            pokelar_battle_create_substitute($pdo,$state,$source,$source,2,2,($choices['replaceDecoy'] ?? false)===true);
        } elseif ($kind==='leechSeed') {
            $card=pokelar_battle_card($pdo,$state,$target['pokemonId']);
            if (($card['hpCurrent'] ?? 0)<=0 || pokelar_battle_has_type($card,'grass')) { $state['fieldActions'][$token]=true;continue; }
            $key='leech-seed:'.$target['key'];
            if (!isset($state['effects'][$key]) && ($choices['seed'] ?? false)===true) {
                pokelar_battle_field_spend($pdo,$state,$source);
                unset($state['combatEffects'][$target['key']]['oozeSeed']);
                $state['effects'][$key]=['key'=>$key,'kind'=>'Altro','name'=>$rules['name_it'],'rounds'=>null,'team'=>$target['team'],'secret'=>false,
                    'protectedKey'=>$target['key'],'targetPokemonId'=>$target['pokemonId'],'sourcePokemonId'=>$source['pokemonId'],'fieldRule'=>$rule];
            }
        } elseif ($kind==='redirectToAlly') {
            if ($source['team']!==$target['team'] || $source['key']===$target['key']) throw new DomainException('Riflettore richiede un alleato.');
            $state['combatEffects'][$target['key']]['redirect']=['round'=>$state['round'],'slug'=>'spotlight'];
        } elseif ($kind==='initiativePlacement') {
            if (isset($state['effects']['trick-room']) && ($choices['placementOverridesRoom'] ?? false)!==true) throw new DomainException('Conferma con il Master la precedenza rispetto a Distortozona.');
            // Restore the previous recipient of this placement before moving the new one.
            foreach ($state['participants'] as &$member) if (($member['fieldPlacement']['position'] ?? '')===$rule['position']) {
                if (array_key_exists('prior',$member['fieldPlacement'])) $member['turnOrder']=$member['fieldPlacement']['prior'];
                else unset($member['turnOrder']);
                unset($member['fieldPlacement']);
            }
            unset($member);
            $member=&$state['participants'][$target['key']];
            $member['fieldPlacement']=['position'=>$rule['position'],'persistOnSwitch'=>$rule['persistOnSwitch']];
            if (isset($member['turnOrder'])) $member['fieldPlacement']['prior']=$member['turnOrder'];
            $member['turnOrder']=$rule['position']==='first' ? -100000 : 100000;unset($member);
        }
        $state['fieldActions'][$token]=true;$messages[]=$rules['name_it'];
    }
    return $messages ? implode(' · ',$messages) : null;
}

function pokelar_battle_field_weather(string $weather): string
{
    return match($weather) {'sun'=>'sole-cocente','rain'=>'pioggia','sandstorm'=>'tempesta-di-sabbia','hail'=>'grandine','snow'=>'neve',default=>$weather};
}
function pokelar_battle_field_weather_name(string $weather): string
{
    return match($weather) {'sun'=>'Sole Cocente','rain'=>'Pioggia','sandstorm'=>'Tempesta di Sabbia','hail'=>'Grandine','snow'=>'Neve',default=>$weather};
}

function pokelar_battle_field_remove(array &$state, array $rule, array $source, array $target, array $choices=[]): void
{
    $scope=$rule['scope'];$remove=$rule['remove'];
    foreach ($state['effects'] ?? [] as $key=>$record) {
        $type=$record['fieldRule']['effect'] ?? match($record['kind'] ?? '') {'Barriera'=>'forceField','Pericolo'=>'entryHazard','Terreno'=>'terrain','Sostituto'=>'substitute',default=>''};
        if (($record['fieldRule']['kind'] ?? '')==='leechSeed') $type='leechSeed';
        if (!in_array($type,$remove,true)) continue;
        if ($scope==='targetSide' && ($record['team'] ?? '')!==$target['team']) continue;
        if ($scope==='userAndUserSide') {
            if (!empty($record['protectedKey']) && $record['protectedKey']!==$source['key']) continue;
            if ($type==='terrain') {
                if (($choices['removeGlobalTerrain'] ?? null)!==true) throw new DomainException('Il Master deve confermare la rimozione del terreno globale.');
            } elseif (($record['team'] ?? '')!==$source['team']) continue;
        }
        unset($state['effects'][$key]);
    }
    if ($scope==='userAndUserSide' && in_array('ongoingDamage',$remove,true)) {
        unset($state['combatEffects'][$source['key']]['ongoingDamage']);
        foreach ($state['effects'] ?? [] as $key=>$record) if (!empty($record['timingBlock']) && ($record['linkedTarget'] ?? '')===$source['key']) unset($state['effects'][$key]);
    }
}

function pokelar_battle_field_cleanup(PDO $pdo, array &$state,?string $scope=null): void
{
    if (!empty($state['sceneEnded'])) {
        foreach ($state['effects'] ?? [] as $key=>$record) if (isset($record['fieldRule'])) unset($state['effects'][$key]);
        unset($state['fieldActions']);
        foreach ($state['participants'] as &$member) if (isset($member['fieldPlacement'])) {
            if (isset($member['fieldPlacement']['prior'])) $member['turnOrder']=$member['fieldPlacement']['prior']; else unset($member['turnOrder']);
            unset($member['fieldPlacement']);
        }
        unset($member);
    }
    foreach ($state['effects'] ?? [] as $key=>$record) {
        $target=$record['protectedKey'] ?? null;
        if (!$target || !isset($record['fieldRule'])) continue;
        $member=$state['participants'][$target] ?? [];
        $card=!empty($member['pokemonId']) ? pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) : null;
        if (empty($member['active']) || ($card['hpCurrent'] ?? 0)<=0 || isset($record['targetPokemonId']) && $record['targetPokemonId']!==$member['pokemonId']) unset($state['effects'][$key]);
    }
    foreach ($state['participants'] as &$member) if (empty($member['active']) && isset($member['fieldPlacement']) && !$member['fieldPlacement']['persistOnSwitch']) {
        if (isset($member['fieldPlacement']['prior'])) $member['turnOrder']=$member['fieldPlacement']['prior']; else unset($member['turnOrder']);
        unset($member['fieldPlacement']);
    }
    unset($member);
}

function pokelar_battle_field_heal(PDO $pdo, array &$state, array $member, int $amount,?string $scope=null): array
{
    $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) ?? [];
    $missing=max(0,($card['hpMax'] ?? 0)-($card['hpCurrent'] ?? 0));
    $normal=$missing-min($missing,$state['combatEffects'][$member['key']]['lethalHp'] ?? 0);
    $amount=($card['hpCurrent'] ?? 0)<=0 ? 0 : min($amount,$normal,pokelar_battle_hp_room($pdo,$state,$member,$card,$scope),max(0,3-($state['healing'][$member['key']] ?? 0)));
    $applied=pokelar_battle_apply_hp($pdo,$member['pokemonId'],$amount,$state,true,false,false,0,null,$scope);
    $state['healing'][$member['key']]=($state['healing'][$member['key']] ?? 0)+max(0,$applied['delta']);
    return $applied;
}

function pokelar_battle_field_tick(PDO $pdo, array &$state, ?callable $roller=null,?string $scope=null): array
{
    pokelar_battle_field_cleanup($pdo,$state,$scope);$results=[];
    foreach (pokelar_battle_field_records($state) as $key=>$record) {
        $rule=$record['fieldRule'];$effect=$rule['effect'] ?? $rule['kind'];
        if ($effect==='terrain' && ($rule['terrain'] ?? '')==='grass' && !empty($record['healingActive']) && ($record['lastTickRound'] ?? null)!==$state['round']) {
            $state['effects'][$key]['lastTickRound']=$state['round'];
            foreach ($state['participants'] as $member) if (!empty($member['active']) && !empty($member['pokemonId']) && $member['team']===$record['team']) $results[]=['name'=>$record['name'],'key'=>$member['key'],'healing'=>pokelar_battle_field_heal($pdo,$state,$member,1,$scope)];
        }
        if (!in_array($effect,['periodicDamage','leechSeed'],true) || ($record['lastTickRound'] ?? null)===$state['round']) continue;
        $state['effects'][$key]['lastTickRound']=$state['round'];
        foreach ($state['participants'] as $member) {
            if (empty($member['active']) || empty($member['pokemonId']) || $effect==='leechSeed' && ($record['targetPokemonId'] ?? null)!==$member['pokemonId']) continue;
            $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0)<=0 || !empty($rule['groundImmuneExempt']) && pokelar_battle_ground_immune($card) ||
                pokelar_battle_has_ability($card,'magic-guard','magicscudo')) continue;
            $move=['type'=>$rule['damageType'],'category'=>'special'];$immunity=null;
            $modifier=$rule['damageType']==='typeless' ? 0 : pokelar_battle_attack_effect($move,$card,[],$immunity);
            if ($modifier===null) continue;
            $roll=$roller ? $roller($rule['damageDice']) : pokelar_battle_roll(['mode'=>'digital','pool'=>$rule['damageDice'],'formula'=>$record['name']]);
            $successes=is_array($roll) ? ($roll['successes'] ?? count(array_filter($roll,static fn($v)=>$v>=4))) : $roll;
            $damage=max(0,(int)$successes+$modifier);
            $impact=pokelar_battle_apply_hp($pdo,$member['pokemonId'],-$damage,$state,true,false,false,0,null,$scope);
            $result=['name'=>$record['name'],'key'=>$member['key'],'applied'=>$impact,'roll'=>$roll];
            if ($effect==='leechSeed') foreach ($state['participants'] as $source) {
                if (empty($source['active']) || ($source['pokemonId'] ?? null)!==$record['sourcePokemonId']) continue;
                $sourceCard=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
                if (($sourceCard['hpCurrent'] ?? 0)<=0) break;
                $actual=max(0,-$impact['delta']);
                $ooze=pokelar_battle_liquid_ooze($pdo,$state,$source,$card,['mechanicsProfile'=>['mechanics'=>[$rule]]],$actual,$scope);
                if ($ooze!==null) $result['liquidOoze']=$ooze;
                else $result['healing']=pokelar_battle_field_heal($pdo,$state,$source,$actual,$scope);
                break;
            }
            $results[]=$result;
        }
    }
    pokelar_battle_field_cleanup($pdo,$state,$scope);
    return $results;
}

function pokelar_battle_profile_shield(array $state, string $key, array $move, array $rules): array
{
    if (!empty($state['terrainSuppressed']) || pokelar_battle_pierces_layer($rules,'shield') || in_array($rules['slug'] ?? '',['feint','sonic-boom'],true)) return ['reduction'=>0,'negate'=>false];
    $record=$state['combatEffects'][$key]['profileShield'] ?? [];
    if (($record['round'] ?? null)!==$state['round']) return ['reduction'=>0,'negate'=>false];
    $rule=$record['rule'];
    $priority=pokelar_battle_has_move_property($rules,'precedenza','priority');
    return ['reduction'=>!empty($rule['damageRequiresPriority']) && !$priority ? 0 : $rule['reduction'],
        'negate'=>!empty($rule['negateAdded']) && (empty($rule['addedRequiresReaction']) || pokelar_battle_reaction_rule($rules)!==null)] +
        (isset($record['contactId']) ? ['contactId'=>$record['contactId']] : []);
}

function pokelar_battle_create_substitute(PDO $pdo, array &$state, array $payer, array $recipient, int $cost=2, int $hp=2, bool $masterExceptional=false): string
{
    $card=pokelar_battle_card($pdo,$state,$payer['pokemonId']);
    if (($card['hpCurrent'] ?? 0)<=0) throw new DomainException('Sostituto richiede un Pokémon cosciente.');
    if ((pokelar_battle_substitute_key($state,$recipient)!==null || $card['hpCurrent']<=$cost) && !$masterExceptional) throw new DomainException('Il Master deve autorizzare il costo che causa KO o la sostituzione dell’esca.');
    $live=pokelar_battle_live_pokemon($pdo,$state,$recipient,pokelar_battle_card($pdo,$state,$recipient['pokemonId']));
    pokelar_battle_apply_hp($pdo,$payer['pokemonId'],-$cost,$state);
    $key='substitute:'.$recipient['key'];
    $state['effects'][$key]=['key'=>$key,'kind'=>'Sostituto','name'=>'Sostituto','team'=>$recipient['team'],'protectedKey'=>$recipient['key'],
        'targetPokemonId'=>$recipient['pokemonId'],'rounds'=>null,'secret'=>false,'hp'=>$hp,'defenses'=>array_intersect_key($live['derived'],array_flip(['defense','specialDefense'])),
        'fieldRule'=>['kind'=>'substituteDecoy']];
    return $key;
}
