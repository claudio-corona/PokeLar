<?php
declare(strict_types=1);

const POKELAR_V6_EVOLUTION = ['bouncy-bubble','zippy-zap','sappy-seed','glitzy-glow','baddy-bad','buzzy-buzz','pika-papow',
    'veevee-volley','sizzly-slide','floaty-fall','freezy-frost','sparkly-swirl','splishy-splash'];

const POKELAR_V6_ENVIRONMENTS = [
    'city'=>['electric','Paralisi'],'city-steel'=>['steel','Paralisi'],
    'plain'=>['grass','Sonno'],'forest'=>['bug','Avvelenamento'],'forest-poison'=>['poison','Avvelenamento'],
    'water'=>['water','str'],'mountain'=>['fighting','Tentennamento'],'mountain-rock'=>['rock','Tentennamento'],
    'desert'=>['fire','burn-choice'],'desert-ground'=>['ground','burn-choice'],'snow'=>['ice','Congelamento'],
    'electric'=>['electric','Paralisi'],'grass'=>['grass','Sonno'],'fairy'=>['fairy','attraction'],'psychic'=>['psychic','Confusione'],
];

// Natural context and actual terrain are different sources. Old terrain
// checkboxes are retained for Master reconciliation, never activate a terrain.
const POKELAR_V6_TERRAINS = ['electric','grass','fairy','psychic'];

function pokelar_battle_v6_natural_ids(array $ids): array
{
    return array_values(array_intersect(array_diff(array_keys(POKELAR_V6_ENVIRONMENTS),POKELAR_V6_TERRAINS),array_filter($ids,'is_string')));
}

function pokelar_battle_v6_environment_view(array $state,bool $master): array
{
    $configured=$state['environment']['v6'] ?? [];
    $natural=pokelar_battle_v6_natural_ids($configured);
    $terrain=pokelar_battle_terrain_type($state);
    if ($terrain!==null && !$master) {
        // Do not fall back to an older public terrain behind a secret one.
        foreach (array_reverse($state['effects'] ?? [],true) as $effect) {
            if (($effect['kind'] ?? '')!=='Terreno') continue;
            if (!empty($effect['secret'])) $terrain=null;
            break;
        }
    }
    $allowed=$natural;
    if ($terrain!==null) $allowed[]=$terrain;
    $result=['v6'=>$natural,'v6Night'=>!empty($state['environment']['v6Night']),
        'allowedV6'=>$allowed,'activeTerrainV6'=>$terrain,'variantsV6'=>POKELAR_V6_ENVIRONMENTS];
    if ($master) $result['legacyTerrainV6']=array_values(array_unique(array_merge(
        $state['environment']['legacyTerrainV6'] ?? [],array_intersect($configured,POKELAR_V6_TERRAINS))));
    return $result;
}

const POKELAR_V6_AILMENTS = ['burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep'];

function pokelar_battle_v6_move(array $rules): string
{
    $configured=pokelar_battle_mechanics($rules,'phaseSix')[0]['move'] ?? '';
    return $configured===($rules['slug'] ?? null) ? $configured : '';
}

function pokelar_battle_v6_evolution(PDO $pdo, array $card, mixed $decision): void
{
    $species=pokelar_progression_species($pdo,isset($card['speciesId']) ? (int)$card['speciesId'] : null);
    $metadata=empty($species['is_custom']) && ($card['species'] ?? null)===($species['name'] ?? '') ?
        pokelar_json_decode_array($species['evolution_json'] ?? null) : [];
    $final=$metadata['isFinal'] ?? null;
    if (($metadata['hasEvolution'] ?? null)===false) $final=true;
    if (!is_bool($final)) $final=match($decision) {
        'not-final'=>false,'final'=>true,default=>throw new DomainException('Manca lo stadio evolutivo verificato. Il Master deve indicare se questo Pokémon è allo stadio finale.'),
    };
    if ($final) throw new DomainException('Questa mossa richiede un Pokémon che possa ancora evolversi.');
}

function pokelar_battle_v6_prepare(PDO $pdo, array $state, array $source, array $card, array $move, array $rules, array $targets, array $body, bool $master, bool $release,?string $scope=null): array
{
    $slug=pokelar_battle_v6_move($rules);
    if ($slug==='') return $move;
    if (in_array($slug,POKELAR_V6_EVOLUTION,true)) pokelar_battle_v6_evolution($pdo,$card,$master ? ($body['evolutionStage'] ?? null) : null);
    if (in_array($slug,['spit-up','swallow'],true) && empty($state['combatEffects'][$source['key']]['stockpile'])) {
        throw new DomainException('Questa mossa richiede un Accumulo riuscito.');
    }
    if (in_array($slug,['secret-power','nature-s-power'],true)) {
        $environment=$body['environment'] ?? null;
        $allowed=pokelar_battle_v6_environment_view($state,$master)['allowedV6'];
        if (!is_string($environment) || !isset(POKELAR_V6_ENVIRONMENTS[$environment]) ||
            (!in_array($environment,$allowed,true) && !$master)) throw new DomainException('Scegli un ambiente o terreno disponibile confermato dal Master.');
        $move['v6Environment']=$environment;
    }
    if ($slug==='sky-drop' && !$release) {
        $target=$state['participants'][$targets[0] ?? ''] ?? [];
        $recipient=empty($target['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope) ?? []);
        $recipient=$recipient ? pokelar_battle_combat_type($state,$target['key'],$recipient) : [];
        if (!$recipient || pokelar_battle_has_type($recipient,'flying')) throw new DomainException('Cadutalibera richiede un bersaglio non Volante.');
        $str=$card['stats']['str'] ?? null;
        $limits=[1=>18,45,113,181,294,362,408,453,544,680];
        $weight=$recipient['weightKg'] ?? null;
        $athletics=pokelar_battle_formula_pool('Atletica',$card);
        if ($str!==null && isset($limits[$str]) && is_numeric($weight) && $weight>($limits[$str]+4*$athletics)) throw new DomainException('Il bersaglio è troppo pesante per Cadutalibera.');
        if (($str===null || !isset($limits[$str]) || !is_numeric($weight) || pokelar_battle_pain($card)>0 ||
            empty($recipient['speciesId'])) && (!$master || ($body['carryAllowed'] ?? null)!==true)) {
            throw new DomainException('Il Master deve confermare la capacità di trasporto.');
        }
    }
    if ($slug==='shadow-force' && (!pokelar_table_exists($pdo,'battle_shadow_wounds') || pokelar_battle_campaign_hour($pdo,$scope)===null)) {
        throw new DomainException('Oscurotuffo richiede tempo di campagna inizializzato e archivio delle ferite.');
    }
    return $move;
}

function pokelar_battle_v6_heal(PDO $pdo, array &$state, array $member, int $amount, bool $complete=false, bool $revive=false,?string $scope=null): array
{
    if (!$complete && !$revive) return pokelar_battle_field_heal($pdo,$state,$member,$amount,$scope);
    $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
    if (!$card || (!$revive && $card['hpCurrent']<=0)) return [];
    $applied=pokelar_battle_apply_hp($pdo,$member['pokemonId'],min($amount,pokelar_battle_hp_room($pdo,$state,$member,$card,$scope)),$state,true,false,false,0,null,$scope);
    if ($applied['delta']>0) $state['healing'][$member['key']]=max(3,$state['healing'][$member['key']] ?? 0);
    return $applied;
}

function pokelar_battle_v6_cure(PDO $pdo, array &$state, array $member, ?string $selected=null, bool $all=false): int
{
    $card=pokelar_battle_card($pdo,$state,$member['pokemonId']);
    if (!$card) return 0;
    $removed=0;
    foreach (pokelar_battle_statuses($card['statusCondition']) as $condition) {
        $kind=pokelar_battle_status_key($condition);
        if (!$all && !in_array($kind,POKELAR_V6_AILMENTS,true) || $selected!==null && $kind!==$selected) continue;
        if ($kind==='') continue;
        pokelar_battle_remove_condition($pdo,$state,$member,$card,$kind);
        $card=pokelar_battle_card($pdo,$state,$member['pokemonId']);
        $removed++;
    }
    return $removed;
}

function pokelar_battle_v6_choice(array $state, array $source, mixed $key, bool $ally, bool $active=true): array
{
    $target=is_string($key) ? ($state['participants'][$key] ?? []) : [];
    if (empty($target['pokemonId']) || $active && empty($target['active']) || ($target['team']===$source['team'])!==$ally) {
        throw new DomainException('Scegli un destinatario valido per l’effetto.');
    }
    return $target;
}

function pokelar_battle_v6_mark_action(array &$state, string $action): bool
{
    if (isset($state['v6Actions'][$action])) return false;
    $state['v6Actions'][$action]=true;
    return true;
}

function pokelar_battle_v6_apply(PDO $pdo, array &$state, array $pending, array $rules, array $source, array $target, array $body, array &$entry, ?callable $roller): void
{
    $slug=pokelar_battle_v6_move($rules);
    if ($slug==='') return;
    $key=$source['key'];$targetKey=$target['key'];$action=$pending['id'];
    $user=pokelar_battle_card($pdo,$state,$source['pokemonId']);
    $victim=pokelar_battle_card($pdo,$state,$target['pokemonId']);
    $activate=($body['activateHealing'] ?? false)===true;
    $thief=$state['participants'][$pending['v6StolenHeal'] ?? ''] ?? [];
    $recipient=!empty($thief['active']) ? $thief : $source;
    $effects=&$entry['details']['v6'];
    if ($slug==='wish' && $activate && pokelar_battle_v6_mark_action($state,$action)) {
        if ($source['team']!==$target['team']) throw new DomainException('Desiderio richiede un alleato.');
        pokelar_battle_field_spend($pdo,$state,$source);
        $state['v6Wishes'][$action]=['target'=>$targetKey,'slot'=>$targetKey===$key,'round'=>$state['round']+1];
    }
    if ($slug==='strength-sap' && $activate && pokelar_battle_v6_mark_action($state,$action)) {
        $ooze=pokelar_battle_liquid_ooze_strength_sap($pdo,$state,$source,$target);
        if ($ooze===null) pokelar_battle_field_spend($pdo,$state,$source);
        $effects['healing']=$ooze ?? pokelar_battle_v6_heal($pdo,$state,$recipient,1);
    }
    if ($slug==='pain-split' && $activate && pokelar_battle_v6_mark_action($state,$action)) {
        if ($user['hpCurrent']>intdiv($user['hpMax'],2)) {
            $entry['decision']='fail';
            return;
        }
        $amount=pokelar_battle_int($body['v6Amount'] ?? null,1,3);
        pokelar_battle_field_spend($pdo,$state,$source);
        $impact=pokelar_battle_apply_hp($pdo,$target['pokemonId'],-min($amount,max(0,$victim['hpCurrent']-1)),$state,false);
        $effects=['damage'=>$impact,'healing'=>pokelar_battle_v6_heal($pdo,$state,$recipient,max(0,-$impact['delta']))];
    }
    if ($slug==='stockpile' && empty($state['combatEffects'][$key]['stockpile'])) {
        $state['combatEffects'][$key]['stockpile']=true;
        foreach (['defense','specialDefense'] as $stat) pokelar_battle_apply_trait($state,$source,$user,$stat,1,$rules['name_it'],false);
    }
    if (in_array($slug,['spit-up','swallow'],true) && ($slug==='spit-up' || $activate) && pokelar_battle_v6_mark_action($state,$action)) {
        if (empty($state['combatEffects'][$key]['stockpile'])) throw new DomainException('Accumulo non è più disponibile.');
        if ($slug==='swallow') {
            pokelar_battle_field_spend($pdo,$state,$source);
            $effects['healing']=pokelar_battle_v6_heal($pdo,$state,$recipient,5,true);
        }
        unset($state['combatEffects'][$key]['stockpile']);
        foreach (['defense','specialDefense'] as $stat) pokelar_battle_apply_trait($state,$source,$user,$stat,-1,$rules['name_it'],false);
    }
    if (in_array($slug,['aqua-ring','ingrain'],true) && $activate && empty($state['combatEffects'][$key]['v6Regeneration'][$slug])) {
        pokelar_battle_field_spend($pdo,$state,$source);
        $state['combatEffects'][$key]['v6Regeneration'][$slug]=true;
        if ($slug==='ingrain') pokelar_battle_v6_block($state,'ingrain:'.$key,$target,$rules['name_it'],null);
    }
    if ($slug==='jungle-healing' && $activate) {
        if ($source['team']!==$target['team']) throw new DomainException('Giunglacura richiede alleati a portata.');
        if (pokelar_battle_v6_mark_action($state,$action)) pokelar_battle_field_spend($pdo,$state,$source);
        $effects['conditions']=pokelar_battle_v6_cure($pdo,$state,$target);
        $effects['healing']=pokelar_battle_v6_heal($pdo,$state,$target,1);
    }
    if ($slug==='lunar-blessing' && $activate && pokelar_battle_v6_mark_action($state,$action)) {
        $ally=pokelar_battle_v6_choice($state,$source,$body['v6Target'] ?? null,true);
        if ($source['team']===$target['team']) throw new DomainException('Scegli anche un nemico per Invocaluna.');
        pokelar_battle_field_spend($pdo,$state,$source);
        $effects['healing']=pokelar_battle_v6_heal($pdo,$state,$ally,5,true);
        $effects['conditions']=pokelar_battle_v6_cure($pdo,$state,$ally);
        $state['combatEffects'][$targetKey]['v6LunarPenalty']=true;
    }
    if ($slug==='purify') {
        $eligible=array_values(array_intersect(POKELAR_V6_AILMENTS,array_map('pokelar_battle_status_key',pokelar_battle_statuses($victim['statusCondition']))));
        $choice=$body['v6Condition'] ?? '';
        if ($eligible && count($eligible)>1 && !in_array($choice,$eligible,true)) throw new DomainException('Scegli lo stato alterato da rimuovere.');
        if ($eligible && pokelar_battle_v6_cure($pdo,$state,$target,count($eligible)===1 ? $eligible[0] : $choice) && $activate) {
            pokelar_battle_field_spend($pdo,$state,$source);
            $effects['healing']=pokelar_battle_v6_heal($pdo,$state,$recipient,2);
        }
    }
    if (in_array($slug,['heal-block','psychic-noise'],true) && ($state['combatEffects'][$targetKey]['healBlockedUntil'] ?? 0)<$state['round']) {
        $state['combatEffects'][$targetKey]['healBlockedUntil']=$state['round']+($slug==='heal-block' ? 3 : 1);
    }
    if ($slug==='sky-drop') {
        $effects['flinch']=pokelar_battle_extra_status($pdo,$state,$pending['move'],$target,$source,['Tentennamento',0],$roller,$rules);
    }
    if (in_array($slug,['magma-storm','sappy-seed'],true)) {
        $tickId=$slug.':'.$targetKey;
        if (!isset($state['effects'][$tickId]) && ($slug==='magma-storm' || $activate)) {
            if ($slug==='sappy-seed') pokelar_battle_field_spend($pdo,$state,$source);
            $rounds=$slug==='magma-storm' ? 4 : 1;
            pokelar_battle_v6_block($state,$tickId,$target,$rules['name_it'],$rounds,$slug==='magma-storm' ? 'Blocco' : 'Altro');
            if ($slug==='magma-storm') $state['effects'][$tickId]+= ['timingBlock'=>true,'linkedTarget'=>$targetKey];
            $state['effects'][$tickId]['v6Tick']=['source'=>$key,'dice'=>$slug==='magma-storm' ? 3 : 2,
                'type'=>$slug==='magma-storm' ? 'fire' : '', 'drain'=>$slug==='sappy-seed'];
        }
    }
    if ($slug==='lucky-chant' && $target['team']===$source['team']) $state['combatEffects'][$targetKey]['v6LuckyChant']=true;
    if ($slug==='secret-power') pokelar_battle_v6_secret_power($pdo,$state,$pending,$rules,$source,$target,$body,$roller,$entry);
    if ($slug==='snatch') pokelar_battle_v6_snatch($pdo,$state,$source,$target,$pending,$entry);
    if ($slug==='sparkly-swirl' && pokelar_battle_v6_mark_action($state,$action)) {
        $selected=$body['v6Allies'] ?? [$key];
        if (!is_array($selected) || !array_is_list($selected)) throw new DomainException('Indica gli alleati a portata.');
        foreach (array_unique([$key,...$selected]) as $ally) {
            $member=pokelar_battle_v6_choice($state,$source,$ally,true);
            $effects['conditions'][$ally]=pokelar_battle_v6_cure($pdo,$state,$member);
        }
    }
    if (in_array($slug,['healing-wish','lunar-dance'],true) && $activate && pokelar_battle_v6_mark_action($state,$action)) {
        pokelar_battle_v6_sacrifice($pdo,$state,$source,$body,$slug,$entry);
    }
}

function pokelar_battle_v6_block(array &$state, string $id, array $target, string $name, ?int $rounds, string $kind='Blocco'): void
{
    $state['effects'][$id] ??= ['key'=>$id,'kind'=>$kind,'name'=>$name,'protectedKey'=>$target['key'],'team'=>$target['team'],
        'secret'=>false,'rounds'=>$rounds,'owner'=>$target['key'],'v6Temporary'=>true];
}

function pokelar_battle_v6_secret_power(PDO $pdo,array &$state,array $pending,array $rules,array $source,array $target,array $body,?callable $roller,array &$entry): void
{
    $effect=POKELAR_V6_ENVIRONMENTS[$pending['move']['v6Environment'] ?? ''][1] ?? '';
    if ($effect==='') return;
    $user=pokelar_battle_card($pdo,$state,$source['pokemonId']);
    $victim=pokelar_battle_card($pdo,$state,$target['pokemonId']);
    if (($victim['hpCurrent'] ?? 0)<=0) return;
    if ($effect==='burn-choice') {
        $effect=match($body['v6Condition'] ?? '') {
            'burn'=>'Scottatura I','majorBurn'=>'Scottatura II','severeBurn'=>'Scottatura III',
            default=>throw new DomainException('Scegli il grado della Scottatura per Forzasegreta.'),
        };
    }
    if (!in_array($effect,['str','attraction'],true)) {
        $entry['details']['v6']['condition']=pokelar_battle_extra_status($pdo,$state,$pending['move'],$target,$source,[$effect,3],$roller,$rules);
        return;
    }
    $enemy=$source['team']!==$target['team'];
    $faces=$roller ? $roller(3,$user,$victim,$enemy,true) : pokelar_battle_opportunity(3,$user,$victim,$enemy,true);
    $entry['details']['v6']['opportunity']=$faces;
    if (!in_array(6,$faces,true)) return;
    if ($effect==='str') {
        pokelar_battle_apply_trait($state,$target,$victim,'str',-2,$rules['name_it'],true,$source);
        pokelar_item_restore_lowered($pdo,$state,$target);
    } elseif ($source['key']!==$target['key'] && !pokelar_battle_new_condition_blocked($state,$victim,'attraction') &&
        !pokelar_battle_ally_status_blocked($pdo,$state,$target,$source,'attraction')) {
        pokelar_battle_edit_condition($pdo,$state,$target,['condition'=>'attraction','loved'=>$source['key']],$rules['name_it'],$source['key']);
    }
}

function pokelar_battle_v6_round(PDO $pdo,array &$state,?callable $roller=null,?string $scope=null): array
{
    $journal=[];
    foreach ($state['participants'] as $key=>$member) {
        if (empty($member['active']) || empty($member['pokemonId'])) continue;
        if (isset($state['combatEffects'][$key]['v6Regeneration']) &&
            ($state['combatEffects'][$key]['v6RegenerationTick'] ?? null)!==$state['round']) {
            $state['combatEffects'][$key]['v6RegenerationTick']=$state['round'];
            foreach ($state['combatEffects'][$key]['v6Regeneration'] as $slug=>$active) {
                $journal[]=['key'=>$key,'name'=>$slug==='ingrain' ? 'Radicamento' : 'Acquanello',
                    'healing'=>pokelar_battle_v6_heal($pdo,$state,$member,1,false,false,$scope)];
            }
        }
    }
    foreach ($state['effects'] as $id=>$record) {
        $tick=$record['v6Tick'] ?? null;
        if (!$tick || ($record['lastTickRound'] ?? null)===$state['round']) continue;
        $state['effects'][$id]['lastTickRound']=$state['round'];
        $member=$state['participants'][$record['protectedKey']] ?? [];
        if (empty($member['active'])) continue;
        $card=pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) ?? [];
        if (($card['hpCurrent'] ?? 0)<=0 || pokelar_battle_has_ability($card,'magic-guard','magicscudo')) continue;
        $immunity=null;
        $effect=$tick['type']==='' ? 0 : pokelar_battle_attack_effect(['type'=>$tick['type'],'category'=>'Speciale'],$card,[],$immunity);
        if ($effect===null) continue;
        $roll=$roller ? $roller($tick['dice']) : pokelar_battle_roll(['mode'=>'digital','pool'=>$tick['dice'],'formula'=>$record['name']]);
        $successes=is_array($roll) ? ($roll['successes'] ?? count(array_filter($roll,static fn($face)=>$face>=4))) : $roll;
        $impact=pokelar_battle_apply_hp($pdo,$member['pokemonId'],-max(0,$successes+$effect),$state,true,false,false,0,null,$scope);
        $result=['name'=>$record['name'],'key'=>$member['key'],'roll'=>$roll,'applied'=>$impact];
        $source=$state['participants'][$tick['source']] ?? [];
        if ($tick['drain'] && !empty($source['active'])) $result['healing']=pokelar_battle_v6_heal($pdo,$state,$source,max(0,-$impact['delta']),false,false,$scope);
        $journal[]=$result;
    }
    return $journal;
}

function pokelar_battle_v6_wishes(PDO $pdo,array &$state,?string $scope=null): array
{
    $journal=[];
    foreach ($state['v6Wishes'] ?? [] as $id=>$wish) {
        if ($wish['round']>$state['round']) continue;
        unset($state['v6Wishes'][$id]);
        $target=$state['participants'][$wish['target']] ?? [];
        if (!empty($target['active'])) $journal[]=['name'=>'Desiderio','key'=>$target['key'],
            'healing'=>pokelar_battle_v6_heal($pdo,$state,$target,3,false,false,$scope)];
    }
    return $journal;
}

function pokelar_battle_v6_inherit_wish(array &$state,string $from,string $to): void
{
    foreach ($state['v6Wishes'] ?? [] as $id=>$wish) if ($wish['slot'] && $wish['target']===$from) $state['v6Wishes'][$id]['target']=$to;
}

function pokelar_battle_v6_cleanup(PDO $pdo,array &$state,?string $scope=null): void
{
    $ended=!empty($state['sceneEnded']);
    if ($ended) unset($state['v6Wishes'],$state['v6Actions']);
    foreach ($state['participants'] as $key=>$member) {
        if ($ended) unset($state['combatEffects'][$key]['v6LunarPenalty'],$state['combatEffects'][$key]['v6LuckyChant'],
            $state['combatEffects'][$key]['stockpile'],$state['combatEffects'][$key]['healBlockedUntil']);
        if (empty($member['pokemonId'])) continue;
        if ($ended || ($state['combatEffects'][$key]['v6Regeneration'] ?? null)!==null &&
            (pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope)['hpCurrent'] ?? 0)<=0) {
            unset($state['combatEffects'][$key]['v6Regeneration'],$state['combatEffects'][$key]['v6RegenerationTick'],$state['effects']['ingrain:'.$key]);
        }
        $charge=$state['combatEffects'][$key]['charge'] ?? [];
        if (($charge['slug'] ?? '')==='sky-drop') {
            $target=$state['participants'][$charge['targets'][0] ?? ''] ?? [];
            if (empty($target['active']) || (pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope)['hpCurrent'] ?? 0)<=0) unset($state['combatEffects'][$key]['charge']);
        }
    }
    if ($ended) foreach ($state['effects'] as $id=>$effect) if (!empty($effect['v6Temporary'])) unset($state['effects'][$id]);
}

function pokelar_battle_v6_snatch(PDO $pdo,array &$state,array $source,array $target,array $pending,array &$entry): void
{
    $key=$source['key'];$from=$target['key'];
    if (($state['combatEffects'][$from]['v6SnatchRound'] ?? null)===$state['round']) throw new DomainException('Il bersaglio ha già usato Scippo nel round.');
    $state['combatEffects'][$key]['v6SnatchRound']=$state['round'];
    foreach ($state['statEffects'][$from] ?? [] as $stat=>$directions) {
        foreach ($directions as $direction=>$effect) {
            if (abs($effect['amount'] ?? 0)>=abs($state['statEffects'][$key][$stat][$direction]['amount'] ?? 0)) {
                $state['statEffects'][$key][$stat][$direction]=$effect;
            }
        }
    }
    unset($state['statEffects'][$from]);
    foreach (['abilityStats','competitive','defiant','speedBoost','shield','profileShield'] as $record) {
        if (!isset($state['combatEffects'][$from][$record])) continue;
        $state['combatEffects'][$key][$record]=$state['combatEffects'][$from][$record];
        unset($state['combatEffects'][$from][$record]);
    }
    pokelar_battle_transfer_substitute($pdo,$state,$target,$source);
    if ($source['team']!==$target['team']) foreach ($state['effects'] as $id=>$effect) {
        if (($effect['team'] ?? null)!==$target['team']) continue;
        if (!in_array($effect['fieldRule']['effect'] ?? '',['forceField','entryHazard','terrain','initiativeBoost'],true) &&
            $id!=='tailwind:'.$target['team']) continue;
        $next=str_ends_with($id,':'.$target['team']) ? substr($id,0,-strlen($target['team'])).$source['team'] : $id;
        unset($state['effects'][$id]);
        $state['effects'][$next]=array_replace($effect,['key'=>$next,'team'=>$source['team']]);
    }
    foreach ($state['pending'] as $id=>$action) {
        if ($id===$pending['id'] || $action['key']!==$from || empty($action['roll']['passed'])) continue;
        $rules=pokelar_battle_move_rules($pdo,$action['move'] ?? []);
        if (pokelar_battle_has_move_property($rules,'z-move','max-move','mossa-z') ||
            pokelar_battle_move_healing($state,$rules)===null &&
            !in_array(pokelar_battle_v6_move($rules),['strength-sap','pain-split','swallow','purify'],true)) continue;
        if (count($action['targets'])===1 && !isset($action['damageByTarget'][$action['targets'][0]])) {
            $state['pending'][$id]['v6StolenHeal']=$key;
        }
    }
    $entry['details']['v6']['transfer']='Effetti trasferiti';
}

function pokelar_battle_v6_sacrifice(PDO $pdo,array &$state,array $source,array $body,string $slug,array &$entry): void
{
    $ally=pokelar_battle_v6_choice($state,$source,$body['v6Target'] ?? null,true,false);
    if ($source['key']===$ally['key']) throw new DomainException('Scegli un altro Pokémon da curare.');
    $card=pokelar_battle_card($pdo,$state,$ally['pokemonId']) ?? [];
    if (!$card || ($card['hpCurrent']<=0 && $slug==='healing-wish') ||
        (empty($ally['active']) && ($ally['trainerId']!==$source['trainerId'] || !empty($card['isReserve']))) ||
        ($card['hpCurrent']<=0 && pokelar_battle_hp_room($pdo,$state,$ally,$card)<1)) throw new DomainException('L’alleato scelto non può ricevere la cura.');
    $current=pokelar_battle_vitals($pdo,$source,true,$state)['hpCurrent'];
    $loss=$current;
    if ($slug==='lunar-dance') {
        $roll=$body['v6SacrificeRoll'] ?? ['mode'=>'digital'];
        if (!is_array($roll)) throw new DomainException('Registra il tiro di Lunardanza.');
        $entry['details']['v6']['sacrificeRoll']=pokelar_battle_roll(array_replace($roll,['pool'=>$current,'difficulty'=>1,'automatic'=>0,'formula'=>'Lunardanza']));
        $loss=min($current,$entry['details']['v6']['sacrificeRoll']['successes']);
    }
    $entry['details']['v6']['sacrifice']=pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$loss,$state,false);
    $entry['details']['v6']['healing']=pokelar_battle_v6_heal($pdo,$state,$ally,100,true,$slug==='lunar-dance');
    $entry['details']['v6']['conditions']=pokelar_battle_v6_cure($pdo,$state,$ally,null,true);
    if (empty($ally['active'])) {
        $entering=pokelar_battle_escape_replacement($pdo,$state,$source,$source['trainerId'] ? (string)$ally['pokemonId'] : $ally['key']);
        pokelar_battle_switcher_inherit($state,$source,$entering);
        $entry['details']['switcher']=['out'=>$source['key'],'in'=>$entering];
    }
}
