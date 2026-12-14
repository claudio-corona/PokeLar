<?php
declare(strict_types=1);

require_once __DIR__.'/battle_mega.php';
require_once __DIR__ . '/battle_will.php';
require_once __DIR__ . '/battle_move_profiles.php';
require_once __DIR__ . '/battle_move_extensions.php';
require_once __DIR__ . '/battle_catalog_moves.php';
require_once __DIR__ . '/battle_closeout_moves.php';
require_once __DIR__ . '/battle_move_timing.php';
require_once __DIR__ . '/battle_ability_selection.php';
require_once __DIR__ . '/battle_rules.php';
require_once __DIR__ . '/battle_effects.php';
require_once __DIR__ . '/battle_conditions.php';
require_once __DIR__ . '/battle_held_abilities.php';
require_once __DIR__ . '/battle_identity_abilities.php';
require_once __DIR__ . '/battle_followup_abilities.php';
require_once __DIR__ . '/battle_protection.php';
require_once __DIR__ . '/battle_field_profiles.php';
require_once __DIR__ . '/battle_move_switcher.php';
require_once __DIR__ . '/battle_move_items.php';
require_once __DIR__ . '/battle_item_history.php';
require_once __DIR__ . '/battle_wounds.php';
require_once __DIR__ . '/battle_moves_v6.php';
require_once __DIR__ . '/battle_maneuvers.php';
require_once __DIR__ . '/battle_log_details.php';
require_once __DIR__ . '/battle_disobedience.php';

function pokelar_battle_int(mixed $value, int $min, int $max): int
{
    if (!is_int($value) || $value < $min || $value > $max) throw new DomainException('Valore numerico fuori intervallo.');
    return $value;
}

function pokelar_battle_text(mixed $value, int $max): string
{
    return is_string($value) ? mb_substr(trim($value), 0, $max) : '';
}

require_once __DIR__.'/battle_automation.php';

function pokelar_battle_roll(array $body): array
{
    $mode = $body['mode'] ?? 'successes';
    $pool = pokelar_battle_int($body['pool'] ?? 0, 0, 100);
    $difficulty = pokelar_battle_int($body['difficulty'] ?? 1, 0, 100);
    $automatic = pokelar_battle_int($body['automatic'] ?? 0, 0, 100);
    if (!in_array($mode, ['digital', 'physical', 'successes'], true)) throw new DomainException('Modalità di lancio non valida.');
    $faces = [];
    if ($mode === 'digital') {
        for ($i = 0; $i < $pool; $i++) $faces[] = random_int(1, 6);
    } elseif ($mode === 'physical') {
        $faces = $body['faces'] ?? [];
        if (!is_array($faces) || !array_is_list($faces) || count($faces) !== $pool) throw new DomainException('Inserisci un risultato per ogni dado.');
        foreach ($faces as $face) pokelar_battle_int($face, 1, 6);
    }
    $successes = $mode === 'successes' ? pokelar_battle_int($body['successes'] ?? 0, 0, 100)
        : count(array_filter($faces, static fn(int $face) => $face >= 4));
    return compact('mode', 'pool', 'difficulty', 'automatic', 'faces', 'successes') +
        ['passed' => $successes + $automatic >= $difficulty, 'formula' => pokelar_battle_text($body['formula'] ?? '', 200)];
}

function pokelar_battle_item_payer(array $state, array $trainer): ?string
{
    $turn = $state['participants'][$state['activeKey'] ?? ''] ?? [];
    if (empty($turn['active']) || empty($trainer['active']) || !empty($trainer['pokemonId'])) return null;
    $correctTurn = !empty($trainer['inArena']) ? $turn['key'] === $trainer['key']
        : !empty($turn['pokemonId']) && $turn['trainerId'] === $trainer['trainerId'];
    return $correctTurn ? $turn['key'] : null;
}

// Canonical charges are server-generated. An empty list means free;
// absence means the existing single-payer event format, kept unchanged.
function pokelar_battle_add_charges(array &$counts,array $charges):void{
    if(!array_is_list($charges))throw new DomainException('Costi azione non validi.');
    foreach($charges as $charge){
        if(!is_array($charge)||!is_string($charge['key']??null)||$charge['key']===''||
            !is_int($charge['cost']??null)||$charge['cost']<1||$charge['cost']>5)
            throw new DomainException('Costo azione non valido.');
        $key=$charge['key'];$counts[$key]=($counts[$key]??0)+$charge['cost'];
    }
}
function pokelar_battle_charged(array $entry,string $key):bool{
    if(array_key_exists('actionCharges',$entry)){
        foreach($entry['actionCharges'] as $charge)if($charge['key']===$key&&$charge['cost']>0)return true;
        return false;
    }
    return ($entry['actionKey']??$entry['key']??'')===$key;
}
function pokelar_battle_count_resolution(array &$counts, array $event): void
{
    if(($event['kind']??'')==='resolve'&&!in_array($event['decision']??'',['','cancel'],true)&&array_key_exists('actionCharges',$event)){
        pokelar_battle_add_charges($counts,$event['actionCharges']);return;
    }
    $key = $event['actionKey'] ?? $event['key'] ?? '';
    if ($key !== '' && ($event['kind'] ?? '') === 'resolve' && !empty($event['countsAction']) &&
        !in_array($event['decision'] ?? '', ['','cancel'], true)) {
        $counts[$key] = ($counts[$key] ?? 0) + ($event['actionCost'] ?? 1);
    }
}

function pokelar_battle_count_pending_actions(array $state, array $counts,array $additionalCharges=[]): array
{
    foreach ($state['pending'] ?? [] as $action) {
        if(!empty($action['counted']))continue;
        if(array_key_exists('actionCharges',$action)){pokelar_battle_add_charges($counts,$action['actionCharges']);continue;}
        if (!empty($action['freeDance']) || in_array($action['kind'],['deploy','ambush','held','noDefense'],true) || ($action['kind'] === 'move' && !isset($action['roll'])) ||
            $action['kind'] === 'pass' || ($action['kind'] === 'module' &&
                ($state['moduleRules'][$action['module']] ?? 'approval') !== 'action')) continue;
        $key = $action['actionKey'] ?? ($action['kind'] === 'item'
            ? pokelar_battle_item_payer($state,$state['participants'][$action['key']] ?? []) : null) ?? $action['key'];
        $counts[$key] = ($counts[$key] ?? 0) + 1;
    }
    pokelar_battle_add_charges($counts,$additionalCharges);
    if (($state['switcherBudgets']['round'] ?? null)===($state['round'] ?? 0)) {
        $groups = $state['switcherBudgets']['groups'];
        $totals = [];
        foreach ($groups as $slot=>$group) $totals[$group] = ($totals[$group] ?? 0)+($counts[$slot] ?? 0);
        foreach ($groups as $slot=>$group) $counts[$slot] = $totals[$group];
    }
    return $counts;
}

// Check the complete quote in one pass so Switcher groups are aggregated
// once, including all new charges and existing reservations.
function pokelar_battle_assert_charges(PDO $pdo,int $battleId,array $state,array $charges,?string $scope=null):void{
    $counts=[];
    foreach(pokelar_battle_round_events($pdo,$battleId,$state,$scope) as $event)pokelar_battle_count_resolution($counts,$event);
    $counts=pokelar_battle_count_pending_actions($state,$counts,[...$charges]);
    foreach($charges as $charge)if(($counts[$charge['key']]??0)>pokelar_action_limit($state,$charge['key']))throw new DomainException('Azioni del round esaurite.');
}
// Commands are free in the protected area and paid in melee. The
// server, not the resolution checkbox, decides the charge.
function pokelar_battle_command_charges(array $state,array $trainer):array{
    if(empty($trainer['active'])||!empty($trainer['pokemonId'])||empty($trainer['trainerId']))
        throw new DomainException('Allenatore non disponibile.');
    if(empty($trainer['inArena']))return [];
    if(($state['activeKey']??null)!==$trainer['key'])throw new DomainException('Attendi il turno dell’Allenatore.');
    return [['key'=>$trainer['key'],'cost'=>1]];
}
// COM-06: integral environmental cover, independent of Cover an Ally.
function pokelar_battle_cover_charges(array $state,array $trainer):array{
    if(empty($trainer['inArena'])||!empty($trainer['coverTurnDeferred'])||!empty($state['official']))
        throw new DomainException('La copertura si cerca o raggiunge nel turno in mischia.');
    return pokelar_battle_command_charges($state,$trainer);
}
function pokelar_battle_request_cover(PDO $pdo,int $battleId,array &$state,array $trainer,string $kind,string $request):array{
    $charges=pokelar_battle_cover_charges($state,$trainer);
    $vitals=pokelar_battle_vitals($pdo,$trainer,false,$state);
    if(!$vitals||$vitals['hpCurrent']<=0)throw new DomainException('Allenatore svenuto.');
    $ref=$kind==='reach_cover'?($trainer['coverLocated']??null):null;
    if($kind==='reach_cover'&&(!is_string($ref)||$ref===''))throw new DomainException('Individua prima un riparo valido.');
    foreach($state['pending'] as $p)if(($p['key']??null)===$trainer['key']&&in_array($p['kind']??'',['search_cover','reach_cover'],true))
        throw new DomainException('Risolvi prima la richiesta di copertura.');
    pokelar_battle_assert_charges($pdo,$battleId,$state,$charges);
    $label=$kind==='search_cover'?'Cerca copertura':'Raggiungi copertura';
    $state['pending'][$request]=['id'=>$request,'key'=>$trainer['key'],'trainerId'=>$trainer['trainerId'],'kind'=>$kind,
        'label'=>$label,'note'=>'','targets'=>[],'actionKey'=>$trainer['key'],'actionCharges'=>$charges,'coverCandidate'=>$ref,
        'coverOpportunity'=>$state['turnSequence']??0];
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$trainer['trainerId'],'key'=>$trainer['key'],'public'=>false];
}
function pokelar_battle_invalidate_integral_cover(array &$state,string $ref):int{
    if($ref==='')throw new DomainException('Riparo non valido.');
    $affected=0;
    foreach($state['participants'] as &$p){
        if(!empty($p['pokemonId']))continue;
        if(($p['coverLocated']??null)===$ref){unset($p['coverLocated']);++$affected;}
        if(($p['coverRef']??null)===$ref){
            unset($p['coverRef'],$p['coverLocated'],$p['pendingArena']);
            $p['inArena']=true;
            // Q1: exposure immediate, ordinary initiative only next round.
            $p['coverTurnDeferred']=true;++$affected;
        }
    }
    unset($p);
    if(!$affected)throw new DomainException('Riparo non più disponibile.');
    return $affected;
}
function pokelar_battle_medicine_charges(array $state,array $trainer,array $recipient):array{
    if(empty($trainer['active'])||!empty($trainer['pokemonId'])||empty($trainer['trainerId'])||
        empty($recipient['active'])||empty($recipient['pokemonId'])||$trainer['team']!==$recipient['team'])
        throw new DomainException('Pokémon da curare non compatibile.');
    $charges=[['key'=>$trainer['key'],'cost'=>1]];
    if(!empty($trainer['inArena'])){
        if(($state['activeKey']??null)!==$trainer['key'])throw new DomainException('Attendi il turno dell’Allenatore.');
    }else{
        if(($state['activeKey']??null)!==$recipient['key']||$recipient['trainerId']!==$trainer['trainerId'])
            throw new DomainException('Attendi il turno del tuo Pokémon da curare.');
        $charges[]=['key'=>$recipient['key'],'cost'=>1];
    }
    return $charges;
}
function pokelar_battle_round_events(PDO $pdo, int $battleId, array $state,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped round events require context lock');
        pokelar_cam_battle_row($pdo,$scope,$battleId);
    }
    $query = $pdo->prepare('SELECT e.data_json FROM battle_events e'.($scope!==null?' JOIN battle_encounters b ON b.id=e.battle_id':'').' WHERE e.battle_id=? AND e.round_number=?'.($scope!==null?' AND b.campaign_id=?':'').' ORDER BY e.id');
    $query->execute([$battleId,$state['round'],...($scope!==null?[$scope]:[])]);
    return array_map('pokelar_json_decode_array',$query->fetchAll(PDO::FETCH_COLUMN));
}

function pokelar_battle_accuracy_minimum(PDO $pdo, int $battleId, array $state, string $key,?string $scope=null): int
{
    $resolved = [];
    foreach (pokelar_battle_round_events($pdo,$battleId,$state,$scope) as $event) {
        pokelar_battle_count_resolution($resolved,$event);
    }
    $counts = pokelar_battle_count_pending_actions($state,$resolved);
    return ($counts[$key] ?? 0) + 1;
}

function pokelar_battle_check_move_usage(PDO $pdo, int $battleId, array $state, string $key, string $kind, ?array $move, ?string $reactionTo = null, array $targets = [],?string $scope=null): void
{
    $turn = (int) ($state['turnSequence'] ?? 0);
    if ($kind === 'item' && pokelar_battle_recharge_due($state,$state['participants'][$key] ?? []) > 0) {
        throw new DomainException('Completa prima le azioni obbligatorie di ricarica.');
    }
    $rules = $move ? pokelar_battle_move_rules($pdo,$move) : [];
    $furious = (bool)pokelar_battle_mechanics($rules,'furiousChain');
    $fury = $state['closeout'][$state['participants'][$key]['pokemonId'] ?? 0] ?? [];
    $isClash = in_array($kind,['clash','specialClash'],true);
    $furyClash = $furious && $isClash && ($fury['fury'] ?? null)===($rules['slug'] ?? null);
    if ($furious && (($fury['furyEnded'][$rules['slug']] ?? null)===$state['round'] || ($fury['furyAttempts'] ?? 0)>=3)) {
        throw new DomainException('La sequenza di Furia di questa mossa è terminata.');
    }
    $properties = pokelar_slug((string) ($rules['properties_text'] ?? ''));
    $maxRepeats = match (true) {
        str_contains($properties,'azione-doppia') => 2,
        str_contains($properties,'azione-tripla'), $furious => 3,
        pokelar_battle_closeout_mode($rules,'closeoutDice')==='echo',
        pokelar_battle_closeout_mode($rules,'closeoutHit')==='sleepTalk' => 5,
        (bool) preg_match('/azioni-successive|successive-actions/',$properties) => 5,
        default => 1,
    };
    if (!$furious && ($state['combatEffects'][$key]['gorillaMove'] ?? null) === ($move['id'] ?? 0)) $maxRepeats = 5;
    $continuingCharge=isset($state['combatEffects'][$key]['charge']) && ($state['combatEffects'][$key]['charge']['moveId'] ?? null)===($move['id'] ?? null) && in_array($kind,['move','clash','specialClash'],true);
    $independentRepeats=pokelar_battle_closeout_mode($rules,'closeoutDice')==='echo' || pokelar_battle_mechanics($rules,'furiousChain');
    $successive = $kind === 'move' && $reactionTo === null && $maxRepeats > 1;
    $moveId = $move['id'] ?? null;
    $used = [];
    foreach (pokelar_battle_round_events($pdo,$battleId,$state,$scope) as $event) {
        if (pokelar_battle_charged($event,$key) && !empty($event['countsAction']) && ($event['decision'] ?? '') !== 'cancel') {
            $used[] = $event;
        }
    }
    foreach ($state['pending'] as $entry) {
        if (!pokelar_battle_charged($entry,$key) || !in_array($entry['kind'],['item','capture','move','evade','clash','specialClash','react','grapple','flee','stabilize-an-ally','cover-an-ally','help-another'],true)) continue;
        if ($reactionTo !== null && empty($entry['reactionTo'])) continue;
        throw new DomainException('Attendi la risoluzione dell’azione già in coda.');
    }
    $latestMove = null;
    $usedMove = 0;
    $usedEvades = 0;
    $evadeLimit = 1;
    if ($kind === 'evade' && !empty($state['participants'][$key]['pokemonId'])) {
        $pokemon = pokelar_battle_card($pdo,$state,$state['participants'][$key]['pokemonId'],$scope) ?? [];
        $weather = pokelar_battle_weather($state);
        if (!empty($state['closeout'][$pokemon['dbId'] ?? 0]['extraDodges'])) $evadeLimit=5;
        if (($weather === 'tempesta-di-sabbia' && pokelar_battle_has_ability($pokemon,'sand-veil','sabbiavelo')) ||
            (in_array($weather,['neve','bufera','grandine'],true) && pokelar_battle_has_ability($pokemon,'snow-cloak','mantelneve'))) $evadeLimit = 5;
    }
    foreach ($used as $event) {
        if (in_array($event['actionKind'] ?? '',['item','capture','move','recharge','grapple','flee','stabilize-an-ally'],true) && empty($event['actionReaction'])) $latestMove = $event;
        if ($reactionTo !== null && ($event['actionTurn'] ?? null) === $turn && !empty($event['actionReaction'])) {
            throw new DomainException('Il Pokémon ha già reagito in questo turno.');
        }
        if ($kind === 'evade' && ($event['actionKind'] ?? '') === 'evade' && ++$usedEvades >= $evadeLimit) {
            throw new DomainException('Il Pokémon ha già usato Schivata in questo round.');
        }
        if ($moveId === null || ($event['actionMoveId'] ?? null) !== $moveId) continue;
        if ($continuingCharge) continue;
        $usedMove++;
        if (!$furious && ($state['combatEffects'][$key]['gorillaMove'] ?? null) === $moveId && $usedMove < 5) continue;
        $priorOrdinary = ($event['actionKind'] ?? '')==='move' && empty($event['actionReaction']);
        $priorFuryClash = $furious && !empty($fury['fury']) && in_array($event['actionKind'] ?? '',['clash','specialClash'],true);
        if ((!$successive && !$furyClash) || $usedMove >= $maxRepeats || ($event['actionTurn'] ?? null) !== $turn ||
            (!$priorOrdinary && !$priorFuryClash) ||
            (!$independentRepeats && ($event['actionTargets'] ?? $targets) !== $targets)) {
            throw new DomainException('Questa mossa è già stata usata nel round.');
        }
    }
    if (in_array($kind,['item','capture','move','grapple','flee','stabilize-an-ally'],true) && $reactionTo === null && ($latestMove['actionTurn'] ?? null) === $turn &&
        (!$successive || ($latestMove['actionKind'] ?? '') !== 'move' || ($latestMove['actionMoveId'] ?? null) !== $moveId)) {
        throw new DomainException('Il Pokémon ha già agito in questo turno.');
    }
    if (pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$key,$scope) > pokelar_action_limit($state,$key)) {
        throw new DomainException(pokelar_action_limit($state,$key)===5?'Il combattente ha esaurito le cinque azioni del round.':'Il combattente ha esaurito le azioni del round.');
    }
}

function pokelar_battle_roll_projection(array $data): array
{
    if (isset($data['mode'],$data['successes'],$data['automatic'],$data['difficulty'],$data['faces'])) {
        $data['effectiveSuccesses'] = pokelar_battle_effective_successes($data);
        return $data;
    }
    foreach ($data as $key=>$value) if (is_array($value)) $data[$key] = pokelar_battle_roll_projection($value);
    return $data;
}

// Read-only quote for the costs whose canonical policies already exist.
// It is an estimate on this encounter revision, not an authorization or receipt.
function pokelar_battle_action_previews(array $state,array $trainer,array $resolved,int $revision):array{
    $out=[];
    foreach(['command','deploy','withdraw','switch','search_cover','reach_cover','medicine'] as $kind){
        $charges=null;
        try{
            if($kind==='command')$charges=pokelar_battle_command_charges($state,$trainer);
            elseif(in_array($kind,['deploy','withdraw','switch'],true))$charges=pokelar_battle_deploy_quote($state,$trainer,true,$kind==='switch'?2:1);
            elseif($kind==='medicine'){
                if(!empty($trainer['inArena'])){
                    // Target-specific checks remain in the canonical medicine submission.
                    $charges=pokelar_battle_command_charges($state,$trainer);
                }else $charges=pokelar_battle_medicine_charges($state,$trainer,$state['participants'][$state['activeKey']??'']??[]);
            }else{
                $charges=pokelar_battle_cover_charges($state,$trainer);
                if($kind==='reach_cover'&&empty($trainer['coverLocated']))throw new DomainException('Individua prima un riparo valido.');
                foreach($state['pending']??[] as $p)if(($p['key']??null)===$trainer['key']&&in_array($p['kind']??'',['search_cover','reach_cover'],true))
                    throw new DomainException('Risolvi prima la richiesta di copertura.');
            }
            $counts=pokelar_battle_count_pending_actions($state,$resolved,$charges);
            foreach($charges as $charge)if(($counts[$charge['key']]??0)>pokelar_action_limit($state,$charge['key']))throw new DomainException('Azioni del round esaurite.');
            $out[$kind]=['available'=>true,'actionCharges'=>$charges,'revision'=>$revision];
        }catch(DomainException $ex){
            $out[$kind]=['available'=>false,'actionCharges'=>$charges??[],'reasonLabel'=>$ex->getMessage(),'revision'=>$revision];
        }
    }
    return $out;
}
function pokelar_battle_projection(PDO $pdo, array $row, bool $master, int $trainer): array
{
    $state = pokelar_json_decode_array($row['state_json']);
    if($row['status']==='draft' && isset($row['campaign_id']))$state['combatRules']=pokelar_combat_settings($pdo,$row['campaign_id'])['combatRules']??POKELAR_COMBAT_DEFAULTS;
    $state['abilitySelectionReady']=pokelar_battle_abilities_ready($state);
    $state['abilitySelection']=pokelar_battle_ability_selection_view($pdo,$state,$master,$trainer,$row['status']);
    if ($row['status'] !== 'ended') pokelar_battle_sync_gas($pdo,$state);
    $state['environment']=pokelar_battle_v6_environment_view($state,$master);
    if ($master) $state['fieldPresets']=array_values(pokelar_battle_field_preset_catalog());
    else unset($state['fieldPresets']);
    if (in_array($row['status'], ['active','paused'], true) && !pokelar_battle_has_ordinary_turn($state['participants'][$state['activeKey'] ?? '']??[])) {
        $state['activeKey'] = pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']))[0] ?? null;
    }
    $events = $pdo->prepare('SELECT round_number, data_json, created_at FROM battle_events WHERE battle_id = ? ORDER BY id DESC');
    $events->execute([$row['id']]);
    $journal = [];
    $resolved = [];
    foreach ($events as $event) {
        $data = pokelar_json_decode_array($event['data_json']);
        if ((int) $event['round_number'] === (int) $state['round']) pokelar_battle_count_resolution($resolved,$data);
        if ($master && ($data['kind']??null)==='roll_damage' && isset($data['details']['damageRoll']))unset($data['roll']);
        if (!$master && empty($data['public']) && ($data['trainerId'] ?? null) !== $trainer) continue;
        if (!$master) {
            $itemMessages = ($data['trainerId'] ?? null) === $trainer ? ($data['details']['itemMessages'] ?? []) : [];
            unset($data['details'], $data['applied'], $data['actionMoveId'], $data['actionTurn'], $data['actionReaction'], $data['actionTargets']);
            if ($itemMessages) $data['details'] = ['effectMessages'=>$itemMessages];
            if (($data['trainerId'] ?? null) !== $trainer) unset($data['roll']);
        }
        $journal[] = $data + ['round' => (int) $event['round_number'], 'time' => $event['created_at']];
    }

    $state['fieldItemOptions'] = $master ? array_map(static fn(array $r): array => ['name'=>$r['item']['heldItemName'],'team'=>$r['team']],
        array_filter($state['displacedHeld'] ?? [],static fn(array $r): bool => $r['disposition']==='field')) : [];
    unset($state['displacedHeld']);
    if(!empty($state['combatRules']['autoRoll'])){
        foreach($state['pending'] as &$attack){
            if($attack['kind']!=='move'||empty($attack['roll']['passed']))continue;
            foreach($attack['targets'] as $key){
                if(!isset($attack['responsesByTarget'][$key]))$attack['availableDefenses'][$key]=pokelar_auto_defenses($pdo,(int)$row['id'],$state,$attack,$key);
            }
        }
        unset($attack);
    }
    $roundActions = pokelar_battle_count_pending_actions($state,$resolved);
    $participants = [];
    foreach ($state['participants'] ?? [] as $entry) {
        if(($entry['kind']??null)==='trainer')$entry['inArena']=!empty($entry['inArena']);
        $pokemon = null;
        $own = $trainer > 0 && ($entry['trainerId'] ?? null) === $trainer;
        if (!$master && !$own) {
            if (empty($entry['active'])) continue;
            $entry = array_intersect_key($entry, array_flip(['key','team','active','initiative','turnOrder','abilityInitiative','publicName','visible','appearance','isPokemon','manualOutOfRange','inArena']));
            if (!empty($entry['visible'])) $entry['photo'] = $state['participants'][$entry['key']]['photo'] ?? null;
            unset($entry['trainerId']);
        } elseif ($entry['pokemonId'] ?? null) {
            $pokemon = $entry['pokemon'] ?? pokelar_battle_card($pdo,$state, $entry['pokemonId']);
            if ($pokemon) $entry['heldEquipment'] = pokelar_battle_held_equipment($pdo,$state,$entry,$pokemon);
            if ($pokemon && !isset($entry['pokemon'])) {
                $entry['pokemon'] = array_intersect_key(pokelar_battle_live_pokemon($pdo,$state,$entry,$pokemon), array_flip([
                    'name','species','formName','spriteUrl','dexNumber','types','rank','hpCurrent','hpMax','willCurrent','willMax',
                    'statusCondition','pokeballItemId','pokeballName','pokeballImageUrl','heldItemName','stats','skills','moves','abilities','derived','trainingPoints',
                    ...($master ? ['alliedAbilities','fieldAbilities','abilityWeight','weightKg','gender','_battleRaisedAttributes'] : []),
                ]));
            }
        }
        $member = $state['participants'][$entry['key']];
        $mega = $state['battleForms'][$member['pokemonId'] ?? 0]['mega'] ?? null;
        if ($mega && ($own || $master || !empty($entry['visible']))) {
            $entry['megaForm'] = $mega['name'];
            if (!empty($entry['visible']) && !$own && !$master) {
                $appearance = pokelar_battle_card($pdo,$state,$member['pokemonId']);
                $entry['appearance'] = $mega['name'];
                $entry['photo'] = $appearance['spriteUrl'] ?? $entry['photo'] ?? null;
            }
        }
        if ($row['status']!=='ended' && ($master || $own) && !empty($member['pokemonId'])) {
            $megaCheck = pokelar_battle_mega_check($pdo,$state,$member);
            if ($megaCheck !== null) {
                $entry['megaRequirements'] = $megaCheck['reasons'];
                if ($row['status']!=='active') $entry['megaRequirements'][] = 'La lotta non è attiva.';
                $entry['megaReady'] = $row['status']==='active' ? ($megaCheck['profile']['name'] ?? null) : null;
                $entry['megaRequested'] = ($state['megaRequests'][$entry['key']] ?? null)===[$state['round'],$state['turnSequence'] ?? 0];
            }
        }
        $illusion = $state['illusions'][$entry['key']] ?? null;
        if (($master || $own) && !empty($entry['pokemon']['spriteUrl']) &&
            (isset($state['battleForms'][$entry['pokemonId'] ?? 0]) || isset($state['transformations'][$entry['pokemonId'] ?? 0]))) {
            $entry['photo'] = $entry['pokemon']['spriteUrl'];
        }
        if ($illusion && !$master && !$own && !empty($entry['visible'])) {
            $entry['publicName'] = $illusion['nickname'] ?: $illusion['name'];
            $entry['photo'] = $illusion['sprite_url'];
            $entry['appearance'] = $illusion['species_name'];
        }
        if (($master || $own) && !empty($entry['pokemon'])) {
            $card = pokelar_battle_live_pokemon($pdo,$state,$member,$pokemon ?? $entry['pokemon']);
            foreach ($entry['pokemon']['moves'] as &$knownMove) {
                if (empty($knownMove['isLearned'])) continue;
                $rules = pokelar_battle_move_rules($pdo,$knownMove);
                $knownMove=pokelar_battle_catalog_move($knownMove,$rules);
                $category=pokelar_slug((string)($knownMove['category']??''));
                if(in_array($category,['physical','fisico','fisica'],true))
                    $knownMove['effectiveContact']=pokelar_battle_is_close_physical($knownMove,$rules,$card);
                $precisionDisabled = ($state['combatEffects'][$member['key']]['noGuardRound'] ?? null) === $state['round'] ||
                    !empty($state['closeout'][$member['pokemonId']]['miracleEye']) ||
                    pokelar_battle_has_ability($card,'keen-eye','sguardofermo');
                $knownMove['previewAccuracyPenalty'] = $precisionDisabled ? 0 : pokelar_battle_printed_accuracy_penalty($state,$rules,$card);
                $accuracyBase = pokelar_battle_formula_pool($knownMove['accuracyFormula'] ?? null,$card,$rules['power'] ?? null);
                if ($accuracyBase !== null) {
                    $knownMove['previewAccuracyDice'] = pokelar_battle_accuracy_effect_dice($state,$member['key'],$rules,$card);
                    if (pokelar_item_held_bonus($card,'accuracyDice')) $knownMove['previewAccuracyItem'] = $card['heldItemName'];
                    $knownMove['previewAccuracyPool'] = max(0,min(100,$accuracyBase+$knownMove['previewAccuracyDice']));
                }
                if (!pokelar_battle_is_support($knownMove)) {
                    $effective = pokelar_battle_effective_move($state,$knownMove,$rules,$card);
                    $knownMove['previewDamagePool'] = pokelar_battle_damage_base($state,$effective,pokelar_item_move_rules($rules,$effective,$card),$card);
                }
                $charge = $state['combatEffects'][$member['key']]['charge'] ?? [];
                if (($charge['moveId'] ?? null) === ($knownMove['id'] ?? 0)) $knownMove['chargeTargets'] = $charge['targets'];
                $knownMove['targetMode'] = pokelar_battle_target_mode((string)($rules['target'] ?? ''),(string)($rules['slug'] ?? ''));
                if (in_array($knownMove['targetMode'],['area','enemies','randomEnemy','selfAndAllies','ally','allies','selfOrAlly','single','singleEnemy','enemySide'],true)) {
                    $release=($state['combatEffects'][$member['key']]['charge']['moveId'] ?? null) === ($knownMove['id'] ?? 0);
                    $knownMove['targetCandidates'] = pokelar_battle_target_candidates($pdo,$state,$member,$rules,$knownMove['targetMode'],$release);
                    if($master&&!$release&&!pokelar_battle_is_support($knownMove)&&in_array($knownMove['targetMode'],['single','singleEnemy'],true)){
                        $knownMove['manualRangeOverrideCandidates']=array_values(array_diff(
                            pokelar_battle_target_candidates($pdo,$state,$member,$rules,$knownMove['targetMode'],false,true),$knownMove['targetCandidates']));
                    }
                }
                $reaction = pokelar_battle_reaction_with_ability($rules,$knownMove,$entry['pokemon']);
                if (!empty($reaction['reaction']) || pokelar_battle_mechanics($rules,'terrainReaction')) $knownMove['battleReaction'] = $reaction['reaction'] ?? '';
            }
            unset($knownMove);
        }
        if ($master || $own) {
            if (!empty($entry['pokemon'])) $entry['conditions'] = pokelar_battle_condition_cards($state,$entry['key'],$entry['pokemon']);
            $entry['helpAccuracy'] = !empty($state['combatEffects'][$entry['key']]['helpAccuracy']);
            $entry['helpDamage'] = !empty($state['combatEffects'][$entry['key']]['helpDamage']);
            $entry['temporaryEffects'] = array_values(array_filter([
                $entry['helpAccuracy'] ? 'Altruismo · prossima precisione o prova +2d6' : null,
                !empty($state['combatEffects'][$entry['key']]['anticipation']) ? 'Presagio · una mossa avversaria può essere letale o superefficace' : null,
                $entry['helpDamage'] ? 'Altruismo · prossimo danno +2d6' : null,
                !empty($state['combatEffects'][$entry['key']]['flashFire']) ? 'Fuocardore · +1d6 Fuoco per la scena' : null,
                !empty($state['combatEffects'][$entry['key']]['speedBoost']) ? 'Acceleratore · Destrezza +' .
                    $state['combatEffects'][$entry['key']]['speedBoost'] . ' per la lotta' : null,
            ]));
            if (pokelar_item_held_bonus($pokemon ?? [],'battleMoneyMultiplier')) {
                $money=array_values(array_filter($pokemon['_heldEffects'],static fn($e)=>$e['kind']==='battleMoneyMultiplier'))[0]['multiplier'];
                $entry['modifiers'][]='Premio monetario da lotta ×'.$money.' · applicazione del Master, nessun saldo automatico';
            }
            if ($master && !empty($entry['pokemon'])) {
                $entry['abilityChoices'] = pokelar_battle_ability_choices($state,$entry,$pokemon ?? $entry['pokemon']);
            }
            $berries = $state['combatEffects'][$entry['key']]['gluttonyBerries'] ?? [];
            if ($berries) $entry['heldBerries'] = array_column($berries,'heldItemName','heldInventoryId');
            $entry['finishedRound']=isset($state['finishedActions'][$entry['key']]);
            $entry['roundActions'] = $roundActions[$entry['key']] ?? 0;
            if($row['status']==='active'&&empty($member['pokemonId'])&&!empty($member['trainerId']))
                $entry['actionPreviews']=pokelar_battle_action_previews($state,$member,$resolved,(int)$row['revision']);
            $block = pokelar_campaign_heal_block($pdo,(int)($member['pokemonId'] ?? 0));
            if ($block !== null) $entry['temporaryEffects'][] = pokelar_campaign_heal_block_message($block);
            if (($pokemon['hpCurrent'] ?? -1) === 0 && (isset($state['combatEffects'][$entry['key']]['potionTreatment']) ||
                isset($pokemon['battleProfile']['potionStabilization']))) {
                $entry['temporaryEffects'][] = 'Ferite stabilizzate – il Pokémon rimane svenuto.';
            }

            foreach ($state['heldV5Activations'][$member['pokemonId'] ?? 0] ?? [] as $item) {
                $entry['temporaryEffects'][] = $item.' · attivato in questa lotta';
            }

            $vitals = $entry['pokemon'] ?? pokelar_battle_vitals($pdo,$entry,false,$state);
            if ($vitals) {
                $uses = pokelar_battle_will_state($state, $entry['key']);
                $entry['will'] = $uses + ['current'=>$vitals['willCurrent'], 'max'=>$vitals['willMax'],
                    'pain'=>pokelar_battle_pain($vitals), 'able'=>$vitals['hpCurrent'] > 0];
                if (!empty($entry['pokemon']) && empty($state['outcome']) && $master) {
                    $entry['obedience'] = pokelar_battle_obedience($pdo,$entry,$entry['pokemon']);
                    $entry['obeying'] = $state['obedience'][$entry['key']] ?? null;
                }
                $entry['will']['spentLast'] = $uses['spentLast'] && $vitals['willCurrent'] === 0;
                if (empty($entry['pokemonId'])) {
                    $entry['hp'] = ['current'=>$vitals['hpCurrent'], 'max'=>$vitals['hpMax']];
                }
            }
            if (empty($entry['pokemonId']) && !empty($entry['trainerId'])) {
                $entry['trainerSkills'] = pokelar_battle_trainer_skills($pdo, $entry['trainerId']);
            }
        }
        if ($own || $master) {
            $entry['luckyChant']=!empty($state['combatEffects'][$entry['key']]['v6LuckyChant']);
            $entry['grappling']=isset($state['effects']['grapple:'.$entry['key']]);
            if (empty($entry['pokemonId']) && !empty($entry['trainerId'])) {
                $subject=pokelar_battle_maneuver_card($pdo,$state,$entry);
                $entry['maneuverStats']=$subject['stats'];
                $entry['maneuverSkills']=$subject['skills'];
            }
        }
        if ($own || $master) $entry['healingRoom'] = max(0,3-($state['healing'][$entry['key']] ?? 0));
        $entry['own'] = $own;
        if($master || $own) $entry['rechargeActions']=pokelar_battle_recharge_due($state,$entry);
        $participants[] = $entry;
    }
    $state['participants'] = $participants;
    if ($master) {
        $state['conditionCatalog'] = array_map(static fn(array $definition): string => $definition[0],POKELAR_BATTLE_CONDITIONS);
        $byKey = array_column($participants,null,'key');
        foreach ($state['pending'] ?? [] as $id => $action) {
            if ($action['kind'] === 'capture') {
                $target = $byKey[$action['targets'][0] ?? '']['pokemon'] ?? null;
                if ($target) {
                    $state['pending'][$id]['capture'] = pokelar_battle_capture_preview($target) + [
                        'pool'=>pokelar_battle_capture_seal($action['captureBall'] ?? ''),
                        'itemProfile'=>pokelar_item_capture_pending_profile($pdo,$action),'targetDex'=>$target['stats']['dex'] ?? null,'targetWeightKg'=>$target['weightKg'] ?? null,'round'=>$state['round'],
                        'runAway'=>pokelar_battle_has_ability($target,'run-away','fugafacile'),
                    ];
                }
            }
            if ($action['kind'] !== 'move') continue;
            $move = $action['move'] ?? [];
            $state['pending'][$id]['defenseOptions'] = empty($action['chargePreparation']) ? pokelar_battle_defense_options($pdo,$move) : [];
            $actorMember=$byKey[$action['key']] ?? [];
            $attacker = $actorMember['pokemon'] ?? (!empty($move['typelessManeuver']) && $actorMember ?
                pokelar_battle_maneuver_card($pdo,$state,$actorMember) : []);
            if (!empty($move['defeatist'])) $attacker = pokelar_battle_defeatist_stats($attacker);
            $rules = pokelar_battle_move_rules($pdo,$move);
            try {$rules=pokelar_item_move_rules($rules,$move,$attacker);} catch (DomainException $e) {$state['pending'][$id]['heldResolutionNote']=$e->getMessage();}
            if (!empty($rules['heldPowerNeedsMaster'])) $state['pending'][$id]['heldResolutionNote']='Strumento Scelta: il Master indica la riserva prima della Difesa, senza presumere un minimo di Potenza.';
            $state['pending'][$id]['abilityDice'] = pokelar_battle_technician_dice($pdo,$move,$attacker);
            $move = pokelar_battle_effective_move($state,$move,$rules,$attacker);
            $give = pokelar_battle_mechanics($rules,'heldTransfer')[0] ?? [];
            $state['pending'][$id]['catalogEffect'] = ($give['mode'] ?? '')==='give'
                ? 'Cede lo strumento tenuto a un bersaglio privo di strumento.'
                : ($rules['effect_description'] ?? null);
            $state['pending'][$id]['mechanismV6']=pokelar_battle_v6_move($rules);
            $state['pending'][$id]['effectiveType'] = $move['type'] ?? null;
            $state['pending'][$id]['canChooseDrainTarget'] = ($rules['slug'] ?? '') === 'parabolic-charge' && empty($action['drainTarget']);
            $switcher = pokelar_battle_switcher_rule($rules);
            if ($switcher && $master) {
                foreach ($action['targets'] as $targetKey) {
                    $forced = $switcher['recipient']==='resolved_target';
                    $member = $state['participants'][$forced ? $targetKey : $action['key']] ?? null;
                    if (!$member || empty($member['pokemonId'])) continue;
                    $preview = $state;
                    unset($preview['pending'][$id]);
                    $options = pokelar_battle_switcher_options($pdo,$preview,$member,$forced,pokelar_battle_breaks_effects($attacker));
                    $state['pending'][$id]['switcherByTarget'][$targetKey] = [
                        'options'=>(object)$options,'decoy'=>!empty($switcher['selfDamage']),
                        'wildEnd'=>!$options && pokelar_battle_switcher_wild_end($pdo,$preview,$member,$switcher),
                    ];
                }
            }
            $state['pending'][$id]['sheerForceAvailable'] = pokelar_battle_sheer_force_available($move,$rules,$attacker);
            $state['pending'][$id]['sheerForceItemAvailable'] = !$state['pending'][$id]['sheerForceAvailable'] &&
                pokelar_battle_sheer_force_available($move,$rules,$attacker,true);
            $state['pending'][$id]['sheerForce'] = !empty($move['sheerForce']);
            $state['pending'][$id]['conditionalDamageDice'] = !empty($action['damageLadder']) ?
                [] : pokelar_battle_damage_effect_dice($state,$byKey[$action['key']] ?? [],$move,$rules,$attacker) + ['Sequenza'=>pokelar_battle_repeat_modifier($rules,$move)['damageDice']];
            $state['pending'][$id]['damageBonuses'] = pokelar_battle_damage_bonuses($move,$rules,$attacker,$action['roll'] ?? []);
            $lucky=null;
            $state['pending'][$id]['damageBase'] = $move['closeoutBidePool'] ?? pokelar_battle_closeout_pool($state,$rules,$attacker,
                $byKey[$action['targets'][0] ?? '']['pokemon'] ?? []) ?? pokelar_battle_damage_base($state,$move,$rules,$attacker,$previewTrace,$lucky);
            if ($lucky!==null && !pokelar_battle_mechanics($rules,'dynamicDamagePool')) {
                $state['pending'][$id]['lucky']=$lucky;
                $state['pending'][$id]['damageBase']-=$lucky['included'];
            }
            $extraDice=pokelar_battle_closeout_dice($state,$byKey[$action['key']] ?? [],$rules,$move,$attacker);
            if ($extraDice && empty($action['damageLadder'])) $state['pending'][$id]['conditionalDamageDice']['Effetto del profilo']=$extraDice;
            if ($master && ($instruction=pokelar_battle_mechanics($rules,'masterMove')[0]['instruction'] ?? null)) {
                $choice=$action['sleepTalkChoice'] ?? [];
                $state['pending'][$id]['masterMove']=$choice ? $instruction.' Esito: '.$choice['move'].' · '.$choice['target'].'.' : $instruction;
            }
            $poolRule=pokelar_battle_mechanics($rules,'dynamicDamagePool')[0] ?? null;
            if ($poolRule) {
                try {
                    $state['pending'][$id]['damageBase']=pokelar_battle_catalog_damage_pool($poolRule,$attacker,
                        $byKey[$action['targets'][0] ?? '']['pokemon'] ?? null);
                } catch (DomainException $error) {
                    $state['pending'][$id]['heldResolutionNote']=$error->getMessage();
                }
            }
            $state['pending'][$id]['accuracyBase'] = pokelar_battle_formula_pool($move['accuracyFormula'] ?? null,$attacker,$rules['power'] ?? null);
            if ($state['pending'][$id]['accuracyBase'] !== null) {
                $state['pending'][$id]['accuracyBase'] += pokelar_battle_accuracy_effect_dice($state,$action['key'],$rules,$attacker);
            }
            $acting = $byKey[$action['key']] ?? [];
            if (pokelar_battle_mechanics($rules,'reuseSpentItem') && !empty($acting['pokemonId'])) {
                $state['pending'][$id]['recycleOptions'] = (object)pokelar_battle_recycle_options($state,$acting);
                $state['pending'][$id]['recycleTargets'] = (object)array_column(array_filter($byKey,
                    static fn(array $p): bool=>!empty($p['active']) && !empty($p['pokemonId']) &&
                        $p['team']===$acting['team'] && ($p['pokemon']['hpCurrent'] ?? 0)>0),'name','key');
            }
            if (pokelar_battle_mechanics($rules,'teaTime')) {
                foreach ($action['targets'] as $targetKey) {
                    $preview = pokelar_battle_tea_preview($pdo,array_replace($state,['participants'=>$byKey]),[$targetKey]);
                    $owner = $byKey[$targetKey]['trainerId'] ?? null;
                    if ($owner && isset($state['teaActions'][$action['id']]['owners'][$owner])) $preview['bag'] = [];
                    $state['pending'][$id]['teaByTarget'][$targetKey] = [
                        'token'=>pokelar_battle_tea_token($preview),
                        'held'=>array_values(array_column($preview['held'],'heldItemName')),
                        'bag'=>array_values(array_map(static fn(array $i): array=>['id'=>(int)$i['id'],'name'=>$i['item_name'],'quantity'=>$i['quantity']],$preview['bag'])),
                    ];
                }
            }
            if ($master && pokelar_battle_mechanics($rules,'eatHeldBerry')) $state['pending'][$id]['manualBerryAvailable']=true;
            if (array_filter(pokelar_battle_mechanics($rules,'heldLoss'),static fn(array $r): bool=>$r['disposition']==='lost')) {
                $state['pending'][$id]['lostItemChoice']=true;
            }
            if ($master && pokelar_battle_mechanics($rules,'heldThrow')) $state['pending'][$id]['throwOnFailureAvailable']=true;
            $state['pending'][$id]['fixedDamage'] = pokelar_battle_closeout_mode($rules,'closeoutPool')==='knockout'
                ? (($byKey[$action['targets'][0] ?? '']['pokemon']['hpCurrent'] ?? 0)+1) : pokelar_battle_fixed_damage($rules);
            $state['pending'][$id]['gravity'] = pokelar_battle_field_has($state,'gravity');
            $state['pending'][$id]['fieldChoices'] = pokelar_battle_field_choices($rules);
            $state['pending'][$id]['healingAmount'] = pokelar_battle_move_healing($state,$rules,$attacker);
            if (isset($state['pending'][$id]['accuracyBase'])) $state['pending'][$id]['accuracyBase']+=min(6,array_sum($action['maneuverHelp'] ?? []));
            $highest = null;
            foreach ($action['targets'] as $targetKey) {
                $target = $byKey[$targetKey]['pokemon'] ?? [];
                if(empty($state['participants'][$targetKey]['pokemonId'])&&!empty($state['participants'][$targetKey]['trainerId'])){
                    $target=pokelar_battle_maneuver_card($pdo,$state,$state['participants'][$targetKey]);
                }
                $hostile = ($byKey[$action['key']]['team'] ?? null) !== ($byKey[$targetKey]['team'] ?? null);
                $targetCard = $target;
                if ($hostile && !empty($byKey[$targetKey]['pokemonId']) && pokelar_battle_has_ability($attacker,'unaware','imprudenza')) {
                    $raw = pokelar_battle_card($pdo,$state,$byKey[$targetKey]['pokemonId']);
                    if ($raw) $targetCard = pokelar_battle_unaware_target($target,pokelar_battle_effective_pokemon($raw));
                }
                $field = pokelar_battle_damage_defense($state,$move,$rules,$targetCard,$attacker);
                if ($hostile && !empty($byKey[$action['key']]['pokemonId']) && pokelar_battle_has_ability($target,'unaware','imprudenza')) {
                    $raw = pokelar_battle_card($pdo,$state,$byKey[$action['key']]['pokemonId']);
                    $base = pokelar_battle_damage_base($state,$move,$rules,$attacker);
                    $unawareBase = $raw ? pokelar_battle_damage_base($state,$move,$rules,pokelar_battle_effective_pokemon($raw)) : null;
                    if ($base !== null && $unawareBase !== null) $field['unawareDice'] = $unawareBase-$base;
                }
                $critical = $state['pending'][$id]['damageBonuses']['critical'];
                $immunity = null;
                if(!empty($state['participants'][$targetKey]['pokemonId']))pokelar_battle_attack_effect($move,$target,$attacker,$immunity,$rules,$hostile);
                if (pokelar_battle_absorbs_damage($immunity)) $field['absorption'] = $immunity;
                $field['contactDamage'] = pokelar_battle_contact_damage_ability($move,$rules,$attacker,$target);
                $responseMove = $action['responsesByTarget'][$targetKey]['move'] ?? null;
                if ($responseMove && !empty($action['responsesByTarget'][$targetKey]['passed'])) {
                    $counterRules = pokelar_battle_move_rules($pdo,$responseMove);
                    $counterMove = pokelar_battle_effective_move($state,$responseMove,$counterRules,$target);
                    $counterImmunity = null;
                    pokelar_battle_attack_effect($counterMove,$attacker,$target,$counterImmunity,$counterRules,$hostile);
                    $field['counterContactDamage'] = pokelar_battle_contact_damage_ability($counterMove,$counterRules,$target,$attacker);
                    if (pokelar_battle_absorbs_damage($counterImmunity)) $field['counterAbsorption'] = $counterImmunity;
                }
                $infatuated = pokelar_battle_infatuated($state,$action['key'],$targetKey);
                $field['criticalBlocked'] = pokelar_battle_critical_blocked($target) || $infatuated || !empty($state['combatEffects'][$targetKey]['v6LuckyChant']);
                $field['analytic'] = pokelar_battle_analytic($attacker,$byKey[$action['key']] ?? [],$byKey[$targetKey] ?? [],$move);
                $field['forcedCritical'] = $infatuated ? 0 : pokelar_battle_forced_critical($attacker,$target,$byKey[$action['key']] ?? [],$byKey[$targetKey] ?? [],$move,$rules);
                try {
                    $field['abilityDice'] = pokelar_battle_weight_ability_dice($rules,$attacker,$target);
                    $field['abilityDice'] += array_sum(pokelar_battle_mechanic_damage_dice($rules,$state,$attacker,$target));
                    $field['itemMoveDice'] = pokelar_battle_held_move_dice($rules,$target)+($move['throwDice'] ?? 0);
                } catch (DomainException $error) {
                    $field['abilityRequired'] = $error->getMessage();
                }
                if (($byKey[$action['key']]['team'] ?? null) !== ($byKey[$targetKey]['team'] ?? null)) {
                    $field['rivalryDice'] = pokelar_battle_rivalry_dice($state,$move,$rules,$attacker,$target);
                    $field['oblivious'] = pokelar_battle_has_ability($target,'oblivious','indifferenza') &&
                        !pokelar_battle_breaks_effects($attacker);
                }
                $field['ripenDice'] = pokelar_battle_ripen_dice($rules,$attacker,$target);
                $field['missed'] = count($action['originalTargets'] ?? $action['targets']) > 1 && isset($action['roll']) &&
                    pokelar_battle_effective_successes($action['roll']) - ($move['targetAccuracyPenalties'][$targetKey] ?? 0) < $action['roll']['difficulty'];
                $state['pending'][$id]['fieldByTarget'][$targetKey] = $field;
                if ($field['criticalBlocked']) $field['defense'] += $critical;
                if ($field['missed'] || isset($action['damageByTarget'][$targetKey]) || !empty($action['responsesByTarget'][$targetKey]['passed'])) continue;
                $highest = max($highest ?? PHP_INT_MIN,$field['defense']-($field['abilityDice'] ?? 0)-$field['analytic']-max(0,$field['forcedCritical']-$critical));
            }
            $state['pending'][$id]['highestDefense'] = $highest;
            foreach ($action['damageByTarget'] ?? [] as $target => $staged) {
                $state['pending'][$id]['damageByTarget'][$target] = pokelar_battle_normalize_staged_damage($staged);
            }
        }
    }
    foreach ($state['battleForms'] ?? [] as $id=>$form) if (isset($form['mega'])) unset($state['battleForms'][$id]);
    unset($state['megaRequests'],$state['megaUsed'],$state['megaRestored']);
    unset($state['itemHistory'],$state['itemEmbargo'],$state['teaActions'],$state['heldV5Activations'],$state['heldSoundMoves']);
    if (!$master) {
        $state['moduleGrants'] = array_values(array_diff($state['moduleGrants'][$trainer] ?? [],['DEX']));
        $state['dexGrantedTargets']=array_values(array_filter(array_keys($state['dexGrants'][$trainer]??[]),static fn($k)=>pokelar_battle_dex_granted($state,$trainer,(string)$k)));
        unset($state['dexGrants'],$state['locationContext'],$state['locationOriginId']);
        unset($state['finishedActions'],$state['autoNotice']);
        unset($state['lastMove'], $state['flinchRound'], $state['combatEffects'], $state['statEffects'], $state['notes'], $state['awards'], $state['will'], $state['recoverableBalls'], $state['conditions'], $state['obedience'], $state['lineupChanges'], $state['healing']);
        unset($state['abilitySelections'],$state['abilityAwaitingEntry'],$state['airLock'],$state['gasTeams'],$state['abilityOverrides'],$state['roundBalls'],$state['battleForms'],$state['heldOverrides'],$state['transformations'],$state['illusions'],$state['illuminatedTeams'],$state['usedBerries'],$state['sceneBattleId']);
        $state['effects'] = array_values(array_map(static function (array $effect): array {
            unset($effect['owner']);
            return $effect;
        },array_filter($state['effects'] ?? [], static fn($effect) => empty($effect['secret']))));
        $state['reactable'] = [];
        $ownerKeys = array_column(array_filter($participants, static fn(array $entry): bool => $entry['own'] && $entry['active']), 'key');
        foreach ($state['pending'] ?? [] as $attack) {
            $eligible=array_intersect($ownerKeys,$attack['targets']);
            if (($attack['trainerId'] === $trainer && empty($state['combatRules']['autoRoll'])) || $attack['kind']==='disobedience') continue;
            if ($attack['kind']==='move' && pokelar_battle_is_support($attack['move'] ?? [])) {
                $attackRules=pokelar_battle_move_rules($pdo,$attack['move']);
                if (pokelar_slug($attackRules['target'] ?? '')==='lato-avversario-del-campo') {
                    $teams=array_column($participants,'team','key');
                    $sides=array_intersect_key($teams,array_fill_keys($attack['targets'],true));
                    foreach ($participants as $protector) if ($protector['own'] && $protector['active'] &&
                        in_array($protector['team'],$sides,true) && array_filter($protector['pokemon']['moves'] ?? [],
                            static fn(array $move): bool=>($move['moveId'] ?? null)===495 && !empty($move['isLearned']))) $eligible[]=$protector['key'];
                }
            }
            if (!$eligible) continue;
            if (!empty($attack['maneuver'])) continue;
            if ($attack['kind'] !== 'move') {
                $state['reactable'][] = ['id'=>$attack['id'],'label'=>'Azione in arrivo'];
                continue;
            }
            if (!empty($attack['askFate'])||empty($attack['roll']['passed'])) continue;
            $options = pokelar_battle_defense_options($pdo,$attack['move'] ?? []);
            foreach (array_unique($eligible) as $defender) {
                if (!empty($attack['chargePreparation']) || ($state['ambush']['target'] ?? null)===$defender) continue;
                if (pokelar_battle_target_accuracy($attack,$defender) < $attack['roll']['difficulty']) continue;
                if (isset($attack['responsesByTarget'][$defender]) || pokelar_battle_pending_responses($state,$attack['id'],$defender)) continue;
                if(isset($attack['availableDefenses'][$defender])&&!$attack['availableDefenses'][$defender])continue;
                // Use the participant projection, which has already removed concealed identities.
                $index = array_search($attack['key'],array_column($participants,'key'),true);
                $attacker = ($index === false ? null : $participants[$index]['publicName']) ?? 'Soggetto non identificato';
                $state['reactable'][] = ['id'=>$attack['id'],'targetKey'=>$defender,'attacker'=>$attacker,
                    'label'=>$attack['label'],'accuracy'=>pokelar_battle_target_accuracy($attack,$defender),'options'=>in_array($defender,$attack['targets'],true) ? ($attack['availableDefenses'][$defender]??pokelar_battle_target_defense_options($attack['move'] ?? [],$defender,$options)) : []];
            }
        }
        $state['maneuverActions']=[];
        $teams=array_column($participants,'team','key');
        $ownTeams=array_intersect_key($teams,array_fill_keys($ownerKeys,true));
        foreach ($state['pending'] as $candidate) {
            if ($candidate['kind']!=='move' && empty($candidate['deferredSkill'])) continue;
            $sameSide=in_array($teams[$candidate['key']] ?? null,$ownTeams,true);
            $covered=array_values(array_filter($candidate['targets'],static fn(string $key): bool=>in_array($teams[$key] ?? null,$ownTeams,true)));
            if ($sameSide && !isset($candidate['roll'])) $state['maneuverActions'][]=['id'=>$candidate['id'],
                'label'=>$candidate['label'],'formula'=>$candidate['move']['accuracyFormula'] ?? $candidate['deferredSkill']['formula'] ?? '', 'help'=>true,'targets'=>[]];
            elseif ($candidate['kind']==='move' && !$sameSide && $covered && !pokelar_battle_is_support($candidate['move'])) $state['maneuverActions'][]=['id'=>$candidate['id'],
                'label'=>'Attacco in arrivo','targets'=>$covered];
        }
        unset($state['maneuverUses'],$state['v6Wishes'],$state['v6Actions'],$state['moveTypeChanges'],$state['moveSoundLocks'],
            $state['catalogMoveRounds'],$state['catalogDelayedConditions'],$state['firstPokemonRound'],$state['closeout'],$state['closeoutFaints'],$state['closeoutField'],$state['closeoutDelayed']);
        $state['pending'] = array_values(array_map(static function (array $action): array {
            unset($action['autoResponded'],$action['availableDefenses'],$action['damageByTarget'], $action['responsesByTarget'], $action['clashDamageApplied'], $action['damageLadder'], $action['shields'],$action['dexIdentity']);
            return $action;
        }, array_filter($state['pending'] ?? [], static fn(array $action) => $action['trainerId'] === $trainer)));
        $bundle = pokelar_fetch_trainer_bundle($pdo, $trainer, includeMegaSummary:false);
        $state['inventory'] = array_values(array_filter($bundle['borsaItems'] ?? [],
            static fn($item) => ($item['section'] ?? '') === 'TASCA'));
        $rosterFields = array_fill_keys(['dbId','name','species','dexNumber','spriteUrl','isReserve','hpCurrent','hpMax','pokeballItemId','pokeballName','pokeballImageUrl'], true);
        $megaRoster = [];
        foreach ($participants as $entry) {
            if (!empty($entry['own']) && !empty($entry['megaForm']) && !empty($entry['pokemon'])) {
                $megaRoster[$entry['pokemonId']] = array_intersect_key($entry['pokemon'],$rosterFields);
            }
        }
        $state['roster'] = array_map(static fn(array $member) => array_replace(array_intersect_key($member,$rosterFields),
            $megaRoster[$member['dbId']] ?? []), $bundle['members'] ?? []);
    }
    foreach($state['pending'] as &$pending)unset($pending['requestedBody']);
    unset($pending);
    $state['pending'] = pokelar_battle_roll_projection($state['pending'] ?? []);
    return ['id'=>(int) $row['id'], 'name'=>$row['name'], 'status'=>$row['status'], 'revision'=>(int) $row['revision'],
        'state'=>$state, 'events'=>array_reverse(pokelar_battle_roll_projection($journal))];
}

function pokelar_battle_resolve_inventory(PDO $pdo, int $trainer, int $inventory, int $quantity): string
{
    pokelar_lock_trainer_inventory($pdo, $trainer);
    $query = $pdo->prepare('SELECT ti.*, i.is_consumable FROM trainer_inventory ti LEFT JOIN items i ON i.id=ti.item_id WHERE ti.trainer_id=? AND ti.id=? FOR UPDATE');
    $query->execute([$trainer, $inventory]);
    $item = $query->fetch();
    if (!$item || (int) $item['quantity'] < 1 || !in_array($item['section'], ['TASCA','BORSA','HEALING'], true)) {
        throw new DomainException('Strumento non disponibile.');
    }
    if (pokelar_catalog_mega_equipment($pdo,(int)$item['item_id'],$item['item_name'])) {
        throw new DomainException('L’equipaggiamento Mega non è consumabile.');
    }
    $maxUses = (int) ($item['max_uses'] ?? 0);
    $reserved = pokelar_inventory_reserved($pdo,$inventory);
    if ($reserved) pokelar_inventory_require_free($pdo,$item,$maxUses || !empty($item['units_json']) ? 1 : $quantity);
    $units = pokelar_json_decode_array($item['units_json']);
    if ($units) {
        $left = $quantity;
        foreach ($units as &$unit) {
            $available = max(0,(int) ($unit['maxUses'] ?? 0) - (int) ($unit['usedCount'] ?? 0));
            $consume = min($available,$left);
            $unit['usedCount'] = (int) ($unit['usedCount'] ?? 0) + $consume;
            $left -= $consume;
        }
        unset($unit);
        if ($left) throw new DomainException('Utilizzi curativi insufficienti.');
        $pdo->prepare('UPDATE trainer_inventory SET units_json=? WHERE id=?')->execute([json_encode($units),$inventory]);
    } elseif ($maxUses > 0) {
        $used = (int) $item['used_count'];
        if ($used + $quantity > $maxUses) throw new DomainException('Utilizzi insufficienti.');
        $pdo->prepare('UPDATE trainer_inventory SET used_count=? WHERE id=?')->execute([$used+$quantity,$inventory]);
    } elseif ($item['is_consumable'] === null || !empty($item['is_consumable'])) {
        if ((int) $item['quantity'] < $quantity) throw new DomainException('Quantità dello strumento insufficiente.');
        $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-? WHERE id=?')->execute([$quantity,$inventory]);
    }
    return (string) ($item['item_name'] ?? 'Strumento');
}

function pokelar_battle_capture(PDO $pdo, int $pokemon, int $trainer, bool $reserve, ?int $happiness, ?int $loyalty, ?int $pokeballId = null,?string $scope=null,?int $encounterId=null): void
{
    if($encounterId!==null&&$scope===null)throw new LogicException('Scoped encounter capture only');
    $args=$scope!==null?[$scope]:[];$where=$scope!==null?' AND campaign_id=?':'';
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped capture requires context lock');
    if($scope!==null&&!pokelar_col_exists($pdo,'trainer_pokemon','pokeball_item_id'))pokelar_cam_deny(503,'CAM_CAPTURE_SCHEMA_NOT_READY');
    $ball = pokelar_pokeball_catalog_item($pdo,$pokeballId,$scope);
    $owner = $pdo->prepare('SELECT id FROM trainers WHERE id=? AND is_archived=0'.$where.' FOR UPDATE');
    $owner->execute([$trainer,...$args]);
    if (!$owner->fetchColumn()) throw new DomainException('Allenatore non disponibile.',$scope!==null?404:0);
    $query = $pdo->prepare('SELECT trainer_id,species_id,battle_profile_json FROM trainer_pokemon WHERE id=?'.$where.' FOR UPDATE');
    $query->execute([$pokemon,...$args]);
    $row = $query->fetch();
    if(!$row)throw new DomainException('Pokémon non disponibile.',$scope!==null?404:0);
    if ($row['trainer_id'] !== null) throw new DomainException('Il Pokémon non è più selvatico.');
    if($scope!==null){
        // A manual capture cannot mutate any open roster. A resolved
        // encounter capture may change its own verified wild participant only.
        if($encounterId!==null){
            $enc=pokelar_cam_battle_row($pdo,$scope,$encounterId);
            if(!in_array($enc['status'],['active','paused'],true))throw new DomainException('Combattimento non disponibile.',409);
            $roster=pokelar_json_decode_array($enc['state_json']);
            pokelar_cam_battle_roster_guard($pdo,$scope,$roster,$encounterId);
            $foundWild=$foundTrainer=false;
            foreach($roster['participants'] as $m){
                if(empty($m['active']))continue;
                if($m['kind']==='pokemon'&&$m['pokemonId']===$pokemon&&$m['trainerId']===null)$foundWild=true;
                if($m['kind']==='trainer'&&$m['trainerId']===$trainer)$foundTrainer=true;
            }
            if(!$foundWild||!$foundTrainer)throw new DomainException('Cattura non disponibile nella lotta.',409);
        }
        $q=$pdo->prepare("SELECT id,status,state_json FROM battle_encounters WHERE campaign_id=? AND status IN ('draft','active','paused','ended') ORDER BY id FOR UPDATE");$q->execute([$scope]);
        foreach($q->fetchAll() as $encounter){
            if($encounterId!==null&&(int)$encounter['id']===$encounterId)continue;
            $state=pokelar_json_decode_array($encounter['state_json']);
            if($encounter['status']==='ended'&&($state['sceneEnded']??true)!==false)continue;
            foreach($state['participants']??[] as $m)
                if((int)($m['pokemonId']??0)===$pokemon)throw new DomainException('Chiudi la scena di combattimento prima della cattura manuale.',409);
        }
    }
    $profile = pokelar_json_decode_array($row['battle_profile_json']);
    if (($profile['capturable'] ?? true) === false) throw new DomainException('Il Master ha contrassegnato questo esemplare come non catturabile.');
    $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_number),0)+1 FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=?'.$where);
    $slot->execute([$trainer,(int)$reserve,...$args]);
    $next = (int) $slot->fetchColumn();
    if (!$reserve && $next > 6) throw new DomainException('Squadra piena. Usa la riserva.');
    $profile['state'] = 'catturato';
    $pdo->prepare('UPDATE trainer_pokemon SET trainer_id=?,is_reserve=?,slot_number=?,happiness=COALESCE(?,happiness),
        loyalty=COALESCE(?,loyalty),battle_profile_json=?,pokeball_item_id=? WHERE id=?'.$where)
        ->execute([$trainer,(int) $reserve,$next,$happiness,$loyalty,json_encode($profile),$ball['id'] ?? null,$pokemon,...$args]);
    if ($row['species_id'] !== null) {
        $pdo->prepare('INSERT INTO trainer_pokedex (trainer_id,species_id,seen,caught) VALUES (?,?,1,1)
            ON DUPLICATE KEY UPDATE seen=1,caught=1')->execute([$trainer,$row['species_id']]);
    }
}

function pokelar_battle_save_profile(PDO $pdo, int $id, array $body): void
{
    if (!isset($body['battleProfile']) || !is_array($body['battleProfile'])) return;
    $profile = $body['battleProfile'];
    $effects = [];
    foreach ($profile['typeOverrides'] ?? [] as $type => $value) {
        if (pokelar_type_key((string) $type) !== $type || !in_array($value, [-2,-1,0,1,2,'immune'], true)) continue;
        $effects[$type] = $value;
    }
    $state = $profile['state'] ?? 'libero';
    $query = $pdo->prepare('SELECT types,battle_profile_json FROM trainer_pokemon WHERE id=? FOR UPDATE');
    $query->execute([$id]);
    $result = $query->fetch();
    $types = (string) ($result['types'] ?? '');
    $previous = pokelar_json_decode_array($result['battle_profile_json'] ?? null);
    $new = ['state'=>in_array($state, ['libero','incontrato','in combattimento','fuggito','catturato','KO'], true) ? $state : 'libero',
        'location'=>pokelar_battle_text($profile['location'] ?? '', 150), 'behavior'=>pokelar_battle_text($profile['behavior'] ?? '', 1000),
        'capturable'=>($profile['capturable'] ?? true) === true, 'alpha'=>($profile['alpha'] ?? false) === true,
        'typeOverrides'=>$effects] + $previous;
    $pdo->prepare('UPDATE trainer_pokemon SET battle_profile_json=?, type_matchups_json=?
        WHERE id=?')->execute([json_encode($new),json_encode(pokelar_type_matchups($types,$effects)), $id]);
}

function pokelar_battle_participant_key(): string
{
    // Decimal-only strings become integer keys in PHP arrays.
    return 'p' . bin2hex(random_bytes(8));
}

function pokelar_battle_participant(string $key, array $source, string $kind, string $team, bool $visible, bool $active): array
{
    $pokemon = $kind === 'pokemon';
    return ['key'=>$key,'team'=>$team,'trainerId'=>$source['trainer_id'] === null ? null : (int) $source['trainer_id'],
        'sourceId'=>(int) $source['id'],'kind'=>$kind,'isPokemon'=>$pokemon,'isPlayer'=>$source['trainer_type'] === 'PG',
        'pokemonId'=>$pokemon ? (int) $source['id'] : null,'name'=>$source['name'],'owner'=>$source['owner_name'] ?? 'Selvatico',
        'photo'=>$source['sprite_url'],'visible'=>$visible,'publicName'=>$visible ? $source['name'] : 'Soggetto non identificato',
        'initiative'=>null,'active'=>$active,'appearance'=>'','modifiers'=>[]];
}

function pokelar_battle_deploy_candidate(PDO $pdo, array $participants, int $trainer, int $pokemonId,array $state=[],?string $scope=null): array
{
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped deployment requires context lock');
    $find = $pdo->prepare('SELECT p.id,p.trainer_id,p.name,p.sprite_url,t.trainer_type,t.name AS owner_name
        FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id'.($scope!==null?' AND t.campaign_id=p.campaign_id':'').'
        WHERE p.id=? AND p.trainer_id=? AND p.hp_current>0 AND t.is_archived=0'.($scope!==null?' AND p.campaign_id=? AND p.is_reserve=0':'').' FOR UPDATE');
    $find->execute([$pokemonId,$trainer,...($scope!==null?[$scope]:[])]);
    $pokemon = $find->fetch();
    if (!$pokemon || (isset($state['battleForms'][$pokemonId]['mega']) &&
        (pokelar_battle_card($pdo,$state,$pokemonId,$scope)['hpCurrent'] ?? 0)<=0)) {
        throw new DomainException('Il Pokémon non appartiene alla tua squadra o non può entrare in campo.');
    }
    if($scope!==null)$pokemon['sprite_url']=null; // Do not expose private legacy media.
    foreach ($participants as $entry) {
        if (($entry['pokemonId'] ?? null) !== $pokemonId) continue;
        if ($entry['trainerId'] !== $trainer || $entry['active']) throw new DomainException('Il Pokémon è già schierato o appartiene a un altro partecipante.');
        return [$pokemon,$entry['key']];
    }
    if (count($participants) >= 80) throw new DomainException('Il campo è pieno.');
    return [$pokemon,null];
}

// Quote lineup cost without mutating the committed quota.
function pokelar_battle_deploy_quote(array $state,array $trainer,bool $includePending=true,int $operations=1):array{
    if(!in_array($operations,[1,2],true))throw new DomainException('Quota formazione non valida.');
    if(empty($trainer['active'])||!empty($trainer['pokemonId'])||empty($trainer['trainerId']))
        throw new DomainException('Allenatore non disponibile.');
    if(!empty($trainer['inArena'])&&($state['activeKey']??null)!==$trainer['key'])
        throw new DomainException('Attendi il turno dell’Allenatore.');
    $before=(int)($state['lineupChanges'][$trainer['trainerId']]??0);
    if($includePending)foreach($state['pending']??[] as $p){
        if(($p['trainerId']??null)!==$trainer['trainerId']||!in_array($p['kind']??'', ['deploy','withdraw','switch'],true)||!empty($p['counted']))continue;
        if(!isset($p['lineupOperations'])||!in_array($p['lineupOperations'],[1,2],true))
            throw new DomainException('Risolvi prima la richiesta di formazione già in attesa.');
        $before+=$p['lineupOperations'];
    }
    $cost=!empty($trainer['inArena'])?$operations:max(0,$before+$operations-2)-max(0,$before-2);
    return $cost?[['key'=>$trainer['key'],'cost'=>$cost]]:[];
}
function pokelar_battle_request_deploy(PDO $pdo, array &$state, int $trainer, array $body, string $request,int $battleId,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped deployment requires context lock');
        pokelar_cam_battle_row($pdo,$scope,$battleId);
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
    }
    $owned = array_values(array_filter($state['participants'], static fn(array $entry) => ($entry['trainerId'] ?? null) === $trainer));
    $trainers = array_values(array_filter($owned, static fn(array $entry) => $entry['kind'] === 'trainer'));
    $active = array_values(array_filter($owned, static fn(array $entry) => $entry['active']));
    $source = $trainers[0] ?? null;
    if (!$source || empty($source['active']) || count($state['pending']) >= 120) throw new DomainException('Schieramento non disponibile.');
    $vitals=pokelar_battle_vitals($pdo,$source,false,$state,$scope);
    if(!$vitals||$vitals['hpCurrent']<=0)throw new DomainException('Allenatore svenuto.');
    $charges=pokelar_battle_deploy_quote($state,$source);
    pokelar_battle_assert_charges($pdo,$battleId,$state,$charges,$scope);
    $pokemonId = pokelar_battle_int($body['pokemonId'] ?? null,1,PHP_INT_MAX);
    foreach ($state['pending'] as $pending) {
        if (($pending['deployPokemonId'] ?? null) === $pokemonId) throw new DomainException('C’è già una richiesta di ingresso per questo Pokémon.');
    }
    pokelar_battle_require_ability($state,$pokemonId);
    [$pokemon] = pokelar_battle_deploy_candidate($pdo,$state['participants'],$trainer,$pokemonId,$state,$scope);
    $label = 'Metti in campo · '.$pokemon['name'];
    $state['pending'][$request] = ['id'=>$request,'key'=>$source['key'],'trainerId'=>$trainer,'kind'=>'deploy',
        'label'=>$label,'note'=>'','targets'=>[],'deployPokemonId'=>$pokemonId,'lineupOperations'=>1,'actionCharges'=>$charges,'actionKey'=>$source['key']];
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$trainer,'public'=>false,'key'=>$source['key']];
}

// Normal recall/switch uses the existing roster and switcher restrictions,
// never the administrative participant.active toggle.
function pokelar_battle_recall_member(PDO $pdo,array $state,array $trainer,string $key,?string $scope=null):array{
    $p=$state['participants'][$key]??[];
    if(empty($p['active'])||empty($p['pokemonId'])||($p['trainerId']??null)!==$trainer['trainerId']||$p['team']!==$trainer['team'])
        throw new DomainException('Seleziona un tuo Pokémon schierato.');
    if($blocked=pokelar_battle_cannot_switch($pdo,$state,$p,$scope))throw new DomainException($blocked.' impedisce il ritiro del Pokémon.');
    return $p;
}
function pokelar_battle_lineup_trainer(array $state,array $source):array{
    foreach($state['participants'] as $p)if(!empty($p['active'])&&empty($p['pokemonId'])&&
        !empty($p['trainerId'])&&$p['trainerId']===$source['trainerId']&&$p['team']===$source['team'])return $p;
    throw new DomainException('Allenatore non disponibile nella lotta.');
}
function pokelar_battle_request_recall(PDO $pdo,int $battleId,array &$state,array $source,array $body,string $request,?string $scope=null):array{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped recall requires context lock');
        pokelar_cam_battle_row($pdo,$scope,$battleId);
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
    }
    $trainer=pokelar_battle_lineup_trainer($state,$source);
    $owner=$trainer['trainerId'];$kind=$body['kind'];
    if(!empty($body['reactionTo']))throw new DomainException('Il cambio di formazione non è una reazione.');
    $vitals=pokelar_battle_vitals($pdo,$trainer,false,$state,$scope);
    if(!$vitals||$vitals['hpCurrent']<=0)throw new DomainException('Allenatore svenuto.');
    $recall=$body['recallKey']??(!empty($source['pokemonId'])?$source['key']:null);
    if(!is_string($recall)||(!empty($source['pokemonId'])&&$recall!==$source['key']))
        throw new DomainException('Indica il Pokémon da richiamare.');
    $old=pokelar_battle_recall_member($pdo,$state,$trainer,$recall,$scope);
    $operations=$kind==='switch'?2:1;$enter=null;$existing=null;$pokemon=null;
    if($kind==='switch'){
        $candidate=$body['deployPokemonId']??null;
        if($candidate===null&&is_array($body['targets']??null)&&count($body['targets'])===1&&is_string($body['targets'][0]))
            $candidate=$state['participants'][$body['targets'][0]]['pokemonId']??null;
        $enter=pokelar_battle_int($candidate,1,PHP_INT_MAX);
        pokelar_battle_require_ability($state,$enter);
        [$pokemon,$existing]=pokelar_battle_deploy_candidate($pdo,$state['participants'],$owner,$enter,$state,$scope);
        if($existing!==null&&$state['participants'][$existing]['team']!==$trainer['team'])
            throw new DomainException('Pokémon non disponibile nello schieramento.');
    }
    foreach($state['pending'] as $p){
        if(($p['recallKey']??null)===$recall||($enter!==null&&($p['deployPokemonId']??null)===$enter))
            throw new DomainException('Pokémon già coinvolto in una richiesta di formazione.');
    }
    $charges=pokelar_battle_deploy_quote($state,$trainer,true,$operations);
    pokelar_battle_assert_charges($pdo,$battleId,$state,$charges,$scope);
    $label=($kind==='switch'?'Cambio · ':'Richiamo · ').$old['name'].($pokemon?' → '.$pokemon['name']:'');
    $state['pending'][$request]=['id'=>$request,'key'=>$trainer['key'],'trainerId'=>$owner,'kind'=>$kind,'label'=>$label,
        'note'=>'','targets'=>[],'recallKey'=>$recall,'deployPokemonId'=>$enter,'lineupOperations'=>$operations,
        'actionCharges'=>$charges,'actionKey'=>$trainer['key']];
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'public'=>false,'key'=>$trainer['key']];
}
function pokelar_battle_finish_encounter(PDO $pdo,array &$state,int $id,array $body,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped closeout requires context lock');
        $root=pokelar_cam_battle_row($pdo,$scope,$id);
        if(!in_array($root['status'],['draft','active','paused'],true))throw new DomainException('Combattimento non disponibile.',409);
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$id);
        // Fail closed for unconverted forms and ambiguous held ledgers.
        // A consumed held item leaves an empty override, but its physical
        // equipment has already been cleared in the same CAM transaction.
        foreach(['battleForms','megaRestored','transformations','illusions'] as $domain)
            if(!empty($state[$domain]))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(!is_array($state['heldOverrides']??[]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        $rosterIds=[];
        foreach($state['participants'] as $key=>$member)
            if(($member['kind']??null)==='pokemon')$rosterIds[$member['pokemonId']]=$key;
        // Validate the physical cards, not the temporary projections. A
        // transfer is closed only when its whole original/destination
        // mapping is present; unsupported mid-transfer effects stay gated.
        $physical=$state;unset($physical['heldOverrides']);
        $origins=[];$stockIds=[];
        foreach($state['heldOverrides']??[] as $holder=>$override){
            if(!is_int($holder)||!isset($rosterIds[$holder])||!is_array($override))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            if($override===[])continue;
            $original=$override['originalHolder']??null;
            if(!is_int($original)||!isset($rosterIds[$original])||isset($origins[$original])||
                !array_key_exists($original,$state['heldOverrides'])||
                !is_int($override['heldItemId']??null))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            $originalCard=pokelar_battle_scoped_condition_card($pdo,$physical,$rosterIds[$original],$scope,true,true);
            $object=pokelar_battle_held_item($originalCard);
            if(!$object||$object!=$override) pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            $owner=$state['participants'][$rosterIds[$holder]]['trainerId'];
            pokelar_battle_scoped_held_transfer_guard($pdo,$override,$owner,$scope);
            // Validate exact unit counters before any closeout writes.
            $stock=$override['heldInventoryId'];
            if($stock!==null){
                if(isset($stockIds[$stock]))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                $stockIds[$stock]=true;
                if($owner!==$override['inventoryOwner']){
                    $q=$pdo->prepare('SELECT quantity,max_uses,used_count,units_json FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');
                    $q->execute([$stock,$override['inventoryOwner']]);$entry=$q->fetch(PDO::FETCH_ASSOC);
                    if(!$entry)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                    $split=pokelar_battle_scoped_held_unit_split($entry);
                    if(($split['unit']!==null||$split['movedUsed']>0)&&
                        pokelar_inventory_reserved($pdo,$stock,$original,$scope)>0)
                        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                }
            }elseif($override['inventoryOwner']!==null) pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            $origins[$original]=true;
        }
        foreach($state['heldOverrides']??[] as $holder=>$override){
            $card=pokelar_battle_scoped_condition_card($pdo,$physical,$rosterIds[$holder],$scope,true,true);
            if(pokelar_battle_held_item($card)!==null&&!isset($origins[$holder]))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            if($origins&&(!empty($state['closeout'][$holder]['fury'])||!empty($state['closeout'][$holder]['furyAttempts'])))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        }
        // Do not mix pending transfers with field recovery until their
        // joint ledger and shared inventory reservations are converted.
        if(!empty($state['displacedHeld'])){
            if($origins)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            pokelar_battle_scoped_field_closeout_guard($pdo,$state,$scope);
        }
        foreach($state['participants'] as $key=>$member){
            if(!empty($state['combatEffects'][$key]['harvestedBerries'])||!empty($state['combatEffects'][$key]['gluttonyBerries']))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            if(empty($member['pokemonId']))continue;
            $card=pokelar_battle_scoped_condition_card($pdo,$physical,$key,$scope,true,true);
            if(!empty($card['battleProfile']['commanderScene'])&&$card['battleProfile']['commanderScene']!==$id)
                pokelar_cam_deny(409,'CAM_BATTLE_STATE_NOT_READY');
        }
    }
    pokelar_battle_lock_closeout_owners($pdo,$state,$scope);
    if($scope!==null&&!empty($origins)){
        // Commit the verified placement once, before ordinary cleanup
        // reads the now-canonical physical cards.
        pokelar_battle_finalize_held_transfers($pdo,$state,$scope);
        unset($state['heldOverrides']);
    }
    foreach ($state['participants'] as $member) pokelar_battle_closeout_end_fury($pdo,$state,$member,$scope);
    $exhausted = pokelar_battle_end_mega($pdo,$state);
    unset($state['dexGrants']);
    $state['audioEnded']=(int)round(microtime(true)*1000);
    $state['audioEnding']=in_array($body['audioEnding']??'',['victory','defeat'],true)?$body['audioEnding']:'';
    $state['outcome'] = pokelar_battle_text($body['outcome'] ?? '',1000);
    $state['sceneEnded'] = ($body['endScene'] ?? true) === true;
    if ($state['sceneEnded']) {
        pokelar_battle_restore_balls($pdo,$state,'recoverableBalls',$scope);
        pokelar_battle_restore_balls($pdo,$state,'roundBalls',$scope);
        $exhausted = [...$exhausted,...pokelar_battle_end_scene_will($pdo,$state,$scope)];
        pokelar_battle_release_commander($pdo,$state,$id,$scope);
    }
    foreach ($state['participants'] as $member) {
        if (empty($member['pokemonId']) || !empty($state['megaRestored'][$member['pokemonId']])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (!$pokemon) continue;
        $labels = pokelar_battle_statuses($pokemon['statusCondition']);
        $persistent = array_filter($labels,static fn(string $label): bool =>
            (POKELAR_BATTLE_CONDITIONS[pokelar_battle_status_key($label)][1] ?? null) !== 'volatile');
        if ($labels !== $persistent) pokelar_battle_apply_status($pdo,$state,$member['key'],$pokemon,implode(', ',$persistent),[],$scope,$scope!==null);
    }
    foreach (array_keys($state['battleForms'] ?? []) as $idWithForm) {
        $baseCard = pokelar_admin_fetch_single_pokemon($pdo,$idWithForm);
        if (!$baseCard) continue;
        $pdo->prepare('UPDATE trainer_pokemon SET hp_current=LEAST(hp_current,?),will_current=LEAST(will_current,?) WHERE id=?')
            ->execute([$baseCard['hpMax'],$baseCard['willMax'],$idWithForm]);
    }
    unset($state['battleForms']);
    pokelar_battle_finalize_held_transfers($pdo,$state,$scope);
    foreach (array_keys($state['displacedHeld'] ?? []) as $event) pokelar_battle_recover_field_item($pdo,$state,$event,$scope);
    // Harvest remains gated in the scoped preflight above.
    if($scope===null)pokelar_battle_harvest($pdo,$state);
    unset($state['heldOverrides'],$state['transformations'],$state['illusions']);
    pokelar_battle_snapshot_final($pdo,$state,$scope);
    $state['effects'] = [];
    unset($state['statEffects'],$state['combatEffects'],$state['abilityOverrides'],$state['gasTeams']);
    return $exhausted;
}

function pokelar_battle_initial_state():array{
    return ['round'=>1,'participants'=>[],'effects'=>[],'pending'=>[],'activeKey'=>null,'allowNormal'=>false,
        'location'=>'','description'=>'','notes'=>'','outcome'=>'','awards'=>[],'moduleRules'=>[],'moduleGrants'=>[]];
}
function pokelar_battle_setup_settings(array &$row,array &$state,string $status,array $body):void{
                $row['name'] = pokelar_battle_text($body['name'] ?? '',120) ?: $row['name'];
                if (isset($body['environmentsV6']) && is_array($body['environmentsV6'])) {
                    $state['environment']['legacyTerrainV6']=array_values(array_unique(array_merge(
                        $state['environment']['legacyTerrainV6'] ?? [],
                        array_intersect($state['environment']['v6'] ?? [],POKELAR_V6_TERRAINS),
                        array_intersect(array_filter($body['environmentsV6'],'is_string'),POKELAR_V6_TERRAINS))));
                    $state['environment']['v6']=pokelar_battle_v6_natural_ids($body['environmentsV6']);
                }
                if (isset($body['nightV6'])) $state['environment']['v6Night']=$body['nightV6']===true;
                foreach (['location'=>150,'description'=>1000,'notes'=>2000] as $field=>$max) {
                    if (isset($body[$field])) $state[$field] = pokelar_battle_text($body[$field],$max);
                }
                if (isset($body['registerDex'])) $state['registerDex'] = $body['registerDex'] === true;
                if (isset($body['official'])) {
                    $state['official'] = $body['official'] === true;
                    if ($status !== 'draft') pokelar_battle_validate_official_lineup($state);
                }

}
function pokelar_battle_setup_add(PDO $pdo,array &$state,string $status,array $body,array &$entry,?string $scope=null):void{
                $kind = $body['kind'] ?? '';
                $selected = pokelar_battle_int($body['sourceId'] ?? null,1,PHP_INT_MAX);
                $team = pokelar_battle_text($body['team'] ?? '',40);
                if (!$team || !in_array($kind,['trainer','pokemon'],true)) throw new DomainException('Seleziona uno schieramento e un partecipante.');
                $key = pokelar_battle_participant_key();
                $present = array_filter($state['participants'], static fn(array $entry) => $entry['sourceId'] === $selected && $entry['kind'] === $kind);
                if ($present || count($state['participants']) >= 80) throw new DomainException('Partecipante già presente o campo pieno.');
                $find = $pdo->prepare($kind === 'pokemon' ? 'SELECT p.id,p.trainer_id,p.name,p.sprite_url,t.trainer_type,t.name AS owner_name
                    FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id'.($scope!==null?' AND t.campaign_id=p.campaign_id':'').' WHERE p.id=? AND COALESCE(t.is_archived,0)=0'.
                    ($scope!==null?' AND p.campaign_id=? AND (p.trainer_id IS NULL OR t.id IS NOT NULL)':'') :
                    'SELECT id,id AS trainer_id,name,image_url AS sprite_url,trainer_type,name AS owner_name FROM trainers WHERE id=? AND is_archived=0'.($scope!==null?' AND campaign_id=?':''));
                $find->execute([$selected,...($scope!==null?[$scope]:[])]);
                $source = $find->fetch();
                if (!$source) throw new DomainException('Partecipante non disponibile.',$scope!==null?404:0);
                if($scope!==null)$source['sprite_url']=null;
                $state['participants'][$key] = pokelar_battle_participant($key,$source,$kind,$team,!empty($body['visible']),empty($body['reserve']));
                if ($status !== 'draft') pokelar_battle_validate_official_lineup($state);
                $entry['label'] = 'Nuovo partecipante sul campo';
                $entry['public'] = $status !== 'draft';

}

// Extracted from the existing command handler. Legacy and scoped preview
// share the exact transition, turn ordering and post-command hooks.
function pokelar_battle_configure_participant(PDO $pdo,array &$state,string $status,array $body,string $key,?array $participant,array &$entry,bool $master,?string $scope=null):void{
                if (!$participant) throw new DomainException('Partecipante non trovato.');
                foreach (['publicName'=>120,'appearance'=>120] as $field=>$max) {
                    if (isset($body[$field])) $state['participants'][$key][$field] = pokelar_battle_text($body[$field],$max);
                }
                // COM01–03: zone is independent of roster activity. In live
                // encounters a Master decision schedules the ordinary change
                // for the next round, never an extra turn in the current one.
                if (array_key_exists('inArena',$body)) {
                    if(!$master||!is_bool($body['inArena'])||!empty($participant['pokemonId'])||empty($participant['active']))
                        throw new DomainException('Cambio zona non disponibile.',400);
                    if($body['inArena']&&!empty($state['official']))
                        throw new DomainException('Nelle lotte ufficiali gli Allenatori restano nella propria area.',409);
                    $m=&$state['participants'][$key];
                    if($status==='draft'){
                        $m['inArena']=$body['inArena'];unset($m['pendingArena'],$m['coverRef'],$m['coverLocated'],$m['coverTurnDeferred']);
                    }elseif(in_array($status,['active','paused'],true)){
                        if($body['inArena']===!empty($m['inArena']))unset($m['pendingArena']);
                        else $m['pendingArena']=$body['inArena'];
                    }else throw new DomainException('Combattimento concluso.',409);
                    unset($m);
                }
                if (($body['active'] ?? null) === false && !empty($state['combatEffects'][$key]['commanderBlocked'])) {
                    throw new DomainException('Torre di Comando impedisce il ritiro di Dondozo.');
                }
                if(array_key_exists('manualOutOfRange',$body)){
                    if(!$master||!is_bool($body['manualOutOfRange']))throw new DomainException('Controllo portata non disponibile.',400);
                    $state['participants'][$key]['manualOutOfRange']=$body['manualOutOfRange'];
                }
                if (array_key_exists('outOfRange',$body)) {
                    $excluded = $body['outOfRange'];
                    if (!is_array($excluded) || !array_is_list($excluded) || array_filter($excluded,static fn($id): bool => !is_string($id) || !isset($state['participants'][$id]) || $id === $key)) {
                        throw new DomainException('Portata non valida.');
                    }
                    $state['participants'][$key]['outOfRange'] = array_values(array_unique($excluded));
                }
                if (($body['active'] ?? null)===false) pokelar_battle_closeout_end_fury($pdo,$state,$participant,$scope);
                foreach (['visible','active'] as $field) if (isset($body[$field])) $state['participants'][$key][$field] = $body[$field] === true;
                if(empty($state['participants'][$key]['active']))unset($state['participants'][$key]['pendingArena']);
                if ($status !== 'draft') pokelar_battle_validate_official_lineup($state);
                if (!empty($body['focus'])) {
                    if (!pokelar_battle_has_ordinary_turn($state['participants'][$key])) throw new DomainException('Il partecipante non ha un turno ordinario.');
                    if ($state['pending']) throw new DomainException('Risolvi le azioni in attesa prima di cambiare turno.');
                    if (($state['activeKey'] ?? null) !== $key) {
                        $leaving = $state['participants'][$state['activeKey'] ?? ''] ?? [];
                        pokelar_battle_closeout_end_fury($pdo,$state,$leaving,$scope);
                        $state['turnSequence'] = ($state['turnSequence'] ?? 0) + 1;
                        pokelar_battle_cover_turn($state,$key);
                    }
                    $state['activeKey'] = $key;
                }
                if ((isset($state['ambush']) || array_filter($state['pending'] ?? [],static fn(array $p):bool=>($p['kind'] ?? '')==='ambush')) &&
                    (isset($body['initiative']) || !empty($body['rollInitiative']) || !empty($body['focus']))) throw new DomainException('Completa prima l’azione anticipata di Imboscata.');
                if (isset($body['initiative'])) $state['participants'][$key]['initiative'] = pokelar_battle_int($body['initiative'],-99,999);
                if (!empty($body['rollInitiative'])) {
                    $base = $participant['pokemonId']
                        ? (pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope)['derived']['initiative'] ?? null)
                        : (pokelar_battle_trainer_traits($pdo, (int) $participant['trainerId'],$scope)['initiative'] ?? null);
                    if ($base === null) throw new DomainException('Iniziativa base mancante. Inserisci il risultato del tavolo.');
                    $face = random_int(1,6);
                    $state['participants'][$key]['initiative'] = $base + $face;
                    $state['participants'][$key]['initiativeBase'] = $base;
                    $entry['details'] = ['initiativeBase'=>$base,'die'=>$face,'initiative'=>$base+$face,'mode'=>'digital'];
                    $entry['label'] = 'Iniziativa registrata';
                }
                if (isset($body['modifier'])) {
                    $modifier = pokelar_battle_text($body['modifier'],150);
                    $state['participants'][$key]['modifiers'] = $modifier === '' ? [] : [$modifier];
                }
                if (isset($body['modifiers'])) {
                    $modifiers = $body['modifiers'];
                    if (!is_array($modifiers) || !array_is_list($modifiers) || count($modifiers) > 20 ||
                        array_filter($modifiers,static fn($item): bool => !is_string($item) || trim($item) === '')) {
                        throw new DomainException('Elenco dei modificatori non valido.');
                    }
                    $state['participants'][$key]['modifiers'] = array_map(static fn(string $item): string => pokelar_battle_text($item,150),$modifiers);
                }
                if (isset($body['hpDelta']) || isset($body['willDelta'])) {
                    $vitals = pokelar_battle_vitals($pdo,$participant,true,$state,$scope);
                    if (!$vitals || isset($body['hp']) || isset($body['will'])) throw new DomainException('Variazione dei parametri vitali non valida.');
                    $hp = isset($body['hpDelta']) ? max(0,min($vitals['hpMax'],$vitals['hpCurrent'] + pokelar_battle_int($body['hpDelta'],-1,1))) : null;
                    $will = isset($body['willDelta']) ? max(0,min($vitals['willMax'],$vitals['willCurrent'] + pokelar_battle_int($body['willDelta'],-1,1))) : null;
                    if ($hp !== null && $hp > $vitals['hpCurrent'] &&
                        ($block = pokelar_campaign_heal_block($pdo,(int)($participant['pokemonId'] ?? 0),$scope)) !== null) {
                        if (!$master) throw new DomainException(pokelar_campaign_heal_block_message($block));
                        $entry['details']['effectMessages'][] = 'Forzatura del Master · '.pokelar_campaign_heal_block_message($block);
                    }
                    pokelar_battle_write_vitals($pdo,$state,$participant,$hp,$will,$scope);
                    $entry['label'] = 'Parametri vitali aggiornati';
                }
                if ($participant['pokemonId'] && (isset($body['hp']) || isset($body['will']) || isset($body['condition']))) {
                    $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
                    if (!$pokemon) throw new DomainException('Esemplare non disponibile.');
                    $hp = isset($body['hp']) ? pokelar_battle_int($body['hp'],0,$pokemon['hpMax']) : null;
                    $will = isset($body['will']) ? pokelar_battle_int($body['will'],0,$pokemon['willMax']) : null;
                    $condition = isset($body['condition']) ? pokelar_battle_text($body['condition'],255) ?: 'Sano' : null;
                    if ($hp !== null && $hp > $pokemon['hpCurrent'] &&
                        ($block = pokelar_campaign_heal_block($pdo,$participant['pokemonId'],$scope)) !== null) {
                        if (!$master) throw new DomainException(pokelar_campaign_heal_block_message($block));
                        $entry['details']['effectMessages'][] = 'Forzatura del Master · '.pokelar_campaign_heal_block_message($block);
                    }
                    pokelar_battle_write_vitals($pdo,$state,$participant,$hp,$will,$scope);
                    if ($condition !== null) {
                        $effect = pokelar_battle_apply_status($pdo,$state,$key,$pokemon,$condition);
                        if ($effect) $entry['details']['conditionDamage'] = $effect;
                    }
                }

}
function pokelar_battle_configure_order(array &$state,array $body,array &$entry,string $status):void{
                if (!empty($body['automatic'])) {
                    foreach ($state['participants'] as &$member) unset($member['turnOrder']);
                    unset($member);
                } else {
                    $keys = $body['keys'] ?? null;
                    $active = pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']));
                    if (!is_array($keys) || !array_is_list($keys) || count($keys) !== count($active) ||
                        array_filter($keys, static fn($key): bool => !is_string($key)) ||
                        count(array_unique($keys)) !== count($active) || array_diff($keys,$active)) {
                        throw new DomainException('Il campo è cambiato. Aggiorna l’ordine dei partecipanti.');
                    }
                    foreach ($state['participants'] as &$member) unset($member['turnOrder']);
                    unset($member);
                    foreach ($keys as $position => $entryKey) $state['participants'][$entryKey]['turnOrder'] = $position;
                }
                $entry['label'] = 'Ordine dei turni aggiornato';
                $entry['public'] = $status !== 'draft';

}
function pokelar_battle_execute_command(PDO $pdo,array &$row,array &$state,array $actor,array $body,?string $scope=null):array{
    $id=(int)$row['id'];$status=$row['status'];$action=$body['action'];$request=$body['requestId'];
    $master=$actor['role']==='master';$trainer=(int)($actor['trainer_id']??0);
    if($scope!==null){
        if(!$pdo->inTransaction()||$row['campaign_id']!==$scope)throw new LogicException('Scoped command requires verified root');
        // Until Pokemon entry/round/closeout hooks are scoped end-to-end,
        // this shared executor is reachable only for verified trainer-only scenes.
        pokelar_cam_battle_lifecycle_guard($pdo,$row,$scope,$state);
        if(!in_array($action,['start','pause','resume','end','close_scene','advance_turn','next','settings','participant','reorder','module_rules','spend_will','submit','roll_accuracy','roll_damage','resolve'],true))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(in_array($action,['submit','roll_accuracy','roll_damage','resolve'],true)&&($state['_camLifecycle']??null)!==2)
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(in_array($action,['roll_accuracy','roll_damage','resolve'],true)&&!$master)throw new DomainException('Controllo riservato al Master.',403);
        if(in_array($action,['roll_accuracy','roll_damage'],true)&&array_diff(array_keys($body),['action','requestId','expectedRevision','pendingId','targetKey','roll','declineCritical']))
            throw new DomainException('Richiesta di tiro non valida.',400);
    }
        $state['sceneBattleId'] = $id;
        // resolve can end an encounter after applying damage or held-item effects.
        // Prelock before either explicit or implicit closeout mutates any child.
        if (in_array($action,['end','close_scene','resolve'],true)) pokelar_battle_lock_closeout_owners($pdo,$state,$scope);
        pokelar_battle_sync_gas($pdo,$state,$scope);
        pokelar_battle_load_conditions($pdo,$state,$scope);
        $conditionsBefore = $state['conditions'] ?? [];
        $combatEffectsBefore = $state['combatEffects'] ?? [];
        $passivesBefore = $status === 'active' ? pokelar_battle_observed_passives($pdo,$state,$scope) : [];
        $previousParticipants = $status === 'draft' ? [] : $state['participants'];
        $round = $state['round'];
        $entry = ['kind'=>$action,'label'=>'Controlli tattici aggiornati','public'=>false];
        $key = pokelar_battle_text($body['key'] ?? '',50);
        $participant = $state['participants'][$key] ?? null;

        if (in_array($status,['active','paused'],true) && !pokelar_battle_abilities_ready($state) &&
            !in_array($action,['select_ability','settings','participant','add','pause','end'],true)) {
            throw new DomainException('Completa prima la scelta delle abilità per tutti i Pokémon della lotta.');
        }
        switch ($action) {
            case 'decline_fate':
                $pid=$body['pendingId']??'';
                $pending=$state['pending'][$pid]??[];
                if(empty($pending['askFate'])||($master&&!empty($state['participants'][$pending['key']]['isPlayer']))||(!$master&&($pending['trainerId']??null)!==$trainer))
                    throw new DomainException('Decisione non disponibile.',403);
                $state['pending'][$pid]['declinedFate']=true;
                unset($state['pending'][$pid]['askFate']);
                $entry=['kind'=>$action,'public'=>false,'trainerId'=>$pending['trainerId'],'label'=>'Prosegue senza Volontà'];
                break;
            case 'finish_actions':
                if(empty($state['combatRules']['autoPass'])||$status!=='active'||empty($participant['active'])||
                    ($master?!empty($participant['isPlayer']):($participant['trainerId']??null)!==$trainer)||
                    isset($state['finishedActions'][$key])||($body['round']??null)!==$round)
                    throw new DomainException('Rinuncia non disponibile.',403);
                foreach($state['pending'] as $pending)if(pokelar_battle_charged($pending,$key))
                    throw new DomainException('Risolvi prima l’azione in attesa.');
                $state['finishedActions'][$key]=true;
                $entry=['kind'=>$action,'key'=>$key,'trainerId'=>$participant['trainerId']??null,'public'=>false,'label'=>$participant['name'].' · azioni terminate'];
                break;
            case 'request_mega':
                if (!$master && ($participant['trainerId'] ?? null)!==$trainer) throw new DomainException('Pokémon di un altro Allenatore.',403);
                $entry = pokelar_battle_mega($pdo,$state,$participant,$status,$master,$body,true);
                break;
            case 'activate_mega':
                $entry = pokelar_battle_mega($pdo,$state,$participant,$status,$master,$body,false);
                break;
            case 'select_ability':
                $entry=pokelar_battle_select_ability($pdo,$state,$actor,$status,$body,$scope);
                break;
            case 'settings':
                pokelar_battle_setup_settings($row,$state,$status,$body);
                break;
            case 'add':
                pokelar_battle_setup_add($pdo,$state,$status,$body,$entry,$scope);
                break;
            case 'invalidate_cover':
                if(!$master||!in_array($status,['active','paused'],true)||!empty($state['official']))throw new DomainException('Controllo riparo non disponibile.',403);
                $ref=pokelar_battle_text($body['coverRef']??'',120);
                pokelar_battle_invalidate_integral_cover($state,$ref);
                $entry['label']='Riparo non disponibile · '.$ref;
                $entry['public']=true;
                break;
            case 'participant':
                pokelar_battle_configure_participant($pdo,$state,$status,$body,$key,$participant,$entry,$master,$scope);
                break;
            case 'reorder':
                pokelar_battle_configure_order($state,$body,$entry,$status);
                break;
            case 'start':
            case 'resume':
            case 'pause':
            case 'end':
                $allowed = ['start'=>['draft'],'resume'=>['paused'],'pause'=>['active'],'end'=>['active','paused']];
                if (!in_array($status,$allowed[$action],true)) throw new DomainException('Transizione del combattimento non valida.');
                if ($action === 'start' && !$state['participants']) throw new DomainException('Aggiungi almeno un partecipante.');
                if ($action === 'start') {
                    $state['audioStarted']=(int)round(microtime(true)*1000);
                    if ($state['pending']) throw new DomainException('Risolvi Imboscata prima di iniziare.');
                    if (!pokelar_battle_abilities_ready($state)) throw new DomainException('Ogni Pokémon deve avere una sola abilità scelta prima dell’inizio della lotta.');
                    pokelar_battle_validate_official_lineup($state);
                }
                if ($action === 'end') {
                    if ($state['pending']) throw new DomainException('Risolvi o annulla le azioni ancora in attesa.');
                    $exhausted = pokelar_battle_finish_encounter($pdo,$state,$id,$body,$scope);
                    foreach($state['participants'] as &$m)unset($m['pendingArena']);unset($m);
                }
                $status = match ($action) {'start','resume'=>'active','pause'=>'paused','end'=>'ended'};
                $state['allowNormal'] = $action === 'pause' && !empty($body['allowNormal']);
                $entry = ['kind'=>$action,'label'=>match ($action) {'start'=>'Combattimento avviato','resume'=>'Combattimento ripreso',
                    'pause'=>'Combattimento in pausa','end'=>'Combattimento concluso'},'public'=>true];
                if (!empty($exhausted)) $entry['details']['exhausted'] = $exhausted;
                break;
            case 'close_scene':
                if ($status !== 'ended' || ($state['sceneEnded'] ?? true)) throw new DomainException('La scena è già conclusa o la lotta è ancora in corso.');
                pokelar_battle_restore_balls($pdo,$state,'recoverableBalls',$scope);
                $exhausted = pokelar_battle_end_scene_will($pdo,$state,$scope);
                pokelar_battle_release_commander($pdo,$state,$id,$scope);
                pokelar_battle_snapshot_final($pdo,$state,$scope);
                $state['sceneEnded'] = true;
                $entry = ['kind'=>$action,'label'=>'Scena conclusa','public'=>true,'details'=>['exhausted'=>$exhausted]];
                break;
            case 'field':
                if (!$master) throw new DomainException('Effetti del campo riservati al Master.',403);
                if (isset($body['remove'])) {
                    $entry['public']=pokelar_battle_remove_manual_field($state,$key);
                    $entry['label']='Effetto campo rimosso';
                    break;
                }
                if (isset($body['presetId'])) {
                    $entry=array_replace($entry,pokelar_battle_manual_preset($pdo,$state,$body,$request));
                    break;
                }
                if (in_array($body['kind'] ?? '',['Meteo','Terreno'],true)) {
                    $entry=array_replace($entry,pokelar_battle_manual_climate($pdo,$state,$body));
                    break;
                }
                $effectName = pokelar_battle_text($body['name'] ?? '',120);
                {
                    $kind = $body['kind'] ?? '';
                    if (!$effectName || !in_array($kind,['Meteo','Terreno','Barriera','Copertura','Pericolo','Visibilità','Sostituto','Blocco','Protezione','Altro'],true)) throw new DomainException('Effetto campo non valido.');
                    $effectId = $key ?: $request;
                    $state['effects'][$effectId] = ['key'=>$effectId,'kind'=>$kind,'name'=>$effectName,'rounds'=>isset($body['rounds']) ?
                        pokelar_battle_int($body['rounds'],1,100) : null,'team'=>pokelar_battle_text($body['team'] ?? '',40),'secret'=>!empty($body['secret'])];
                    if ($kind === 'Visibilità') $state['effects'][$effectId]['penalty'] = pokelar_battle_int($body['penalty'] ?? null,1,6);
                    if (in_array($kind,['Sostituto','Blocco','Protezione','Barriera','Copertura'],true)) {
                        $targetKey = pokelar_battle_text($body['protectedKey'] ?? '',50);
                        $target = $state['participants'][$targetKey] ?? null;
                        if ($target) {
                            $state['effects'][$effectId]['team'] = $target['team'];
                            $state['effects'][$effectId]['protectedKey'] = $targetKey;
                        }
                        if ($kind === 'Sostituto') {
                            if (!$target || empty($target['active']) || empty($target['pokemonId']) || pokelar_battle_substitute_key($state,$target)) {
                                throw new DomainException('Seleziona un Pokémon attivo senza sostituto.');
                            }
                            $state['effects'][$effectId]['hp'] = 2;
                        }
                        $stage = $body['protectionStage'] ?? '';
                        if (!in_array($stage,['','target','effect'],true)) throw new DomainException('Protezione non valida.');
                        if (in_array($kind,['Barriera','Copertura','Protezione'],true) && $stage !== '') {
                            if ($state['effects'][$effectId]['team'] === '') throw new DomainException('Indica lo schieramento o il Pokémon protetto.');
                            $state['effects'][$effectId]['protectionStage'] = $stage;
                        }
                    }
                    $entry['label'] = 'Effetto campo registrato';
                }
                $entry['public'] = empty($body['secret']);
                break;
            case 'next':
                if (isset($state['ambush'])) throw new DomainException('Completa il turno di Imboscata.');
                foreach ($state['participants'] as $member) {
                    if (empty($member['active']) || empty($member['pokemonId'])) continue;
                    $record = $state['combatEffects'][$member['key']] ?? [];
                    if (empty($record['escapeOptions']) && empty($record['dance'])) continue;
                    $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                    if (($card['hpCurrent'] ?? 0) <= 0) continue;
                    if (!empty($record['escapeOptions']) || pokelar_battle_has_ability($card,'dancer','sincrodanza')) {
                        throw new DomainException('Risolvi la scelta dell’abilità prima di proseguire.');
                    }
                }
                if ($status !== 'active' || $state['pending']) throw new DomainException('Risolvi le azioni pendenti prima di avanzare.');
                $entry['details']['roundEffects'] = [...pokelar_battle_end_round_effects($pdo,$state,null,$scope),...pokelar_item_held_round($pdo,$state,$scope),
                    ...pokelar_battle_closeout_round($pdo,$state,$scope)];
                pokelar_battle_restore_balls($pdo,$state,'roundBalls',$scope);
                $entry['details']['effectMessages'] = [...pokelar_battle_liquid_ooze_round($pdo,$state,$scope),
                    ...pokelar_battle_form_round($pdo,$state,$scope),...pokelar_battle_round_stat_abilities($pdo,$state,$scope)];
                foreach ($state['effects'] as $effectKey=>&$effect) {
                    if ($effect['rounds'] !== null && --$effect['rounds'] <= 0) unset($state['effects'][$effectKey]);
                }
                unset($effect);
                foreach ($state['participants'] as &$member) $member['modifiers'] = [];
                unset($member);
                $state['moduleGrants'] = [];
                $state['lineupChanges'] = [];
                $state['obedience'] = [];
                $state['healing'] = [];
                $state['fieldActions'] = [];
                unset($state['switcherActions'],$state['switcherBudgets'],$state['pursuitEvents'],$state['teaActions']);
                unset($state['finishedActions'],$state['roundComplete'],$state['autoNotice']);
                $state['round']++;
                pokelar_battle_apply_zone_boundary($state);
                unset($state['v6Actions']);
                $entry['details']['roundEffects']=[...$entry['details']['roundEffects'],...pokelar_battle_v6_wishes($pdo,$state,$scope),...pokelar_battle_catalog_start_round($pdo,$state,$scope),...pokelar_battle_closeout_start_round($pdo,$state,$scope)];
                pokelar_battle_round_ability_order($pdo,$state,$scope);
                $entry['details']['effectMessages'] = [...($entry['details']['effectMessages'] ?? []),...pokelar_battle_round_confusion($pdo,$state,$scope),...pokelar_battle_extreme_weather_damage($pdo,$state,$scope)];
                $state['turnSequence'] = 0;
                $state['activeKey'] = pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']))[0] ?? null;
                pokelar_battle_cover_turn($state,$state['activeKey']);
                $entry['label'] = 'Fine round ' . $round;
                $entry['public'] = true;
                break;
            case 'obedience':
                if ($status !== 'active' || !$participant || empty($participant['active']) || empty($participant['pokemonId'])) {
                    throw new DomainException('Prova di Lealtà non disponibile.');
                }
                $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
                if (!$pokemon || pokelar_battle_obedience($pdo,$participant,$pokemon,$scope) !== 'low' || isset($state['obedience'][$key])) {
                    throw new DomainException('La prova di Lealtà non è richiesta o è già stata effettuata.');
                }
                $roll = pokelar_battle_roll(['mode'=>'digital','pool'=>(int) ($pokemon['loyalty'] ?? 0),'difficulty'=>3,'formula'=>'Lealtà']);
                $state['obedience'][$key] = $roll['passed'];
                $entry['roll'] = $roll;
                $entry['key'] = $key;
                $entry['label'] = $roll['passed'] ? 'Il Pokémon obbedisce per il round' : 'Il Pokémon agisce secondo natura';
                break;
            case 'ice_break':
                if ($status !== 'active' || empty($participant['pokemonId']) || $state['pending']) throw new DomainException('Tentativo non disponibile.');
                $entry = pokelar_battle_ice_break($pdo,$state,$participant,$body,$scope);
                break;
            case 'ability_choice':
                if ($status !== 'active' || empty($participant['active']) || ($state['pending'] && ($body['ability'] ?? '') !== 'ripen')) {
                    throw new DomainException('Risolvi le azioni in attesa prima di usare questa abilità.');
                }
                if($scope!==null&&!$master)throw new DomainException('Scelta abilità riservata al Master.',403);
                $entry = pokelar_battle_choose_ability($pdo,$state,$participant,$body,$scope);
                break;
            case 'condition_edit':
                if ($status !== 'active' || empty($participant['pokemonId']) || $state['pending']) {
                    throw new DomainException('Risolvi le azioni in attesa prima di modificare le condizioni.');
                }
                $entry = pokelar_battle_edit_condition($pdo,$state,$participant,$body);
                break;
            case 'condition_check':
                if ($status !== 'active') throw new DomainException('Il combattimento non è in corso.');
                $entry = pokelar_battle_recover_status($pdo,$id,$state,$participant,$body,$scope);
                break;
            case 'module_rules':
                $module = strtoupper(pokelar_battle_text($body['module'] ?? '',32));
                $rule = $body['rule'] ?? '';
                if (!$module || !in_array($rule,['free','action','check','approval','blocked'],true)) throw new DomainException('Regola modulo non valida.');
                $state['moduleRules'][$module] = $rule;
                if($module==='DEX'&&$rule==='blocked'){
                    unset($state['dexGrants']);
                    foreach($state['pending'] as $pid=>$p)if(($p['module']??null)==='DEX')unset($state['pending'][$pid]);
                }
                $entry['label'] = 'Autorizzazione modulo aggiornata';
                break;
            case 'dex_revoke':
                if(!$master||!in_array($status,['active','paused'],true))throw new DomainException('Revoca DEX non disponibile.',403);
                $owner=pokelar_battle_int($body['trainerId']??null,1,PHP_INT_MAX);
                $targetKey=pokelar_battle_text($body['targetKey']??'',50);
                if(!isset($state['dexGrants'][$owner][$targetKey]))throw new DomainException('Autorizzazione DEX non disponibile.');
                unset($state['dexGrants'][$owner][$targetKey]);
                if(empty($state['dexGrants'][$owner]))unset($state['dexGrants'][$owner]);
                foreach($state['pending'] as $pid=>$p)if(($p['module']??null)==='DEX'&&($p['trainerId']??null)===$owner&&($p['targets'][0]??null)===$targetKey)unset($state['pending'][$pid]);
                $entry['label']='Autorizzazione DEX revocata';$entry['trainerId']=$owner;
                break;
            case 'release_grapple':
                if (!$master && ($participant['trainerId'] ?? null)!==$trainer) throw new DomainException('Non puoi liberare questa presa.');
                if ($status!=='active' || !$participant || !isset($state['effects']['grapple:'.$key])) throw new DomainException('Nessuna presa da liberare.');
                unset($state['effects']['grapple:'.$key]);
                $entry['label']='Lotta in presa · rilascio';
                break;
            case 'disobedience_decision':
                if($status!=='active')throw new DomainException('Il combattimento non è in corso.');
                $entry=pokelar_battle_decide_disobedience($pdo,$id,$state,$actor,$body);
                break;
            case 'submit':
                if ($status !== 'active' && !($status==='draft' && in_array($body['kind'] ?? '',['ambush','stabilize-an-ally'],true))) throw new DomainException('Il combattimento non è in corso.');
                $entry = $scope!==null
                    ? pokelar_battle_submit($pdo,$id,$state,$participant,$actor,$master,$body,$request,$scope)
                    : (($body['kind'] ?? '') === 'deploy'
                        ? pokelar_battle_request_deploy($pdo,$state,$trainer,$body,$request,$id)
                        : pokelar_battle_submit($pdo,$id,$state,$participant,$actor,$master,$body,$request));
                break;
            case 'spend_will':
                $purpose = $body['purpose'] ?? null;
                if ($status !== 'active' || !in_array($purpose, ['pain','reroll'], true)) throw new DomainException('Uso della Volontà non disponibile.');
                $spend = pokelar_battle_spend_will($pdo, $state, $participant, $actor, $master, $purpose,$scope);
                $entry = pokelar_battle_will_event($participant, $spend);
                break;
            case 'push_fate':
                if (!in_array($status, ['active','paused'], true)) throw new DomainException('Il combattimento non è in corso.');
                $entry = pokelar_battle_push_fate($pdo, $state, $body, $actor, $master);
                break;
            case 'award':
                if ($status !== 'ended' || !$participant || !$participant['pokemonId'] || isset($state['awards'][$key])) {
                    throw new DomainException('Ricompensa non disponibile o già assegnata.');
                }
                $points = pokelar_battle_int($body['points'] ?? null,1,999999);
                $query = $pdo->prepare('SELECT training_points FROM trainer_pokemon WHERE id=? FOR UPDATE');
                $query->execute([$participant['pokemonId']]);
                $old = $query->fetchColumn();
                if ($old === false || (int) $old + $points > 4294967295) throw new DomainException('Saldo TP non valido.');
                $total = (int) $old + $points;
                $pdo->prepare('UPDATE trainer_pokemon SET training_points=? WHERE id=?')->execute([$total,$participant['pokemonId']]);
                $pdo->prepare('INSERT INTO pokemon_training_history (pokemon_id,request_id,actor_email,action,points_delta,points_after,details_json)
                    VALUES (?,?,?,?,?,?,?)')->execute([$participant['pokemonId'],$request,$actor['email'],'battle_reward',$points,$total,json_encode(['battleId'=>$id])]);
                $state['awards'][$key] = $points;
                $entry['label'] = 'Ricompensa TP assegnata';
                break;
            case 'roll_accuracy':
            case 'roll_damage':
                if (!in_array($status, ['active','paused'], true)) throw new DomainException('Il combattimento non è in corso.');
                $entry = pokelar_battle_stage_move_roll($pdo, $id, $state, $body, $action,$scope);
                break;
            case 'advance_turn':
                foreach ($state['participants'] as $member) {
                    if (empty($member['active']) || empty($member['pokemonId'])) continue;
                    $record = $state['combatEffects'][$member['key']] ?? [];
                    if (empty($record['escapeOptions']) && empty($record['dance'])) continue;
                    $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                    if (($card['hpCurrent'] ?? 0) <= 0) continue;
                    if (!empty($record['escapeOptions']) || pokelar_battle_has_ability($card,'dancer','sincrodanza')) {
                        throw new DomainException('Risolvi la scelta dell’abilità prima di proseguire.');
                    }
                }
                if ($status !== 'active' || $state['pending']) throw new DomainException('Risolvi le azioni in attesa prima di cambiare turno.');
                $order = pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']));
                $position = array_search($state['activeKey'], $order, true);
                $leaving = $state['participants'][$state['activeKey']] ?? null;
                if (!empty($leaving['pokemonId'])) {
                    pokelar_battle_closeout_end_fury($pdo,$state,$leaving,$scope);
                    $card = pokelar_battle_card($pdo,$state,$leaving['pokemonId'],$scope);
                    if (isset($state['conditions'][$leaving['key']]['sleep']['earlyBirdTurns']) && $card &&
                        --$state['conditions'][$leaving['key']]['sleep']['earlyBirdTurns'] <= 0) {
                        pokelar_battle_remove_condition($pdo,$state,$leaving,$card,'sleep',$scope);
                        $entry['details']['effectMessages'][] = $leaving['name'] . ' · Sveglialampo · si sveglia';
                        $card = pokelar_battle_card($pdo,$state,$leaving['pokemonId'],$scope);
                    }
                    if ($card && in_array('flinch',array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'])),true)) {
                        pokelar_battle_remove_condition($pdo,$state,$leaving,$card,'flinch',$scope);
                        $entry = ['kind'=>'resolve','decision'=>'confirm','countsAction'=>true,'key'=>$leaving['key'],
                            'trainerId'=>$leaving['trainerId'],'public'=>false,'actionKind'=>'flinch','label'=>'Azione persa · Tentennamento'];
                    }
                }
                $wasAmbush=isset($state['ambush']);
                unset($state['ambush']);
                $state['turnSequence'] = ($state['turnSequence'] ?? 0) + 1;
                $state['activeKey'] = $wasAmbush ? ($order[0] ?? null) : $order[$position === false || !$order ? 0 : ($position + 1) % count($order)] ?? null;
                pokelar_battle_cover_turn($state,$state['activeKey']);
                if (($entry['actionKind'] ?? '') !== 'flinch') $entry['label'] = 'Turno successivo';
                break;
            case 'recover_field_item':
                if ($status!=='active' || !$participant || empty($participant['active']) || $state['activeKey']!==$key ||
                    pokelar_battle_accuracy_minimum($pdo,$id,$state,$key)>pokelar_action_limit($state,$key))
                    throw new DomainException('Il recupero richiede un’azione del combattente di turno.');
                $fieldId = $body['fieldItemId'] ?? null;
                if (!is_string($fieldId) || ($state['displacedHeld'][$fieldId]['team'] ?? null)!==$participant['team'])
                    throw new DomainException('Lo strumento non è recuperabile da questo lato.');
                $recovered = pokelar_battle_recover_field_item($pdo,$state,$fieldId);
                if ($recovered===null) throw new DomainException('Lo strumento non è più disponibile.');
                $entry = ['kind'=>'resolve','decision'=>'confirm','countsAction'=>true,'key'=>$key,'public'=>true,'label'=>'Recupero · '.$recovered];
                break;
            case 'resolve':
                $resolveBody=$body;
                if($scope!==null){
                    if(!$master)throw new DomainException('Risoluzione riservata al Master.',403);
                    unset($resolveBody['action'],$resolveBody['requestId'],$resolveBody['expectedRevision']);
                }
                $entry = pokelar_battle_resolve($pdo,$state,$resolveBody,$status,$id,null,$scope);
                if (!empty($entry['details']['switcherEnd']) || !empty($entry['details']['fleeEnd'])) {
                    if ($state['pending']) throw new DomainException('Risolvi prima le altre azioni in attesa.');
                    $entry['details']['exhausted'] = pokelar_battle_finish_encounter($pdo,$state,$id,
                        ['outcome'=>empty($entry['details']['fleeEnd']) ? 'Lotta selvatica terminata con una mossa di cambio' : 'Scontro concluso con Fuga'],$scope);
                    $status = 'ended';
                    $state['allowNormal'] = false;
                    $entry['public'] = true;
                }
                break;
            default:
                throw new DomainException('Comando non riconosciuto.');
        }

        // A refused order only records the request. Automatic items and effects
        // resume when the Master decides what the Pokemon actually does.
        if(!empty($entry['disobedience']))return ['status'=>$status,'round'=>$round,'entry'=>$entry];

        foreach ($state['participants'] as $member) {
            if (!empty($member['active']) && !empty($member['pokemonId']) && empty($previousParticipants[$member['key']]['active']) &&
                !pokelar_battle_selected_abilities($state,(int)$member['pokemonId'])) $state['abilityAwaitingEntry'][$member['pokemonId']]=true;
        }
        if (in_array($status,['active','paused'],true) && pokelar_battle_abilities_ready($state)) {
            foreach ($previousParticipants as $oldKey=>$oldMember) if (!empty($state['abilityAwaitingEntry'][$oldMember['pokemonId'] ?? 0])) unset($previousParticipants[$oldKey]);
            unset($state['abilityAwaitingEntry']);
            foreach ($state['participants'] as $member) {
                if (empty($member['active']) || empty($member['pokemonId'])) continue;
                pokelar_item_restore_lowered($pdo,$state,$member,$scope);
                pokelar_item_auto_berry($pdo,$state,$member,false,$scope);
                pokelar_item_auto_berry($pdo,$state,$member,true,$scope);
            }
            pokelar_battle_sync_gas($pdo,$state,$scope);
            $teraform = pokelar_battle_sync_teraform_zero($pdo,$state,$scope);
            $escapes = pokelar_battle_escape_abilities($pdo,$state,$previousParticipants,$scope);
            $hazards = pokelar_battle_entry_hazards($pdo,$state,$previousParticipants,null,$scope);
            $weather = pokelar_battle_ability_weather($pdo,$state,$previousParticipants,$scope);
            $entries = [...pokelar_battle_symbiosis($pdo,$state,$scope),...pokelar_battle_entry_abilities($pdo,$state,$previousParticipants,$scope)];
            $entries = [...$entries,...pokelar_battle_commander($pdo,$state,$scope),...pokelar_battle_inheritance($pdo,$state,$scope)];
            foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $abilityKey=>$slugs) {
                if (!array_intersect(['as-one','sintonia-equina'],$slugs)) continue;
                $fusion = $state['participants'][$abilityKey];
                $state['combatEffects'][$abilityKey]['fusionOptions'] = pokelar_battle_fusion_options($pdo,$state,$fusion,
                    pokelar_battle_card($pdo,$state,$fusion['pokemonId'],$scope),$scope);
            }
            if ($teraform) $entries[] = 'Zeroformazione · effetti del campo rimossi';
            pokelar_battle_sync_gas($pdo,$state,$scope);
            $state['illuminatedTeams'] = [];
            foreach (pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope) as $abilityKey=>$slugs) {
                if (array_intersect(['illuminate','risplendi'],$slugs)) {
                    $state['illuminatedTeams'][$state['participants'][$abilityKey]['team']] = true;
                }
            }
            pokelar_battle_apply_terrain_conditions($pdo,$state,$scope);
            pokelar_battle_ice_weather($pdo,$state,$scope);
            pokelar_battle_copy_ability_increases($pdo,$state,$combatEffectsBefore,$passivesBefore,$scope);
            if ($action === 'start') {
                $entries = [...$entries,...pokelar_battle_extreme_weather_damage($pdo,$state,$scope)];
                pokelar_battle_round_ability_order($pdo,$state,$scope);
                $state['activeKey'] = $state['ambush']['source'] ?? pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']))[0] ?? null;
            }
            if ($escapes || $hazards || $weather || $entries) $entry['details']['effectMessages'] = [
                ...($entry['details']['effectMessages'] ?? []),...$escapes,...$hazards,...$weather,...$entries];
            foreach ($state['participants'] as $participantKey=>$member) {
                if (empty($member['active']) && !empty($previousParticipants[$participantKey]['active']) && !empty($member['pokemonId'])) {
                    pokelar_battle_closeout_end_fury($pdo,$state,$member,$scope);
                    $withdrawn = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                    if (($withdrawn['hpCurrent'] ?? 0) > 0 && (int) ltrim((string) ($withdrawn['dexNumber'] ?? ''),'#') === 964 &&
                        pokelar_battle_has_ability($withdrawn,'zero-to-hero','supercambio') &&
                        ($state['battleForms'][$member['pokemonId']]['slug'] ?? null) !== 'palafin-hero') {
                        pokelar_battle_set_form($pdo,$state,$member,$withdrawn,'palafin-hero',false,null,$scope);
                    }
                }
                if (empty($member['active'])) unset($state['combatEffects'][$participantKey]['battleType'],
                    $state['combatEffects'][$participantKey]['perishBodyRound'], $state['combatEffects'][$participantKey]['snowChoice'],
                    $state['combatEffects'][$participantKey]['copiedAlly'], $state['combatEffects'][$participantKey]['abilityStats']['download'],
                    $state['combatEffects'][$participantKey]['frisk'], $state['combatEffects'][$participantKey]['forewarn'],
                    $state['combatEffects'][$participantKey]['anticipation'],
                    $state['combatEffects'][$participantKey]['illusionUsed'],
                    $state['combatEffects'][$participantKey]['illusionOptions'],
                    $state['combatEffects'][$participantKey]['gulpMissile'],
                    $state['combatEffects'][$participantKey]['schoolingDue'],
                    $state['combatEffects'][$participantKey]['oozeSeed'],
                    $state['combatEffects'][$participantKey]['dance'],
                    $state['combatEffects'][$participantKey]['schoolingCancelled'],
                    $state['illusions'][$participantKey],
                    $state['abilityOverrides'][$member['pokemonId'] ?? 0]);
            }
        }
        if (in_array($status, ['active','paused'], true) && !pokelar_battle_has_ordinary_turn($state['participants'][$state['activeKey'] ?? '']??[])) {
            $state['activeKey'] = pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']))[0] ?? null;
        }
        if ($status === 'active' && pokelar_battle_abilities_ready($state) && ($truant = pokelar_battle_truant_turn($pdo,$state,$scope)) !== null) {
            $entry['details']['effectMessages'][] = $truant;
        }
        if ($action === 'start' || $action === 'add') {
            $add = $pdo->prepare('INSERT IGNORE INTO battle_memberships (battle_id,trainer_id) VALUES (?,?)');
            $busy = $pdo->prepare("SELECT 1 FROM battle_memberships m JOIN battle_encounters b ON b.id=m.battle_id
                WHERE m.trainer_id=? AND b.id<>? AND b.status IN ('active','paused')".($scope!==null?' AND b.campaign_id=?':'')." LIMIT 1");
            foreach ($state['participants'] as $member) {
                if (!$member['isPlayer']) continue;
                $memberId = $member['trainerId'];
                if ($status !== 'draft') {
                    $busy->execute([$memberId,$id,...($scope!==null?[$scope]:[])]);
                    if ($busy->fetchColumn()) throw new DomainException('Un PG partecipa già a un combattimento attivo.');
                }
                $add->execute([$id,$memberId]);
            }
        }
        pokelar_battle_timing_cleanup($pdo,$state,$scope);
        pokelar_battle_save_conditions($pdo,$state,$conditionsBefore,$scope);

    return ['status'=>$status,'round'=>$round,'entry'=>$entry];
}

function pokelar_player_battle_snapshot(PDO $pdo, string $campaignId, int $trainer): array
{
    $version=is_string($_GET['version']??null)?$_GET['version']:'';
    $query = $pdo->prepare("SELECT b.id,b.campaign_id,b.name,b.status,b.revision,
        CASE WHEN CONCAT(b.id,'-',b.revision)=BINARY ? THEN NULL ELSE b.state_json END AS state_json
        FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
        WHERE m.trainer_id=? AND b.campaign_id=? AND b.status IN ('draft','active','paused') ORDER BY CASE WHEN b.status='draft' THEN 1 ELSE 0 END,b.id DESC LIMIT 1");
    $query->execute([$version,$trainer,$campaignId]);
    $battle = $query->fetch();
    $result=['ok'=>true];
    if ($battle && (string) ($battle['id'].'-'.$battle['revision']) === $version) {
        $result['unchanged']=true;
    } else {
        $result['battle']=$battle ? pokelar_battle_projection($pdo,$battle,false,$trainer) : null;
    }
    return $result;
}

function pokelar_handle_battle(PDO $pdo, array $cfg, string $method, string $route, ?array $verifiedActor = null, string $campaignId = 'master'): void
{
    if (!preg_match('#^/battle(?:/(me|capture|\d+))?$#D', $route, $match)) return;
    $actor = $verifiedActor ?? pokelar_require_auth($pdo, $cfg);
    $master = $actor['role'] === 'master';
    $trainer = (int) ($actor['trainer_id'] ?? 0);
    $target = $match[1] ?? '';
    if ($target === 'me' && $method === 'GET') {
        pokelar_json(200,pokelar_player_battle_snapshot($pdo,$campaignId,$trainer));
    }
    if ($method === 'GET' && $target === '' && $master) {
        pokelar_json(200, ['ok'=>true,'battles'=>pokelar_battle_list($pdo,$campaignId)]);
    }
    $id = (int) $target;
    if ($method === 'GET' && $id && $master) {
        $query = $pdo->prepare('SELECT * FROM battle_encounters WHERE id=? AND campaign_id=?');
        $query->execute([$id,$campaignId]);
        $row = $query->fetch();
        if ($row) pokelar_json(200, ['ok'=>true,'battle'=>pokelar_battle_projection($pdo,$row,true,$trainer)]);
    }
    $deleting = $method === 'DELETE';
    if ($deleting ? (!$master || !$id) : ($method !== 'POST' || (!$master && !$id))) {
        pokelar_json(403, ['error'=>'Operazione non autorizzata.']);
    }

    $body = $deleting ? [] : pokelar_read_json_body();
    $action = $body['action'] ?? '';
    $request = $body['requestId'] ?? '';
    try {
        $pdo->beginTransaction();
        if ($target === 'capture') {
            if (!$master) throw new DomainException('La cattura manuale è riservata al Master.');
            pokelar_battle_capture($pdo, pokelar_battle_int($body['pokemonId'] ?? null,1,PHP_INT_MAX),
                pokelar_battle_int($body['trainerId'] ?? null,1,PHP_INT_MAX), !empty($body['reserve']),
                isset($body['happiness']) ? pokelar_battle_int($body['happiness'],0,5) : null,
                isset($body['loyalty']) ? pokelar_battle_int($body['loyalty'],0,5) : null,
                isset($body['pokeballItemId']) ? pokelar_battle_int($body['pokeballItemId'],1,PHP_INT_MAX) : null);
            pokelar_log_operation($pdo,$actor,'battle_capture','trainer_pokemon',(string) $body['pokemonId']);
            $pdo->commit();
            pokelar_json(200, ['ok'=>true]);
        }
        if (!$id) {
            $name = pokelar_battle_text($body['name'] ?? '',120);
            if (!$name) throw new DomainException('Indica il nome del combattimento.');
            $state = pokelar_battle_initial_state();
            $pdo->prepare('INSERT INTO battle_encounters (name,state_json,campaign_id) VALUES (?,?,?)')->execute([$name,json_encode($state),$campaignId]);
            $id = (int) $pdo->lastInsertId();
            $pdo->commit();
            pokelar_json(201, ['ok'=>true,'id'=>$id]);
        }
        // Serialize membership changes across encounters before locking any encounter.
        if (in_array($action,['start','add'],true)) {
            $pdo->exec("INSERT IGNORE INTO campaign_config (id) VALUES ('master')");
            $pdo->query("SELECT id FROM campaign_config WHERE id='master' FOR UPDATE")->fetchColumn();
        }
        if (in_array($action,['resolve','submit','decline_fate','finish_actions','advance_turn','next','resume','push_fate','roll_accuracy','roll_damage','disobedience_decision','release_grapple'],true)) pokelar_campaign_lock($pdo);
        $query = $pdo->prepare('SELECT * FROM battle_encounters WHERE id=? AND campaign_id=? FOR UPDATE');
        $query->execute([$id,$campaignId]);
        $row = $query->fetch();
        if ($deleting) {
            if ($row) {
                if ($row['status'] !== 'ended') throw new DomainException('Puoi eliminare solo i combattimenti conclusi.');
                $ended = pokelar_json_decode_array($row['state_json']);
                if (($ended['sceneEnded'] ?? true) === false) throw new DomainException('Chiudi la scena prima di eliminare questo combattimento.');
                $pdo->prepare('DELETE FROM battle_encounters WHERE id=?')->execute([$id]);
                pokelar_log_operation($pdo,$actor,'delete_battle','battle_encounters',(string) $id);
            }
            $pdo->commit();
            pokelar_json(200, ['ok'=>true]);
        }
        if (!$row) throw new DomainException('Combattimento non trovato.');
        if (!$master) {
            $belongs = $pdo->prepare('SELECT 1 FROM battle_memberships WHERE battle_id=? AND trainer_id=?');
            $belongs->execute([$id,$trainer]);
            if (!$belongs->fetchColumn() || !in_array($action, ['decline_fate','finish_actions','submit','spend_will','push_fate','select_ability','release_grapple','request_mega'], true) ||
                ($action==='select_ability' ? !in_array($row['status'],['draft','active','paused'],true) :
                    ($row['status']!=='active' && !($action==='submit' && $row['status']==='draft' && in_array($body['kind'] ?? '',['ambush','stabilize-an-ally'],true))))) {
                pokelar_json(403, ['error'=>'Azione non disponibile in questo combattimento.']);
            }
        }
        if (!is_string($request) || !preg_match('/^[a-zA-Z0-9_-]{12,64}$/D',$request)) throw new DomainException('Richiesta senza identificativo.');
        $previous = $pdo->prepare('SELECT 1 FROM battle_events WHERE battle_id=? AND actor_user_id=? AND request_id=?');
        $previous->execute([$id,$actor['id'],$request]);
        if ($previous->fetchColumn()) {
            $pdo->commit();
            pokelar_json(200,['ok'=>true,'duplicate'=>true]);
        }
        if ($row['status'] === 'ended' && !in_array($action,['award','close_scene'],true)) throw new DomainException('Combattimento concluso.');
        $state = pokelar_json_decode_array($row['state_json']);
        $status = $row['status'];
        if($action==='start'){
            $state['combatRules']=pokelar_combat_settings($pdo,$campaignId)['combatRules']??POKELAR_COMBAT_DEFAULTS;
            $state['combatRules']['defenseMode']=pokelar_defense_mode($pdo,$campaignId);
        }
        if(!empty($state['combatRules']['autoRoll']))$body=pokelar_digital_command($body);
        $entry=pokelar_battle_record_step($pdo,$row,$state,$actor,$body);
        pokelar_battle_continue($pdo,$row,$state,$actor,$body,$entry);
        $pdo->prepare('UPDATE battle_encounters SET name=?,status=?,state_json=?,revision=revision+1 WHERE id=? AND campaign_id=?')
            ->execute([$row['name'],$row['status'],json_encode($state,JSON_THROW_ON_ERROR),$id,$campaignId]);
        $pdo->commit();
        pokelar_json(200, ['ok'=>true]+(!empty($entry['disobedience'])?['message'=>'Il Pokémon si rifiuta di eseguire l’ordine. In attesa della decisione del Master.']:[]));
    } catch (DomainException $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        pokelar_json($error->getCode()===403 ? 403 : 409, ['error'=>$error->getMessage()]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function pokelar_battle_trainer_traits(PDO $pdo, int $trainer,?string $scope=null): array
{
    $query = $pdo->prepare('SELECT * FROM trainers WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    $query->execute([$trainer,...($scope!==null?[$scope]:[])]);
    $row = $query->fetch();
    if (!$row) return [];
    $row=pokelar_campaign_project($pdo,$row,false);
    $traits = pokelar_trainer_traits($row,pokelar_own_skills($pdo,$trainer));
    $derived = pokelar_derived($traits['attributes'],$traits['skills'],$row['rank_label'],4,'tabletop');
    return $traits + ['initiative'=>$derived['initiative'],'maneuverSpecial'=>(int)$row['special'],
        'maneuverDerived'=>pokelar_derived($traits['attributes'],$traits['skills'],$row['rank_label'],4,pokelar_defense_mode($pdo,$scope))];
}

function pokelar_battle_trainer_skills(PDO $pdo, int $trainer,?string $scope=null): array
{
    $traits = pokelar_battle_trainer_traits($pdo,$trainer,$scope);
    if (!$traits) return [];
    $stats = $traits['attributes'] + $traits['social'];
    $choices = [
        'etiquette'=>['cute'], 'medicine'=>['clever'], 'brawl'=>['str'], 'evasion'=>['dex'], 'throw'=>['dex','str'], 'weapon'=>['str'], 'alert'=>['ins'],
        'athletic'=>['str','dex'], 'stealth'=>['dex'], 'intimidate'=>['str','tough'], 'perform'=>['beauty'],
    ];
    $labels = ['cute'=>'Grazia','clever'=>'Acume','str'=>'Forza','dex'=>'Destrezza','ins'=>'Intuito','tough'=>'Grinta','beauty'=>'Bellezza'];
    $result = [];
    foreach (pokelar_progression_skill_keys(false) as $key) {
        $options = $choices[$key] ?? ['ins'];
        $base = $options[0];
        foreach ($options as $attribute) {
            if (($stats[$attribute] ?? 0) > ($stats[$base] ?? 0)) $base = $attribute;
        }
        $value = $traits['skills'][$key] ?? 0;
        $name = POKELAR_SKILLS[$key][0];
        $result[$key] = ['name'=>$name,'formula'=>$labels[$base].' + '.$name,'pool'=>($stats[$base] ?? 0)+$value];
    }
    return $result;
}

function pokelar_battle_move_rules(PDO $pdo, array $move): array
{
    // PHP request lifetime only. Move metadata is shared by previews and reaction checks.
    static $columns;
    $columns ??= new WeakMap();
    [$effects,$mechanics]=$columns[$pdo] ??= [
        pokelar_col_exists($pdo,'moves','effects_json') ? 'effects_json' : 'NULL AS effects_json',
        pokelar_col_exists($pdo,'moves','mechanics_json') ? 'mechanics_json' : 'NULL AS mechanics_json',
    ];
    $query = $pdo->prepare("SELECT id,slug,name_it,name_en,effect_description,properties_text,target,move_group,power,accuracy_penalty,reaction,$effects,$mechanics FROM moves WHERE id=?");
    $query->execute([$move['moveId'] ?? 0]);
    $rules = $query->fetch() ?: [];
    $rules['addedProfile'] = pokelar_battle_move_profile($rules['effects_json'] ?? null);
    $rules['mechanicsProfile'] = pokelar_battle_move_mechanics($rules['mechanics_json'] ?? null);
    $catalog=pokelar_battle_mechanics($rules,'catalogMove')[0] ?? null;
    if ($catalog) $rules=array_replace($rules,['properties_text'=>$catalog['properties'],'reaction'=>$catalog['reaction'],
        'power'=>$catalog['power'],'accuracy_penalty'=>$catalog['penalty']]);
    return $rules;
}

function pokelar_battle_defense_options(PDO $pdo, array $move): array
{
    if (!empty($move['typelessManeuver'])) return ['evade'];
    $rules = pokelar_battle_move_rules($pdo,$move);
    $move=pokelar_battle_catalog_move($move,$rules);
    $properties = pokelar_slug($rules['properties_text'] ?? '');
    $target = pokelar_slug($rules['target'] ?? '');
    $formula = pokelar_slug($move['accuracyFormula'] ?? '');
    $social = preg_match('/(?:^|-)(tou|coo|bea|cut|cle|tough|cool|beauty|cute|clever|grinta|classe|bellezza|grazia|acume)(?:-|$)/', $formula);
    $field = in_array($target,['campo-di-battaglia','campo','campo-di-lotta','intero-campo','lato-alleato-del-campo','lato-avversario-del-campo','battlefield','the-battlefield'],true);
    $available = [];
    if (!$social && !$field && empty($move['abilityCannotEvade']) && !preg_match('/infallibile|never-miss|non-schivabile|cannot-be-evaded/',$properties)) $available[] = 'evade';
    if (!$social && !$field && pokelar_battle_closeout_mode($rules,'immunityBypass')!=='all' && !pokelar_battle_is_support($move) && pokelar_battle_v6_move($rules)!=='shadow-force' &&
        !preg_match('/non-contrastabile|cannot-be-clashed|danno-fisso|fixed-damage|ignora.*difesa|ignore.*defen[cs]e/',$properties) &&
        !preg_match('/manovr|maneuver/iu',$rules['move_group'] ?? '')) {
        array_push($available,'clash','specialClash');
    }
    return $available;
}

function pokelar_battle_technician_dice(PDO $pdo, array $move, array $pokemon): int
{
    if (!in_array(pokelar_slug($move['category'] ?? ''),['physical','fisico','fisica','special','speciale'],true)) return 0;
    foreach ($pokemon['abilities'] ?? [] as $ability) {
        if (empty($ability['isActive'])) continue;
        $name = pokelar_slug($ability['catalogName'] ?? $ability['name'] ?? '');
        if (!in_array($name,['tecnico','technician'],true) && pokelar_slug($ability['nameEn'] ?? '') !== 'technician') continue;
        $power = trim((string) (pokelar_battle_move_rules($pdo,$move)['power'] ?? ''));
        return (int) in_array($power,['1','2'],true);
    }
    return 0;
}

function pokelar_battle_pending_responses(array $state, string $attackId, string $defender, bool $includeLate = true): array
{
    return array_filter($state['pending'],static fn(array $action): bool =>
        ($action['reactionTo'] ?? null) === $attackId && $action['key'] === $defender &&
        ($includeLate || ($action['reactionRule']['timing'] ?? '')!=='late'));
}

function pokelar_battle_submit(PDO $pdo, int $battleId, array &$state, ?array $participant, array $actor, bool $master, array $body, string $request,?string $scope=null,bool $obedienceApproved=false): array
{
    $kind = $body['kind'] ?? '';
    // Scoped lineup already has canonical quote, ownership and resolution
    // helpers. Route only those requests here; ordinary move submission
    // must not fall through to the unconverted legacy path.
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped submission requires context lock');
        $root=pokelar_cam_battle_row($pdo,$scope,$battleId);
        if($root['status']!=='active')throw new DomainException('Il combattimento non è in corso.',409);
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
        if($master!== (($actor['role']??null)==='master'))throw new DomainException('Ruolo non valido.',403);
        $lineupKind=in_array($kind,['deploy','withdraw','switch'],true);
        $fleeKind=$kind==='flee';
        $captureKind=$kind==='capture';
        // Preview lifecycle v2 accepts only actions already covered by its
        // resolution contract, so it cannot enqueue an unresolvable request.
        if(($state['_camLifecycle']??null)===2){
            if($lineupKind){
                // Only previously validated roster members may enter this
                // lifecycle contract. Never enqueue an unsupported reserve.
                if(!empty($state['pending']))throw new DomainException('Risolvi prima le azioni in attesa.',409);
                if($kind!=='withdraw'){
                    $enter=$kind==='deploy'?($body['pokemonId']??null):($body['deployPokemonId']??null);
                    if($kind==='switch'&&$enter===null&&is_array($body['targets']??null)&&count($body['targets'])===1&&is_string($body['targets'][0]))
                        $enter=$state['participants'][$body['targets'][0]]['pokemonId']??null;
                    if(!is_int($enter)||$enter<1)throw new DomainException('Seleziona un Pokémon.',400);
                    $candidate=null;
                    foreach($state['participants'] as $m)if(($m['pokemonId']??null)===$enter){$candidate=$m;break;}
                    if(!$candidate||!empty($candidate['active'])||(!$master&&($candidate['trainerId']??null)!==(int)($actor['trainer_id']??0)))
                        throw new DomainException('Pokémon non disponibile nello schieramento.',409);
                }
            }elseif($fleeKind||$captureKind){
                if(!empty($state['pending']))throw new DomainException('Risolvi prima le azioni in attesa.',409);
            }else{
                if(!in_array($kind,['move','evade','clash','specialClash','noDefense'],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                foreach($state['pending']??[] as $p)if(in_array($p['kind']??null,['deploy','withdraw','switch','flee','capture'],true))
                    throw new DomainException('Risolvi prima la formazione in attesa.',409);
            }
        }
        if(!$lineupKind&&!in_array($kind,['move','evade','clash','specialClash','noDefense','pass','recharge','flee','capture'],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $allowed=['action','requestId','expectedRevision','kind','key'];
        $allowed=$lineupKind?($kind==='deploy'?[...$allowed,'pokemonId']:[...$allowed,'recallKey','deployPokemonId','targets']):
            ($captureKind?[...$allowed,'targets','roll','note','inventoryId','quantity']:($fleeKind?[...$allowed,'targets','roll','note']:[...$allowed,'targets','moveId','reactionTo','roll','deferAccuracy','note','tableTarget','manualRangeGrant','environment','evolutionStage','carryAllowed']));
        if(array_diff(array_keys($body),$allowed))throw new DomainException('Richiesta non valida.',400);
        $owner=(int)($actor['trainer_id']??0);
        if(!$master){
            $q=$pdo->prepare('SELECT 1 FROM battle_memberships WHERE battle_id=? AND trainer_id=?');
            $q->execute([$battleId,$owner]);
            if($owner<1||!$q->fetchColumn())throw new DomainException('Partecipante non autorizzato.',403);
        }
        if($participant!==null&&(($state['participants'][$participant['key']??'']??null)!==$participant||
            empty($participant['active'])||(!$master&&($participant['trainerId']??null)!==$owner)))
            throw new DomainException('Partecipante non autorizzato.',403);
        if($kind==='deploy'){
            if($owner<1||($participant!==null&&($participant['trainerId']??null)!==$owner))
                throw new DomainException('Allenatore non disponibile.',403);
            return pokelar_battle_request_deploy($pdo,$state,$owner,$body,$request,$battleId,$scope);
        }
        if(!$participant)throw new DomainException('Partecipante non disponibile.',409);
        if($lineupKind)return pokelar_battle_request_recall($pdo,$battleId,$state,$participant,$body,$request,$scope);
        if(empty($participant['pokemonId'])&&!$fleeKind&&!$captureKind)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if(isset($state['pending'][$request]))throw new DomainException('Richiesta già registrata.',409);
        if(($state['_camLifecycle']??null)===2){
            if($captureKind){
                $targets=$body['targets']??null;
                if(($participant['kind']??null)!=='trainer'||!is_array($targets)||!array_is_list($targets)||count($targets)!==1||!is_string($targets[0])||
                    !is_array($body['roll']??null)||array_diff(array_keys($body['roll']),['mode','successes','faces','pool','difficulty','formula'])||
                    !is_int($body['inventoryId']??null)||($body['quantity']??1)!==1)throw new DomainException('Richiesta di cattura non valida.',400);
                $victim=$state['participants'][$targets[0]]??[];
                if(empty($victim['active'])||empty($victim['pokemonId'])||($victim['trainerId']??null)!==null||$victim['team']===$participant['team'])
                    throw new DomainException('Pokémon selvatico non disponibile.',409);
                pokelar_cam_battle_capture_stock($pdo,$scope,$participant['trainerId'],$body['inventoryId'],!$master);
            }elseif($fleeKind){
                if(($body['targets']??[])!==[]||!is_array($body['roll']??null)||array_diff(array_keys($body['roll']),['mode','successes','faces','pool','difficulty','formula']))throw new DomainException('Richiesta di fuga non valida.',400);
            }elseif($kind==='move'){
                $targets=$body['targets']??[];
                if(!is_array($targets)||!array_is_list($targets)||count($targets)!==1||!is_string($targets[0])||!empty($body['reactionTo']))
                    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
                $target=$state['participants'][$targets[0]]??[];
                if(empty($target['active'])||empty($target['pokemonId'])||$target['team']===$participant['team'])
                    throw new DomainException('Bersaglio non disponibile.',409);
            }else{
                $incoming=$state['pending'][$body['reactionTo']??'']??[];
                if(($incoming['kind']??null)!=='move'||!in_array($participant['key'],$incoming['targets']??[],true))
                    throw new DomainException('Difesa non disponibile.',409);
            }
        }
        // Keep a single submission engine. Only ordinary capture and flee
        // have been added to the narrow scoped action contract.
        if(in_array($kind,['move','clash','specialClash'],true)){
            $card=pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
            foreach($card['moves']??[] as $known){
                if(($known['id']??null)!==($body['moveId']??null)||empty($known['isLearned']))continue;
                $rules=pokelar_battle_move_rules($pdo,$known);
                if(($state['_camLifecycle']??null)===2)pokelar_battle_scoped_plain_move_guard($rules,$known);
                if(!empty(pokelar_battle_mechanics($rules,'charge')[0]['onChargeStart']))
                    pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            }
        }
    }
    $struggle = $kind==='struggle';
    if ($struggle) $kind='move';
    $owner = (int) ($participant['trainerId'] ?? 0);
    if (!$participant || empty($participant['active']) || (!$master && $owner !== (int) $actor['trainer_id'])) {
        throw new DomainException('Puoi usare soltanto i tuoi partecipanti attivi.');
    }
    $kinds = ['move'=>'Utilizza mossa','evade'=>'Evasione','clash'=>'Contrasto fisico','specialClash'=>'Contrasto speciale',
        'react'=>'Reazione','held'=>'Strumento tenuto','pass'=>'Passa','command'=>'Comando','item'=>'Utilizza strumento',
        'capture'=>'Tentativo di cattura','switch'=>'Cambio Pokémon','withdraw'=>'Ritiro','skill'=>'Prova di Skill',
        'search_cover'=>'Cerca copertura','reach_cover'=>'Raggiungi copertura',
        'module'=>'Utilizza modulo','flee'=>'Fuga','other'=>'Azione al tavolo','noDefense'=>'Nessuna risposta','recharge'=>'Ricarica obbligatoria','ambush'=>'Imboscata','cover-an-ally'=>'Proteggere un alleato',
        'grapple'=>'Lotta in presa','help-another'=>'Aiutare un alleato','stabilize-an-ally'=>'Stabilizzare un alleato'];
    $maneuver = in_array($kind,['ambush','cover-an-ally','grapple','help-another','stabilize-an-ally','flee'],true);
    if (!is_string($kind) || !isset($kinds[$kind]) || count($state['pending']) >= 120) throw new DomainException('Azione non disponibile.');
    $rechargeDue=pokelar_battle_recharge_due($state,$participant);
    if($rechargeDue>0 && $kind==='pass') $kind='recharge';
    if($rechargeDue>0 && !in_array($kind,['recharge','noDefense'],true)) throw new DomainException('Completa prima le azioni obbligatorie di ricarica.');
    if($kind==='recharge') {
        if(!$rechargeDue) throw new DomainException('Nessuna ricarica dovuta.');
        if(pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$participant['key'],$scope)>pokelar_action_limit($state,$participant['key'])) throw new DomainException('Azioni del round esaurite.');
        if(($state['activeKey'] ?? null) && $state['activeKey']!==$participant['key']) throw new DomainException('Ricarica nel turno del Pokémon.');
        foreach(pokelar_battle_round_events($pdo,$battleId,$state,$scope) as $event) if(pokelar_battle_charged($event,$participant['key']) &&
            !empty($event['countsAction']) && ($event['decision'] ?? '')!=='cancel' && empty($event['actionReaction']) &&
            in_array($event['actionKind'] ?? '',['item','capture','move','recharge'],true) && ($event['actionTurn'] ?? null)===($state['turnSequence'] ?? 0)) {
            throw new DomainException('La ricarica richiede una nuova occasione di turno.');
        }
        unset($body['roll']);
    }

    if (empty($body['reactionTo'])) {
        foreach ($state['combatEffects'] ?? [] as $key=>$effects) {
            if (empty($effects['dance']) || empty($state['participants'][$key]['active'])) continue;
            $dancer = pokelar_battle_card($pdo,$state,$state['participants'][$key]['pokemonId'],$scope);
            if (($dancer['hpCurrent'] ?? 0) > 0 && pokelar_battle_has_ability($dancer,'dancer','sincrodanza')) {
                throw new DomainException('Risolvi Sincrodanza prima che inizi un’altra azione.');
            }
        }
        foreach ($state['pending'] as $entry) {
            if (!empty($entry['freeDance'])) throw new DomainException('Risolvi l’azione gratuita di Sincrodanza.');
        }
    }
    if ($kind!=='noDefense' && $kind!=='pass' && pokelar_battle_carried($state,$participant['key']))
        throw new DomainException('Cadutalibera impedisce di agire durante il trasporto.');
    if ($kind!=='pass' && $kind!=='noDefense' && ($hold=pokelar_battle_maneuver_guard($pdo,$state,$participant,$scope))) throw new DomainException($hold.' impedisce di agire finché mantieni la presa.');
    if (isset($state['ambush']) && $kind!=='noDefense' &&
        ($state['ambush']['target']===$participant['key'] || (empty($body['reactionTo']) &&
            ($state['ambush']['source']!==$participant['key'] || !empty($state['ambush']['used']) || $kind!=='move')))) {
        throw new DomainException('Attendi la conclusione dell’azione di Imboscata.');
    }
    if (!$struggle && in_array($kind,['move','clash','specialClash','react','held'],true) && !$participant['pokemonId']) {
        throw new DomainException('Seleziona un Pokémon.');
    }
    if(in_array($kind,['search_cover','reach_cover'],true)){
        if(!empty($body['reactionTo']))throw new DomainException('La copertura non è una reazione.');
        return pokelar_battle_request_cover($pdo,$battleId,$state,$participant,$kind,$request);
    }
    if(in_array($kind,['withdraw','switch'],true))
        return pokelar_battle_request_recall($pdo,$battleId,$state,$participant,$body,$request);
    $targets = $body['targets'] ?? [];
    if (!is_array($targets) || !array_is_list($targets) || count($targets)>80) throw new DomainException('Bersagli non validi.');
    foreach ($targets as $key) {
        if (!is_string($key) || !isset($state['participants'][$key]) || (empty($state['participants'][$key]['active']) && $kind !== 'switch')) throw new DomainException('Bersaglio non disponibile.');
    }
    $targets = array_values(array_unique($targets));
    $rangeGrant=$body['manualRangeGrant']??null;
    if($rangeGrant!==null&&(!$master||$kind!=='move'||!is_string($rangeGrant)||$targets!==[$rangeGrant]||
        $rangeGrant===$participant['key']||empty($state['participants'][$rangeGrant]['manualOutOfRange'])))
        throw new DomainException('Eccezione di portata non autorizzata.',403);
    $label = $kinds[$kind];
    $move = null;
    $pokemon = $participant['pokemonId'] ? pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope) : null;
    if ($pokemon) $pokemon = pokelar_battle_live_pokemon($pdo,$state,$participant,$pokemon,$scope);
    if(!$master&&!$obedienceApproved&&$pokemon&&!in_array($kind,['noDefense','pass','withdraw','recharge'],true)){
        $refusal=pokelar_battle_request_disobedience($pdo,$battleId,$state,$participant,$pokemon,$body,$request,$scope);
        if($refusal!==null)return $refusal;
    }
    $loyaltyCheck = null;
    if ($pokemon && $pokemon['hpCurrent'] > 0 && $pokemon['hpCurrent']*2 <= $pokemon['hpMax'] &&
        in_array($kind,['move','evade','clash','specialClash','react','held','skill','other','flee'],true) &&
        pokelar_battle_has_ability($pokemon,'defeatist','sconforto')) {
        $loyaltyCheck = pokelar_battle_roll(['mode'=>'digital','pool'=>max(0,(int) ($pokemon['loyalty'] ?? 0)),
            'difficulty'=>2,'formula'=>'Sconforto · Lealtà']);
        if (!$loyaltyCheck['passed']) $pokemon = pokelar_battle_defeatist_stats($pokemon);
    }
    if (!in_array($kind,['noDefense','pass','withdraw'],true)) {
        $vitals = $pokemon ?? pokelar_battle_vitals($pdo,$participant,false,$state,$scope);
        if ($vitals !== null && $vitals['hpCurrent'] <= 0) throw new DomainException('Un combattente svenuto non può agire.');
    }
    if ($pokemon && !in_array($kind,['noDefense','pass','withdraw','recharge'],true)) {
        if (!empty($state['combatEffects'][$participant['key']]['escapeOptions'])) {
            throw new DomainException('Scegli chi sostituisce il Pokémon prima di continuare.');
        }
        if (($state['activeKey'] ?? null) === $participant['key'] &&
            !empty($state['combatEffects'][$participant['key']]['truantBlocked']) &&
            pokelar_battle_has_ability($pokemon,'truant','pigrone')) {
            throw new DomainException('Pigrone: il Pokémon si rifiuta di agire in questo turno.');
        }
        if (($participant['readyRound'] ?? 0) > $state['round']) throw new DomainException('Il Pokémon potrà agire dal prossimo round.');
        $statuses = array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) $pokemon['statusCondition']));
        if (in_array('flinch',$statuses,true)) throw new DomainException('Il Pokémon perde la prossima azione e non può reagire.');
        $disabled = $state['conditions'][$participant['key']]['disable'] ?? [];
        $disabledMoves = $disabled['moveIds'] ?? [$disabled['moveId'] ?? 0];
        if (in_array('disable',$statuses,true) && in_array($body['moveId'] ?? null,$disabledMoves,true)) {
            throw new DomainException('Questa mossa è inibita.');
        }
        $selfThaw = false;
        $sleepMove = false;
        if ($kind==='move' && in_array('sleep',$statuses,true)) foreach ($pokemon['moves'] ?? [] as $known) {
            if ($known['id']!==($body['moveId'] ?? null) || empty($known['isLearned'])) continue;
            $sleepMove=in_array(pokelar_battle_move_rules($pdo,$known)['slug'] ?? '',['snore','sleep-talk'],true);
        }
        if ($kind === 'move' && in_array('freeze',$statuses,true)) foreach ($pokemon['moves'] ?? [] as $known) {
            if ($known['id'] !== ($body['moveId'] ?? null) || !$known['isLearned']) continue;
            $selfThaw = (bool)pokelar_battle_mechanics(pokelar_battle_move_rules($pdo,$known),'cureCondition');
        }
        if ((in_array('sleep',$statuses,true) && !$sleepMove && !pokelar_battle_has_ability($pokemon,'comatose','sonno-assoluto')) ||
            (in_array('freeze',$statuses,true) && !$selfThaw)) {
            throw new DomainException('Il Pokémon deve svegliarsi o essere liberato dal ghiaccio prima di agire.');
        }
    }
    $rollInput = is_array($body['roll'] ?? null) ? $body['roll'] : null;
    if ($rollInput !== null) {
        unset($rollInput['ignorePain']);
        if (!$master) $rollInput['automatic'] = 0;
    }
    if ($maneuver) {
        $encore=pokelar_battle_closeout_enforce_encore($state,$participant,$kind,null,$body['reactionTo'] ?? null,false);
        $card=$pokemon ?? pokelar_battle_maneuver_card($pdo,$state,$participant,$scope);
        $data=pokelar_battle_maneuver_input($pdo,$battleId,$state,$participant,$card,$kind,$targets,$body,$scope);
        pokelar_battle_action_will_cost($pdo,$state,$participant,$kind,$scope);
        $state['pending'][$request]=$data+['closeoutEncore'=>$encore,'id'=>$request,'key'=>$participant['key'],'kind'=>$kind,
            'label'=>$label,'trainerId'=>$owner,'targets'=>$targets,'maneuver'=>true];
        return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'public'=>false,'key'=>$participant['key'],'roll'=>$data['roll']];
    }
    $deferredSkill=null;
    if ($kind === 'skill' && array_key_exists('skill',$body)) {
        $skillId = is_string($body['skill']) ? pokelar_skill_key($body['skill']) : null;
        $skills = $participant['pokemonId'] ? [] : pokelar_battle_trainer_skills($pdo,$owner);
        $skill = $skills[$skillId] ?? null;
        if (!$skill || !$rollInput) throw new DomainException('Seleziona una Skill e il metodo di tiro.');
        $rollInput['pool'] = $skill['pool'] + 2 * (int) !empty($state['combatEffects'][$participant['key']]['helpAccuracy']);
        $rollInput['formula'] = $skill['formula'];
        $label .= ' · ' . $skill['name'];
        if (($body['deferAccuracy'] ?? false)===true) {
            if (pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$participant['key'],$scope)>pokelar_action_limit($state,$participant['key'])) throw new DomainException('Azioni del round esaurite.');
            foreach ($state['pending'] as $entry) if ($entry['key']===$participant['key']) throw new DomainException('Risolvi prima l’azione in coda.');
            $deferredSkill=['id'=>$skillId,'formula'=>$skill['formula']];
            $rollInput=null;
        }
    }
    if ($struggle) {
        $category=$body['struggleCategory'] ?? null;
        $skill=$body['struggleSkill'] ?? null;
        if (!in_array($category,['Fisica','Speciale'],true) || !in_array($skill,['Lotta','Canalizzare','Lancio'],true)) throw new DomainException('Scegli categoria e abilità di Scontro.');
        $move=['id'=>-722,'moveId'=>722,'name'=>'Scontro','category'=>$category,'type'=>'','typelessManeuver'=>true,
            'accuracyFormula'=>'Destrezza + '.$skill,'damageFormula'=>($category==='Fisica' ? 'Forza' : 'Speciale').' + 0'];
    } elseif ($kind === 'move' || in_array($kind,['clash','specialClash'],true)) {
        foreach ($pokemon['moves'] ?? [] as $known) {
            if ($known['id'] === ($body['moveId'] ?? null) && $known['isLearned']) { $move = $known; break; }
        }
        if (!$move) throw new DomainException('Seleziona una mossa appresa.');
        $declaredRules=pokelar_battle_move_rules($pdo,$move);
        if (pokelar_battle_closeout_mode($declaredRules,'closeoutHit')==='physicalShell' &&
            ($pokemon['stats']['str'] ?? 0)>($pokemon['stats']['spe'] ?? 0)) $move['closeoutPhysicalShell']=true;
        $setup=pokelar_battle_closeout_mode($declaredRules,'closeoutHit');
        if (in_array($setup,['shellTrap','bide'],true)) $move['closeoutPreparation']=$setup;
        $move=pokelar_battle_catalog_move($move,$declaredRules);
        $targetMode = pokelar_battle_target_mode((string)($declaredRules['target'] ?? ''),(string)($declaredRules['slug'] ?? ''));
        if ($kind === 'move') {
            $limit = (int)($pokemon['derived']['targetLimit'] ?? 1);
            $release = ($state['combatEffects'][$participant['key']]['charge']['moveId'] ?? null) === $move['id'];
            if($rangeGrant!==null&&($release||pokelar_battle_is_support($move)||!in_array($targetMode,['single','singleEnemy'],true)))
                throw new DomainException('Eccezione valida solo per un singolo attacco ordinario.',403);
            if (in_array($targetMode,['self','field','alliedSide'],true) && !$targets) $targets = [$participant['key']];
            if ($targetMode === 'selfAndAllies' && !$release) $targets = array_values(array_unique([$participant['key'],...$targets]));
            if (in_array($targetMode,['area','enemies','randomEnemy'],true) && !$release) {
                $candidates = pokelar_battle_target_candidates($pdo,$state,$participant,$declaredRules,$targetMode,false,false,$scope);
                if (!$candidates) throw new DomainException('Nessun bersaglio a portata.');
                if ($targetMode === 'randomEnemy') {
                    $turn = $state['round'].':'.($state['turnSequence'] ?? 0).':'.($state['closeout'][$participant['pokemonId']]['furyAttempts'] ?? 0);
                    $previous = $state['combatEffects'][$participant['key']]['targetDraw'][$move['id']] ?? [];
                    if (($previous['turn'] ?? null) === $turn) {
                        if (!in_array($previous['target'],$candidates,true)) throw new DomainException('Il bersaglio sorteggiato non è più disponibile.');
                        $draw = $previous['target'];
                    } elseif ($master && isset($body['tableTarget'])) {
                        if (!in_array($body['tableTarget'],$candidates,true)) throw new DomainException('Esito del sorteggio non valido.');
                        $draw = $body['tableTarget'];
                    } else {
                        $draw = $candidates[random_int(0,count($candidates)-1)];
                    }
                    $state['combatEffects'][$participant['key']]['targetDraw'][$move['id']] = ['turn'=>$turn,'move'=>$move['id'],'target'=>$draw];
                    $targets = [$draw];
                    $move['randomEnemyTarget'] = true;
                } elseif ($targetMode === 'enemies') {
                    if (array_diff($targets,$candidates)) throw new DomainException('Seleziona solo nemici a portata.');
                } else {
                    $required = pokelar_battle_area_targets($state,$participant,$candidates,$limit);
                    $enemyCount = static fn(array $keys): int => count(array_filter($keys,static fn(string $id): bool => $state['participants'][$id]['team'] !== $participant['team']));
                    if (!$targets) $targets = $required;
                    if (count($targets) !== count($required) || array_diff($targets,$candidates) || $enemyCount($targets) !== $enemyCount($required)) {
                        throw new DomainException('Completa i bersagli dell’Area dando precedenza ai nemici a portata.');
                    }
                }
            }
            foreach($targets as $targetKey)if($targetKey!==$participant['key'])
                pokelar_battle_manual_range_access($participant,$state['participants'][$targetKey],$rangeGrant);
        }

        if (pokelar_battle_closeout_mode($declaredRules,'closeoutHit')==='pollen' && count($targets)===1 &&
            ($state['participants'][$targets[0]]['team'] ?? null)===$participant['team']) {
            $move['closeoutPollenHeal']=true;
            $move['category']='Supporto';
        }
        if (in_array($declaredRules['slug'] ?? '',['snore','sleep-talk'],true) && !in_array('sleep',$statuses ?? [],true)) {
            throw new DomainException('La mossa richiede che il Pokémon dorma.');
        }
        if (pokelar_battle_has_ability($pokemon,'stance-change','accendilotta') &&
            (int) ltrim((string) ($pokemon['dexNumber'] ?? ''),'#') === 681) {
            $blade = str_contains(pokelar_slug($pokemon['species'] ?? ''),'blade');
            if ($blade === pokelar_battle_is_support($move)) {
                throw new DomainException('Accendilotta impedisce questa categoria di mossa nella forma attuale.');
            }
        }
        $label .= ' · ' . $move['name'];
        if ($kind === 'move' && isset($pokemon['derived']['targetLimit']) && count($targets)>$pokemon['derived']['targetLimit']) {
            throw new DomainException('Limite di bersagli del Pokémon superato.');
        }
    }
    if ($rollInput && in_array($kind,['evade','clash','specialClash'],true)) {
        $derived = ['evade'=>['evasion','Destrezza + Evasione'],'clash'=>['physicalClash','Forza + Contrasto'],
            'specialClash'=>['specialClash','Speciale + Contrasto']][$kind];
        $rollInput['pool'] = $pokemon['derived'][$derived[0]] ??
            pokelar_battle_formula_pool($derived[1],pokelar_battle_maneuver_card($pdo,$state,$participant,$scope)) ?? 0;
        $rollInput['formula'] = $derived[1];
    }
    if ($struggle) $label='Scontro';
    $module = null;$dexIdentity=null;$dexPolicy=null;
    if ($kind === 'module') {
        $module = strtoupper(pokelar_battle_text($body['module'] ?? '',32));
        if (!$module || pokelar_equipped_module_level($pdo,$owner,$module)<1 ||
            ($state['moduleRules'][$module] ?? 'approval') === 'blocked') throw new DomainException('Modulo non disponibile.');
        $label .= ' · '.$module;
        if($module==='DEX'){
            if(count($targets)!==1||($dexIdentity=pokelar_battle_dex_identity($state,$targets[0]))===null)
                throw new DomainException('Indica un solo Pokémon attivo da scansionare.');
            $dexPolicy=$state['moduleRules']['DEX']??'approval';
            if(pokelar_battle_dex_granted($state,$owner,$targets[0]))
                throw new DomainException('Scansione già autorizzata per questo bersaglio.');
            foreach($state['pending'] as $p)if(($p['module']??null)==='DEX'&&($p['trainerId']??null)===$owner&&($p['targets'][0]??null)===$targets[0])
                throw new DomainException('Autorizzazione DEX già in attesa.');
        }elseif (in_array($state['moduleRules'][$module] ?? 'approval',['free','action'],true)) {
            $state['moduleGrants'][$owner] = array_values(array_unique([...($state['moduleGrants'][$owner] ?? []),$module]));
        }
    }
    $heldBerry = null;
    if ($kind === 'held') {
        $heldBerry = isset($body['heldBerry']) ? pokelar_battle_int($body['heldBerry'],1,PHP_INT_MAX) : null;
        if (!$pokemon) throw new DomainException('Seleziona un Pokémon.');
        $reason = pokelar_battle_held_activation_reason($pdo,$state,$participant,$pokemon,$heldBerry);
        if ($reason !== null) throw new DomainException($reason);
    }
    $actionKey = $participant['key'];
    $actionCharges=null;
    if($module==='DEX'&&$dexPolicy==='action'){
        $actionCharges=[['key'=>$participant['key'],'cost'=>1]];
        pokelar_battle_assert_charges($pdo,$battleId,$state,$actionCharges);
    }
    if($kind==='command'){
        if(!empty($body['reactionTo']))throw new DomainException('Il comando non è una reazione.');
        $actionCharges=pokelar_battle_command_charges($state,$participant);
        pokelar_battle_assert_charges($pdo,$battleId,$state,$actionCharges);
    }
    $inventory = null;
    $quantity = 1;
    if (in_array($kind,['item','capture'],true)) {
        $inventory = pokelar_battle_int($body['inventoryId'] ?? null,1,PHP_INT_MAX);
        $quantity = pokelar_battle_int($body['quantity'] ?? 1,1,99);
        $entry = $pdo->prepare('SELECT ti.id,ti.item_id,ti.item_name,ti.quantity,ti.section,ti.max_uses,ti.units_json,COALESCE(i.category,ti.category) AS category FROM trainer_inventory ti LEFT JOIN items i ON i.id=ti.item_id WHERE ti.id=? AND ti.trainer_id=?');
        $entry->execute([$inventory,$owner]);
        $item = $entry->fetch();
        if (!$item || (int) $item['quantity'] < 1 || (($kind === 'item' || !$master) && $item['section'] !== 'TASCA') ||
            (!pokelar_potion_capacity($item['item_name']) && empty($item['max_uses']) && empty($item['units_json']) && $quantity > (int) $item['quantity'])) {
            throw new DomainException('Strumento non disponibile nella Tasca Rapida.');
        }
        if (pokelar_catalog_mega_equipment($pdo,(int)$item['item_id'],$item['item_name'])) {
            throw new DomainException('L’equipaggiamento Mega ha un comando dedicato.');
        }
        if (pokelar_inventory_reserved($pdo,$inventory,0,$scope)) {
            pokelar_inventory_require_free($pdo,$item,!empty($item['max_uses']) || !empty($item['units_json']) ? 1 : $quantity,$scope);
        }
        $configured=$kind==='item'?pokelar_item_use_profile(pokelar_locked_use_item($pdo,$owner,$inventory)):null;
        pokelar_mc08_assert_profile($configured);
        $medicine = $kind === 'item' ? (pokelar_item_dose_medicine($configured) ?? pokelar_item_medicine($item['item_name'])) : null;
        if ($kind === 'item') {
            $actionKey = pokelar_battle_item_payer($state,$participant);
            if ($actionKey === null) {
                throw new DomainException('Dalla Trainer Area usa lo strumento nel turno del tuo Pokémon. Nella mischia usa il turno dell’Allenatore.');
            }
            if (!empty($body['reactionTo'])) throw new DomainException('Usa lo strumento come azione ordinaria del turno.');
            pokelar_battle_check_move_usage($pdo,$battleId,$state,$actionKey,'item',null);
        }
        if ($kind === 'item' && pokelar_item_outside_only($item['item_name'],(string) $item['category'])) {
            throw new DomainException('Questo alimento non si usa durante il combattimento.');
        }
        if (in_array($medicine['kind'] ?? '', ['potion','full'], true)) {
            if ($participant['pokemonId'] || (!empty($state['official']) && !empty($participant['inArena'])) ||
                count($targets) !== 1 || ($medicine['kind'] === 'full' && empty($state['participants'][$targets[0]]['pokemonId']))) {
                throw new DomainException('Seleziona l’Allenatore e un bersaglio curabile.');
            }
            if(!empty($state['participants'][$targets[0]]['pokemonId'])){
                $actionCharges=pokelar_battle_medicine_charges($state,$participant,$state['participants'][$targets[0]]);
                // The Pokémon's ordinary opportunity is still checked by the
                // legacy item payer guard above; charge trainer separately.
                pokelar_battle_assert_charges($pdo,$battleId,$state,$actionCharges);
            }
            $skill = pokelar_battle_trainer_skills($pdo,$owner)['medicine'];
            $rollInput ??= ['mode'=>'digital'];
            $rollInput['pool'] = $skill['pool'];
            $rollInput['formula'] = $skill['formula'];
            $minimum = pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$actionCharges!==null?$participant['key']:$actionKey,$scope);
            $rollInput['difficulty'] = max($minimum,1,(int) ($rollInput['difficulty'] ?? 1));
            if ($minimum > pokelar_action_limit($state,$actionKey ?? $participant['key'])) throw new DomainException('Azioni del round esaurite.');
        }
        if ($kind === 'capture' && !preg_match('/ball|sfera/iu',(string) $item['item_name'])) throw new DomainException('Seleziona una Poké Ball.');
        if ($kind === 'capture' && (count($targets)!==1 || !empty($state['participants'][$targets[0]]['trainerId'])
            || empty($state['participants'][$targets[0]]['pokemonId']))) throw new DomainException('Seleziona un solo Pokémon selvatico.');
        $label .= ' · '.$item['item_name'];
        if ($kind === 'capture') {
            pokelar_battle_check_move_usage($pdo,$battleId,$state,$actionKey,'capture',null,null,[],$scope);
            if (!$rollInput || !$participant['trainerId'] || $participant['pokemonId'] || $quantity !== 1) {
                throw new DomainException('Indica il tiro di lancio dell’Allenatore e una sola Poké Ball.');
            }
            $stats = pokelar_battle_trainer_traits($pdo,$owner,$scope);
            $rollInput['pool'] = max($stats['attributes']['str'] ?? 0,$stats['attributes']['dex'] ?? 0) + ($stats['skills']['throw'] ?? 0);
            $rollInput['formula'] = 'Forza o Destrezza + Lancio';
            $minimum = pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$participant['key'],$scope);
            if ($minimum > pokelar_action_limit($state,$actionKey ?? $participant['key'])) {
                throw new DomainException('L’Allenatore ha esaurito le azioni del round.');
            }
            $rollInput['difficulty'] = max($minimum,pokelar_battle_int($rollInput['difficulty'] ?? 1,1,100));
            if (($rollInput['mode'] ?? '') === 'successes' && !isset($rollInput['successes'])) {
                throw new DomainException('Indica i successi del tiro di lancio.');
            }
        }
    }
    $reactionTo = $body['reactionTo'] ?? null;
    $encoreOverride=$master && $kind==='other' && (bool)pokelar_battle_text($body['note'] ?? '',1000);
    $closeoutEncore=pokelar_battle_closeout_enforce_encore($state,$participant,$kind,$move['id'] ?? null,$reactionTo,$encoreOverride);
    if ($move && count($targets)===1) $move['closeoutTargetId']=$state['participants'][$targets[0]]['pokemonId'] ?? 0;
    if ($reactionTo !== null && (!is_string($reactionTo) || !isset($state['pending'][$reactionTo]) ||
        (!$master && $kind !== 'move' && !in_array($participant['key'],$state['pending'][$reactionTo]['targets'],true)))) {
        throw new DomainException('L’azione da contrastare non è più in attesa.');
    }
    $moveRules = $move ? pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$move),$move,$pokemon ?? []) : [];
    if ($move) {
        pokelar_battle_extension_user($state,$participant,$pokemon ?? [],$moveRules);
        if (!empty($participant['pokemonId']) && !$struggle) pokelar_battle_closeout_usage($pdo,$state,$participant,$pokemon ?? [],$moveRules,$move,$scope);
        pokelar_battle_catalog_usage($state,$moveRules,$participant);
        pokelar_battle_catalog_reaction($moveRules,$state,$participant,$targets,$reactionTo);
        if (pokelar_battle_mechanics($moveRules,'sacrificeUser') &&
            ($state['participants'][$targets[0] ?? '']['team'] ?? null)===$participant['team']) {
            throw new DomainException('Memento richiede un bersaglio avversario.');
        }
        if (!empty(pokelar_battle_mechanics($moveRules,'healTeamConditions')[0]['includeUser'])) {
            $targets=array_values(array_unique([$participant['key'],...$targets]));
        }
        if ($kind==='move') $targets=pokelar_battle_extension_targets($pdo,$state,$participant,$moveRules,$targets,$scope);
    }
    if (in_array($kind,['held','item','capture'],true) && $participant && pokelar_battle_item_restricted($state,$participant)) {
        throw new DomainException('Magicozona o Divieto impedisce di usare strumenti.');
    }
    if ($move && $kind==='move') {
        if (pokelar_battle_mechanics($moveRules,'requiresFoodEvent') && pokelar_battle_food_event($state,$participant)===null)
            throw new DomainException('Rutto richiede un alimento mangiato da questo Pokémon nel round corrente.');
        if (pokelar_battle_mechanics($moveRules,'requiresItemPresence')) foreach ($targets as $targetKey) {
            $member = $state['participants'][$targetKey];
            $card = !empty($member['pokemonId']) ? pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) : null;
            if (!pokelar_battle_item_presence($state,$member,$card ?? [])) throw new DomainException('Poltergeist richiede uno strumento sul bersaglio o un uso sul suo lato.');
        }
    }
    if ($move && $kind==='move') {
        $itemChoices = $master && is_array($body['moveItemChoices'] ?? null) ? $body['moveItemChoices'] : [];
        $move = pokelar_battle_prepare_item_move($move,$moveRules,$pokemon ?? [],$itemChoices);
    }
    if(in_array($kind,['capture','clash','specialClash','react'],true)) foreach($targets as $targetKey) if($targetKey!==$participant['key']) {
        pokelar_battle_charge_access($state,$state['participants'][$targetKey],$moveRules);
    }
    if ($move && $kind==='move') $move += pokelar_battle_chain_context($state,$participant['key'],$move,$targets);
    if ($move) $moveRules = pokelar_battle_reaction_with_ability($moveRules,
        pokelar_battle_effective_move($state,$move,$moveRules,$pokemon ?? []),$pokemon ?? []);
    $chargeState = $state['combatEffects'][$participant['key']]['charge'] ?? null;
    $chargeRelease = $kind === 'move' && $chargeState && (int)($chargeState['moveId'] ?? 0) === (int)($move['id'] ?? 0);
    if ($move && !$struggle && preg_match('/manovr|maneuver/iu',$moveRules['move_group'] ?? '')) throw new DomainException('Usa il menu Manovre.');
    if ($move) $move=pokelar_battle_v6_prepare($pdo,$state,$participant,$pokemon ?? [],$move,$moveRules,$targets,$body,$master,(bool)$chargeRelease,$scope);
    $v6=pokelar_battle_v6_move($moveRules);
    $chargeRule=pokelar_battle_mechanics($moveRules,'charge')[0] ?? null;
    if ($chargeRelease && ($chargeState['lastOpportunity'] ?? '')===$state['round'].':'.($state['turnSequence'] ?? 0)) throw new DomainException('La preparazione richiede la prossima occasione di turno.');
    if ($chargeRelease && $targets!==$chargeState['targets']) throw new DomainException('Conserva i bersagli della carica.');
    if ($chargeState && !$chargeRelease && $kind!=='evade' && in_array($kind,['move','clash','specialClash'],true) &&
        (!in_array($kind,['clash','specialClash'],true) || $chargeState['moveId']!==($move['id'] ?? null))) {
        throw new DomainException('Durante la carica puoi contrastare solo con la mossa caricata.');
    }
    $chargeActions=$chargeRelease ? $chargeState['remaining'] : pokelar_battle_charge_actions($moveRules,$state);
    foreach (pokelar_battle_mechanics($moveRules,'fieldRemove') as $fieldRule) if (!empty($fieldRule['requiresTerrain']) && pokelar_battle_terrain_type($state)===null) throw new DomainException('Ferrorullo richiede un terreno speciale attivo.');
    $skipCharge=$kind==='move' && !$chargeRelease && $chargeActions>0 && pokelar_item_held_bonus($pokemon ?? [],'skipCharge') &&
        (int)($pokemon['_heldChoice']['chargeMove'] ?? 0)===(int)($move['id'] ?? -1) ? pokelar_item_held_identity($pokemon) : null;
    if ($skipCharge && $chargeActions>1) throw new DomainException('Vigorerba con due preparazioni richiede una decisione del Master; nessun consumo automatico.');
    $chargePreparation=$kind==='move' && $chargeRule && $chargeActions>0 && !$skipCharge;
    if ($move) {$move['chargePreparation']=$chargePreparation;$move['chargeRelease']=$chargeRelease && !$chargePreparation;}
    $reactionRule = $kind === 'move' && $reactionTo !== null ? pokelar_battle_reaction_rule($moveRules) : null;
    if ($v6==='magic-coat') {
        $parent=$state['pending'][$reactionTo ?? ''] ?? [];
        $parentRules=pokelar_battle_move_rules($pdo,$parent['move'] ?? []);
        $side=in_array(pokelar_slug($parentRules['target'] ?? ''),['lato-avversario-del-campo','opposing-side'],true);
        $covers=in_array($participant['key'],$parent['targets'] ?? [],true) ||
            $side && array_filter($parent['targets'] ?? [],static fn(string $target): bool => ($state['participants'][$target]['team'] ?? null)===$participant['team']);
        if (!$parent || !pokelar_battle_is_support($parent['move'] ?? []) || !$covers ||
            ($state['participants'][$parent['key']]['team'] ?? null)===$participant['team']) {
            throw new DomainException('Magivelo richiede una mossa di supporto avversaria in arrivo.');
        }
    }
    if (in_array($kind,['evade','clash','specialClash'],true)) $reactionRule = ['timing'=>'early','number'=>6];
    if ($kind === 'move' && $reactionTo !== null) {
        if (!$reactionRule) throw new DomainException('La mossa non è una Reazione di catalogo.');
        if ($reactionRule['timing'] === 'early' && isset($state['pending'][$reactionTo]['damageByTarget'][$participant['key']])) {
            throw new DomainException('Il danno è già stato registrato per questo bersaglio.');
        }
        $parent = $state['pending'][$reactionTo];
        if (!empty($parent['chargePreparation']) || pokelar_battle_charge_access($state,$participant,pokelar_battle_move_rules($pdo,$parent['move'] ?? []))) throw new DomainException('Nessuna reazione contro questa preparazione o vulnerabilità.');
        if ($parent['key'] !== $participant['key'] && !in_array($participant['key'],$parent['targets'],true)) {
            $involved = [$parent['key'],...$parent['targets']];
            $isAlly = array_filter($involved,static fn(string $key): bool =>
                ($state['participants'][$key]['team'] ?? null) === $participant['team']);
            $parentRules = pokelar_battle_move_rules($pdo,$parent['move'] ?? []);
            $switcherResponse = pokelar_battle_switcher_rule($moveRules) && pokelar_battle_switcher_rule($parentRules) &&
                ($state['participants'][$parent['key']]['team'] ?? null)!==$participant['team'];
            if (!$switcherResponse && (!$isAlly || !pokelar_battle_is_support($move))) {
                throw new DomainException('Solo chi partecipa all’azione o un alleato di supporto può reagire.');
            }
        }
        pokelar_battle_check_reaction_rule($reactionRule,$parent['reactionRule'] ?? null);
    }
    if ($kind === 'react' && $reactionTo !== null &&
        (isset($state['pending'][$reactionTo]['responsesByTarget'][$participant['key']]) ||
            pokelar_battle_pending_responses($state,$reactionTo,$participant['key']))) {
        throw new DomainException('Il Pokémon ha già risposto a questa azione.');
    }
    if (in_array($kind,['evade','clash','specialClash','noDefense'],true)) {
        $incoming = $state['pending'][$reactionTo] ?? null;
        $defender = $participant['key'];
        if(!empty($incoming['askFate']))throw new DomainException('Attendi la decisione sulla Volontà.');
        if (!empty($incoming['chargePreparation']) || ($incoming && pokelar_battle_charge_access($state,$participant,pokelar_battle_move_rules($pdo,$incoming['move'] ?? [])))) throw new DomainException('Nessuna difesa contro questa preparazione o vulnerabilità.');
        if (($incoming['kind'] ?? '') !== 'move' || empty($incoming['roll']['passed']) ||
            !in_array($defender,$incoming['targets'],true) || isset($incoming['damageByTarget'][$defender]) ||
            isset($incoming['responsesByTarget'][$defender]) || pokelar_battle_pending_responses($state,$reactionTo,$defender)) {
            throw new DomainException('Il Pokémon non ha un attacco in arrivo a cui rispondere.');
        }
        if ($reactionRule) pokelar_battle_check_reaction_rule($reactionRule,$incoming['reactionRule'] ?? null);
        if ($kind === 'noDefense') {
            $state['pending'][$reactionTo]['responsesByTarget'][$defender] = ['kind'=>$kind,'passed'=>false];
            $state['pending'][$reactionTo]['accuracyLocked'] = true;
            return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'public'=>false,'key'=>$defender];
        }
        $evadeEffects=$state['closeout'][$participant['pokemonId'] ?? 0] ?? [];
        if (in_array($kind,['evade','clash','specialClash'],true) && ($evadeEffects['heldMove']['mode'] ?? null)==='bide' &&
            !pokelar_battle_is_support($incoming['move'] ?? [])) throw new DomainException('Pazienza richiede di rinunciare a Schivata e Contrasto.');
        if (in_array($kind,['evade','clash','specialClash'],true) && !empty($incoming['move']['closeoutPreparation'])) {
            throw new DomainException('La preparazione non ha ancora raggiunto il bersaglio.');
        }
        $attackId=$state['participants'][$incoming['key']]['pokemonId'] ?? 0;
        if ($kind==='evade' && is_array($rollInput) && !empty($evadeEffects['mindReader'][$attackId])) {
            $rollInput['automatic']=($rollInput['automatic'] ?? 0)+2;
            unset($state['closeout'][$participant['pokemonId']]['mindReader'][$attackId]);
        }
        if ($kind==='evade' && (!empty($state['closeout'][$attackId]['miracleEye']) || !empty($evadeEffects['noDodge']) || !empty($evadeEffects['identifiedBy'][$attackId]) ||
            ($evadeEffects['airborneUntil'] ?? 0)>=$state['round'])) throw new DomainException('Il Pokémon non può schivare questa mossa.');
        if (!$rollInput || !in_array($kind,pokelar_battle_target_defense_options($incoming['move'] ?? [],$participant['key'],
            pokelar_battle_defense_options($pdo,$incoming['move'] ?? [])),true)) {
            throw new DomainException('Risposta difensiva non valida per questa mossa.');
        }
        if ($kind !== 'evade') {
            $category = pokelar_slug($move['category'] ?? '');
            $allowed = $kind === 'clash' ? ['physical','fisico','fisica'] : ['special','speciale'];
            $incomingTarget = pokelar_battle_move_rules($pdo,$incoming['move'] ?? [])['target'] ?? '';
            $responseTarget = pokelar_battle_move_rules($pdo,$move)['target'] ?? '';
            if (!in_array($category,$allowed,true) ||
                !pokelar_battle_clash_scope($incomingTarget,$responseTarget)) {
                throw new DomainException('Scegli una mossa offensiva della categoria e della portata richieste.');
            }
        }
        $rollInput['difficulty'] = max(1,pokelar_battle_target_accuracy($incoming,$participant['key']));
    }
    if ($reactionTo !== null) $state['pending'][$reactionTo]['accuracyLocked'] = true;
    $vitals = $struggle ? ($pokemon ?? pokelar_battle_maneuver_card($pdo,$state,$participant,$scope)) : ($rollInput ? $pokemon ?? pokelar_battle_vitals($pdo,$participant,false,$state,$scope) : null);
    if (in_array($kind,['move','evade','clash','specialClash','react'],true)) {
        pokelar_battle_check_move_usage($pdo,$battleId,$state,$participant['key'],$kind,$move,$reactionTo,$targets,$scope);
    }
    if (($state['combatEffects'][$participant['key']]['noGuardRound'] ?? null) === $state['round'] &&
        (in_array($kind,['evade','clash','specialClash'],true) || in_array($moveRules['slug'] ?? '',['protect','detect'],true) ||
            pokelar_battle_has_move_property($moveRules,'scudo','shield'))) {
        throw new DomainException('Nullodifesa impedisce di usare questa difesa nel round.');
    }
    $lockedMove = $state['combatEffects'][$participant['key']]['gorillaMove'] ?? null;
    if ($move && pokelar_battle_has_ability($pokemon ?? [],'gorilla-tactics','vigorilla') && $move['id'] !== $lockedMove) {
        throw new DomainException('Vigorilla consente soltanto la mossa scelta dal Master all’ingresso.');
    }
    if ($move && in_array($moveRules['slug'] ?? '',['self-destruct','explosion','misty-explosion','mind-blown','burn-up'],true) &&
        pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'damp','umidita')) {
        throw new DomainException('Umidità impedisce di utilizzare questa mossa.');
    }
    if ($kind === 'move') {
        if (isset($state['combatEffects'][$participant['key']]['maneuverCover']) &&
            pokelar_battle_is_close_physical($move,$moveRules,$pokemon ?? [])) unset($state['combatEffects'][$participant['key']]['maneuverCover']);
        $partner=null;
        if (pokelar_battle_closeout_mode($moveRules,'closeoutDice')==='synchronized') {
            $move['closeoutRound']=true;
            $partner=pokelar_battle_closeout_partner($state,$participant);
        }
        if ($reactionRule === null && $partner===null && ($state['activeKey'] ?? null) && $state['activeKey'] !== $participant['key']) {
            throw new DomainException('Attendi il turno del Pokémon.');
        }
        $recipientMode=$struggle?'single':pokelar_battle_target_mode((string)($moveRules['target']??''),(string)($moveRules['slug']??''));
        if(!$targets)throw new DomainException('Seleziona almeno un bersaglio.');
        foreach($targets as $targetKey){
            $recipient=$state['participants'][$targetKey];
            if(!pokelar_battle_move_recipient($state,$recipient,$recipientMode))
                throw new DomainException('Bersaglio non disponibile: gli Allenatori protetti non possono essere attaccati.');
            if(empty($recipient['pokemonId'])&&pokelar_battle_closeout_mode($moveRules,'closeoutHit')==='futureSight')
                throw new DomainException('Danno differito su Allenatore da gestire al tavolo.');
            if(empty($recipient['pokemonId'])&&
                (pokelar_battle_vitals($pdo,$recipient,false,$state,$scope)['hpCurrent']??0)<=0)
                throw new DomainException('Allenatore svenuto.');
        }
        foreach ($targets as $targetKey) if($targetKey!==$participant['key']){
            pokelar_battle_manual_range_access($participant,$state['participants'][$targetKey],$rangeGrant);
            if(!$chargeRelease)pokelar_battle_charge_access($state,$state['participants'][$targetKey],$moveRules);
        }
        if (in_array($v6,['lucky-chant','jungle-healing'],true)) $targets=array_values(array_unique([$participant['key'],...$targets]));
        if ($v6==='lunar-blessing') {
            if (count($targets)!==1 || $state['participants'][$targets[0]]['team']===$participant['team']) throw new DomainException('Scegli un nemico per Invocaluna.');
        } elseif (in_array($v6,['healing-wish','lunar-dance'],true)) {
            if ($targets!==[$participant['key']]) throw new DomainException('Scegli l’utilizzatore per la prova di sacrificio.');
        } elseif ($struggle) {
            if (count($targets)!==1 || $targets[0]===$participant['key']) throw new DomainException('Scontro richiede un bersaglio.');
        } elseif (empty(pokelar_battle_mechanics($moveRules,'recipientTypes')[0]['allActive'])) {
            pokelar_battle_validate_move_targets($state,$participant,$targets,(string) ($moveRules['target'] ?? ''),(string)($moveRules['slug'] ?? ''));
        }
        foreach ($targets as $targetKey) {
            $targetCard = !empty($state['participants'][$targetKey]['pokemonId']) ?
                (pokelar_battle_card($pdo,$state,$state['participants'][$targetKey]['pokemonId'],$scope) ?? []) : pokelar_battle_maneuver_card($pdo,$state,$state['participants'][$targetKey],$scope);
            if (!empty(pokelar_battle_mechanics($moveRules,'dynamicDamagePool')[0]['requiresTwoHp']) && ($targetCard['hpCurrent'] ?? 0)<2) {
                throw new DomainException('Ira della Natura richiede almeno 2 PS al bersaglio.');
            }
            if (!pokelar_battle_mechanic_requires_condition($moveRules,$targetCard)) {
                throw new DomainException('Questa mossa richiede una condizione già presente sul bersaglio.');
            }
        }
        if (($moveRules['slug'] ?? '') === 'rest' && (pokelar_battle_new_condition_blocked($state,$pokemon ?? [],'sleep') ||
            pokelar_battle_team_protected_in_scope($pdo,$state,$participant,$scope,'sweet-veil','dolcevelo'))) {
            throw new DomainException('La mossa richiede che il Pokémon possa addormentarsi.');
        }
        if (pokelar_battle_terrain_type($state) === 'psychic' && pokelar_battle_reaction_rule($moveRules) &&
            !pokelar_battle_ground_immune($pokemon ?? [])) throw new DomainException('Campo Psichico impedisce di usare questa mossa con Reazione.');
        if (pokelar_battle_is_support($move) && pokelar_battle_has_ability($pokemon ?? [],'mycelium-might','micoforza') ||
            !pokelar_battle_is_support($move) && (pokelar_battle_has_ability($pokemon ?? [],'victory-star','vittorstella') ||
            isset($pokemon['alliedAbilities']['victory-star']) || isset($pokemon['alliedAbilities']['vittorstella']))) {
            $move['abilityCannotEvade'] = true;
        }
        if (pokelar_battle_has_ability($pokemon ?? [],'mind-s-eye','occhio-interiore') && pokelar_battle_is_night($state)) {
            $move['abilityCannotEvade'] = true;
        }
        $typeMove = pokelar_battle_effective_move($state,$move,$moveRules,$pokemon ?? []);
        if (!empty($typeMove['weatherNeverMiss'])) $move['abilityCannotEvade']=true;
        $type = pokelar_type_key((string) ($typeMove['type'] ?? ''));
        if ($type && (pokelar_battle_has_ability($pokemon ?? [],'libero') ||
            (!pokelar_battle_is_support($move) && pokelar_battle_has_ability($pokemon ?? [],'protean','mutatipo')))) {
            $state['combatEffects'][$participant['key']]['battleType'] = $type;
        }
        $targets = pokelar_battle_redirect_targets($pdo,$state,$participant,$typeMove,$moveRules,$targets,$pokemon ?? [],$scope);
        foreach ($targets as &$targetKey) {
            $cover=$state['combatEffects'][$targetKey]['maneuverCover'] ?? null;
            $protector=$state['participants'][$cover ?? ''] ?? [];
            if (($moveRules['slug'] ?? '')!=='snipe-shot' && $cover && !pokelar_battle_is_support($move) && !empty($protector['active']) &&
                (pokelar_battle_vitals($pdo,$protector,false,$state,$scope)['hpCurrent'] ?? 0)>0) $targetKey=$cover;
        }
        unset($targetKey);
        $targets=array_values(array_unique($targets));
        foreach($targets as $targetKey)if($targetKey!==$participant['key'])
            pokelar_battle_manual_range_access($participant,$state['participants'][$targetKey],$rangeGrant);
        pokelar_battle_catalog_reaction($moveRules,$state,$participant,$targets,$reactionTo);
        foreach ($targets as $targetKey) {
            $targetMember = $state['participants'][$targetKey];
            $hostile = $targetMember['team'] !== $participant['team'];
            $breaks = $hostile && pokelar_battle_breaks_effects($pokemon ?? []);
            if ($hostile && ($protection = pokelar_battle_field_protection($state,$targetMember,$pokemon ?? [],$move,$moveRules,'target')) !== null) {
                throw new DomainException($protection . ' impedisce di scegliere il bersaglio.');
            }
            $targetCard = empty($targetMember['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$targetMember['pokemonId'],$scope) ?? []);
            if (empty($state['terrainSuppressed']) && $targetKey !== $participant['key'] && !$breaks && !pokelar_battle_is_support($move) &&
                pokelar_battle_has_ability($targetCard,'fairy-aura','aurafolletto')) {
                throw new DomainException('Aurafolletto impedisce di attaccare chi la possiede.');
            }
            if ($targetKey !== $participant['key'] && !$hostile && pokelar_battle_is_support($move) &&
                pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'dark-aura','auratetra')) {
                throw new DomainException('Auratetra impedisce la collaborazione tra alleati.');
            }
        }
        if (pokelar_battle_is_support($move) && !in_array(pokelar_slug((string) ($moveRules['target'] ?? '')),
            ['intero-campo','lato-alleato-del-campo','lato-avversario-del-campo'],true)) {
            foreach ($targets as $targetKey) {
                if ($targetKey === $participant['key']) continue;
                $card = empty($state['participants'][$targetKey]['pokemonId'])?[]:(pokelar_battle_card($pdo,$state,$state['participants'][$targetKey]['pokemonId'],$scope) ?? []);
                if (pokelar_battle_has_ability($card,'good-as-gold','corpo-aureo') &&
                    !($state['participants'][$targetKey]['team'] !== $participant['team'] && pokelar_battle_breaks_effects($pokemon ?? []))) {
                    throw new DomainException('Corpo Aureo impedisce di selezionare questo bersaglio con una mossa di supporto.');
                }
            }
        }
        if (!pokelar_battle_breaks_effects($pokemon ?? [])) pokelar_battle_reaction_target($pdo,$state,$participant,$moveRules,$typeMove,$targets,$scope);
        if (pokelar_battle_has_ability($pokemon ?? [],'supersweet-syrup','sciroppo-sublime')) {
            foreach ($targets as $targetKey) {
                if ($state['participants'][$targetKey]['team'] !== $participant['team']) $move['abilityCannotEvadeTargets'][] = $targetKey;
            }
        }
        if (!pokelar_battle_has_ability($pokemon ?? [],'keen-eye','sguardofermo')) {
            foreach ($targets as $targetKey) {
                $recipient = $state['participants'][$targetKey];
                if ($recipient['team'] === $participant['team']) continue;
                $card = empty($recipient['pokemonId']) ? null : pokelar_battle_card($pdo,$state,$recipient['pokemonId'],$scope);
                if ($card && pokelar_battle_has_ability($card,'tangled-feet','intricopiedi') &&
                    in_array('confusion',array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'])),true)) {
                    $move['targetAccuracyPenalties'][$targetKey] = 2;
                }
            }
        }
        $heldTargetPenalties=pokelar_item_held_target_penalties($pdo,$state,$targets,$pokemon ?? [],$scope);
        foreach ($heldTargetPenalties as $targetKey=>$penalty) {
            $move['targetAccuracyPenalties'][$targetKey]=($move['targetAccuracyPenalties'][$targetKey] ?? 0)+$penalty;
        }
        $minimum = pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$participant['key'],$scope);
        $precisionMove = $move;
        if ($v6==='electro-shot' && !$chargeRelease && !$chargePreparation) {
            if($scope!==null)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            pokelar_battle_charge_start_effects($pdo,$state,$move,$participant,$moveRules,$chargeRule);
        }
        if (count($targets) === 1) {
            $precisionMove['closeoutTargetId']=$state['participants'][$targets[0]]['pokemonId'] ?? 0;
            $precisionMove['targetAccuracyPenalty'] = $move['targetAccuracyPenalties'][$targets[0]] ?? 0;
            $targetMember = $state['participants'][$targets[0]];
            if ($vitals && !empty($targetMember['pokemonId']) && $targetMember['team'] !== $participant['team'] && pokelar_battle_has_ability($vitals,'rivalry','antagonismo')) {
                $vitals = pokelar_battle_rivalry($vitals,pokelar_battle_card($pdo,$state,$targetMember['pokemonId'],$scope) ?? []);
            }
        }
        if (($moveRules['slug'] ?? '') === 'dream-eater' && count($targets) === 1) {
            $card = empty($state['participants'][$targets[0]]['pokemonId'])?[]:(pokelar_battle_card($pdo,$state,$state['participants'][$targets[0]]['pokemonId'],$scope) ?? []);
            $asleep = pokelar_battle_has_ability($card,'comatose','sonno-assoluto') ||
                in_array('sleep',array_map('pokelar_battle_status_key',pokelar_battle_statuses($card['statusCondition'] ?? '')),true);
            if (!$asleep) throw new DomainException('Mangiasogni richiede un bersaglio addormentato.');
            // The catalogue labels this damaging move Supporto; keep its stored identity intact.
            $move['category'] = $precisionMove['category'] = 'Speciale';
        }
        $defer = ($body['deferAccuracy'] ?? false)===true && !$chargeRelease && $reactionTo===null;
        $roll = $chargeRelease ? ($chargeState['roll'] ?? null) : ($defer ? null : pokelar_battle_accuracy($rollInput,$minimum,$state,$participant,$vitals,$moveRules,$precisionMove));
        if ($chargeRelease && !is_array($roll)) throw new DomainException('La carica non contiene un tiro di precisione valido.');
        if (!empty($roll['chanceDie'])) {
            foreach ($heldTargetPenalties as $targetKey=>$penalty) $move['targetAccuracyPenalties'][$targetKey]-=$penalty;
        }
    } else {
        $roll = $rollInput ? pokelar_battle_combat_roll($rollInput, $state, $participant, $vitals) : null;
    }
    if($scope!==null&&$kind==='capture'&&(!$roll||$roll['successes']>$roll['pool']))throw new DomainException('Successi superiori ai dadi disponibili.',400);
    if ($roll && ($kind === 'skill' || ($kind === 'move' && pokelar_battle_formula_pool($move['accuracyFormula'] ?? null,$vitals ?? [],$moveRules['power'] ?? null) !== null))) {
        unset($state['combatEffects'][$participant['key']]['helpAccuracy']);
    }
    if ($move && !pokelar_battle_is_support($move) && !empty($state['closeout'][$participant['pokemonId'] ?? 0]['electrify'])) {
        $move['closeoutElectrified']=true;
    }
    if ($move && !pokelar_battle_is_support($move) && !empty($state['closeout'][$participant['pokemonId'] ?? 0]['electricCharge']) &&
        pokelar_type_key((string)(pokelar_battle_effective_move($state,$move,$moveRules,$pokemon ?? [])['type'] ?? ''))==='electric') {
        $move['closeoutElectricCharge']=true;
    }
    if ($move && pokelar_type_key((string) (pokelar_battle_effective_move($state,$move,$moveRules,$pokemon ?? [])['type'] ?? '')) === 'electric' &&
        isset($state['combatEffects'][$participant['key']]['electricCharge'])) {
        $move['chargedAbility'] = $state['combatEffects'][$participant['key']]['electricCharge'];
        unset($state['combatEffects'][$participant['key']]['electricCharge']);
    }
    if (in_array($kind,['clash','specialClash'],true)) {
        $clashType = pokelar_type_key((string) (pokelar_battle_effective_move($state,$move,$moveRules,$pokemon ?? [])['type'] ?? ''));
        if ($clashType && pokelar_battle_has_ability($pokemon ?? [],'protean','mutatipo','libero')) {
            $state['combatEffects'][$participant['key']]['battleType'] = $clashType;
        }
    }
    if ($move && $loyaltyCheck && !$loyaltyCheck['passed']) $move['defeatist'] = true;
    if ($kind === 'move' && !$struggle) $state['lastMove'][$participant['key']] = $move['id'];
    if ($kind==='move' && isset($state['ambush']) && $reactionTo===null) $state['ambush']['used']=true;
    if (in_array($kind,['move','evade','clash','specialClash'],true)) $state['combatEffects'][$participant['key']]['actedRound'] = $state['round'];
    pokelar_battle_action_will_cost($pdo,$state,$participant,$kind,$scope);
    if($module==='DEX'&&$dexPolicy==='free'){
        pokelar_battle_grant_dex($state,$owner,$targets[0],$dexIdentity);
        return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'key'=>$participant['key'],'public'=>false];
    }
    $state['pending'][$request] = ['id'=>$request,'key'=>$participant['key'],'actionKey'=>$actionKey,'actionOpportunity'=>$state['turnSequence'] ?? 0,'trainerId'=>$owner,
        'kind'=>$kind,'label'=>$label,'note'=>pokelar_battle_text($body['note'] ?? '',500),'targets'=>$targets,
        'roll'=>$roll,'move'=>$move,'chargeRelease'=>$chargeRelease && !$chargePreparation,'chargePreparation'=>$chargePreparation,'chargeActions'=>$chargeActions,'consumeCharge'=>$chargeState && in_array($kind,['clash','specialClash'],true),'skipCharge'=>$skipCharge,'module'=>$module,'inventoryId'=>$inventory,'medicineRoll'=>in_array($medicine['kind'] ?? '', ['potion','full'],true),'heldBerry'=>$heldBerry,'quantity'=>$quantity,'reactionTo'=>$reactionTo, 'reactionRoot'=>$reactionTo===null ? null : pokelar_battle_reaction_root($state,$reactionTo), 'reactionRule'=>$reactionRule, 'originalTargets'=>$targets, 'captureBall'=>$kind === 'capture' ? $item['item_name'] : null];
    if (!empty($state['combatRules']['autoRoll']) && ($body['fatePrompt']??true)===false) {
        $state['pending'][$request]['fatePrompt']=false;
    }
    if($scope!==null&&$kind==='capture'){
        $state['pending'][$request]['captureItemId']=(int)$item['item_id'];
        $state['pending'][$request]['captureSection']=$item['section'];
    }
    if ($closeoutEncore) $state['pending'][$request]['closeoutEncore']=true;
    if ($encoreOverride && $closeoutEncore) $state['pending'][$request]['closeoutEncoreOverride']=true;
    if (pokelar_battle_closeout_mode($moveRules,'closeoutHit')==='sleepTalk') {
        $state['pending'][$request]['sleepTalkChoice']=pokelar_battle_closeout_sleep_options($pdo,$state,$participant,$pokemon,$moveRules,$scope);
    }
    if (!empty($partner) && $move) {
        $state['pending'][$partner]['move']['closeoutSynchronized']=true;
        $state['pending'][$request]['move']['closeoutSynchronized']=true;
    }
    if($dexIdentity!==null){$state['pending'][$request]['dexIdentity']=$dexIdentity;$state['pending'][$request]['dexPolicy']=$dexPolicy;}
    if($actionCharges!==null)$state['pending'][$request]['actionCharges']=$actionCharges;
    if($rangeGrant!==null&&in_array($rangeGrant,$targets,true))$state['pending'][$request]['manualRangeGrant']=$rangeGrant;
    if ($deferredSkill!==null) $state['pending'][$request]['deferredSkill']=$deferredSkill;
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'public'=>false,'key'=>$participant['key'],'actionKey'=>$actionKey,'roll'=>$roll] +
        ($rangeGrant!==null?['manualRangeGrant'=>$rangeGrant]:[]) +
        ($loyaltyCheck ? ['details'=>['effectMessages'=>['Sconforto · Lealtà ' . $loyaltyCheck['successes'] . '/2']]] : []);
}

function pokelar_battle_apply_hp(PDO $pdo, int $id, int $delta, array &$state, bool $redirect = true, bool $lethal = false, bool $shadow = false, int $floor = 0, ?int $directEffect = null,?string $scope=null): array
{
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped HP requires context lock');
    $lock = $pdo->prepare('SELECT hp_current,held_item_id,held_item_name,held_inventory_id FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
    $lock->execute([$id,...($scope!==null?[$scope]:[])]);
    $locked=$lock->fetch(PDO::FETCH_ASSOC);
    if (!$locked) throw new DomainException('Esemplare non più disponibile.');
    // Ordinary HP only until held effects, forms, shadow wounds and Fury
    // writes are converted. Reject before touching the card or state.
    if($scope!==null){
        $member=null;
        foreach($state['participants']??[] as $candidate)if(($candidate['pokemonId']??null)===$id){$member=$candidate;break;}
        if(!$member||($member['kind']??null)!=='pokemon'||empty($member['active'])||
            $shadow||
            !empty($state['heldOverrides'][$id])||!empty($state['battleForms'][$id])||
            !empty($state['transformations'][$id])||
            !empty($state['combatEffects'][$member['key']]['commanderTarget']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true):pokelar_battle_card($pdo,$state,$id);
    if(!$pokemon)throw new DomainException('Esemplare non più disponibile.');
    // The scoped card preflight admits only the converted held contracts.
    $old = $pokemon['hpCurrent'];
    if ($redirect && $delta < 0 && $old > 0) {
        foreach ($state['participants'] as $key=>$member) {
            if (($member['pokemonId'] ?? null) !== $id || empty($member['active'])) continue;
            $linked = $state['participants'][$state['combatEffects'][$key]['commanderTarget'] ?? ''] ?? [];
            if (empty($linked['active']) || empty($linked['pokemonId']) || $linked['pokemonId'] === $id ||
                !pokelar_battle_has_ability($pokemon,'commander','torre-di-comando')) break;
            $partner = pokelar_battle_card($pdo,$state,$linked['pokemonId']);
            if (($partner['hpCurrent'] ?? 0) > 0) {
                $redirected = pokelar_battle_apply_hp($pdo,$linked['pokemonId'],$delta,$state,false,$lethal,$shadow,$floor,$directEffect);
                return ['before'=>$old,'after'=>$old,'delta'=>0,'redirected'=>$redirected + ['key'=>$linked['key'],'ability'=>'Torre di Comando']];
            }
            break;
        }
    }
    $max = $pokemon['hpMax'];
    $ice = $pokemon['iceFaceHp'] ?? 0;
    $bodyHp = $old - ($old > 0 ? $ice : 0);
    $bodyMax = $max - (isset($pokemon['iceFaceHp']) ? 2 : 0);
    $priorBodyHp=$bodyHp;
    if ($delta>0) {
        $member=['pokemonId'=>$id];
        foreach ($state['participants'] ?? [] as $candidate) if (($candidate['pokemonId'] ?? null)===$id) {$member=$candidate;break;}
        $delta=min($delta,pokelar_battle_hp_room($pdo,$state,$member,$pokemon,$scope));
    }
    if ($delta < 0 && $old > 0 && $ice > 0) {
        foreach ($state['participants'] as $key=>$member) {
            if (($member['pokemonId'] ?? null) !== $id || empty($member['active'])) continue;
            $absorbed = min($ice,-$delta);
            $ice -= $absorbed;
            $delta += $absorbed;
            $state['combatEffects'][$key]['iceFaceHp'] = $ice;
            if ($ice === 0 && pokelar_battle_set_form($pdo,$state,$member,$pokemon,'eiscue-no-ice')) {
                $state['combatEffects'][$key]['iceBrokenRound'] = $state['round'];
                $profile = $pokemon['battleProfile'];
                $profile['battlePersistentForm'] = $state['battleForms'][$id];
                pokelar_battle_store_ability_profile($pdo,$id,$profile);
                $changed = pokelar_battle_card($pdo,$state,$id);
                $bodyMax = $changed['hpMax'];
            }
            break;
        }
    }
    $heldMessages = [];
    $recipient = null;
    if ($directEffect !== null && $delta < 0 && $old > 0) {
        foreach ($state['participants'] as $member) {
            if (($member['pokemonId'] ?? null) !== $id || empty($member['active'])) continue;
            $recipient = $member;
            if ($bodyHp+$delta <= 0 && $floor === 0) {
                $item = pokelar_item_v5_trigger($pdo,$state,$member,$pokemon,'surviveMoveKO',$scope);
                if ($item !== null) {
                    $floor = 1;
                    $heldMessages[] = $item.' · resta a 1 PS';
                }
            }
            break;
        }
    }
    $new = max($delta<0 ? min($bodyHp,$floor) : 0,min($bodyMax,$bodyHp+$delta));

    $isMega = pokelar_battle_has_mega($state,$id);
    $shadowWounds=$shadow && !$isMega ? max(0,$priorBodyHp-$new) : 0;
    if ($shadowWounds) {
        $hour=pokelar_battle_campaign_hour($pdo);
        if ($hour===null || !pokelar_table_exists($pdo,'battle_shadow_wounds')) throw new DomainException('Archivio o tempo di campagna non disponibile.');
        $pdo->prepare('INSERT INTO battle_shadow_wounds(pokemon_id,amount,expires_at_hour) VALUES (?,?,?)')
            ->execute([$id,$shadowWounds,$hour+24]);
    }
    if (($new > 0) !== ($old > 0) && isset($pokemon['battleProfile']['potionStabilization'])) {
        pokelar_clear_potion_stabilization($pdo,$id,$scope);
    }
    pokelar_battle_write_vitals($pdo,$state,['pokemonId'=>$id],$new,null,$scope);
    if ($new > 0) $new += $ice;
    foreach ($state['participants'] ?? [] as $key=>$participant) {
        if (($participant['pokemonId'] ?? null) !== $id || empty($participant['active'])) continue;
        $priorLethal = $state['combatEffects'][$key]['lethalHp'] ?? 0;
        if ($shadowWounds) {
            $priorLethal+=$shadowWounds;
            $state['combatEffects'][$key]['shadowLethalHp']=($state['combatEffects'][$key]['shadowLethalHp'] ?? 0)+$shadowWounds;
        } elseif (($lethal || $shadow && $isMega) && $new < $old) $priorLethal += $old-$new;
        if ($new<$old) {
            $round=$state['round'] ?? 0;
            $prior=$state['combatEffects'][$key]['damageTaken'] ?? [];
            $state['combatEffects'][$key]['damageTaken']=['round'=>$round,'count'=>($prior['round'] ?? null)===$round ?
                min(4,$prior['count']+1) : 1];
        }
        if ($priorLethal) {
            $state['combatEffects'][$key]['lethalHp'] = min($priorLethal,max(0,$pokemon['hpMax']-$new));
        }
        if ($new > $old && isset($state['combatEffects'][$key]['schoolingDue'])) {
            unset($state['combatEffects'][$key]['schoolingDue']);
            $state['combatEffects'][$key]['schoolingCancelled'] = true;
        }
        if ($new * 2 > $pokemon['hpMax']) unset($state['combatEffects'][$key]['schoolingCancelled']);
        if ($new === 0) {
            if ($old>0) unset($state['combatEffects'][$key]['potionTreatment'],$state['combatEffects'][$key]['stabilized']);
            unset($state['combatEffects'][$key]['schoolingDue']);
            if ($old>0) $state['closeoutFaints'][$participant['team'] ?? ''][$id]=['id'=>$id,'round'=>$state['round'] ?? 0];
        }
        break;
    }
    if ($new < $old && !empty($state['illusions'])) {
        foreach ($state['participants'] as $key=>$member) {
            if ($member['pokemonId'] === $id) unset($state['illusions'][$key]);
        }
    }
    if ($new<$old && pokelar_item_held_bonus($pokemon,'consumeHeld')) {
        foreach ($state['participants'] as $member) if (($member['pokemonId'] ?? null)===$id) {
            pokelar_battle_consume_equipped_berry($pdo,$state,$member,$pokemon,pokelar_battle_held_item($pokemon),null,true,$scope);break;
        }
    }
    if ($new<$old && $new>0) foreach ($state['participants'] as $member) {
        if (($member['pokemonId'] ?? null)===$id && !empty($member['active'])) {
            foreach ($pokemon['_heldEffects'] ?? [] as $held) if ($held['kind']==='switcher' && $held['recipient']==='holder') pokelar_item_queue_switch($pdo,$state,$member,$pokemon,$held);
            pokelar_item_auto_berry($pdo,$state,$member,false,$scope);break;
        }
    }
    if ($recipient && !$heldMessages && $directEffect > 0 && $new > 0 && $new < $old) {
        $current = pokelar_battle_card($pdo,$state,$id,$scope) ?? [];
        $item = pokelar_item_v5_trigger($pdo,$state,$recipient,$current,'onSuperEffectiveHitStats',$scope);
        if ($item !== null) $heldMessages[] = $item.' · Forza e Speciale aumentano';
    }
    if ($new===0) foreach ($state['participants'] as $key=>$member) if (($member['pokemonId'] ?? null)===$id) unset($state['combatEffects'][$key]['charge']);
    return ['before'=>$old,'after'=>$new,'delta'=>$new-$old] + ($heldMessages ? ['heldEffects'=>$heldMessages] : []);
}

function pokelar_battle_is_support(array $move): bool
{
    return in_array(pokelar_slug((string) ($move['category'] ?? '')), ['support','supporto','status','stato'], true);
}

function pokelar_battle_manual_damage_allowed(array $pokemon, mixed $source): bool
{
    $magic = pokelar_battle_has_ability($pokemon,'magic-guard','magicscudo');
    $wonder = pokelar_battle_has_ability($pokemon,'wonder-guard','magidifesa');
    if (!$magic && !$wonder) return true;
    if (!is_string($source) || !in_array($source,['direct','super-effective','ongoing','confusion','status','exception','indirect'],true)) {
        throw new DomainException('Indica la fonte del danno per applicare Magicscudo o Magidifesa.');
    }
    if ($magic && !in_array($source,['direct','super-effective','ongoing','confusion','exception'],true)) return false;
    return !$wonder || in_array($source,['super-effective','status','confusion'],true);
}

function pokelar_battle_damage_on_hit(array $roll, ?int $effect): int
{
    if ($effect === null) return 0;
    $successes = max(0,$roll['successes'] - ($roll['painPenalty'] ?? 0) - ($roll['conditionPenalty'] ?? 0));
    // Minimum damage precedes resistance (Corebook pp. 52, 61).
    if ($successes === 0) return max(0,1+min(0,$effect));
    return pokelar_damage_after_type($successes,$effect);
}

function pokelar_battle_normalize_staged_damage(array $staged): array
{
    $details = $staged['details'] ?? [];
    if (isset($details['damageRoll']) && array_key_exists('effect',$details)) {
        if (isset($details['luckyPower'])) {
            $roll=$details['damageRoll'];
            $successes=max(0,$roll['successes']-($roll['painPenalty']??0)-($roll['conditionPenalty']??0));
            $damage=$details['effect']===null ? 0 :
                max(0,$details['luckyPower']+$successes-$details['defense']+$details['effect']);
        } else {
            $damage = pokelar_battle_damage_on_hit($details['damageRoll'],$details['effect']);
        }
        $damage = $damage > 0 ? max(1,$damage - ($details['weatherReduction'] ?? 0)) : 0;
        $unadjusted = max(0,$damage - ($details['screenReduction'] ?? 0) - ($details['shieldReduction'] ?? 0));
        $staged['damage'] = max(0,$unadjusted + ($details['effect'] === null ? 0 : array_sum($details['abilityDamageAdjustments'] ?? [])));
        if (!empty($details['moldBreaker']) && $unadjusted > 0 && $staged['damage'] === 0) $staged['damage'] = $unadjusted;
    }
    if (!empty($details['allyProtection'])) $staged['damage'] = 0;
    if (isset($details['maxDirectDamage'])) $staged['damage']=min($staged['damage'],$details['maxDirectDamage']);
    return $staged;
}

function pokelar_battle_accumulate_damage_roll(array $roll, array $prior): array
{
    $roll['pool'] += $prior['pool'];
    $roll['successes'] += $prior['successes'];
    $roll['faces'] = array_merge($prior['faces'],$roll['faces']);
    return $roll;
}

function pokelar_battle_damage(PDO $pdo, array $victim, array $move, array $rollInput, array $body, array $state, ?array $source, array $accuracy = [], ?array $ladder = null,?string $scope=null): array
{
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(!$source||($state['participants'][$source['key']??'']??null)!==$source||($state['participants'][$victim['key']??'']??null)!==$victim)
            throw new DomainException('Partecipante non disponibile.',409);
    }
    $details = [];
    if (($body['declineCritical'] ?? false) === true) $move['declineCritical'] = true;
    $pokemon = !empty($victim['pokemonId']) ? pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) : pokelar_battle_maneuver_card($pdo,$state,$victim,$scope);
    if (!$pokemon) throw new DomainException('Bersaglio non disponibile.');
    $rules = pokelar_battle_move_rules($pdo,$move);
    $move=pokelar_battle_catalog_move($move,$rules);
    $support=pokelar_battle_is_support($move);
    $attacker = !empty($source['pokemonId']) ? pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) : ($source && !empty($move['typelessManeuver']) ? pokelar_battle_maneuver_card($pdo,$state,$source,$scope) : null);
    $rules=pokelar_item_move_rules($rules,$move,$attacker ?? []);
    if (isset($move['moveHeldIdentity']) && (pokelar_item_held_identity($attacker ?? [])!==$move['moveHeldIdentity'] ||
        pokelar_battle_item_restricted($state,$source ?? []))) throw new DomainException('Lo strumento dichiarato non è più utilizzabile.');
    if (pokelar_battle_mechanics($rules,'requiresItemPresence') && !pokelar_battle_item_presence($state,$victim,$pokemon))
        throw new DomainException('Non c’è uno strumento valido per Poltergeist.');

    $move = pokelar_battle_effective_move($state,$move,$rules,$attacker ?? []);
    if ($attacker && !empty($source['pokemonId'])) $attacker = pokelar_battle_live_pokemon($pdo,$state,$source,$attacker,$scope);
    $baseTarget = $pokemon;
    if (!empty($victim['pokemonId'])) $pokemon = pokelar_battle_live_pokemon($pdo,$state,$victim,$pokemon,$scope);
    $enemy = $source && $source['team'] !== $victim['team'];
    $unaware = 0;
    if ($enemy && pokelar_battle_has_ability($pokemon,'unaware','imprudenza') && $attacker) {
        $original = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        if ($original) {
            $raw = pokelar_battle_effective_pokemon($original);
            $normalBase = pokelar_battle_damage_base($state,$move,$rules,$attacker);
            $originalBase = pokelar_battle_damage_base($state,$move,$rules,$raw);
            if ($normalBase !== null && $originalBase !== null) $unaware = $originalBase-$normalBase;
        }
    }
    if ($enemy && pokelar_battle_has_ability($attacker ?? [],'unaware','imprudenza')) {
        $pokemon = pokelar_battle_unaware_target($pokemon,pokelar_battle_effective_pokemon($baseTarget));
    }
    if ($attacker && !empty($move['defeatist']) && !($enemy && pokelar_battle_has_ability($pokemon,'unaware','imprudenza'))) {
        $attacker = pokelar_battle_defeatist_stats($attacker);
    }
    foreach (pokelar_battle_mechanics($rules,'fieldRemove') as $removal) if (($removal['phase'] ?? '')==='beforeDamage') {
        if (pokelar_battle_screen_reduction($state,$move,$victim)>0 || pokelar_battle_field_has($state,'forceField',$victim)) $move['fieldBreakDice']=$removal['damageDiceIfPresent'] ?? 0;
        pokelar_battle_field_remove($state,$removal,$source ?? [],$victim);
    }
    $decoy=pokelar_battle_substitute_key($state,$victim);
    $floor=pokelar_battle_mechanics($rules,'damageHpFloor')[0]['minimum'] ?? 0;
    if ($floor && ($decoy===null || pokelar_battle_bypasses_protection($attacker ?? [],$move,$rules,true))) {
        $details['maxDirectDamage']=max(0,$pokemon['hpCurrent']-$floor);
    }
    if ($decoy!==null && !pokelar_battle_has_move_property($rules,'sonora','sound','sound-based') && !pokelar_battle_bypasses_protection($attacker ?? [],$move,$rules,$enemy)) $pokemon['derived']=array_merge($pokemon['derived'],$state['effects'][$decoy]['defenses'] ?? []);
    $field = pokelar_battle_damage_defense($state,$move,$rules,$pokemon,$attacker ?? []);
    if (pokelar_battle_closeout_mode($rules,'immunityBypass')==='all') $field['reduction']=0;
    $defense = $field['defense'];
    if (!empty($state['closeout'][$source['pokemonId'] ?? 0]['laserFocus']) &&
        pokelar_battle_effective_successes($accuracy)>=($accuracy['difficulty'] ?? 0)+5) $defense=0;
    $poolRule=pokelar_battle_mechanics($rules,'dynamicDamagePool')[0] ?? null;
    $baseTrace=[];
    $lucky=null;
    $base = $poolRule ? pokelar_battle_catalog_damage_pool($poolRule,$attacker,$pokemon) :
        pokelar_battle_damage_base($state,$move,$rules,$attacker ?? [],$baseTrace,$lucky);
    if ($lucky!==null) $base-=$lucky['included'];
    $computedBase=$base;
    $closeoutPool=pokelar_battle_closeout_mode($rules,'closeoutPool');
    $historyPool=pokelar_battle_closeout_pool($state,$rules,$attacker ?? [],$pokemon);
    if ($historyPool!==null) $base=$historyPool;
    if ($historyPool===null && in_array($closeoutPool,['lastPhysical','lastSpecial','lastDamage'],true)) {
        throw new DomainException('L’ultimo attacco del bersaglio non soddisfa il requisito della contromossa.');
    }
    if (isset($move['closeoutBidePool'])) $base=$rollInput['beforeDefense']=$move['closeoutBidePool'];
    if ($closeoutPool==='targetAttack') $base=pokelar_battle_damage_base($state,$move,$rules,$pokemon);
    if ($closeoutPool==='endeavor') {
        $min=$attacker['hpCurrent'] ?? 0;
        $base=min(10,max(0,$pokemon['hpMax']-$min));
        $details['maxDirectDamage']=max(0,$pokemon['hpCurrent']-$min);
    }
    $moveType=pokelar_type_key((string)($move['type'] ?? ''));
    if ($lucky===null && !empty($state['closeout'][$source['pokemonId'] ?? 0]['powerZero'][$moveType]) &&
        ctype_digit((string)($rules['power'] ?? '')) && $base!==null) $base=max(0,$base-(int)$rules['power']);
    if (($poolRule || $closeoutPool || !empty($state['closeout'][$source['pokemonId'] ?? 0]['powerZero'][$moveType])) && $base!==null) $rollInput['beforeDefense']=$base;
    $fixed = pokelar_battle_fixed_damage($rules);
    $immunity = null;
    $sonicBoom = ($rules['slug'] ?? '') === 'sonic-boom';
    $wonder = pokelar_battle_has_ability($pokemon,'wonder-guard','magidifesa') &&
        !($enemy && (pokelar_battle_has_ability($attacker ?? [],'mold-breaker','rompiforma') || pokelar_battle_breaks_effects($attacker ?? [])));
    $move['closeoutMiracleEye']=!empty($state['closeout'][$source['pokemonId'] ?? 0]['miracleEye']);
    $move['closeoutIdentified']=!empty($state['closeout'][$victim['pokemonId'] ?? 0]['identifiedBy'][$source['pokemonId'] ?? 0]) ||
        !empty($state['closeout'][$source['pokemonId'] ?? 0]['identifiedBy'][$victim['pokemonId'] ?? 0]);
    $typeTrace=[];
    $effect = $sonicBoom || empty($victim['pokemonId']) ? 0 : pokelar_battle_attack_effect($move,$pokemon,$attacker ?? [],$immunity,$rules,$enemy,$typeTrace);
    $typeOverride = empty($move['typelessManeuver']) && !$sonicBoom && !empty($victim['pokemonId']) && array_key_exists('effectOverride',$body);
    if ($typeOverride) {
        $immunity = null;
        $effect = $body['effectOverride'] === 'immune' ? null : pokelar_battle_int($body['effectOverride'],-2,2);
    }
    if (!$sonicBoom && $wonder && pokelar_battle_closeout_mode($rules,'immunityBypass')!=='all' && empty($move['typelessManeuver']) && $effect !== null && $effect <= 0) {
        $effect = null;
        $immunity = 'Magidifesa';
    }
    if ($effect !== null && $effect > 0 && pokelar_battle_weather($state) === 'vento-misterioso' &&
        pokelar_battle_has_type($pokemon,'flying') && !pokelar_battle_has_ability($pokemon,'cloud-nine','antimeteo')) $effect = 0;
    foreach (pokelar_battle_field_records($state,'typePowerSuppression') as $record) if (($record['fieldRule']['moveType'] ?? '')===pokelar_type_key((string)($move['type'] ?? '')) && $effect!==null && $effect>0) $effect=0;
    $vulnerable=pokelar_battle_charge_access($state,$victim,$rules);
    $ignoreBarriers = $vulnerable || pokelar_battle_bypasses_protection($attacker ?? [],$move,$rules,$enemy);
    $allyProtection = !$support && $source && $source['team'] === $victim['team'] &&
        $source['key'] !== $victim['key'] && pokelar_battle_has_ability($pokemon,'friend-guard','amicoscudo','telepathy','telepatia');
    $shield = !$ignoreBarriers && !pokelar_battle_pierces_layer($rules,'shield') && ($rules['slug'] ?? '') !== 'feint' && !empty($body['activeShield']);
    $profileShield=$ignoreBarriers ? ['reduction'=>0,'negate'=>false] : pokelar_battle_profile_shield($state,$victim['key'],$move,$rules);
    if (isset($profileShield['contactId']) && $profileShield['reduction']>0) {
        $details['contactShield']=['id'=>$profileShield['contactId'],'otherReduction'=>$shield ? 3 : 0];
    }
    $reductions = ['effect'=>$effect,'abilityImmunity'=>$immunity,'shieldReduction'=>max($shield ? 3 : 0,$profileShield['reduction']),
        'allyProtection'=>$allyProtection, 'moldBreaker'=>$enemy && (pokelar_battle_has_ability($attacker ?? [],'mold-breaker','rompiforma') ||
            pokelar_battle_breaks_effects($attacker ?? [])),
        'screenReduction'=>$ignoreBarriers || pokelar_battle_pierces_layer($rules,'forceField') || ($rules['slug'] ?? '') === 'sonic-boom' ? 0 : pokelar_battle_screen_reduction($state,$move,$victim)];
    if ($vulnerable && $effect!==null) $reductions['abilityDamageAdjustments']['Vulnerabilità carica']=2;
    if (!$support) $reductions['typeBreakdown']=pokelar_battle_log_type_snapshot($typeTrace,$effect,$typeOverride,$immunity,($rules['slug'] ?? '')==='flying-press');
    $adjustments = $sonicBoom || pokelar_battle_closeout_mode($rules,'immunityBypass')==='all' ? [] : pokelar_battle_damage_ability_adjustment($move,$rules,$pokemon,$effect,$source !== null && $source['team'] !== $victim['team']);
    $reductions['abilityDamageAdjustments'] = ($reductions['abilityDamageAdjustments'] ?? []) + $adjustments;
    if (!$support && $effect!==null && $effect>0) {
        $heldFlat=pokelar_item_held_bonus($attacker ?? [],'damageFlat',$move,$rules);
        if ($heldFlat) $reductions['abilityDamageAdjustments']['Strumento tenuto']=$heldFlat;
    }
    if (!$support && $effect !== null && $effect > 0 && $enemy &&
        pokelar_battle_has_ability($attacker ?? [],'neuroforce','cerebroforza')) $reductions['abilityDamageAdjustments']['Cerebroforza'] = 1;
    if (!$support && !$shield && $effect !== null && $source && pokelar_battle_stakeout($state,$source,$victim,$attacker ?? [])) {
        $reductions['abilityDamageAdjustments']['Sorveglianza'] = 1;
    }
    if ($closeoutPool==='knockout') {
        $hit=$effect!==null && !$allyProtection && !$shield && !$profileShield['reduction'];
        return ['damage'=>$hit ? $pokemon['hpCurrent']+1 : 0,'details'=>['fixedDamage'=>$pokemon['hpCurrent']+1] + $reductions];
    }
    if (pokelar_battle_closeout_mode($rules,'closeoutHit')==='clearBurn' &&
        array_intersect(['burn','majorBurn','severeBurn'],array_map('pokelar_battle_status_key',pokelar_battle_statuses($pokemon['statusCondition'])))) {
        return ['damage'=>0,'details'=>['fixedDamage'=>0] + $reductions];
    }
    if ($sonicBoom && !$support) return ['damage'=>1,'details'=>['fixedDamage'=>1,'effect'=>0,'abilityImmunity'=>null]];
    if ($fixed !== null && !$support) {
        $damage = $effect === null ? 0 : max(1,$fixed + $effect);
        $unadjusted = max(0,$damage-$reductions['shieldReduction']-$reductions['screenReduction']);
        $final = max(0,$unadjusted+array_sum($reductions['abilityDamageAdjustments']));
        if ($reductions['moldBreaker'] && $final === 0) $final = $unadjusted;
        return ['damage'=>$allyProtection ? 0 : $final,'details'=>['fixedDamage'=>$fixed] + $reductions];
    }
    if ($base !== null || isset($rollInput['beforeDefense'])) {
        $before = $ladder['before'] ?? (empty($move['typelessManeuver']) && isset($rollInput['beforeDefense']) ? pokelar_battle_int($rollInput['beforeDefense'],0,100) : $base);
        $modifiers = pokelar_battle_damage_bonuses($move,$rules,$attacker ?? [],$accuracy);
        if ($field['dice']) $modifiers['meteo'] = $field['dice'];
        $modifiers += pokelar_battle_damage_effect_dice($state,$source ?? [],$move,$rules,
            $attacker ?? []);
        $modifiers += pokelar_battle_mechanic_damage_dice($rules,$state,$attacker ?? [],$pokemon);
        $modifiers['Effetto del profilo'] = pokelar_battle_closeout_dice($state,$source ?? [],$rules,$move,$attacker ?? []);
        $modifiers['Sequenza'] = pokelar_battle_repeat_modifier($rules,$move)['damageDice'];
        if ($source && pokelar_battle_infatuated($state,$source['key'],$victim['key'])) $modifiers['critical'] = 0;
        $modifiers['situational'] = pokelar_battle_int($rollInput['situational'] ?? 0,-50,50);
        $technician = pokelar_battle_technician_dice($pdo,$move,$attacker ?? []);
        if ($technician) $modifiers['tecnico'] = $technician;
        $forcedCritical = $source && pokelar_battle_infatuated($state,$source['key'],$victim['key']) ? 0 :
            pokelar_battle_forced_critical($attacker ?? [],$pokemon,$source ?? [],$victim,$move,$rules);
        $analytic = pokelar_battle_analytic($attacker ?? [],$source ?? [],$victim,$move);
        $critical = pokelar_battle_critical_blocked($pokemon) || !empty($state['combatEffects'][$victim['key']]['v6LuckyChant']) ? 0 : max($modifiers['critical'],$forcedCritical);
        $modifiers = $ladder['modifiers'] ?? $modifiers;
        $mechanicTrace=[];
        $modifiers['Meccanica mossa'] = array_sum(pokelar_battle_mechanic_damage_dice($rules,$state,$attacker ?? [],$pokemon,$mechanicTrace));
        if ($mechanicTrace) $details['mechanicBreakdown']=$mechanicTrace;
        $itemMoveDice = pokelar_battle_held_move_dice($rules,$pokemon)+($move['throwDice'] ?? 0);
        if ($itemMoveDice) $modifiers['Mossa e strumento tenuto'] = $itemMoveDice;
        else unset($modifiers['Mossa e strumento tenuto']);
        $heldDice=$effect===null ? 0 : pokelar_item_held_damage_dice($pdo,$attacker ?? [],$move,$rules,$scope);
        if ($heldDice) $modifiers['Strumento tenuto']=$heldDice;
        else unset($modifiers['Strumento tenuto']);
        $modifiers['critical'] = $lucky!==null ? (int)($critical>0) : $critical;
        $modifiers['Ponderazione'] = $analytic;
        if ($unaware) $modifiers['Imprudenza'] = $unaware;
        else unset($modifiers['Imprudenza']);
        $rivalry = $enemy ? pokelar_battle_rivalry_dice($state,$move,$rules,$attacker ?? [],$pokemon) : 0;
        if ($rivalry) $modifiers['Antagonismo'] = $rivalry;
        else unset($modifiers['Antagonismo']);
        $ripening = pokelar_battle_ripen_dice($rules,$attacker ?? [],$pokemon);
        if ($ripening) $modifiers['Maturazione'] = $ripening;
        else unset($modifiers['Maturazione']);
        $weightDice = pokelar_battle_weight_ability_dice($rules,$attacker ?? [],$pokemon);
        if ($weightDice) $modifiers['Peso'] = $weightDice;
        else unset($modifiers['Peso']);
        $details += pokelar_battle_log_base_snapshot($baseTrace,$computedBase,$before,$poolRule!==null || $closeoutPool!==null || $historyPool!==null || $ladder!==null || isset($move['closeoutBidePool']) || $base!==$computedBase,isset($rollInput['beforeDefense']));
        if ($lucky!==null) {
            $details['luckyPower']=$lucky['power'];
            $details['damageRule']='lucky';
            unset($details['baseBreakdown']);
            $fullPool=min(100,max(0,$before+array_sum($modifiers)));
        } else {
            $fullPool = min(100,max(1,$before + array_sum($modifiers) - $defense));
        }
        $details['fullPool']=$fullPool;
        if ($ladder !== null && $fullPool < $ladder['roll']['pool']) {
            if ($ladder['roll']['mode'] === 'successes') {
                // Aggregate successes cannot identify the successes of a smaller subset.
                $details['independentTargetRoll'] = true;
                $ladder = null;
            } else {
                $trim = static function(array $prior) use ($fullPool): array {
                    $prior['faces'] = array_slice($prior['faces'],0,$fullPool);
                    $prior['pool'] = $fullPool;
                    $prior['successes'] = count(array_filter($prior['faces'],static fn(int $face): bool => $face >= 4));
                    return $prior;
                };
                $ladder['roll'] = $trim($ladder['roll']);
                if (!empty($ladder['parental'])) $ladder['parental'] = array_map($trim,$ladder['parental']);
            }
        }
        $rollInput['pool'] = max(0,$fullPool - ($ladder['roll']['pool'] ?? 0));
        if ($ladder !== null) {
            if (in_array($state['combatRules']['damageMode']??'standard',['standard','lucky'],true) && $rollInput['mode'] !== ($ladder['parental'][0]['mode'] ?? $ladder['roll']['mode'])) throw new DomainException('Usa lo stesso metodo di tiro per tutti i bersagli.');
            if ($rollInput['pool'] === 0) {
                $rollInput['faces'] = [];
                $rollInput['successes'] = 0;
            }
        }
        $details['beforeDefense'] = $before;
        $details['defense'] = $defense;
        $details['poolModifiers'] = $modifiers;
        if ($heldDice && !empty($attacker['heldItemName'])) $details['heldBonusSource'] = $attacker['heldItemName'];
    }
    $damageRule=$state['combatRules']['damageMode']??'standard';
    if(!$support&&in_array($damageRule,['average','maximum'],true)&&isset($details['fullPool'])){
        // The entire progressive pool is deterministic. Rounding increments separately would inflate odd pools.
        $ladder=null;
        $rollInput['pool']=$details['fullPool'];
        $rollInput['mode']='successes';
        $rollInput['successes']=$damageRule==='maximum'?$rollInput['pool']:intdiv($rollInput['pool']+1,2);
        unset($rollInput['chanceDie']);
        $details['damageRule']=$damageRule;
    }
    $rollInput['ignorePain'] = pokelar_battle_low_hp_ability($attacker ?? [],$move) !== null;
    $vitals = $attacker ?? ($source ? pokelar_battle_vitals($pdo,$source,false,$state,$scope) : null);
    $parental = !in_array($details['damageRule']??null,['average','maximum'],true) && !$support && pokelar_battle_has_ability($attacker ?? [],'parental-bond','amorefiliale');
    $result = pokelar_battle_combat_roll($rollInput,$state,$source,$vitals,true);
    if ($lucky!==null && $result['successes']>$result['pool']) throw new DomainException('I successi superano i dadi del Danno Lucky.');
    if (!empty($details['independentTargetRoll']) && $result['successes'] > $result['pool']) {
        throw new DomainException('I successi del bersaglio superano la sua riserva di danno.');
    }
    $second = $parental ? pokelar_battle_combat_roll(array_replace($rollInput,['mode'=>'digital']),$state,$source,$vitals,true) : null;
    if ($ladder !== null) {
        $details['additionalDice'] = $result['pool'];
        $firstPrior = $ladder['parental'][0] ?? $ladder['roll'];
        $secondPrior = $ladder['parental'][1] ?? $ladder['roll'];
        if ($result['successes'] > $result['pool']) throw new DomainException('I successi aggiuntivi superano i dadi da tirare.');
        $result = pokelar_battle_accumulate_damage_roll($result,$firstPrior);
        if ($second !== null) $second = pokelar_battle_accumulate_damage_roll($second,$secondPrior);
    }
    if ($second !== null) {
        $details['parentalBondRolls'] = [$result,$second];
        if (pokelar_battle_effective_successes($second) > pokelar_battle_effective_successes($result)) $result = $second;
    }
    $details['weatherReduction'] = $field['reduction'];
    if(isset($details['damageRule']))$result['damageRule']=$damageRule;
    $details['damageRoll'] = $result;
    return $support ? ['damage'=>0,'details'=>$details + $reductions] :
        pokelar_battle_normalize_staged_damage(['details'=>$details + $reductions]);
}

// Shared turn policy. Protected trainers are still active participants,
// but do not get an ordinary initiative slot. Their command opportunities
// use the existing Pokemon-turn path; the ledger changes belong to R01.2.
function pokelar_battle_has_ordinary_turn(array $p):bool{
    return !empty($p['active'])&&(!empty($p['pokemonId'])||!empty($p['isPokemon'])||($p['kind']??null)==='pokemon'||(!empty($p['inArena'])&&empty($p['coverTurnDeferred'])));
}
function pokelar_battle_apply_zone_boundary(array &$state):void{
    foreach($state['participants'] as &$p){
        unset($p['coverTurnDeferred']);
        if(!array_key_exists('pendingArena',$p))continue;
        $next=$p['pendingArena'];unset($p['pendingArena']);
        if(!is_bool($next)||empty($p['active'])||!empty($p['pokemonId'])||($next&&!empty($state['official'])))continue;
        $p['inArena']=$next;
        unset($p['coverRef'],$p['coverLocated']);
    }
    unset($p);
}
function pokelar_battle_turn_order(array $participants, bool $reverse = false): array
{
    $active = array_filter($participants, 'pokelar_battle_has_ordinary_turn');
    uasort($active, static fn(array $a, array $b): int => (($a['turnOrder'] ?? PHP_INT_MAX) <=> ($b['turnOrder'] ?? PHP_INT_MAX))
        ?: (($b['abilityInitiative'] ?? 0) <=> ($a['abilityInitiative'] ?? 0))
        ?: (((int) isset($b['initiative'])) <=> ((int) isset($a['initiative'])))
        ?: (($reverse ? -1 : 1) * (($b['initiative'] ?? -100) <=> ($a['initiative'] ?? -100)))
        ?: (($b['initiativeBase'] ?? -100) <=> ($a['initiativeBase'] ?? -100)));
    return array_keys($active);
}

function pokelar_battle_stage_move_roll(PDO $pdo, int $battleId, array &$state, array $body, string $stage,?string $scope=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped move roll requires context lock');
        $root=pokelar_cam_battle_row($pdo,$scope,$battleId);
        if(!in_array($root['status'],['active','paused'],true)||!in_array($stage,['roll_accuracy','roll_damage'],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
        $pendingId=$body['pendingId']??null;$targetKey=$body['targetKey']??null;
        if(!is_string($pendingId)||!is_string($targetKey))throw new DomainException('Mossa o bersaglio non valido.',400);
        $pending=$state['pending'][$pendingId]??[];
        $source=$state['participants'][$pending['key']??'']??[];
        if(($pending['kind']??null)!=='move'||empty($source['active'])||empty($source['pokemonId'])||
            (int)($source['trainerId']??0)!==(int)($pending['trainerId']??-1))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        $card=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        $learned=false;
        foreach($card['moves']??[] as $known)if(!empty($known['isLearned'])&&($known['id']??null)===($pending['move']['id']??null)&&
            ($known['moveId']??null)===($pending['move']['moveId']??null)){$learned=true;break;}
        if(!$learned)throw new DomainException('Mossa appresa non più disponibile.',409);
        $target=$state['participants'][$targetKey]??[];
        if(empty($target['active']))throw new DomainException('Bersaglio non disponibile.',409);
        if($stage==='roll_damage'&&pokelar_battle_closeout_mode(pokelar_battle_move_rules($pdo,$pending['move']),'sceneStatExchange')==='stealIncreases')
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    }
    $id = $body['pendingId'] ?? null;
    $move = is_string($id) ? ($state['pending'][$id] ?? null) : null;
    if ($stage==='roll_accuracy' && !empty($move['deferredSkill'])) {
        if (isset($move['roll']) || !is_array($body['roll'] ?? null)) throw new DomainException('Prova di Skill non disponibile.');
        foreach ($state['pending'] as $reaction) if (($reaction['maneuverParent'] ?? null)===$id) throw new DomainException('Risolvi prima la manovra di supporto.');
        $actor=$state['participants'][$move['key']];
        $skill=pokelar_battle_trainer_skills($pdo,$actor['trainerId'])[$move['deferredSkill']['id']];
        $roll=pokelar_battle_combat_roll(array_replace($body['roll'],['formula'=>$skill['formula'],'pool'=>min(100,$skill['pool']+
            min(6,array_sum($move['maneuverHelp'] ?? [])))]),$state,$actor,pokelar_battle_maneuver_card($pdo,$state,$actor,$scope));
        $state['pending'][$id]['roll']=$roll;
        return ['kind'=>$stage,'key'=>$move['key'],'public'=>false,'roll'=>$roll,'trainerId'=>$move['trainerId'],'label'=>$move['label']];
    }
    if (($move['kind'] ?? '') !== 'move') throw new DomainException('Mossa non disponibile.');
    $target = $body['targetKey'] ?? null;
    if (!is_string($target) || !isset($state['participants'][$target]) ||
        (count($move['targets']) && !in_array($target, $move['targets'], true))) {
        throw new DomainException('Seleziona un bersaglio valido per questa mossa.');
    }
    $entry = ['kind'=>$stage, 'key'=>$move['key'], 'public'=>false];
    $source = $state['participants'][$move['key']] ?? null;
    if($source)pokelar_battle_manual_range_access($source,$state['participants'][$target],$move['manualRangeGrant']??null);
    if(empty($state['participants'][$target]['pokemonId'])&&!pokelar_battle_exposed_trainer($state['participants'][$target]))
        throw new DomainException('Allenatore non più esposto.');
    if ($stage === 'roll_accuracy') {
        if (isset($move['roll']) && $move['targets']) throw new DomainException('Precisione già registrata.');
        if (!isset($move['roll'])) {
            $minimum = pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$move['key'],$scope);
            $attacker = !empty($source['pokemonId']) ? pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) : null;
            $catalogMove = $move['move'] ?? [];
            $rules = pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$catalogMove),$catalogMove,$attacker ?? []);
            foreach ($state['pending'] as $reaction) if (($reaction['maneuverParent'] ?? null)===$id) throw new DomainException('Risolvi prima la manovra di supporto.');
            $catalogMove['helpDice']=min(6,array_sum($move['maneuverHelp'] ?? []));
            if (count($move['targets'])===1) {
                $catalogMove['targetAccuracyPenalty']=$catalogMove['targetAccuracyPenalties'][$target] ?? 0;
                $catalogMove['closeoutTargetId']=$state['participants'][$target]['pokemonId'] ?? 0;
            }
            $roll = pokelar_battle_accuracy($body['roll'] ?? null,$minimum,$state,$source,
                $source ? pokelar_battle_maneuver_card($pdo,$state,$source,$scope) : null,$rules,$catalogMove);
            if (pokelar_battle_formula_pool($catalogMove['accuracyFormula'] ?? null,$attacker ?? [],$rules['power'] ?? null) !== null) {
                unset($state['combatEffects'][$move['key']]['helpAccuracy']);
            }
            $state['pending'][$id]['roll'] = $roll;
            $entry['roll'] = $roll;
            $entry['trainerId'] = $move['trainerId'];
        }
        if (!$move['targets']) $state['pending'][$id]['targets'] = [$target];
        return $entry + ['label'=>'Precisione · '.$move['label']];
    }
    pokelar_battle_check_reaction_order($state,$move);
    if (array_filter($state['pending'],static fn(array $item): bool => (($item['reactionTo'] ?? null) === $id || ($item['maneuverParent'] ?? null)===$id) &&
        ($item['reactionRule']['timing'] ?? '') === 'early')) {
        throw new DomainException('Risolvi prima le Reazioni all’azione.');
    }
    if (empty($move['roll']['passed']) || (count($move['originalTargets'] ?? $move['targets']) > 1 &&
        pokelar_battle_effective_successes($move['roll']) - ($move['move']['targetAccuracyPenalties'][$target] ?? 0) < $move['roll']['difficulty'])) throw new DomainException('Serve un tiro di precisione riuscito prima del danno.');
    if (pokelar_battle_pending_responses($state,$id,$target,false)) throw new DomainException('Risolvi prima la difesa di questo bersaglio.');
    if (!empty($move['responsesByTarget'][$target]['passed'])) throw new DomainException('La risposta riuscita sostituisce il tiro di danno.');
    if (!empty($move['chargePreparation'])) throw new DomainException('La preparazione non infligge danno.');
    if (pokelar_battle_is_support($move['move'] ?? [])) throw new DomainException('Questa mossa di supporto non infligge danno.');
    if (isset($move['damageByTarget'][$target])) throw new DomainException('Danno già registrato per questo bersaglio.');
    $catalog = $move['move'] ?? [];
    if (array_key_exists('declineCritical',$body)) {
        if (!is_bool($body['declineCritical'])) throw new DomainException('Rinuncia al critico non valida.');
        if ($body['declineCritical']) {
            if (!empty($move['damageLadder'])) throw new DomainException('Rinuncia al critico prima del primo tiro di danno.');
            $catalog['declineCritical'] = true;
            $state['pending'][$id]['move']['declineCritical'] = true;
        }
    }
    $rules = pokelar_battle_move_rules($pdo,$catalog);
    $fixed = pokelar_battle_fixed_damage($rules);
    if (pokelar_battle_closeout_mode($rules,'closeoutPool')==='knockout') $fixed=0;
    $ladder = $move['damageLadder'] ?? null;
    $progressive = $fixed === null && (count($move['targets']) > 1 || $ladder !== null);
    if ($progressive) {
        $victim = empty($state['participants'][$target]['pokemonId'])?pokelar_battle_maneuver_card($pdo,$state,$state['participants'][$target],$scope):(pokelar_battle_card($pdo,$state,$state['participants'][$target]['pokemonId'],$scope) ?? []);
        $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
        $catalog = pokelar_battle_effective_move($state,$catalog,$rules,$attacker);
        $critical = pokelar_battle_damage_bonuses($catalog,$rules,$attacker,$move['roll'])['critical'];
        $targetDefense = pokelar_battle_damage_order_defense($pdo,$state,$source ?? [],$state['participants'][$target],$catalog,$rules,$attacker,$victim,$critical,$scope);
        foreach ($move['targets'] as $other) {
            if ($other === $target || isset($move['damageByTarget'][$other]) || !empty($move['responsesByTarget'][$other]['passed']) ||
                pokelar_battle_effective_successes($move['roll']) - ($catalog['targetAccuracyPenalties'][$other] ?? 0) < $move['roll']['difficulty']) continue;
            $otherId = $state['participants'][$other]['pokemonId'] ?? null;
            $otherPokemon = $otherId ? pokelar_battle_card($pdo,$state,$otherId,$scope) : pokelar_battle_maneuver_card($pdo,$state,$state['participants'][$other],$scope);
            if ($otherPokemon && pokelar_battle_damage_order_defense($pdo,$state,$source ?? [],$state['participants'][$other],
                $catalog,$rules,$attacker,$otherPokemon,$critical,$scope) > $targetDefense) {
                throw new DomainException('Risolvi prima i bersagli con la Difesa più alta.');
            }
        }
    }
    $input = $body['roll'] ?? null;
    if(in_array($state['combatRules']['damageMode']??'standard',['average','maximum'],true)){
        $input=['mode'=>'digital','pool'=>0]+array_intersect_key($input??[],array_flip(['beforeDefense','situational']));
    }
    if ($fixed === null && in_array($state['combatRules']['damageMode']??'standard',['standard','lucky'],true) && pokelar_battle_closeout_mode($rules,'closeoutPool')!=='knockout' && (!is_array($input) || !isset($input['mode']) ||
        ($input['mode'] === 'successes' ? !isset($input['successes']) :
            empty($state['combatRules']['autoRoll']) && $ladder === null && !isset($input['beforeDefense']) && ($input['pool'] ?? 0) <= 0))) {
        throw new DomainException('Registra un tiro di danno.');
    }
    if ($ladder === null && !empty($body['sheerForce'])) {
        $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
        if (!pokelar_battle_sheer_force_available($catalog,$rules,$attacker,!empty($body['sheerForceFromItem']))) {
            throw new DomainException('Forzabruta richiede un effetto aggiuntivo della mossa o dello strumento tenuto.');
        }
        $catalog['sheerForce'] = true;
        $state['pending'][$id]['move']['sheerForce'] = true;
    }
    if (pokelar_battle_closeout_mode($rules,'sceneStatExchange')==='stealIncreases' && $source &&
        pokelar_battle_substitute_key($state,$state['participants'][$target])===null) {
        $recipient=$state['participants'][$target];
        $card=pokelar_battle_card($pdo,$state,$recipient['pokemonId'],$scope) ?? [];
        $acting=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
        if (pokelar_battle_attack_effect($catalog,$card,$acting,$immunity,$rules)!==null &&
            !pokelar_battle_active_shield($state,$move,$target,$rules)) {
            pokelar_battle_closeout_stat_effect($state,$source,$recipient,[],[],'stealIncreases');
        }
    }
    $body['activeShield'] = pokelar_battle_charge_access($state,$state['participants'][$target],$rules) || pokelar_battle_bypasses_protection($attacker ?? [],$catalog,$rules,true) ? null : pokelar_battle_active_shield($state,$move,$target,$rules);
    $damage = pokelar_battle_damage($pdo,$state['participants'][$target],$catalog,$input ?? [],$body,$state,$source,$move['roll'],$ladder,$scope);
    if ($progressive) {
        $details = $damage['details'];
        if (!isset($details['beforeDefense'])) throw new DomainException('Indica la riserva prima della Difesa per il danno ad area.');
        $state['pending'][$id]['damageLadder'] = ['before'=>$details['beforeDefense'],'modifiers'=>$details['poolModifiers'],'roll'=>$details['damageRoll'],'parental'=>$details['parentalBondRolls'] ?? null];
    }
    if (!empty($damage['details']['poolModifiers']['altruismo'])) unset($state['combatEffects'][$move['key']]['helpDamage']);
    $state['pending'][$id]['damageByTarget'][$target] = $damage;
    $ruleLabel=match($damage['details']['damageRule']??''){ 'maximum'=>'Danni Massimi','average'=>'Danni Medi','lucky'=>'Danno Lucky',default=>'Danno'};
    return $entry + ['label'=>$ruleLabel.' · '.$move['label'].' · '.$state['participants'][$target]['name'].' · '.$damage['damage'].' PS', 'details'=>$damage['details'] + ['damage'=>$damage['damage']]];
}

function pokelar_battle_accuracy(mixed $input, int $minimum, array &$state, ?array $participant, ?array $vitals, array $rules = [], array $move = []): array
{
    if (!is_array($input) || !isset($input['mode']) || ($input['mode'] === 'successes' && !isset($input['successes']))) {
        throw new DomainException('Registra il tiro di precisione dopo aver scelto mossa e bersaglio.');
    }
    $formula = $move['accuracyFormula'] ?? null;
    $base = pokelar_battle_formula_pool($formula,$vitals ?? [],$rules['power'] ?? null);
    if ($base !== null) {
        $input['pool'] = max(0,min(100,$base + ($move['helpDice'] ?? 0) + pokelar_battle_accuracy_effect_dice($state,$participant['key'] ?? '',$rules,$vitals ?? [])));
        $input['formula'] = $formula;
    } elseif (isset($input['pool'])) {
        $input['pool']=max(0,min(100,pokelar_battle_int($input['pool'],0,100)+pokelar_item_held_bonus($vitals ?? [],'accuracyDice')));
    }
    $input['difficulty'] = max($minimum,pokelar_battle_int($input['difficulty'] ?? $minimum,1,100));
    if (($input['mode'] === 'digital' || $input['mode'] === 'physical') && ($input['pool'] ?? 0) <= 0) {
        throw new DomainException('Indica una riserva di precisione o registra i successi ottenuti al tavolo.');
    }
    if (pokelar_battle_field_has($state,'gravity')) {
        if (!is_bool($input['jumpFly'] ?? null)) throw new DomainException('Gravità: il Master deve classificare se la mossa richiede salto o volo.');
        if ($input['jumpFly']) $input['difficulty']=min(100,$input['difficulty']+2);
    }
    $typeMove = pokelar_battle_effective_move($state,$move,$rules,$vitals ?? []);
    $input['ignorePain'] = pokelar_battle_low_hp_ability($vitals ?? [],$typeMove) !== null;
    $roll = pokelar_battle_combat_roll($input,$state,$participant,$vitals);
    if (!empty($vitals['heldItemName']) && pokelar_item_held_bonus($vitals,'accuracyDice') && empty($roll['chanceDie'])) {
        $roll['heldBonusSource'] = $vitals['heldItemName'];
    }
    $weather = pokelar_battle_weather($state,$vitals ?? []);
    $type = pokelar_type_key((string) ($typeMove['type'] ?? ''));
    if (($weather === 'temporale' && $type === 'fire' || $weather === 'desertico' && $type === 'water') &&
        !pokelar_battle_has_ability($vitals ?? [],'cloud-nine','antimeteo')) {
        $roll['accuracyPenalty'] = $roll['successes'] + ($roll['automatic'] ?? 0);
        $roll['passed'] = false;
        return $roll;
    }
    $shieldPenalty = $participant ? pokelar_battle_shield_attempt($state,$participant['key'],$rules) : 0;
    $hustle = in_array(pokelar_slug((string) ($move['category'] ?? '')),['physical','fisico','fisica'],true) &&
        pokelar_battle_has_ability($vitals ?? [],'hustle','tuttafretta');
    $printedPenalty = ($state['combatEffects'][$participant['key'] ?? '']['noGuardRound'] ?? null) === $state['round'] ?
        0 : pokelar_battle_printed_accuracy_penalty($state,$rules,$vitals ?? []);
    $printedPenalty += pokelar_battle_repeat_modifier($rules,$move)['accuracyPenalty'];
    $penalty = $shieldPenalty + (int) $hustle + $printedPenalty + ($move['targetAccuracyPenalty'] ?? 0);
    if (pokelar_battle_has_ability($vitals ?? [],'keen-eye','sguardofermo')) $penalty = 0;
    if ($penalty && empty($roll['chanceDie'])) {
        $roll['accuracyPenalty'] = min(100,$penalty);
        $roll['passed'] = pokelar_battle_effective_successes($roll) >= $roll['difficulty'];
    }
    $roll['accuracyModifier'] = pokelar_battle_accuracy_trait($state,$participant['key'] ?? '','accuracySuccesses') -
        (int)!empty($state['combatEffects'][$participant['key'] ?? '']['v6LunarPenalty']);
    $closeout=$state['closeout'][$participant['pokemonId'] ?? 0] ?? [];
    $targetId=$move['closeoutTargetId'] ?? 0;
    if (!empty($closeout['mindReader'][$targetId])) {
        $roll['automatic']+=2;
        unset($state['closeout'][$participant['pokemonId']]['mindReader'][$targetId]);
    }
    if (!empty($closeout['lockOn']) && $move) {
        $roll['automatic']+=2;
        unset($state['closeout'][$participant['pokemonId']]['lockOn']);
    }
    if (!empty($closeout['miracleEye'])) {
        $roll['accuracyModifier']=max(0,$roll['accuracyModifier']);
        unset($roll['accuracyPenalty']);
    }
    if ($roll['accuracyModifier'] < 0 && pokelar_battle_has_ability($vitals ?? [],'keen-eye','sguardofermo')) $roll['accuracyModifier'] = 0;
    $roll['passed'] = pokelar_battle_effective_successes($roll) >= $roll['difficulty'];
    return $roll;
}

function pokelar_battle_resolve(PDO $pdo, array &$state, array $body, string $status, int $battleId, ?callable $profileRoller = null,?string $scope=null): array
{
    $id = $body['pendingId'] ?? null;
    $entry = pokelar_battle_resolve_action($pdo,$state,$body,$status,$battleId,$profileRoller,$scope);
    if($scope!==null)return $entry; // Scoped lineup only; held sound hooks remain gated.
    if(is_string($id))pokelar_item_finish_sound_move($pdo,$state,$id,$entry);
    return $entry;
}

// Internal certification slice only: never enable a new public combat mode.
// The normal resolver below is shared with legacy combat. Until special
// effect handlers and held writes are migrated, permit only the proven
// single-target plain-hit contract, not arbitrary catalogue attacks.
// Internal certification of catalogued plain attacks and their ordinary
// added profiles. Special mechanics must be converted separately.
function pokelar_battle_scoped_plain_move_guard(array $rules,array $move):void
{
    if(!in_array($rules['slug']??null,['tackle','scratch','pound','water-gun','vine-whip','ember','thunder-shock','bite','crunch','rock-smash'],true)||
        pokelar_battle_is_support($move)||
        array_diff(array_column(pokelar_battle_mechanics($rules),'kind'),['catalogMove'])||
        pokelar_battle_v6_move($rules)!=='')
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    foreach($rules['addedProfile']['groups']??[] as $group)
        foreach($group['effects'] as $effect)
            if(!in_array($effect['kind'],['condition','stat','accuracy_dice','accuracy_successes'],true)||
                ($effect['kind']==='condition'&&!in_array($effect['condition'],['burn','paralysis','flinch'],true)))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
}
function pokelar_battle_scoped_ordinary_resolution_guard(PDO $pdo,array $state,array $pending,array $body,string $scope):void
{
    if(array_diff(array_keys($body),['pendingId','decision','targetKey','label','note','public','holdBackDamage']))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $kind=$pending['kind'];
    if(($pending['id']??null)!==($body['pendingId']??null)||
        (($body['decision']??'confirm')!=='cancel'&&!is_array($pending['roll']??null)))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $source=$state['participants'][$pending['key']??'']??[];
    if(empty($source['active'])||empty($source['pokemonId'])||(int)($source['trainerId']??0)!==(int)($pending['trainerId']??-1))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    $attack=$kind==='move'?$pending:($state['pending'][$pending['reactionTo']??'']??[]);
    $attacker=$state['participants'][$attack['key']??'']??[];
    $targetKey=$attack['targets'][0]??null;
    $target=$state['participants'][$targetKey??'']??[];
    if(($attack['kind']??null)!=='move'||count($attack['targets']??[])!==1||empty($attacker['active'])||empty($attacker['pokemonId'])||
        empty($target['active'])||empty($target['pokemonId'])||$attacker['team']===$target['team']||
        !empty($attack['reactionTo'])||!empty($attack['chargePreparation'])||!empty($attack['chargeRelease'])||!empty($attack['skipCharge'])||
        !empty($attack['move']['typelessManeuver'])||!empty($attack['move']['sheerForce'])||
        ($kind!=='move'&&$source['key']!==$targetKey)||($kind==='move'&&isset($body['targetKey'])&&$body['targetKey']!==$targetKey))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    $rules=pokelar_battle_move_rules($pdo,$attack['move']??[]);
    pokelar_battle_scoped_plain_move_guard($rules,$attack['move']);
    if($kind!=='move'&&($pending['reactionTo']??null)!==($attack['id']??null))
        pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    foreach(['effects','heldOverrides','battleForms','transformations','heldSoundMoves','itemHistory','displacedHeld','batonLocks','pursuitMarks','closeoutField','moveTypeChanges','moveSoundLocks','closeoutDelayed','catalogDelayedConditions'] as $domain)
        if(!empty($state[$domain]))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    foreach($state['combatEffects']??[] as $record)
        if(!is_array($record)||array_diff(array_keys($record),['actedRound','damageThisTurn','hasEntered','enteredRound','switchGeneration','pressure','escapePriorHp','heldItemObserved','ingressGeneration','inheritanceHandled','damageTaken']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    foreach($state['closeout']??[] as $record)
        if(!is_array($record)||array_diff(array_keys($record),['actionRound','attempted','successful','incoming','lastIncomingType','loweredRound','lastMiss']))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    foreach($state['participants'] as $member){
        if(empty($member['pokemonId']))continue;
        $card=pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope);
        foreach($card['abilities']??[] as $ability){
            if(!empty($ability['isActive'])&&!in_array(pokelar_slug((string)($ability['nameEn']??$ability['name']??'')),['pressure','pressione'],true))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        }
    }
    $card=pokelar_battle_card($pdo,$state,$attacker['pokemonId'],$scope);
    $learned=false;
    foreach($card['moves']??[] as $known)
        if(!empty($known['isLearned'])&&($known['id']??null)===($attack['move']['id']??null)&&($known['moveId']??null)===($attack['move']['moveId']??null)){$learned=true;break;}
    if(!$learned)throw new DomainException('Mossa appresa non più disponibile.',409);
    $response=$attack['responsesByTarget'][$targetKey]??[];
    if($kind==='clash'||$kind==='specialClash'||(!empty($response['passed'])&&in_array($response['kind']??null,['clash','specialClash'],true))){
        $counter=$kind==='move'?($response['move']??[]):($pending['move']??[]);
        $defenseKind=$kind==='move'?$response['kind']:$kind;
        $counterRules=pokelar_battle_move_rules($pdo,$counter);
        pokelar_battle_scoped_plain_move_guard($counterRules,$counter);
        $defenderCard=pokelar_battle_card($pdo,$state,$target['pokemonId'],$scope);
        $learned=false;
        foreach($defenderCard['moves']??[] as $known)
            if(!empty($known['isLearned'])&&($known['id']??null)===($counter['id']??null)&&($known['moveId']??null)===($counter['moveId']??null)){$learned=true;break;}
        if(!$learned)throw new DomainException('Mossa di contrasto non più disponibile.',409);
        $category=pokelar_slug($counter['category']??'');
        if(!in_array($category,$defenseKind==='clash'?['physical','fisico','fisica']:['special','speciale'],true)||
            !pokelar_battle_clash_scope($rules['target']??'',$counterRules['target']??'')||
            !in_array($defenseKind,pokelar_battle_defense_options($pdo,$attack['move']),true))
            throw new DomainException('Contrasto non valido.',409);
    }elseif(!empty($response['passed'])&&($response['kind']??null)!=='evade')
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
}

function pokelar_battle_resolve_action(PDO $pdo, array &$state, array $body, string $status, int $battleId, ?callable $profileRoller = null,?string $scope=null): array
{
    $id = $body['pendingId'] ?? '';
    $pending = is_string($id) ? ($state['pending'][$id] ?? null) : null;
    if (!is_string($id) || ($id !== '' && !$pending) || !in_array($status,in_array($pending['kind'] ?? '',['ambush','stabilize-an-ally'],true) ? ['draft','active','paused'] : ['active','paused'],true)) {
        throw new DomainException('Azione non disponibile.');
    }
    if(($pending['kind']??null)==='disobedience')throw new DomainException('Scegli prima la decisione sulla disobbedienza.');
    $decision = $body['decision'] ?? 'confirm';
    if (!in_array($decision,['confirm','cancel','fail'],true)) throw new DomainException('Esito non valido.');
    // Internal scoped capability. General resolution remains gated.
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped resolution requires context lock');
        $root=pokelar_cam_battle_row($pdo,$scope,$battleId);
        if($root['status']!==$status||!in_array($status,['active','paused'],true))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
        if(in_array($pending['kind']??null,['move','evade','clash','specialClash'],true)){
            pokelar_battle_scoped_ordinary_resolution_guard($pdo,$state,$pending,$body,$scope);
        }elseif(($pending['kind']??null)==='capture'){
            pokelar_cam_battle_capture_guard($state,$id,$pending);
            if(array_diff(array_keys($body),['pendingId','decision','label','note','public','reserve','captureRoll','captureDefended','captureBroken','captureDifficulty']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            foreach(['reserve','captureDefended','captureBroken'] as $field)if(isset($body[$field])&&!is_bool($body[$field]))throw new DomainException('Esito di cattura non valido.',400);
            if(isset($body['captureRoll'])&&(!is_array($body['captureRoll'])||array_diff(array_keys($body['captureRoll']),['mode','successes','faces','pool','difficulty','formula'])))throw new DomainException('Tiro del sigillo non valido.',400);
            if($decision!=='cancel'){
                $member=$state['participants'][$pending['key']];
                $budget=$state;unset($budget['pending'][$id]);
                pokelar_battle_check_move_usage($pdo,$battleId,$budget,$member['key'],'capture',null,null,[],$scope);
                if((pokelar_battle_vitals($pdo,$member,false,$state,$scope)['hpCurrent']??0)<=0)throw new DomainException('Allenatore svenuto.',409);
                $stock=pokelar_cam_battle_capture_stock($pdo,$scope,$pending['trainerId'],$pending['inventoryId'],false);
                if($stock['item_name']!==$pending['captureBall']||(int)$stock['item_id']!==$pending['captureItemId']||
                    $stock['section']!==$pending['captureSection'])throw new DomainException('Poké Ball cambiata. Annulla e ripresenta.',409);
            }
        }elseif(($pending['kind']??null)==='flee'){
            pokelar_cam_battle_flee_guard($state,$id,$pending);
            if(array_diff(array_keys($body),['pendingId','decision','label','note','public','opposition','fleeOutcome']))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            if(isset($body['fleeOutcome'])&&!in_array($body['fleeOutcome'],['end','withdraw'],true))throw new DomainException('Esito di fuga non valido.',400);
            $member=$state['participants'][$pending['key']];
            if(!is_array($body['opposition']??[]))throw new DomainException('Resistenze non valide.',400);
            foreach($body['opposition']??[] as $opponentKey=>$opposition){
                $opponent=$state['participants'][$opponentKey]??[];
                if(empty($opponent['active'])||$opponent['team']===$member['team']||($opposition!=='pass'&&(!is_array($opposition)||array_diff(array_keys($opposition),['mode','successes','faces','pool','difficulty','formula']))))throw new DomainException('Resistenza non valida.',400);
            }
            if($decision!=='cancel'){
                $budget=$state;unset($budget['pending'][$id]);
                pokelar_battle_check_move_usage($pdo,$battleId,$budget,$member['key'],'flee',null,null,[],$scope);
                if((pokelar_battle_vitals($pdo,$member,false,$state,$scope)['hpCurrent']??0)<=0)throw new DomainException('Combattente svenuto.',409);
            }
        }else{
        if(!is_array($pending)||!in_array($pending['kind']??null,['deploy','withdraw','switch'],true)||
            array_diff(array_keys($pending),['id','key','trainerId','kind','label','note','targets','recallKey','deployPokemonId','lineupOperations','actionCharges','actionKey'])||
            array_diff(array_keys($body),['pendingId','decision','label','note','public'])||
            ($pending['targets']??null)!==[]||($pending['id']??null)!==$id||
            ($pending['lineupOperations']??null)!==($pending['kind']==='switch'?2:1)||
            !is_array($pending['actionCharges']??null)||($pending['actionKey']??null)!==($pending['key']??null)||
            isset($state['heldSoundMoves'][$id]))pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $member=$state['participants'][$pending['key']]??[];
        if(($member['kind']??null)!=='trainer'||empty($member['active'])||
            ($member['trainerId']??null)!==($pending['trainerId']??null))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        if($decision==='confirm'){
            $vitals=pokelar_battle_vitals($pdo,$member,false,$state,$scope);
            if(!$vitals||$vitals['hpCurrent']<=0)throw new DomainException('Allenatore svenuto.');
            if($pending['kind']!=='deploy'){
                $oldMember=$state['participants'][$pending['recallKey']??'']??[];
                $oldId=$oldMember['pokemonId']??0;
                if(!empty($state['pursuitMarks'][$oldId])||!empty($state['closeout'][$oldId]['fury'])||!empty($state['closeout'][$oldId]['furyAttempts']))
                    pokelar_battle_scoped_condition_card($pdo,$state,$oldMember['key'],$scope);
            }
        }
        }
    }
    if (($pending['kind'] ?? '') === 'item' && $decision !== 'cancel') {
        $itemPayer = pokelar_battle_item_payer($state,$state['participants'][$pending['key']] ?? []);
        if ($itemPayer === null || ($pending['actionKey'] ?? $itemPayer) !== $itemPayer ||
            ($pending['actionOpportunity'] ?? $state['turnSequence'] ?? 0) !== ($state['turnSequence'] ?? 0)) {
            throw new DomainException('L’occasione di turno dichiarata non è più disponibile.');
        }
        $pending['actionKey'] = $itemPayer;
        $budget = $state;
        unset($budget['pending'][$id]);
        pokelar_battle_check_move_usage($pdo,$battleId,$budget,$itemPayer,'item',null);
        if(array_key_exists('actionCharges',$pending)){
            $targetKey=$pending['targets'][0]??'';
            $charges=pokelar_battle_medicine_charges($state,$state['participants'][$pending['key']]??[],$state['participants'][$targetKey]??[]);
            if($charges!==$pending['actionCharges'])throw new DomainException('Il costo della cura è cambiato. Annulla e ripresenta la richiesta.');
            if(isset($body['targetKey'])&&$body['targetKey']!==$targetKey)throw new DomainException('Bersaglio della cura non valido.');
            pokelar_battle_assert_charges($pdo,$battleId,$budget,$charges);
            if(($pending['roll']['difficulty']??0)<pokelar_battle_accuracy_minimum($pdo,$battleId,$budget,$pending['key']))
                throw new DomainException('Difficoltà della cura cambiata. Annulla e ripresenta la richiesta.');
        }
    }
    if(($pending['module']??null)==='DEX'&&$decision==='confirm'){
        $owner=(int)$pending['trainerId'];$dexKey=$pending['targets'][0]??'';
        if(!is_int($pending['dexIdentity']??null)||$pending['dexIdentity']!==pokelar_battle_dex_identity($state,$dexKey)||
            ($pending['dexPolicy']??null)!==($state['moduleRules']['DEX']??'approval')||!pokelar_equipped_module_level($pdo,$owner,'DEX')||
            ($pending['dexPolicy']??null)==='blocked')throw new DomainException('Autorizzazione DEX cambiata: annulla e ripresenta.');
        if($pending['dexPolicy']==='check'&&empty($pending['roll']['passed']))throw new DomainException('La prova DEX non è riuscita.');
        if(isset($pending['actionCharges'])){$budget=$state;unset($budget['pending'][$id]);pokelar_battle_assert_charges($pdo,$battleId,$budget,$pending['actionCharges']);}
    }
    $coverRoll=null;$coverRef=null;
    if(in_array($pending['kind']??'',['search_cover','reach_cover'],true)&&$decision!=='cancel'){
        $member=$state['participants'][$pending['key']]??[];
        $charges=pokelar_battle_cover_charges($state,$member);
        if($charges!==($pending['actionCharges']??null)||($pending['coverOpportunity']??null)!==($state['turnSequence']??0))
            throw new DomainException('Occasione di copertura cambiata: annulla e ripresenta.');
        $budget=$state;unset($budget['pending'][$id]);
        pokelar_battle_assert_charges($pdo,$battleId,$budget,$charges);
        $vitals=pokelar_battle_vitals($pdo,$member,false,$state,$scope);
        if(!$vitals||$vitals['hpCurrent']<=0)throw new DomainException('Allenatore svenuto.');
        if($pending['kind']==='search_cover'){
            $skill=pokelar_battle_trainer_skills($pdo,$pending['trainerId'])['alert']??null;
            if(!$skill)throw new DomainException('Allerta non disponibile.');
            $input=$body['coverRoll']??null;
            if(!is_array($input))throw new DomainException('Registra la prova di Intuito + Allerta.');
            $difficulty=pokelar_battle_int($input['difficulty']??null,1,5);
            // The Master chooses the difficulty, but the actor's pool is
            // taken from the server sheet, never from the client.
            $roll=['mode'=>$input['mode']??'digital','difficulty'=>$difficulty,'pool'=>$skill['pool'],'formula'=>$skill['formula']];
            if(isset($input['successes']))$roll['successes']=$input['successes'];
            if(isset($input['faces']))$roll['faces']=$input['faces'];
            $coverRoll=pokelar_battle_roll($roll);
            if(empty($coverRoll['passed']))$decision='fail';
            if($decision==='confirm'){
                $coverRef=pokelar_battle_text($body['coverRef']??'',120);
                if($coverRef==='')throw new DomainException('Il Master deve indicare un riparo integrale.');
            }
        }else{
            $coverRef=$pending['coverCandidate']??null;
            if(!is_string($coverRef)||$coverRef===''||($member['coverLocated']??null)!==$coverRef)
                throw new DomainException('Copertura non più disponibile.');
        }
    }
    if(($pending['kind']??'')==='command'&&array_key_exists('actionCharges',$pending)&&$decision!=='cancel'){
        $charges=pokelar_battle_command_charges($state,$state['participants'][$pending['key']]??[]);
        if($charges!==$pending['actionCharges'])throw new DomainException('Costo del comando cambiato. Annulla e ripresenta.');
        $budget=$state;unset($budget['pending'][$id]);
        pokelar_battle_assert_charges($pdo,$battleId,$budget,$charges);
    }
    if(in_array($pending['kind']??'',['withdraw','switch'],true)&&!isset($pending['lineupOperations'])&&$decision!=='cancel')
        throw new DomainException('Richiesta di formazione precedente: annulla e ripresenta con il Pokémon esplicito.');
    if(in_array($pending['kind']??'',['deploy','withdraw','switch'],true)&&isset($pending['lineupOperations'])&&$decision==='confirm'){
        foreach($state['pending'] as $queued){
            if(($queued['trainerId']??null)!==$pending['trainerId']||!in_array($queued['kind']??'',['deploy','withdraw','switch'],true)||!empty($queued['counted']))continue;
            if($queued['id']!==$id)throw new DomainException('Risolvi prima la richiesta di formazione precedente.');
            break;
        }
        $charges=pokelar_battle_deploy_quote($state,$state['participants'][$pending['key']]??[],false,$pending['lineupOperations']);
        if($charges!==$pending['actionCharges'])throw new DomainException('Quota formazione cambiata. Annulla e ripresenta la richiesta.');
        $budget=$state;unset($budget['pending'][$id]);
        pokelar_battle_assert_charges($pdo,$battleId,$budget,$charges,$scope);
    }
    $target = $body['targetKey'] ?? ($pending['targets'][0] ?? '');
    $move = ($pending['kind'] ?? '') === 'move';
    $chargeRule = $move ? pokelar_battle_mechanics(pokelar_battle_move_rules($pdo,$pending['move'] ?? []),'charge')[0] ?? null : null;
    $chargeStart = $move && !empty($pending['chargePreparation']);
    $countsAction = ($pending['kind'] ?? '') !== 'held' && empty($pending['freeDance']) && $decision !== 'cancel' && ($move && empty($state['ambush']) || (!empty($pending['maneuver']) && ($pending['kind'] ?? '')!=='ambush') || !empty($pending['deferredSkill']) || ($pending['kind'] ?? '') === 'item' || ($pending['kind'] ?? '') === 'capture' || ($pending['kind'] ?? '') === 'recharge' || !empty($body['countsAction']));
    $defended = false;
    $stagedDamage = null;
    if ($pending && $decision !== 'cancel') pokelar_battle_check_reaction_order($state,$pending);
    if (!empty($pending['deferredSkill']) && $decision==='confirm' && !isset($pending['roll'])) throw new DomainException('Registra prima il tiro di Skill.');
    if ($move && $decision !== 'cancel') {
        if (!is_string($target) || !in_array($target, $pending['targets'], true)) throw new DomainException('Seleziona un bersaglio della mossa.');
        if (!isset($pending['roll'])) throw new DomainException('Registra prima il tiro di precisione.');
        if ($decision === 'confirm') {
            $actingMember=$state['participants'][$pending['key']]??null;
            if($actingMember)pokelar_battle_manual_range_access($actingMember,$state['participants'][$target],$pending['manualRangeGrant']??null);
            $resolveRules = pokelar_battle_move_rules($pdo,$pending['move'] ?? []);
            if (pokelar_battle_mechanics($resolveRules,'masterMove') && !pokelar_battle_text($body['note'] ?? '',1000)) {
                throw new DomainException('Registra la decisione del Master nelle note della risoluzione.');
            }
            $acting=$state['participants'][$pending['key']] ?? [];
            if ($acting) pokelar_battle_extension_user($state,$acting,pokelar_battle_extension_card($pdo,$state,$acting,$scope) ?? [],$resolveRules);
            $resolveTarget = $state['participants'][$target] ?? [];
            if(empty($resolveTarget['pokemonId'])&&!pokelar_battle_exposed_trainer($resolveTarget))throw new DomainException('Allenatore non più esposto.');
            $resolveCard = !empty($resolveTarget['pokemonId']) ? (pokelar_battle_card($pdo,$state,$resolveTarget['pokemonId'],$scope) ?? []) : [];
            if (!pokelar_battle_mechanic_requires_condition($resolveRules,$resolveCard)) {
                throw new DomainException('La condizione richiesta non è più presente sul bersaglio.');
            }
            $drainRule = pokelar_battle_mechanics($resolveRules,'drain')[0] ?? [];
            if (($drainRule['targetSelection'] ?? '') === 'one_resolved_target') {
                $selected = $pending['drainTarget'] ?? ($body['drainTargetKey'] ?? (!empty($body['drainTarget']) ? $target : null));
                if (!is_string($selected) || !in_array($selected,$pending['originalTargets'] ?? $pending['targets'],true)) {
                    throw new DomainException('Scegli il bersaglio da cui assorbire PS prima della risoluzione.');
                }
                $pending['drainTarget'] = $selected;
                $state['pending'][$id]['drainTarget'] = $selected;
            }
            if (empty($pending['roll']['passed']) || (count($pending['originalTargets'] ?? $pending['targets']) > 1 &&
                pokelar_battle_effective_successes($pending['roll']) - ($pending['move']['targetAccuracyPenalties'][$target] ?? 0) < $pending['roll']['difficulty'])) throw new DomainException('La precisione è fallita.');
            $defended = !empty($pending['responsesByTarget'][$target]['passed']);
            if (!$defended && !pokelar_battle_is_support($pending['move'] ?? []) && !$chargeStart) {
                $stagedDamage = $pending['damageByTarget'][$target] ?? null;
                if (!$stagedDamage) throw new DomainException('Registra il tiro di danno prima della conferma.');
            }
        }
        if (isset($body['roll']) || isset($body['damageRoll']) || isset($body['damage'])) {
            throw new DomainException('Usa i tiri registrati per risolvere la mossa.');
        }
    }
    if ($pending) {
        if (array_filter($state['pending'],static fn(array $item) =>
            (($item['reactionTo'] ?? null) === $id || ($decision==='cancel' && ($item['reactionRoot'] ?? null)===$id)) &&
            ($decision === 'cancel' || ($item['reactionRule']['timing'] ?? '') === 'early' ||
                (($item['reactionRule']['timing'] ?? '') !== 'late' && (!$move || $item['key'] === $target))))) {
            throw new DomainException('Risolvi prima le risposte difensive in attesa.');
        }
        $root = pokelar_battle_reaction_root($state,$id);
        foreach ($state['pending'] as &$response) {
            if (($response['reactionTo'] ?? null)===$id) $response['reactionRoot'] = $root;
        }
        unset($response);
        $remaining = array_values(array_diff($pending['targets'], is_string($target) ? [$target] : []));
        if ($decision !== 'cancel' && $pending['kind'] === 'move' && count($pending['targets']) > 1) {
            if (count($pending['targets']) === count($remaining)) throw new DomainException('Seleziona uno dei bersagli in attesa.');
            $state['pending'][$id]['targets'] = $remaining;
            unset($state['pending'][$id]['damageByTarget'][$target]);
            $state['pending'][$id]['counted'] = !empty($pending['counted']) || $countsAction;
            $state['pending'][$id]['accuracyLocked'] = true;
        } else unset($state['pending'][$id]);
    }
    $key = $pending['key'] ?? ($body['key'] ?? '');
    $source = is_string($key) ? ($state['participants'][$key] ?? null) : null;
    $name = pokelar_battle_text($body['label'] ?? '',120) ?: ($pending['label'] ?? 'Azione al tavolo');
    $entry = ['kind'=>'resolve','label'=>$name,'trainerId'=>$source['trainerId'] ?? null,'key'=>$key,'public'=>!empty($body['public']),
        'decision'=>$decision,'countsAction'=>$countsAction && empty($pending['counted']),'actionKind'=>$pending['kind'] ?? 'other',
        'actionMoveId'=>$pending['move']['id'] ?? null,
        'actionReaction'=>$pending['reactionTo'] ?? null,'actionTargets'=>$pending['originalTargets'] ?? $pending['targets'] ?? [],
        'actionTurn'=>(int) ($state['turnSequence'] ?? 0),
        'actionKey'=>$pending['actionKey'] ?? $key,
        'note'=>pokelar_battle_text($body['note'] ?? '',1000),'roll'=>$pending['roll'] ?? null];
    if (empty($body['public'])) $entry['public'] = false;
    if(isset($pending['manualRangeGrant']))$entry['manualRangeGrant']=$pending['manualRangeGrant'];
    if(is_array($pending)&&array_key_exists('actionCharges',$pending)){
        $entry['actionCharges']=$decision==='cancel'||!empty($pending['counted'])||(isset($pending['lineupOperations'])&&$decision!=='confirm')?[]:$pending['actionCharges'];
        $entry['countsAction']=$entry['actionCharges']!==[];
        $entry['actionCost']=0;
        foreach($entry['actionCharges'] as $charge)if($charge['key']===$entry['actionKey'])$entry['actionCost']+=$charge['cost'];
    }
    if ($decision === 'cancel') return $entry;
    if(in_array($pending['kind']??'',['search_cover','reach_cover'],true)){
        if($coverRoll!==null)$entry['roll']=$coverRoll;
        if($decision==='confirm'){
            $p=&$state['participants'][$pending['key']];
            if($pending['kind']==='search_cover')$p['coverLocated']=$coverRef;
            else{
                $order=pokelar_battle_turn_order($state['participants'],isset($state['effects']['trick-room']));
                $position=array_search($p['key'],$order,true);
                $p['inArena']=false;$p['coverRef']=$coverRef;
                unset($p['coverLocated'],$p['pendingArena'],$p['coverTurnDeferred']);
                // Leave the completed initiative slot without restarting
                // the existing order from its first participant.
                $remaining=array_values(array_filter($order,static fn($k)=>$k!==$pending['key']));
                if($state['activeKey']===$p['key']){
                    $state['activeKey']=$remaining[$position===false||!$remaining?0:$position%count($remaining)]??null;
                    $state['turnSequence']=($state['turnSequence']??0)+1;
                    pokelar_battle_cover_turn($state,$state['activeKey']);
                }
            }
            unset($p);$entry['details']['coverRef']=$coverRef;
        }
        return $entry;
    }
    if(($pending['kind']??'')==='command'&&array_key_exists('actionCharges',$pending))return $entry;
    if(isset($pending['lineupOperations'])&&$decision!=='confirm')return $entry;
    if(isset($pending['lineupOperations'])&&in_array($pending['kind']??'',['withdraw','switch'],true)){
        $trainer=$source;
        $old=pokelar_battle_recall_member($pdo,$state,$trainer,$pending['recallKey'],$scope);
        $enter=null;$pokemon=null;$existing=null;
        if($pending['kind']==='switch'){
            pokelar_battle_require_ability($state,$pending['deployPokemonId']);
            [$pokemon,$existing]=pokelar_battle_deploy_candidate($pdo,$state['participants'],$pending['trainerId'],$pending['deployPokemonId'],$state,$scope);
            if($existing!==null&&$state['participants'][$existing]['team']!==$trainer['team'])
                throw new DomainException('Pokémon non disponibile nello schieramento.');
        }
        // Keep Pursuit in the existing transition pipeline. A KO interrupts
        // the replacement, preserving the legacy no-entry behaviour.
        $pursuit=pokelar_battle_pursuit_event($pdo,$state,$old,$id,$scope);
        if($pursuit!==null){
            $entry['details']['pursuit']=$pursuit;
            if($pursuit['after']<=0){
                $entry['decision']='fail';$entry['actionCharges']=[];$entry['actionCost']=0;$entry['countsAction']=false;
                return $entry;
            }
        }
        pokelar_battle_closeout_end_fury($pdo,$state,$old,$scope);
        $state['participants'][$old['key']]['active']=false;
        if($pokemon!==null){
            $enter=$existing??pokelar_battle_participant_key();
            if($existing===null)$state['participants'][$enter]=pokelar_battle_participant($enter,$pokemon,'pokemon',$trainer['team'],false,true);
            $state['participants'][$enter]['active']=true;
            $state['participants'][$enter]['readyRound']=$state['round']+1;
            pokelar_battle_v6_inherit_wish($state,$old['key'],$enter);
            $state['combatEffects'][$enter]['switchGeneration']=($state['combatEffects'][$enter]['switchGeneration']??0)+1;
        }
        pokelar_battle_validate_official_lineup($state);
        $cost=pokelar_battle_lineup_cost($state,$pending['trainerId'],$pending['lineupOperations']);
        if($cost!==($entry['actionCharges'][0]['cost']??0))throw new DomainException('Quota formazione non coerente.');
        $entry['details']['recallKey']=$old['key'];
        $entry['details']['locationExits'][]=['key'=>$old['key'],'outcome'=>'recalled'];
        if($enter!==null){
            $entry['details']['enteringKey']=$enter;
            $entry['details']['locationEntries'][]=['key'=>$enter];
        }
        pokelar_battle_timing_cleanup($pdo,$state,$scope);
        return $entry;
    }
    if (isset($itemPayer)) {
        $payer = $state['participants'][$itemPayer];
        if (!empty($payer['pokemonId'])) {
            pokelar_battle_closeout_end_fury($pdo,$state,$payer,$scope);
            $state['closeout'][$payer['pokemonId']]['actionRound'] = $state['round'];
        }
    }
    if (!empty($source['pokemonId']) && (!empty($state['closeout'][$source['pokemonId']]['furyAttempts']) || !empty($state['closeout'][$source['pokemonId']]['fury']))) {
        $currentRules = !empty($pending['move']) ? pokelar_battle_move_rules($pdo,$pending['move']) : [];
        $current = $currentRules['slug'] ?? null;
        $chain = $state['closeout'][$source['pokemonId']];
        $kind = $pending['kind'] ?? '';
        $consumesAction = empty($pending['counted']) && ($entry['countsAction'] || in_array($kind,['move','clash','specialClash'],true));
        $sameMove = $current === ($chain['furyAttemptMove'] ?? $chain['fury'] ?? null);
        if (in_array($kind,['pass','evade'],true) || $consumesAction && (!$sameMove || $current===null)) {
            pokelar_battle_closeout_end_fury($pdo,$state,$source,$scope);
        }
    }
    if (!empty($pending['closeoutEncore']) && ($entry['countsAction'] || !empty($pending['closeoutEncoreOverride']))) {
        $sequence=&$state['closeout'][$source['pokemonId']]['encore']['sequence'];
        if (!empty($sequence)) array_shift($sequence);
        if (!empty($pending['closeoutEncoreOverride'])) $entry['note']=$pending['note'];
    }
    if (!empty($source['pokemonId']) && !$move && $entry['countsAction']) {
        $state['closeout'][$source['pokemonId']]['actionRound']=$state['round'];
        if (in_array($pending['kind'] ?? '',['evade','clash','specialClash'],true)) unset($state['closeout'][$source['pokemonId']]['echo']);
    }
    if (!empty($source['pokemonId']) && !empty($pending['move'])) {
        $catalogRules=pokelar_battle_move_rules($pdo,$pending['move']);
        if ((pokelar_battle_mechanics($catalogRules,'usageWindow')[0]['window'] ?? null)==='skipPreviousRound') {
            $state['catalogMoveRounds'][$source['pokemonId']][$catalogRules['slug']]=$state['round'];
        }
    }
    if (!empty($pending['maneuver']) && $source) {
        if ($pending['kind']==='flee' && $decision==='confirm' && ($pursuit=pokelar_battle_pursuit_event($pdo,$state,$source,$id,$scope))) {
            $entry['details']['pursuit']=$pursuit;
            if ($pursuit['after']<=0) return array_replace($entry,['decision'=>'fail']);
        }
        return pokelar_battle_maneuver_resolve($pdo,$state,$source,$pending,$body,$entry,$scope);
    }
    if ($source && in_array($pending['kind'] ?? '',['held','item','capture'],true) && pokelar_battle_item_restricted($state,$source)) {
        throw new DomainException('Magicozona o Divieto impedisce di usare strumenti.');
    }
    if ($move && $source) {
        $profile = pokelar_battle_move_rules($pdo,$pending['move']);
        if (pokelar_battle_mechanics($profile,'requiresFoodEvent') && empty($pending['counted'])) {
            $food = pokelar_battle_food_event($state,$source);
            if ($food===null) throw new DomainException('Rutto richiede un alimento non ancora usato in questo round.');
            $state['itemHistory'][$food]['belch'] = true;
        }
        if ($decision==='confirm' && pokelar_battle_mechanics($profile,'requiresItemPresence')) {
            $member = $state['participants'][$target];
            $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope) ?? [];
            if (!pokelar_battle_item_presence($state,$member,$card)) throw new DomainException('Non c’è uno strumento valido per Poltergeist.');
        }
    }

    if(($pending['kind'] ?? '')==='recharge') {
        if($decision!=='confirm') throw new DomainException('Conferma la ricarica senza tiro.');
        $entry['details']['rechargeRemaining']=pokelar_battle_recharge_consume($state,$source);
        $entry['countsAction']=true;return $entry;
    }

    if ($move) {
        $closeoutRules=pokelar_battle_move_rules($pdo,$pending['move']);
        pokelar_battle_chain_attempt($state,$pending,$closeoutRules);
        if (!$chargeStart && $source) {
            pokelar_battle_closeout_attempt($state,$source,$pending,$closeoutRules);
            if (pokelar_battle_mechanics($closeoutRules,'furiousChain') && empty($pending['counted'])) {
                pokelar_battle_closeout_fury_use($pdo,$state,$source,$closeoutRules,false,!empty($pending['roll']['passed']),$scope);
            }
            if (empty($pending['counted']) && !empty($state['closeout'][$source['pokemonId']]['powder'])) {
                $card=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
                $typed=pokelar_battle_effective_move($state,$pending['move'],$closeoutRules,$card);
                if (pokelar_type_key((string)($typed['type'] ?? ''))==='fire') {
                    unset($state['closeout'][$source['pokemonId']]['powder']);
                    $pool=(int)($closeoutRules['power'] ?? 0);
                    if ($pool>0) {
                        $loss=pokelar_battle_closeout_die($pool,$profileRoller,'Polverabbia')['successes'];
                        if ($loss) $entry['details']['powder']=pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$loss,$state,false);
                    }
                }
            }
            if ($decision==='confirm' && pokelar_battle_closeout_mode($closeoutRules,'closeoutDice')==='retaliate') {
                foreach ($state['closeoutFaints'][$source['team']] ?? [] as $faint) {
                    if ($faint['round']<$state['round']-1 || $faint['id']===$source['pokemonId'] ||
                        !empty($state['closeout'][$source['pokemonId']]['retaliated'][$faint['id']])) continue;
                    $state['closeout'][$source['pokemonId']]['retaliated'][$faint['id']]=true;
                    break;
                }
            }
            $hitMode=pokelar_battle_closeout_mode($closeoutRules,'closeoutHit');
            $poolMode=pokelar_battle_closeout_mode($closeoutRules,'closeoutPool');
            if (!isset($state['pending'][$id]) && ($hitMode==='sacrifice' ||
                $poolMode==='targetCurrentPlusFour' && ($decision==='confirm' || !empty($pending['counted'])))) {
                $entry['details']['sacrifice']=pokelar_battle_closeout_sacrifice($pdo,$state,$source,$scope);
            }
            $instruction=pokelar_battle_mechanics($closeoutRules,'masterMove')[0]['instruction'] ?? null;
            if ($instruction && $decision==='confirm') {
                $entry['details']['masterMove']=$instruction;
                if (!empty($pending['sleepTalkChoice'])) $entry['details']['sleepTalkChoice']=$pending['sleepTalkChoice'];
            }
        }
    }
    if ($move && !empty($pending['move']['closeoutPreparation'])) {
        if ($decision==='confirm' && !$defended) {
            pokelar_battle_closeout_arm($state,$source,$pending,$pending['move']['closeoutPreparation']);
            $entry['details']['effectMessages'][]='Mossa preparata. Il rilascio attende l’attacco previsto.';
        }
        return $entry;
    }
    if ($chargeStart) {
        if ($decision==='confirm' && !empty($pending['roll']['passed'])) $entry['details']['charge']=pokelar_battle_charge_prepare($pdo,$state,$pending,$source,pokelar_battle_move_rules($pdo,$pending['move']));
        return $entry;
    }
    if (!empty($pending['consumeCharge'])) unset($state['combatEffects'][$source['key']]['charge']);
    if ($move && !empty($pending['chargeRelease'])) unset($state['combatEffects'][$source['key']]['charge']);
    if (($decision==='confirm' || !$chargeRule) && !empty($pending['skipCharge']) && !empty($source['pokemonId'])) {
        $card=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        if (!$card || !pokelar_item_held_bonus($card,'skipCharge') || pokelar_item_held_identity($card)!==$pending['skipCharge']) throw new DomainException('La Vigorerba dichiarata non è più tenuta.');
        pokelar_battle_consume_equipped_berry($pdo,$state,$source,$card,pokelar_battle_held_item($card));
        unset($state['heldChoices'][$card['dbId']][$pending['skipCharge']]['chargeMove']);
        $entry['details']['skippedCharge']='Vigorerba · Carica saltata, esemplare consumato';
    }
    if (!empty($pending['reactionTo'])) {
        $initial = $state['pending'][$pending['reactionTo']]['roll'] ?? null;
        $reaction = $pending['roll'] ?? null;
        if ($initial && $reaction) {
            $entry['details']['comparison'] = ['attack'=>pokelar_battle_target_accuracy($state['pending'][$pending['reactionTo']],$key),
                'reaction'=>pokelar_battle_effective_successes($reaction)];
            if (in_array($pending['kind'],['evade','clash','specialClash'],true)) {
                $passed = $decision === 'confirm' && $entry['details']['comparison']['reaction'] >= $entry['details']['comparison']['attack'];
                $state['pending'][$pending['reactionTo']]['responsesByTarget'][$key] = [
                    'kind'=>$pending['kind'],'passed'=>$passed,'roll'=>$reaction,'move'=>$pending['move'] ?? null,'moveType'=>$pending['move']['type'] ?? null,
                ];
                $entry['countsAction'] = true;
                if ($pending['kind'] !== 'evade' && !empty($source['pokemonId'])) {
                    $clashRules = pokelar_battle_move_rules($pdo,$pending['move']);
                    if (pokelar_battle_mechanics($clashRules,'furiousChain')) {
                        pokelar_battle_closeout_fury_use($pdo,$state,$source,$clashRules,true,false,$scope);
                    }
                }
                $entry['details']['defensePassed'] = $passed;
                if (!$passed) $entry['decision'] = 'fail';
                return $entry;
            }
        }
    }
    if ($move && $decision !== 'cancel' && !isset($state['pending'][$id])) {
        pokelar_battle_offer_dance($pdo,$state,$pending,$scope);
    }
    if (isset($body['roll'])) {
        if (!is_array($body['roll'])) throw new DomainException('Tiro non valido.');
        $entry['roll'] = pokelar_battle_combat_roll($body['roll'], $state, $source, $source ? pokelar_battle_vitals($pdo,$source,false,$state,$scope) : null);
    }
    if (($pending['kind'] ?? '') === 'capture') {
        if ($decision === 'confirm') {
            $entry['details'] = pokelar_battle_resolve_capture($pdo,$state,$pending,$body,$scope,$scope!==null?$battleId:null);
            $entry['label'] .= ' · '.$entry['details']['captureResult'];
        }
        return $entry;
    }
    if (($pending['kind'] ?? '')==='flee' && $source) {
        $pursuit = pokelar_battle_pursuit_event($pdo,$state,$source,$id);
        if ($pursuit !== null) {
            $entry['details']['pursuit'] = $pursuit;
            if ($pursuit['after']<=0) return $entry;
        }
    }
    if ($decision === 'fail') {
        $recoil=$move ? pokelar_battle_closeout_mode($closeoutRules,'missRecoil') : null;
        if ($recoil && isset($pending['roll']) && empty($pending['roll']['passed']) && empty($pending['counted'])) {
            $entry['details']['missRecoil']=pokelar_battle_closeout_die($recoil,$profileRoller,$closeoutRules['name_it']);
            $loss=$entry['details']['missRecoil']['successes'];
            if ($loss) $entry['details']['missRecoilDamage']=pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$loss,$state,false);
        }
        if ($move && ($body['throwOnFailure'] ?? false)===true && empty($pending['roll']['passed'])) {
            $rules = pokelar_battle_move_rules($pdo,$pending['move']);
            if (pokelar_battle_mechanics($rules,'heldThrow')) {
                $card = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
                $item = pokelar_battle_held_item($card);
                if ($item && ($pending['move']['moveHeldIdentity'] ?? null)===pokelar_item_held_identity($card) &&
                    !pokelar_battle_item_move_protected($pdo,$card,$item,false)) {
                    pokelar_battle_displace_item($pdo,$state,$source,$item,'field',$id.'-throw');
                }
            }
        }

        if ($source && !empty($source['pokemonId']) && !empty($pending['roll']['conditionPenalty']) && empty($pending['roll']['passed']) && empty($pending['counted'])) {
            $entry['applied'] = pokelar_battle_apply_hp($pdo,$source['pokemonId'],-1,$state,true,false,false,0,null,$scope);
        }
        return $entry;
    }
    if (($pending['kind'] ?? '') === 'held' && $source && !empty($source['pokemonId'])) {
        $holder = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
        if (!$holder) throw new DomainException('Pokémon non disponibile.');
        $reason = pokelar_battle_held_activation_reason($pdo,$state,$source,$holder,$pending['heldBerry'] ?? null);
        if ($reason !== null) throw new DomainException($reason);
        $entry['details'] = pokelar_battle_use_held_berry($pdo,$state,$source,$holder,$pending['heldBerry'] ?? null);
        $entry['applied'] = $entry['details']['applied'];
        $entry['label'] .= ' · ' . $entry['details']['usedItem'];
        return $entry;
    }
    $victim = is_string($target) ? ($state['participants'][$target] ?? null) : null;
    $usedRule = [];
    $medicineDay = null;
    if (($pending['kind'] ?? '') === 'item' && isset($pending['inventoryId'])) {
        $clock = pokelar_campaign_lock($pdo);
        pokelar_lock_trainer_inventory($pdo,(int)$pending['trainerId']);
        $item = $pdo->prepare('SELECT ti.*,COALESCE(i.category,ti.category) AS effect_category FROM trainer_inventory ti LEFT JOIN items i ON i.id=ti.item_id WHERE ti.id=? AND ti.trainer_id=? FOR UPDATE');
        $item->execute([$pending['inventoryId'],$pending['trainerId']]);
        if ($source && $victim && $source['team'] === $victim['team'] &&
            ($source['trainerId'] ?? null) !== ($victim['trainerId'] ?? null) &&
            pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'dark-aura','auratetra')) {
            throw new DomainException('Auratetra impedisce di usare uno strumento per aiutare l’alleato.');
        }
        $stockRow = $item->fetch();
        if (!$stockRow || $stockRow['section'] !== 'TASCA' || (int) $stockRow['quantity'] < 1 ||
            pokelar_item_outside_only($stockRow['item_name'],(string) $stockRow['effect_category'])) throw new DomainException('Strumento non disponibile in lotta.');
        pokelar_inventory_require_free($pdo,$stockRow);
        $itemName = $stockRow['item_name'];
        if (pokelar_catalog_mega_equipment($pdo,(int)$stockRow['item_id'],$itemName)) throw new DomainException('L’equipaggiamento Mega ha un comando dedicato.');
        $configured=pokelar_item_use_profile(pokelar_locked_use_item($pdo,$pending['trainerId'],$pending['inventoryId']));
        pokelar_mc08_assert_profile($configured);
        $medicine = pokelar_item_dose_medicine($configured) ?? pokelar_item_medicine($itemName);
        if (in_array($medicine['kind'] ?? '', ['potion','full'],true)) {
            if (empty($pending['medicineRoll']) || empty($pending['roll']['passed']) || !in_array($target,$pending['targets'],true)) {
                throw new DomainException('Serve una prova riuscita di Acume + Medicina per il bersaglio dichiarato.');
            }
            $entry['countsAction'] = true;
            if ($medicine['kind'] === 'potion' && empty($victim['pokemonId'])) {
                $vitals = pokelar_battle_vitals($pdo,$victim,true,$state,$scope);
                $units = $pending['quantity'];
                $room = max(0,3-($state['healing'][$target] ?? 0));
                if (!$vitals || $vitals['hpCurrent'] <= 0 || $units > min($room,$vitals['hpMax']-$vitals['hpCurrent'])) {
                    throw new DomainException('Le unità superano la cura disponibile per l’Allenatore.');
                }
                pokelar_spend_potion($pdo,$stockRow,$units,$medicine['capacity']);
                pokelar_battle_item_event($state,$source,$victim,$itemName,'used',$units,['potionUnits'=>$units,'inventoryId'=>$stockRow['id']]);
                $pdo->prepare('UPDATE trainers SET hp_current=? WHERE id=?')->execute([$vitals['hpCurrent']+$units,$victim['trainerId']]);
                $state['healing'][$target] = ($state['healing'][$target] ?? 0)+$units;
                $entry['details'] = ['usedItem'=>$itemName,'healing'=>$units];
                return $entry;
            }
        }
        $berry = pokelar_battle_berry_rule($itemName);
        if ($berry && !empty($victim['pokemonId'])) {
            $card = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) <= 0) throw new DomainException('Il Pokémon non può mangiare la Bacca.');
            $hp = $berry['hp'] ?? 0;
            $healing = $hp;
            if ($hp && pokelar_battle_has_ability($card,'ripen','maturazione')) {
                $healing = pokelar_battle_int($body['heal'] ?? null,$hp,999);
            }
            pokelar_battle_resolve_inventory($pdo,$pending['trainerId'],$pending['inventoryId'],1);
            $entry['details'] = pokelar_battle_eat_berry($pdo,$state,$victim,$card,$itemName,$berry,$healing,$hp);
            $entry['applied'] = $entry['details']['applied'];
            return $entry;
        }
        $usedRule = pokelar_battle_healing_rule($itemName);
        if (($medicine['kind'] ?? '') === 'potion') $usedRule['healingUnits'] = true;
        if (($medicine['kind'] ?? '') === 'full') {
            if ($pending['quantity'] !== 1) throw new DomainException('Strumento monouso.');
            $medicineDay = pokelar_campaign_require_healing_day($clock);
        }
        $healBlockedUntil = pokelar_campaign_heal_block($pdo,(int)($victim['pokemonId'] ?? 0));
        if ($healBlockedUntil !== null && (($medicine['kind'] ?? '') === 'potion' ||
            $medicineDay !== null && empty($usedRule['conditions']))) {
            throw new DomainException(pokelar_campaign_heal_block_message($healBlockedUntil));
        }

        if (!$usedRule && !$berry && pokelar_col_exists($pdo,'items','use_profile_json')) {
            pokelar_lock_trainer_inventory($pdo,$pending['trainerId']);
            $stock = pokelar_locked_use_item($pdo,$pending['trainerId'],$pending['inventoryId']);
            if (!empty($stock['use_profile_json'])) {
                $profile = pokelar_item_profile(json_decode($stock['use_profile_json'],true,512,JSON_THROW_ON_ERROR));
                if (($profile['rule'] ?? null)==='rareCandy') throw new DomainException('La Caramella Rara si usa fuori combattimento.');
                if ((pokelar_item_action((string)$stockRow['effect_category']) ||
                    in_array(pokelar_slug((string)$stockRow['effect_category']),['cibo','bevande','drinks'],true)) && array_filter($profile['effects'],
                    static fn(array $effect): bool => in_array($effect['type'],['hunger','satiety'],true))) {
                    throw new DomainException('I pasti si consumano fuori combattimento.');
                }
                if (array_filter($profile['effects'],'pokelar_item_temporal') || array_filter($profile['effects'],static fn($e)=>$e['type']==='permanentTrait')) throw new DomainException('Gli effetti di campagna si usano fuori combattimento.');
                if (!$victim || empty($victim['active']) || $pending['quantity'] !== 1 ||
                    !in_array($profile['target'], ['either',empty($victim['pokemonId']) ? 'trainer' : 'pokemon'],true)) {
                    throw new DomainException('Seleziona un bersaglio compatibile e un solo utilizzo.');
                }
                $pokemon = !empty($victim['pokemonId']);
                $q = $pdo->prepare($pokemon ? 'SELECT * FROM trainer_pokemon WHERE id=? FOR UPDATE' : 'SELECT * FROM trainers WHERE id=? FOR UPDATE');
                $q->execute([$pokemon ? $victim['pokemonId'] : $victim['trainerId']]);
                if (!($row = $q->fetch())) throw new DomainException('Bersaglio non disponibile.');
                pokelar_consume_item($pdo,$stock);
                $food = in_array($stockRow['effect_category'],['Cibo','Dolci','Bevande','Bacche'],true);
                pokelar_battle_item_event($state,$source,$victim,$itemName,$food ? 'eaten' : 'used',1,['inventoryId'=>$stockRow['id'],'useProfile'=>$profile]);
                $changes = pokelar_apply_item_effects($pdo,$profile,$row,$pokemon,$state,$victim,$itemName);
                $entry['details']['usedItem'] = $itemName;
                $entry['label'] .= ' · '.implode(' · ',$changes);
                return $entry;
            }
        }
        if (!empty($usedRule['unofficial']) && !empty($state['official'])) {
            throw new DomainException('Questo strumento non è consentito nelle lotte ufficiali.');
        }
    }
    if ($victim && !empty($victim['pokemonId']) && (($medicine['kind'] ?? '')==='potion' || !empty($usedRule['revive']))) {
        $healingCard=pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? [];
        $room=$healingCard ? pokelar_battle_hp_room($pdo,$state,$victim,$healingCard) : 0;
        if ($room===0 && ($healingCard['hpCurrent'] ?? 0)<($healingCard['hpMax'] ?? 0)) throw new DomainException('Le ferite attuali non possono essere curate.');
        if (($medicine['kind'] ?? '')==='potion' && $room<($healingCard['hpMax'] ?? 0)-($healingCard['hpCurrent'] ?? 0) &&
            $pending['quantity']>$room*2) throw new DomainException('Riduci le unità alle ferite curabili.');
    }
    if ((!empty($body['consume']) || ($decision === 'confirm' && $usedRule)) && isset($pending['inventoryId'])) {
        $units = $usedRule && empty($usedRule['healingUnits']) ? 1 : $pending['quantity'];
        if (($pending['kind'] ?? '')==='item' && $source && $victim) {
            $extra = ['inventoryId'=>$stockRow['id'],'itemId'=>$stockRow['item_id'],'usingTrainerId'=>$pending['trainerId']];
            if (($medicine['kind'] ?? '')==='potion') $extra['potionUnits'] = $units;
            elseif (!empty($usedRule['full']) || !empty($usedRule['conditions']) || !empty($usedRule['allConditions'])) $extra['medicineRule'] = $usedRule;
            pokelar_battle_item_event($state,$source,$victim,$itemName,'used',$units,$extra);
        }
        if (($medicine['kind'] ?? '') === 'potion') {
            pokelar_spend_potion($pdo,$stockRow,$units,$medicine['capacity']);
            $entry['details']['usedItem'] = $itemName;
        } elseif (($medicine['kind'] ?? '') === 'full') {
            $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1 WHERE id=?')->execute([$stockRow['id']]);
            $entry['details']['usedItem'] = $itemName;
        } else {
            $entry['details']['usedItem'] = pokelar_battle_resolve_inventory($pdo,$pending['trainerId'],$pending['inventoryId'],$units);
        }
    }
    if (($pending['kind'] ?? '') === 'deploy') {
        if (!$source || $source['trainerId'] !== $pending['trainerId']) throw new DomainException('Schieramento non disponibile.');
        pokelar_battle_require_ability($state,$pending['deployPokemonId']);
        [$pokemon,$existing] = pokelar_battle_deploy_candidate($pdo,$state['participants'],$pending['trainerId'],$pending['deployPokemonId'],$state,$scope);
        if($existing!==null&&$state['participants'][$existing]['team']!==$source['team'])
            throw new DomainException('Pokémon non disponibile nello schieramento.');
        $entering = $existing ?? pokelar_battle_participant_key();
        if ($existing === null) {
            $state['participants'][$entering] = pokelar_battle_participant($entering,$pokemon,'pokemon',$source['team'],false,true);
        }
        $state['participants'][$entering]['active'] = true;
        $state['participants'][$entering]['readyRound'] = $state['round'] + 1;
        pokelar_battle_validate_official_lineup($state);
        $cost = pokelar_battle_lineup_cost($state,(int) $source['trainerId'],1);
        $entry['details']['locationEntries'][]=['key'=>$entering];
        if(isset($pending['lineupOperations'])){
            if($cost!==($entry['actionCharges'][0]['cost']??0))throw new DomainException('Quota formazione non coerente.');
            return $entry;
        }
        if ($cost) {
            $entry['key'] = pokelar_battle_trainer_action_key($state,$source);
            if (pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$entry['key']) + $cost - 1 > pokelar_action_limit($state,$entry['key'])) {
                throw new DomainException('L’Allenatore ha esaurito le azioni per schierare il Pokémon.');
            }
        }
        $entry['actionCost'] = $cost;
        $entry['countsAction'] = $cost > 0;
        return $entry;
    }
    if (!empty($pending['module']) && ($state['moduleRules'][$pending['module']] ?? 'approval') !== 'blocked') {
        $owner = $pending['trainerId'];
        if($pending['module']==='DEX'){
            pokelar_battle_grant_dex($state,(int)$owner,$pending['targets'][0],$pending['dexIdentity']);
            $entry['details']['effectMessages'][]='Scansione DEX autorizzata per il bersaglio fino a fine lotta o revoca.';
            return $entry;
        }
        $state['moduleGrants'][$owner] = array_values(array_unique([...($state['moduleGrants'][$owner] ?? []),$pending['module']]));
    }


    $victim = is_string($target) ? ($state['participants'][$target] ?? null) : null;
    if ($defended) {
        $response = $pending['responsesByTarget'][$target];
        $entry['details']['defense'] = $response['kind'];
        if ($response['kind'] !== 'evade' && $source && $victim) {
            $previous = (int) ($pending['clashDamageApplied'] ?? 0);
            $attack = pokelar_battle_clash_impact($pdo,$state,$source,$victim,$pending['move'],0,($body['absorbHealing'] ?? true) === true,($body['contactDice'] ?? false) === true,$scope);
            $counterMove = $response['move'] ?? ['type'=>$response['moveType'] ?? '',
                'category'=>$response['kind'] === 'clash' ? 'physical' : 'special'];
            $counter = pokelar_battle_clash_impact($pdo,$state,$victim,$source,$counterMove,$previous,($body['counterAbsorbHealing'] ?? true) === true,($body['counterContactDice'] ?? false) === true,$scope);
            $entry['applied'] = $attack['applied'];
            if ($counter['damage'] > $previous) {
                $entry['details']['attackerClash'] = $counter['applied'];
                if (isset($state['pending'][$id])) $state['pending'][$id]['clashDamageApplied'] = $counter['damage'];
            }
            $entry['details']['effectMessages'] = [...$attack['effects'],...$counter['effects']];
        }
        return $entry;
    }
    $moveRules = $move ? pokelar_item_move_rules(pokelar_battle_move_rules($pdo,$pending['move'] ?? []),$pending['move'] ?? [],!empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []) : []) : [];
    $hostile = $source && $victim && $source['team'] !== $victim['team'];
    $attackCard = $move && !empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []) : [];
    $vulnerability=$move && $victim ? pokelar_battle_charge_access($state,$victim,$moveRules) : false;
    $ignores = $vulnerability || ($move && pokelar_battle_bypasses_protection($attackCard,$pending['move'],$moveRules,$hostile));
    $breaker = $hostile && pokelar_battle_breaks_effects($attackCard);
    if ($move && $hostile && pokelar_battle_is_support($pending['move']) && !empty($pending['v6Reflector'])) {
        $reflector=$state['participants'][$pending['v6Reflector']] ?? [];
        $side=in_array(pokelar_slug($moveRules['target'] ?? ''),['lato-avversario-del-campo','opposing-side'],true);
        if (!empty($reflector['active']) && ($reflector['key']===$victim['key'] || $side && $reflector['team']===$victim['team'])) {
            [$source,$victim]=[$reflector,$source];
            $target=$victim['key'];
            $entry['details']['ability']='Magivelo';
            if (isset($state['pending'][$id])) {
                $state['pending'][$id]['v6Reflected']=true;
                unset($state['pending'][$id]['v6Reflector']);
            }
        }
    }
    if (pokelar_battle_closeout_mode($moveRules,'closeoutPool')==='targetMax' && !empty($state['closeout'][$victim['pokemonId'] ?? 0]['ruination'])) {
        $entry['details']['effectMessages'][]='Rovina ha già colpito il bersaglio in questa lotta.';
        return $entry;
    }
    if ($move && $hostile && !$ignores && pokelar_battle_v6_move($moveRules)!=='snatch' && ($protection = pokelar_battle_field_protection($state,$victim,$attackCard,$pending['move'],$moveRules,'effect')) !== null) {
        $entry['details']['effectMessages'][] = $protection . ' impedisce l’effetto.';
        return $entry;
    }
    $recordedShield=$stagedDamage['details']['contactShield'] ?? null;
    if ($recordedShield && $victim) {
        $activeShield=$state['combatEffects'][$victim['key']]['profileShield'] ?? [];
        if (($activeShield['contactId'] ?? null)!==$recordedShield['id']) {
            $stagedDamage['details']['shieldReduction']=$recordedShield['otherReduction'];
        } elseif ($hostile && !$ignores && !empty($source['pokemonId']) && !empty($victim['pokemonId'])) {
            $counter=pokelar_battle_catalog_shield_contact($pdo,$state,$source,$victim,$pending['move'],$moveRules,$attackCard,$profileRoller);
            if ($counter) $entry['details']['shieldContact']=$counter;
        }
    }
    if ($victim && !empty($victim['pokemonId']) && pokelar_battle_closeout_mode($moveRules,'closeoutHit')==='futureSight' && $stagedDamage) {
        $idTarget=$victim['pokemonId'];
        $state['closeoutDelayed'][]=['round'=>$state['round']+1,'target'=>$victim['key'],'team'=>$victim['team'],'id'=>$idTarget,
            'damage'=>pokelar_battle_normalize_staged_damage($stagedDamage)['damage'],'name'=>$moveRules['name_it'],
            'lethal'=>pokelar_battle_has_move_property($moveRules,'letale','lethal')];
        $entry['details']['effectMessages'][]='Danno programmato per il prossimo round.';
        return $entry;
    }
    if ($move && $hostile && !$ignores && pokelar_battle_v6_move($moveRules)!=='snatch' && ($decoy = pokelar_battle_substitute_key($state,$victim)) !== null) {
        $damage = $stagedDamage ? pokelar_battle_normalize_staged_damage($stagedDamage)['damage'] : 0;
        if (($moveRules['slug'] ?? '') !== 'sonic-boom' && !empty($body['holdBackDamage'])) $damage = intdiv($damage,2);
        $entry['details']['substitute'] = pokelar_battle_damage_substitute($state,$decoy,$damage);
        $entry['details']['effectMessages'][] = 'L’effetto raggiunge il Sostituto.';
        return $entry;
    }
    $v6=pokelar_battle_v6_move($moveRules);
    if ($v6==='magic-coat' && $source && $victim) {
        $parent=$pending['reactionTo'] ?? '';
        if (isset($state['pending'][$parent]) && empty($state['pending'][$parent]['v6Reflector']) && empty($state['pending'][$parent]['v6Reflected'])) {
            $state['pending'][$parent]['v6Reflector']=$source['key'];
            $entry['details']['v6']='Magivelo pronto';
        }
        return $entry;
    }
    if ($move && !$breaker && $source && $victim && pokelar_battle_is_support($pending['move']) && $hostile &&
        ($entry['details']['ability'] ?? '')!=='Magivelo') {
        $card = empty($victim['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? []);
        $side = pokelar_slug((string) ($moveRules['target'] ?? '')) === 'lato-avversario-del-campo';
        if (pokelar_battle_has_ability($card,'magic-bounce','magispecchio') ||
            ($side && pokelar_battle_team_protected_in_scope($pdo,$state,$victim,$scope,'magic-bounce','magispecchio'))) {
            [$source,$victim] = [$victim,$source];
            $target = $victim['key'];
            $entry['details']['ability'] = 'Magispecchio';
        }
    }
    $shield = $move && !pokelar_battle_pierces_layer($moveRules,'shield') ? pokelar_battle_active_shield($state,$pending,$target,$moveRules) : null;
    if ($move && $victim && !$ignores && pokelar_battle_profile_shield($state,$victim['key'],$pending['move'],$moveRules)['negate']) $body['skipAdditionalEffects']=true;
    if ($ignores) $shield = null;
    if ($move && !$breaker && pokelar_battle_is_support($pending['move']) && !empty($victim['pokemonId']) &&
        pokelar_battle_has_move_property($moveRules,'sonora','sound','sound-based')) {
        $card = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? [];
        $attackerCard = !empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []) : [];
        $immunity = null;
        if (pokelar_battle_attack_effect($pending['move'],$card,$attackerCard,$immunity,$moveRules) === null) {
            $entry['details']['ability'] = $immunity;
            return $entry;
        }
    }
    if ($move && !$breaker && $source && $victim && $source['team'] !== $victim['team'] &&
        in_array($moveRules['slug'] ?? '',['taunt','torment','spite','attract','disable','encore','heal-block'],true) &&
        pokelar_battle_team_protected_in_scope($pdo,$state,$victim,$scope,'aroma-veil','aromavelo')) {
        $entry['details']['ability'] = 'Aromavelo';
        return $entry;
    }
    if ($move && $source && $victim && !$shield && $source['key'] !== $victim['key'] &&
        pokelar_battle_is_support($pending['move']) && !empty($victim['pokemonId'])) {
        $receiver = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? [];
        $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
        $typeMove = pokelar_battle_effective_move($state,$pending['move'],$moveRules,$attacker);
        $boost = pokelar_battle_draw_in_boost($state,$victim,$receiver,$typeMove);
        if ($boost) $entry['details']['effectMessages'][] = $boost;
    }
    if (!empty($pending['move']['sheerForce'])) $body['skipAdditionalEffects'] = true;
    if ($move && $source && $victim && !pokelar_battle_item_move_managed($moveRules)) {
        $itemMove = $moveRules['slug'] ?? '';
        $againstVictim = in_array($itemMove,['covet','thief','knock-off','trick','switcheroo','corrosive-gas','bug-bite','pluck'],true);
        $againstSource = in_array($itemMove,['trick','switcheroo','bestow','fling'],true);
        $holders = array_merge($againstVictim ? [$victim] : [],$againstSource ? [$source] : []);
        foreach ($holders as $holder) {
            if (empty($holder['pokemonId'])) continue;
            $card = pokelar_battle_card($pdo,$state,$holder['pokemonId'],$scope) ?? [];
            if (pokelar_battle_held_item($card) && pokelar_battle_has_ability($card,'sticky-hold','antifurto')) {
                $body['skipAdditionalEffects'] = true;
                $entry['details']['effectMessages'][] = 'Antifurto · lo strumento tenuto resta al suo posto';
                break;
            }
        }
    }
    if (!empty($body['applyOblivious']) && $move && $source && $victim && !empty($victim['pokemonId']) && $source['team'] !== $victim['team']) {
        $card = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope) ?? [];
        $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
        if (!pokelar_battle_has_ability($card,'oblivious','indifferenza') || pokelar_battle_breaks_effects($attacker)) {
            throw new DomainException('Indifferenza non si applica al bersaglio.');
        }
        $body['skipAdditionalEffects'] = true;
        $entry['details']['effectMessages'][] = 'Indifferenza · effetto sui sentimenti annullato dal Master';
    }
    if ($move && $source && $victim && pokelar_battle_infatuated($state,$source['key'],$victim['key'])) {
        $body['holdBackDamage'] = true;
        $body['skipAdditionalEffects'] = true;
    }
    $healer = $move && !empty($source['pokemonId']) ? (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []) : [];
    $directHeal = $move && !$shield ? pokelar_battle_mechanic_heal($moveRules,$state,$healer) : null;
    $moveHealing = $move && !$shield ? pokelar_battle_move_healing($state,$moveRules,$healer) : null;
    $activateHeal = $moveHealing !== null && !empty($body['activateHealing']);
    if ($victim && empty($victim['pokemonId']) && $move) {
        // Q3: do not run Pokemon-only status, item, transformation, delayed
        // damage or species hooks on a human. Record the actual move effect
        // for the Master without inventing a persistent human status.
        $vitals=pokelar_battle_vitals($pdo,$victim,true,$state,$scope);
        if(!$vitals)throw new DomainException('Allenatore non disponibile.');
        $damage=$stagedDamage?pokelar_battle_normalize_staged_damage($stagedDamage)['damage']:0;
        if(!empty($body['holdBackDamage'])&&($moveRules['slug']??'')!=='sonic-boom')$damage=intdiv($damage,2);
        if(isset($stagedDamage['details']['maxDirectDamage']))$damage=min($damage,$stagedDamage['details']['maxDirectDamage']);
        $after=max(0,$vitals['hpCurrent']-$damage);
        if($stagedDamage)pokelar_battle_write_vitals($pdo,$state,$victim,$after,null,$scope);
        $entry['applied']=['before'=>$vitals['hpCurrent'],'after'=>$after,'delta'=>$after-$vitals['hpCurrent']];
        $entry['details']=($entry['details'] ?? [])+($stagedDamage['details']??[]);
        $entry['details']['damage']=$damage;
        $entry['details']['humanTarget']=true;
        $entry['details']['effectMessages'][]='Allenatore · effetti aggiuntivi e condizioni da valutare dal Master.';
        $description=pokelar_battle_text($moveRules['effect_description']??'',2000);
        if($description!=='')$entry['details']['humanManualEffect']=$description;
        return $entry;
    }
    if ($activateHeal && isset($pending['v6StolenHeal'])) {
        $thief=$state['participants'][$pending['v6StolenHeal']] ?? [];
        if (!empty($thief['active'])) $victim=$thief;
    }
    if ((!$victim || !$victim['pokemonId']) && ($stagedDamage || $usedRule || $activateHeal || isset($body['damageRoll']) || isset($body['damage']) || isset($body['heal']))) {
        throw new DomainException('Seleziona il Pokémon che riceve il danno o la cura.');
    }
    if ($victim && $victim['pokemonId'] && ($stagedDamage || $usedRule || $activateHeal || isset($body['damageRoll']) || isset($body['damage']) || isset($body['heal']))) {
        $damage = isset($body['damage']) ? pokelar_battle_int($body['damage'],0,999) : 0;
        if (isset($body['damageRoll'])) {
            if (!is_array($body['damageRoll'])) throw new DomainException('Tiro di danno non valido.');
            $staged = pokelar_battle_damage($pdo, $victim, $pending['move'] ?? [], $body['damageRoll'], $body, $state, $source);
            $damage = $staged['damage'];
            $entry['details'] = array_merge($entry['details'] ?? [], $staged['details']);
        }
        if ($stagedDamage) {
            $stagedDamage = pokelar_battle_normalize_staged_damage($stagedDamage);
            $damage = $stagedDamage['damage'];
            $entry['details'] = array_merge($entry['details'] ?? [], $stagedDamage['details']);
        }
        $heal = !$shield && isset($body['heal']) && !pokelar_battle_mechanics($moveRules,'drain') ? pokelar_battle_int($body['heal'],0,999) : 0;
        $targetCard = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
        if (!$targetCard) throw new DomainException('Bersaglio non disponibile.');
        if (($moveRules['slug'] ?? '') !== 'sonic-boom' && (!empty($entry['details']['allyProtection']) || ($move && $source &&
            $source['key'] !== $victim['key'] && $source['team'] === $victim['team'] &&
            pokelar_battle_has_ability($targetCard,'telepathy','telepatia')))) $damage = 0;
        if ($damage && !$move) {
            $damageSource = ($pending['kind'] ?? '') === 'held' ? 'indirect' : ($body['damageSource'] ?? null);
            if (!pokelar_battle_manual_damage_allowed($targetCard,$damageSource)) {
                $damage = 0;
                $entry['details']['effectMessages'][] = 'L’abilità del bersaglio blocca questa fonte di danno.';
            }
        }
        if (($moveRules['slug'] ?? '') !== 'sonic-boom' && !empty($body['holdBackDamage'])) $damage = intdiv($damage,2);
        if (!empty($usedRule['healingUnits'])) $heal = $pending['quantity'];
        if (($medicine['kind'] ?? '') === 'potion') {
            $wounds = pokelar_battle_wounds($pdo,$state,$victim);
            $locked = isset($state['battleForms'][$victim['pokemonId']]['mega']) ? 0 : pokelar_battle_locked_wounds($pdo,$victim['pokemonId']);
            $ko = $targetCard['hpCurrent'] === 0;
            $prior = $state['combatEffects'][$victim['key']]['potionTreatment'] ??
                $targetCard['battleProfile']['potionStabilization']['treatment'] ?? ['normal'=>0,'lethal'=>0];
            $missing = $targetCard['hpMax']-$targetCard['hpCurrent']-($ko ? $prior['normal']+$prior['lethal'] : 0);
            $treatment = pokelar_potion_wound_treatment($missing,$wounds['lethal'],$locked,
                max(0,3-($state['healing'][$victim['key']] ?? 0)),$pending['quantity']);
            $heal = array_sum($treatment);
            $state['combatEffects'][$victim['key']]['lethalHp'] = max(0,
                ($state['combatEffects'][$victim['key']]['lethalHp'] ?? max(0,$wounds['lethal']-$locked))-$treatment['lethal']);
            if ($ko) {
                $hour = pokelar_battle_campaign_hour($pdo);
                pokelar_battle_stabilize($state,$victim,$hour);
                foreach ($treatment as $kind=>$value) $prior[$kind] += $value;
                $state['combatEffects'][$victim['key']]['potionTreatment'] = $prior;
                $untreatedLethal = max(0,$wounds['lethal']-$locked-$treatment['lethal']);
                pokelar_record_potion_stabilization($pdo,$victim['pokemonId'],$hour,$prior,$untreatedLethal);
                $state['healing'][$victim['key']] = ($state['healing'][$victim['key']] ?? 0)+$heal;
                $entry['applied'] = ['before'=>0,'after'=>0,'delta'=>0];
                $entry['details']['woundTreatment'] = $treatment;
                $entry['details']['itemMessages'][] = 'Ferite stabilizzate – il Pokémon rimane svenuto.';
                $entry['details']['effectMessages'][] = 'Ferite stabilizzate – il Pokémon rimane svenuto.';
                return $entry;
            }
        }
        $conditions = $targetCard ? pokelar_battle_statuses((string) $targetCard['statusCondition']) : [];
        if (!empty($usedRule['revive'])) {
            if (($targetCard['hpCurrent'] ?? 0) !== 0) throw new DomainException('Il Revitalizzante serve a un Pokémon svenuto.');
            $heal = 1;
        }
        if (!empty($usedRule['full'])) $heal = $targetCard['hpCurrent']>0 || !empty($usedRule['revive'])
            ? max(0,$targetCard['hpMax'] - $targetCard['hpCurrent']) : 0;
        if (!$move && $heal && ($pending['kind'] ?? '') === 'item' && !$usedRule && empty($body['consume'])) {
            throw new DomainException('Registra le unità dello strumento curativo.');
        }
        if (!empty($usedRule['conditions']) || !empty($usedRule['allConditions'])) {
            $remaining = array_filter($conditions,static fn(string $condition): bool =>
                !in_array(pokelar_battle_status_key($condition),$usedRule['conditions'] ?? POKELAR_V6_AILMENTS,true));
            pokelar_battle_apply_status($pdo,$state,$victim['key'],$targetCard,implode(', ',$remaining));
        }
        if ($moveHealing !== null) {
            $heal = $activateHeal ? $moveHealing : 0;
            if ($activateHeal && $source) {
                if ($directHeal) {
                    pokelar_battle_validate_move_targets($state,$source,$pending['originalTargets'] ?? $pending['targets'],(string)($moveRules['target'] ?? ''));
                    if ($targetCard['hpCurrent'] <= 0 || ($healer['hpCurrent'] ?? 0) <= 0) {
                        throw new DomainException('Una mossa di cura non risveglia un Pokémon svenuto.');
                    }
                    if (($directHeal['onActivationCondition'] ?? '') === 'sleep' &&
                        (pokelar_battle_new_condition_blocked($state,$healer,'sleep') ||
                        pokelar_battle_team_protected_in_scope($pdo,$state,$source,$scope,'sweet-veil','dolcevelo'))) {
                        throw new DomainException('La mossa richiede che il Pokémon possa addormentarsi.');
                    }
                }
                $vitals = pokelar_battle_vitals($pdo,$source,true,$state,$scope);
                if (!$vitals || $vitals['willCurrent'] < 1) throw new DomainException('La mossa richiede 1 punto Volontà per curare.');
                $will = $vitals['willCurrent'] - 1;
                pokelar_battle_write_vitals($pdo,$state,$source,null,$will,$scope);
                $state['will'][$source['key']]['spentLast'] = $will === 0;
                $entry['details']['healingWill'] = 1;
                if ($heal === -1) $heal = max(0,$targetCard['hpMax']-$targetCard['hpCurrent']);
                if ($directHeal ? $directHeal['healClass'] === 'complete' : ($moveHealing === -1 || $heal === 5)) $usedRule['full'] = true;
                if ($directHeal) {
                    $missing = max(0,$targetCard['hpMax']-$targetCard['hpCurrent']);
                    $lethalHp = min($missing,$state['combatEffects'][$victim['key']]['lethalHp'] ?? 0);
                    // Basic/minor heals restore regular wounds; complete heals also restore lethal wounds.
                    $heal = min($heal,$missing-(empty($usedRule['full']) ? $lethalHp : 0));
                    if (($directHeal['onActivationCondition'] ?? '') === 'sleep') {
                        $entry['details']['additionalStatus'] = pokelar_battle_edit_condition($pdo,$state,$source,
                            ['condition'=>'sleep'],(string)$moveRules['name_it'],$source['key']);
                    }
                }
                foreach (pokelar_battle_mechanics($moveRules,'groundVulnerability') as $ground) {
                    if ($directHeal || empty($ground['requiresHealingActivation']) || $heal > 0) {
                        $state['combatEffects'][$source['key']]['groundVulnerableUntil'] = $state['round'] + max(0,(int)($ground['rounds'] ?? 1)) - 1;
                    }
                }
            }
        }
        $hitImmunity = $stagedDamage['details']['abilityImmunity'] ?? null;
        if (pokelar_battle_absorbs_damage($hitImmunity) && ($body['absorbHealing'] ?? true) === true) $heal = max(1,$heal);
        if ($move && ($moveRules['slug'] ?? '') !== 'sonic-boom' && !pokelar_battle_is_support($pending['move']) && $damage > 0 && !$breaker && empty($stagedDamage['details']['moldBreaker']) &&
            empty($state['combatEffects'][$victim['key']]['disguise']) &&
            pokelar_battle_has_ability($targetCard,'disguise','fantasmanto')) {
            $damage = 0;
            $state['combatEffects'][$victim['key']]['disguise'] = true;
            $entry['details']['ability'] = 'Fantasmanto';
        }
        if ($heal>0) $heal=min($heal,pokelar_battle_hp_room($pdo,$state,$victim,$targetCard,$scope));
        if ($heal > 0 && empty($usedRule['full'])) {
            $prior = $state['healing'][$victim['key']] ?? 0;
            $heal = min($heal,max(0,3-$prior),max(0,($targetCard['hpMax'] ?? 0)-($targetCard['hpCurrent'] ?? 0)));
            if (!$directHeal) $state['healing'][$victim['key']] = $prior+$heal;
        }
        $floor=pokelar_battle_mechanics($moveRules,'damageHpFloor')[0]['minimum'] ?? 0;
        if ($floor) $damage=min($damage,max(0,$targetCard['hpCurrent']-$floor));
        if ($move && ($moveRules['slug'] ?? '') !== 'sonic-boom' && $source && $source['key'] !== $victim['key'] && $damage > 0 &&
            empty($state['combatEffects'][$victim['key']]['sturdy']) &&
            pokelar_battle_has_ability($targetCard,'sturdy','vigore')) {
            $vitals = pokelar_battle_vitals($pdo,$victim,true,$state,$scope);
            if ($vitals && $vitals['hpCurrent'] > 0 && $damage - $heal >= $vitals['hpCurrent']) {
                $damage = $vitals['hpCurrent'] + $heal - 1;
                $state['combatEffects'][$victim['key']]['sturdy'] = true;
                $entry['details']['ability'] = 'Vigore · resta a 1 PS';
            }
        }
        if (!empty($entry['details']['abilityDamageAdjustments']['Sorveglianza']) && $source) {
            $state['combatEffects'][$source['key']]['stakeoutUsed'][$victim['key']] = $state['combatEffects'][$victim['key']]['switchGeneration'];
        }
        $endure=$state['closeout'][$victim['pokemonId']]['endure'] ?? [];
        $turn=$state['turnSequence'] ?? 0;
        if ($move && ($moveRules['slug'] ?? '') !== 'sonic-boom' && ($endure['round'] ?? 0)===$state['round'] && ($endure['consumedTurn'] ?? null)!==$turn &&
            $targetCard['hpCurrent']>0 && $damage-$heal >= $targetCard['hpCurrent']) {
            $damage=$targetCard['hpCurrent']+$heal-1;
            $state['closeout'][$victim['pokemonId']]['endure']['consumedTurn']=$turn;
        }
        if ($move && $hostile && $damage>0 && $targetCard['hpCurrent']>$damage &&
            ($impactEffect['rageRound'] ?? 0)===$state['round']) {
            pokelar_battle_stat_move($pdo,$state,['name_it'=>'Ira'],$victim,$victim,['str',1,true,'Forza',0],$profileRoller,3,$scope);
        }
        if ($move && !empty($source['pokemonId']) && isset($stagedDamage['details']['damageRoll']['pool'])) {
            if ($damage>0) $state['closeout'][$victim['pokemonId']]['lastIncomingType']=pokelar_type_key((string)
                (pokelar_battle_effective_move($state,$pending['move'],$moveRules,$attackCard)['type'] ?? ''));
            $state['closeout'][$victim['pokemonId']]['incoming'][$source['pokemonId']]=[
                'pool'=>$stagedDamage['details']['damageRoll']['pool'],
                'special'=>in_array(pokelar_slug($pending['move']['category'] ?? ''),['special','speciale'],true),
            ];
        }
        $impactEffect=$state['closeout'][$victim['pokemonId']] ?? [];
        if ($move && ($moveRules['slug'] ?? '') !== 'sonic-boom' && !$shield && $hostile && !empty($impactEffect['glaive']) && ($stagedDamage['details']['effect'] ?? null)!==null) {
            $damage*=2;
            unset($state['closeout'][$victim['pokemonId']]['glaive']);
        }
        if (isset($stagedDamage['details']['maxDirectDamage'])) $damage=min($damage,$stagedDamage['details']['maxDirectDamage']);
        if (pokelar_battle_closeout_mode($moveRules,'closeoutPool')==='targetMax' && ($stagedDamage['details']['effect'] ?? null)!==null) $state['closeout'][$victim['pokemonId']]['ruination']=true;
        $entry['details']['damage'] = $damage;
        $entry['details']['healing'] = $heal;
        $lethal = $move && empty($body['holdBackDamage']) && (in_array($v6,['shadow-force','electro-shot','magma-storm'],true) ||
            pokelar_battle_has_move_property($moveRules,'letale','lethal'));
        $directEffect = $move && $damage > 0 && empty($pending['move']['typelessManeuver']) && !pokelar_battle_is_support($pending['move']) ?
            ($stagedDamage['details']['effect'] ?? ($stagedDamage ? null : 0)) : null;
        $entry['applied'] = pokelar_battle_apply_hp($pdo,$victim['pokemonId'],$heal-$damage,$state,true,$lethal,$v6==='shadow-force',$floor,$directEffect,$scope);
        if ($medicineDay !== null) {
            $expiry = pokelar_campaign_record_heal_block($pdo,$pending['trainerId'],$victim['pokemonId'],$stockRow,
                substr(hash('sha256','battle:'.$battleId.':'.$id),0,36),$medicineDay);
            $entry['details']['itemMessages'][] = pokelar_campaign_heal_block_message($expiry);
            $entry['details']['effectMessages'][] = pokelar_campaign_heal_block_message($expiry);
        }
        $heldMessages = $entry['applied']['heldEffects'] ?? $entry['applied']['redirected']['heldEffects'] ?? [];
        if ($heldMessages) $entry['details']['effectMessages'] = [...($entry['details']['effectMessages'] ?? []),...$heldMessages];
        if ($move && $source && $hostile && !empty($source['pokemonId']) && $entry['applied']['before']>0 && $entry['applied']['after']===0 &&
            ($impactEffect['destiny'] ?? 0)===$state['round']) {
            $entry['details']['destinyBond']=pokelar_battle_closeout_sacrifice($pdo,$state,$source,$scope);
        }
        if ($move && $source && $hostile && !empty($source['pokemonId']) && !empty($state['closeout'][$victim['pokemonId']]['heldMove'])) {
            pokelar_battle_closeout_trigger($pdo,$state,$source,$victim,$pending,$moveRules,max(0,-$entry['applied']['delta']));
        }
        if ($move && $source && ($entry['applied']['delta'] ?? 0)<0) $state['combatEffects'][$victim['key']]['damageThisTurn'][$source['pokemonId']]=['round'=>$state['round'],'turn'=>$state['turnSequence'] ?? 0];
        if ($move && $source && ($entry['applied']['delta'] ?? 0)<0) $entry['details']['chargingTarget']=pokelar_battle_charge_on_hit($pdo,$state,$source,$victim,$pending['move'],$moveRules);
        if ($directHeal && $activateHeal) {
            $actual = max(0,$entry['applied']['delta']);
            $total = ($state['healing'][$victim['key']] ?? 0)+$actual;
            // A complete activation consumes the ordinary allowance even when fewer than 3 HP were missing.
            $state['healing'][$victim['key']] = empty($usedRule['full']) ? $total : max(3,$total);
            $entry['details']['healing'] = $actual;
        }
        if($move && !$shield && $source && empty($body['skipAdditionalEffects']) &&
            ($stagedDamage['details']['effect'] ?? null)!==null && empty($stagedDamage['details']['allyProtection'])) {
            $ongoingMessage=pokelar_battle_ongoing_hit($state,$moveRules,$source,$victim);
            if($ongoingMessage!=='') $entry['details']['ongoingDamage']=$ongoingMessage;
        }
        if ($move && !$shield && $source && $source['key'] !== $victim['key'] && !empty($source['pokemonId']) &&
            (!$stagedDamage || $stagedDamage['details']['effect'] !== null || $hitImmunity !== null)) {
            $attackerCard = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
            $hitMove = pokelar_battle_effective_move($state,$pending['move'],$moveRules,$attackerCard);
            $hitAbilities = pokelar_battle_on_hit_abilities($pdo,$state,$source,$victim,$attackerCard,$targetCard,$hitMove,
                $entry['applied'],(int) ($stagedDamage['details']['poolModifiers']['critical'] ??
                    pokelar_battle_damage_bonuses($hitMove,$moveRules,$attackerCard,$pending['roll'])['critical']),$hitImmunity,$moveRules,
                ($body['contactDice'] ?? false) === true,$scope);
            if ($hitImmunity===null) $hitAbilities=[...$hitAbilities,...pokelar_item_held_on_hit($pdo,$state,$source,$victim,$attackerCard,$targetCard,$hitMove,$moveRules,$entry['applied'])];
            if ($hitAbilities) $entry['details']['effectMessages'] = [...($entry['details']['effectMessages'] ?? []),...$hitAbilities];
            $damageDealt = max(0,-$entry['applied']['delta']);
            $drain = pokelar_battle_mechanics($moveRules,'drain')[0] ?? null;
            $drainsTarget = $drain ? (($drain['targetSelection'] ?? '') !== 'one_resolved_target' ||
                (($pending['drainTarget'] ?? null) === $victim['key'] && empty($pending['drainApplied']))) :
                (($moveRules['slug'] ?? '') !== 'parabolic-charge' || (!empty($body['drainTarget']) && empty($pending['drainTarget'])));
            if (!$drain && ($moveRules['slug'] ?? '') === 'parabolic-charge' && $drainsTarget && isset($state['pending'][$id])) {
                $state['pending'][$id]['drainTarget'] = $victim['key'];
            }
            $ooze = $drainsTarget && $source['team'] !== $victim['team'] ?
                pokelar_battle_liquid_ooze($pdo,$state,$source,$targetCard,$moveRules,$damageDealt,$scope) : null;
            if ($drain && $drainsTarget && $damageDealt > 0 && $source['pokemonId']) {
                if (isset($state['pending'][$id])) $state['pending'][$id]['drainApplied'] = true;
                $amount = intdiv($damageDealt,2);
                if ($ooze === null) {
                    $card = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
                    $missing = max(0,($card['hpMax'] ?? 0)-($card['hpCurrent'] ?? 0));
                    $normal = $missing-min($missing,$state['combatEffects'][$source['key']]['lethalHp'] ?? 0);
                    $amount = ($card['hpCurrent'] ?? 0) <= 0 ? 0 : min($amount,max(0,3-($state['healing'][$source['key']] ?? 0)),$normal);
                    if ($amount) {
                        $entry['details']['drain'] = pokelar_battle_apply_hp($pdo,$source['pokemonId'],$amount,$state);
                        $state['healing'][$source['key']] = ($state['healing'][$source['key']] ?? 0)+$entry['details']['drain']['delta'];
                    }
                }
            }
            if ($ooze !== null) {
                $entry['details']['effectMessages'][] = 'Melma · la cura diventa danno';
                $entry['details']['liquidOoze'] = $ooze;
            }
            if ($entry['applied']['after'] === 0) pokelar_battle_sync_gas($pdo,$state,$scope);
        }
        // Recoil depends on the damage roll even when a shield absorbs the hit.
        if ($move && $source && $source['key'] !== $victim['key'] && !empty($source['pokemonId']) &&
            ($entry['details']['effect'] ?? null) !== null) {
            $attackerCard = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
            $recoilSuccesses = (int) ($entry['details']['damageRoll']['successes'] ?? 0);
            if ($recoilSuccesses > 0 && pokelar_battle_has_move_property($moveRules,'contraccolpo','recoil') &&
                !pokelar_battle_has_ability($attackerCard,'rock-head','testadura','magic-guard','magicscudo','wonder-guard','magidifesa')) {
                $recoil = pokelar_battle_roll(['mode'=>'digital','pool'=>min(100,$recoilSuccesses),'formula'=>'Contraccolpo']);
                $entry['details']['recoil'] = $recoil;
                if ($recoil['successes']) $entry['details']['recoilDamage'] = pokelar_battle_apply_hp($pdo,$source['pokemonId'],-$recoil['successes'],$state);
            }
        }
    }
    if ($shield) {
        $entry['details']['shield'] = $shield;
        unset($state['combatEffects'][$target]['shield']);
    }
    if (($stagedDamage['details']['abilityImmunity'] ?? null) === 'Fuocardore' && $victim) {
        $state['combatEffects'][$victim['key']]['flashFire'] = true;
    }
    if ($move && $victim && !empty($victim['pokemonId']) && isset($state['closeout'][$victim['pokemonId']]['venomDrench'])) {
        $fresh=pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
        if ($fresh) pokelar_battle_closeout_venom($pdo,$state,$victim,$fresh);
    }
    if ($move && !empty($source['pokemonId']) && $victim && !empty($pending['move']['id']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null)!==null)) {
        $state['closeout'][$source['pokemonId']]['successful'][$pending['move']['id']]=true;
    }
    if ($move && $source && $victim && !$shield && empty($body['skipAdditionalEffects']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null) !== null)) {
        if (!empty($source['pokemonId']) && !empty($victim['pokemonId']) && empty($stagedDamage['details']['allyProtection'])) {
            pokelar_battle_v6_apply($pdo,$state,$pending,$moveRules,$source,$victim,$body,$entry,$profileRoller);
            if (pokelar_battle_closeout_mode($moveRules,'closeoutHit')==='encore' &&
                !pokelar_battle_closeout_encore($pdo,$state,$battleId,$victim)) {
                $entry['details']['effectMessages'][]='Ripeti fallisce: il bersaglio non ha una sequenza precedente.';
            }
            if (pokelar_battle_closeout_mode($moveRules,'closeoutHit')==='upperHand' &&
                !empty($state['pending'][$pending['reactionTo'] ?? '']['reactionTo'])) {
                pokelar_battle_extra_status($pdo,$state,$pending['move'],$victim,$source,['Tentennamento',0],$profileRoller,$moveRules);
            }
            $messages=[...pokelar_battle_extension_apply($pdo,$state,$moveRules,$source,$victim),
                ...pokelar_battle_catalog_apply($pdo,$state,$pending,$moveRules,$source,$victim),
                ...pokelar_battle_closeout_apply($pdo,$state,$moveRules,$source,$victim,$profileRoller)];
            if ($messages) $entry['details']['effectMessages']=[...($entry['details']['effectMessages'] ?? []),...$messages];
        }
        $effect = pokelar_battle_field_apply($pdo,$state,$pending,$moveRules,$source,$victim,$body['fieldChoices'] ?? []);
        $legacyEffect = pokelar_battle_apply_move_effect($state,$pending,$moveRules,$source,$victim);
        $effect ??= $legacyEffect;
        if ($effect !== null) $entry['details']['moveEffect'] = $effect;
        if ($source['key'] !== $victim['key'] && in_array($moveRules['slug'] ?? '',['attract','disable'],true)) {
            $card = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
            $condition = $moveRules['slug'] === 'attract' ? 'attraction' : 'disable';
            $last = $state['lastMove'][$victim['key']] ?? null;
            if ($card && $card['hpCurrent'] > 0 && ($breaker || (!pokelar_battle_new_condition_blocked($state,$card,$condition) &&
                !pokelar_battle_ally_status_blocked($pdo,$state,$victim,$source,$condition,$scope))) &&
                ($condition === 'attraction' || ($last && array_filter($card['moves'],static fn(array $move): bool =>
                    $move['id'] === $last && $move['isLearned'])))) {
                $change = pokelar_battle_edit_condition($pdo,$state,$victim,
                    ['condition'=>$condition,'loved'=>$source['key'],'moveId'=>$last],$moveRules['name_it'],$source['key'],$breaker);
                $entry['details']['moveEffect'] = $change['label'];
            }
        }
    }
    if ($move && !$shield && !empty($pending['move']['moveId']) && $victim && !empty($victim['pokemonId']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null) !== null) && (empty($body['skipAdditionalEffects']) || ($moveRules['slug'] ?? '') === 'rest') &&
        (($moveRules['slug'] ?? '') !== 'rest' || ($activateHeal && !$directHeal))) {
        if (!empty($moveRules['addedProfile']) && $source) {
            $entry['details']['addedEffects'] = pokelar_battle_resolve_profile($pdo,$state,$pending,$moveRules,$source,$victim,$profileRoller,$scope);
            if (isset($state['pending'][$id])) $state['pending'][$id]['profileResolved'] = $pending['profileResolved'];
        }
        $effect = empty($moveRules['addedProfile']) && !in_array($v6,['sky-drop','secret-power'],true) &&
            empty($pending['move']['typelessManeuver']) && !pokelar_battle_mechanics($moveRules,'repeatConditionLimit') ? pokelar_battle_extra_status($pdo,$state,$pending['move'],$victim,$source ?? [],null,$profileRoller,null,$scope) : [];
        if (empty($moveRules['addedProfile']) && !empty($source['pokemonId']) && pokelar_battle_status_key($effect['condition'] ?? '')!=='flinch') {
            $holder=pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
            $groups=pokelar_item_added_groups([],$holder ?? [],$pending['move']);
            if ($groups) $entry['details']['heldAddedEffect']=pokelar_battle_extra_status($pdo,$state,$pending['move'],$victim,$source,['Tentennamento',$groups[0]['chanceDice']]);
        }
        if ($effect) {
            $entry['details']['additionalStatus'] = $effect;
            if ($source) {
                $messages = [];
                pokelar_battle_status_followup($pdo,$state,$source,$victim,$effect,$messages,$scope);
                foreach ($messages as $message) {
                    if (str_starts_with($message,'Sincronismo')) $entry['details']['moveEffect'] = $message;
                    else $entry['details']['effectMessages'][] = $message;
                }
            }
        }

    }
    if ($move && !$shield && $source && !empty($source['pokemonId']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null) !== null)) {
        foreach (pokelar_battle_mechanics($moveRules,'cureCondition') as $cure) {
            $card = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? [];
            pokelar_battle_remove_condition($pdo,$state,$source,$card,$cure['condition'],$scope);
            $entry['details']['curedCondition'] = $cure['condition'];
        }
    }
    if ($move && !$shield && $source && !empty($source['pokemonId']) && $victim && !empty($victim['pokemonId']) &&
        empty($body['skipAdditionalEffects']) && (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null) !== null)) {
        if (($moveRules['slug'] ?? '') === 'strength-sap' && $v6==='') {
            $ooze = pokelar_battle_liquid_ooze_strength_sap($pdo,$state,$source,$victim);
            if ($ooze !== null) {
                $entry['details']['liquidOoze'] = $ooze;
                $entry['details']['effectMessages'][] = 'Melma · la cura diventa danno';
            }
        }
        $berryUse = pokelar_battle_item_move_managed($moveRules)
            ? pokelar_battle_berry_move_hit($pdo,$state,$pending,$moveRules,$source,$victim,$body,$breaker)
            : pokelar_battle_berry_move_abilities($pdo,$state,$source,$victim,$moveRules);
        if ($berryUse) $entry['details']['berryMove'] = $berryUse;
        if (($moveRules['slug'] ?? '') === 'recycle' && !pokelar_battle_mechanics($moveRules,'reuseSpentItem') && !empty($state['usedBerries'])) {
            if (pokelar_battle_held_berry_blocked($pdo,$state,$source)) {
                $entry['details']['effectMessages'][] = 'Agitazione · le Bacche riciclate non possono essere consumate';
            } elseif (pokelar_battle_has_ability($healer,'cud-chew','ruminante') &&
                ($state['combatEffects'][$source['key']]['recycleBerryUses'] ?? 0) < 3) {
                $state['combatEffects'][$source['key']]['recycleBerryRound'] = $state['round'];
            }
        }
    }
    if ($move && !$shield && $source && !empty($source['pokemonId']) && $victim && !empty($victim['pokemonId']) &&
        empty($body['skipAdditionalEffects']) && ($moveRules['slug'] ?? '') === 'leech-seed' && !pokelar_battle_mechanics($moveRules,'leechSeed')) {
        pokelar_battle_liquid_ooze_seed($pdo,$state,$source,$victim);
    }
    if ($move && !$shield && $source && $victim && empty($body['skipAdditionalEffects']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null) !== null)) {
        $chargeEffect=pokelar_battle_mechanics($moveRules,'charge')[0] ?? [];
        $managedChargeStats=!empty($chargeEffect['onChargeStart']) || ($chargeEffect['whileCharging']['kind'] ?? '')==='temporaryStat';
        $change = empty($moveRules['addedProfile']) && !$managedChargeStats && !pokelar_battle_mechanics($moveRules,'switcherIndependentStat') ? pokelar_battle_stat_move($pdo,$state,$moveRules,$source,$victim,null,null,null,$scope) : null;
        if ($change) $entry['details']['statChange'] = $change;
    }
    if ($move && !$shield && $source && $victim && empty($body['skipAdditionalEffects']) &&
        (!$stagedDamage || ($stagedDamage['details']['effect'] ?? null)!==null && empty($stagedDamage['details']['allyProtection']))) {
        $itemMessage = pokelar_battle_item_move_hit($pdo,$state,$pending,$moveRules,$source,$victim,$body,$breaker);
        if ($itemMessage !== null) $entry['details']['effectMessages'][] = $itemMessage;
        $historyMessage = pokelar_battle_history_move_hit($pdo,$state,$pending,$moveRules,$source,$victim,$body);
        if ($historyMessage !== null) $entry['details']['effectMessages'][] = $historyMessage;
        pokelar_battle_switcher_hit($pdo,$state,$pending,$moveRules,$source,$victim,$body,$entry,$breaker);
    }
    $soundHit = ($entry['applied']['delta'] ?? 0)<0 || ($entry['applied']['redirected']['delta'] ?? 0)<0;
    $soundSupport = $move && pokelar_battle_is_support($pending['move']) && !$shield && empty($body['skipAdditionalEffects']);
    if ($move && ($soundHit || $soundSupport) && ($source['key'] ?? null)===$key &&
        pokelar_item_held_bonus($attackCard,'afterSoundMoveStat') &&
        pokelar_battle_has_move_property($moveRules,'sonora','sound','sound-based')) {
        $state['heldSoundMoves'][$id] = ['key'=>$key,'identity'=>pokelar_item_held_identity($attackCard)];
    }
    if (!$move && !empty($body['withdraw']) && $source) {
        if (($pending['kind'] ?? '') === 'flee' && isset($pending['roll']) && empty($pending['roll']['passed'])) {
            $entry['decision'] = 'fail';
            $entry['label'] .= ' · tentativo fallito';
            return $entry;
        }
        $pursuit = pokelar_battle_pursuit_event($pdo,$state,$source,$id);
        if ($pursuit !== null) {
            $entry['details']['pursuit'] = $pursuit;
            if ($pursuit['after']<=0) return $entry;
        }
        $blocked = pokelar_battle_cannot_switch($pdo,$state,$source);
        if ($blocked) throw new DomainException($blocked . ' impedisce il ritiro del Pokémon.');
        pokelar_battle_closeout_end_fury($pdo,$state,$source,$scope);
        $state['participants'][$key]['active'] = false;
    }
    if (!$move && !empty($body['activate']) && $victim && $victim['trainerId'] === ($source['trainerId'] ?? null)) {
        $state['participants'][$target]['active'] = true;
        $state['participants'][$target]['readyRound'] = $state['round'] + 1;
        if (($pending['kind'] ?? '') === 'switch' && $source['pokemonId'] && $victim['pokemonId']) {
            pokelar_battle_v6_inherit_wish($state,$source['key'],$target);
            $state['combatEffects'][$target]['switchGeneration'] = ($state['combatEffects'][$target]['switchGeneration'] ?? 0)+1;
        }
    }
    if ($source && $source['trainerId'] && in_array($pending['kind'] ?? '',['switch','withdraw'],true)) {
        $cost = pokelar_battle_lineup_cost($state,(int) $source['trainerId'],$pending['kind'] === 'switch' ? 2 : 1);
        $entry['key'] = pokelar_battle_trainer_action_key($state,$source);
        if ($cost && pokelar_battle_accuracy_minimum($pdo,$battleId,$state,$entry['key']) + $cost - 1 > pokelar_action_limit($state,$entry['key'])) {
            throw new DomainException('L’Allenatore ha esaurito le azioni per il cambio.');
        }
        $entry['actionCost'] = $cost;
        $entry['countsAction'] = $cost > 0;
    }
    if($move && !$shield && $source && $victim && isset($entry['applied']) && $stagedDamage &&
        ($stagedDamage['details']['effect'] ?? null)!==null && empty($stagedDamage['details']['allyProtection'])) {
        pokelar_battle_recharge_hit($state,$pending,$moveRules,$source,$victim);
        if(isset($state['pending'][$id])) $state['pending'][$id]['rechargeRecorded']=!empty($pending['rechargeRecorded']);
    }
    if ($move && !$shield && $source && $victim &&
        (pokelar_battle_is_support($pending['move']) || ($entry['applied']['delta'] ?? 0)<0)) {
        $entry['details']['chain']=pokelar_battle_chain_hit($pdo,$state,$pending,$moveRules,$source,$victim,$profileRoller,empty($body['skipAdditionalEffects']));
    }
    pokelar_battle_timing_cleanup($pdo,$state,$scope);
    pokelar_battle_validate_official_lineup($state);
    return $entry;
}

function pokelar_battle_clash_impact(PDO $pdo, array &$state, array $source, array $victim, array $move, int $alreadyApplied, bool $absorbHealing, bool $rollContact,?string $scope=null): array
{
    $attacker = pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope);
    $target = pokelar_battle_card($pdo,$state,$victim['pokemonId'],$scope);
    if (!$target || !$attacker) throw new DomainException('Pokémon non disponibile per il Contrasto.');
    if (empty($state['terrainSuppressed']) && pokelar_battle_has_ability($target,'fairy-aura','aurafolletto') &&
        !($source['team'] !== $victim['team'] && pokelar_battle_breaks_effects($attacker))) {
        return ['damage'=>0,'applied'=>['before'=>$target['hpCurrent'],'after'=>$target['hpCurrent'],'delta'=>0],
            'effects'=>['Aurafolletto · danno da Contrasto impedito']];
    }
    $rules = pokelar_battle_move_rules($pdo,$move);
    $move = pokelar_battle_effective_move($state,$move,$rules,$attacker);
    $target = pokelar_battle_live_pokemon($pdo,$state,$victim,$target,$scope);
    $immunity = null;
    $modifier = pokelar_battle_attack_effect($move,$target,$attacker,$immunity,$rules,$source['team'] !== $victim['team']);
    $damage = pokelar_damage_after_type(1,$modifier);
    if ($modifier !== null && $modifier > 0 && $source['team'] !== $victim['team'] &&
        pokelar_battle_has_ability($attacker,'neuroforce','cerebroforza')) $damage++;
    if ($modifier !== null && pokelar_battle_stakeout($state,$source,$victim,$attacker)) {
        $state['combatEffects'][$source['key']]['stakeoutUsed'][$victim['key']] = $state['combatEffects'][$victim['key']]['switchGeneration'];
        $damage++;
    }
    $floor=pokelar_battle_mechanics($rules,'damageHpFloor')[0]['minimum'] ?? 0;
    $lost = max(0,$damage-$alreadyApplied);
    if ($source['team'] === $victim['team'] && pokelar_battle_has_ability($target,'friend-guard','amicoscudo','telepathy','telepatia')) $lost = 0;
    $healing = 0;
    if ($absorbHealing && pokelar_battle_absorbs_damage($immunity) && $target['hpCurrent'] > 0 &&
        $target['hpCurrent'] < $target['hpMax'] && ($state['healing'][$victim['key']] ?? 0) < 3) {
        $healing = 1;
        $state['healing'][$victim['key']] = ($state['healing'][$victim['key']] ?? 0)+1;
    }
    if ($lost && $modifier !== null) {
        $adjustments = pokelar_battle_closeout_mode($rules,'immunityBypass')==='all' ? [] : pokelar_battle_damage_ability_adjustment($move,$rules,$target,$modifier,$source['team'] !== $victim['team']);
        $lost = max(0,$lost + ($adjustments['Antiproiettile'] ?? 0));
    }
    if (!$floor && $lost >= $target['hpCurrent'] && $target['hpCurrent'] > 0 &&
        empty($state['combatEffects'][$victim['key']]['sturdy']) && pokelar_battle_has_ability($target,'sturdy','vigore')) {
        $lost = $target['hpCurrent']-1;
        $state['combatEffects'][$victim['key']]['sturdy'] = true;
    }
    if ($lost && !($source['team'] !== $victim['team'] && (pokelar_battle_has_ability($attacker,'mold-breaker','rompiforma') ||
            pokelar_battle_breaks_effects($attacker))) &&
        empty($state['combatEffects'][$victim['key']]['disguise']) && pokelar_battle_has_ability($target,'disguise','fantasmanto')) {
        $lost = 0;
        $state['combatEffects'][$victim['key']]['disguise'] = true;
    }
    $hostile = $source['team'] !== $victim['team'];
    if ($hostile && !pokelar_battle_bypasses_protection($attacker,$move,$rules,true) &&
        ($decoy = pokelar_battle_substitute_key($state,$victim)) !== null) {
        return ['damage'=>$damage,'applied'=>['before'=>$target['hpCurrent'],'after'=>$target['hpCurrent'],'delta'=>0],
            'substitute'=>pokelar_battle_damage_substitute($state,$decoy,$lost),'effects'=>['Sostituto']];
    }
    $applied = pokelar_battle_apply_hp($pdo,$victim['pokemonId'],$healing-$lost,$state,true,false,false,$floor,null,$scope);
    if ($applied['delta']<0) $state['combatEffects'][$victim['key']]['damageThisTurn'][$source['pokemonId']]=[
        'round'=>$state['round'],'turn'=>$state['turnSequence'] ?? 0];
    $effects = $modifier !== null || $immunity !== null ?
        pokelar_battle_on_hit_abilities($pdo,$state,$source,$victim,$attacker,$target,$move,$applied,0,$immunity,$rules,$rollContact,$scope) : [];
    return ['damage'=>$damage,'applied'=>$applied,'effects'=>$effects];
}

// M6: one authorization is bound to the encounter, trainer and actual
// Pokemon identity. Old generic grants are deliberately not upgraded.
function pokelar_battle_dex_identity(array $state,string $key):?int{
    $p=$state['participants'][$key]??[];
    return !empty($p['active'])&&is_int($p['pokemonId']??null)&&$p['pokemonId']>0?$p['pokemonId']:null;
}
function pokelar_battle_dex_granted(array $state,int $trainer,string $key):bool{
    $id=pokelar_battle_dex_identity($state,$key);
    return $id!==null&&($state['moduleRules']['DEX']??'approval')!=='blocked'&&($state['dexGrants'][$trainer][$key]??null)===$id;
}
function pokelar_battle_grant_dex(array &$state,int $trainer,string $key,int $identity):void{
    if($trainer<1||$identity!==pokelar_battle_dex_identity($state,$key)||($state['moduleRules']['DEX']??'approval')==='blocked')
        throw new DomainException('Bersaglio DEX non disponibile.',403);
    $state['dexGrants'][$trainer][$key]=$identity;
}
function pokelar_battle_dex_service(PDO $pdo,array $actor,int $battleId,array $body,?string $scope=null):array{
    if(!$pdo->inTransaction())throw new LogicException('Battle DEX requires transaction');
    $trainer = (int) ($actor['trainer_id'] ?? 0);
    $query = $pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
        WHERE b.id=? AND m.trainer_id=? AND b.status='active'".($scope!==null?' AND b.campaign_id=?':'').' FOR UPDATE');
    $query->execute([$battleId,$trainer,...($scope!==null?[$scope]:[])]);
    $json=$query->fetchColumn();
    if($scope!==null&&$json===false)throw new DomainException('Combattimento non disponibile.',404);
    $state = pokelar_json_decode_array($json ?: null);
    if($scope!==null)pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
    $level = pokelar_equipped_module_level($pdo,$trainer,'DEX',$scope);
    $targetKey = pokelar_battle_text($body['key'] ?? '',50);
    $participant = $state['participants'][$targetKey] ?? null;
    if (!$level || !pokelar_battle_dex_granted($state,$trainer,$targetKey)) {
        throw new DomainException('Scansione di combattimento non autorizzata.',403);
    }
    if($scope!==null){
        // Temporary identity/ownership changes require the full engine audit.
        foreach(['battleForms','transformations','heldOverrides','illusions','abilityOverrides'] as $domain)
            if(!empty($state[$domain]))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
    if (!$pokemon) throw new DomainException('Bersaglio non disponibile.',404);
    $visible = ['name','species','speciesId','types','dexNumber','nature','spriteUrl','formName'];
    if ($level >= 2) $visible = [...$visible,'rank','stats','socialStats','hpMax','abilities'];
    if ($level >= 3) {
        $visible = [...$visible,'skills','moves'];
        $pokemon['moves'] = array_values(array_filter($pokemon['moves'],static fn($move) => $move['isLearned']));
    }
    $dex = ['authorizedDexLevel'=>$level,'dexLevel'=>$level,'pokemonName'=>$pokemon['name'],'dexNumber'=>$pokemon['dexNumber'] ?? '',
        'speciesId'=>$pokemon['speciesId'],'pokemon'=>array_intersect_key($pokemon,array_flip($visible)),'lastUpdated'=>''];
    if (pokelar_equipped_module_level($pdo,$trainer,'MED',$scope) > 0) $dex['currentHp'] = $pokemon['hpCurrent'];
    if ($pokemon['speciesId']) {
        $query = $pdo->prepare('SELECT * FROM pokemon_species WHERE id=?');
        $query->execute([$pokemon['speciesId']]);
        if ($species = $query->fetch()) {
            $dex['speciesProfile'] = array_intersect_key(pokelar_species_payload($species),array_flip([
                'id','dexNumber','name','formName','catalogName','categoryIt','pokedexDescriptionIt','pokedexDescriptionSource','cryAudioUrl',
                'heightM','weightKg','gen','types','typeMatchups','baseStats','spriteUrl',
            ]));
        }
    }
        $pdo->prepare('INSERT INTO dex_scan_logs (trainer_id,species_id,pokemon_name,dex_number,dex_level_used,scanned_by_email'.($scope!==null?',campaign_id':'').')
            VALUES (?,?,?,?,?,?'.($scope!==null?',?':'').')')->execute([$trainer,$dex['speciesId'],$dex['pokemonName'],$dex['dexNumber'],$level,$actor['email'],...($scope!==null?[$scope]:[])]);
        $entry = null;
        if ($dex['speciesId'] && !empty($state['registerDex'])) {
            $pdo->prepare('INSERT INTO trainer_pokedex (trainer_id,species_id,seen,caught) VALUES (?,?,1,0)
                ON DUPLICATE KEY UPDATE seen=1')->execute([$trainer,$dex['speciesId']]);
            $entry = pokelar_pokedex_entry($pdo,$trainer,$dex['speciesId']);
        }

    if($scope!==null)pokelar_log_operation($pdo,$actor,'battle_dex_scan','battle_encounters',(string)$battleId,['pokemonId'=>$participant['pokemonId'],'level'=>$level],true,$scope);
    return ['dexTarget'=>$dex,'trainerId'=>$trainer,'entry'=>$entry];
}
function pokelar_handle_battle_dex(PDO $pdo,array $cfg,string $method,string $route):void{
    if($method!=='POST'||!preg_match('#^/battle/(\d+)/dex$#D',$route,$match))return;
    $actor=pokelar_require_auth($pdo,$cfg);$body=pokelar_read_json_body();$pdo->beginTransaction();
    try{$result=pokelar_battle_dex_service($pdo,$actor,(int)$match[1],$body);$pdo->commit();}
    catch(DomainException $e){if($pdo->inTransaction())$pdo->rollBack();pokelar_json($e->getCode()?:409,['error'=>$e->getMessage()]);}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
    pokelar_json(200,$result);
}

function pokelar_battle_log_module_roll(PDO $pdo, array $user, array $body, int $logId,?string $scope=null): void
{
    $trainer = (int) ($user['trainer_id'] ?? 0);
    $module = strtoupper(pokelar_battle_text($body['moduleId'] ?? '',32));
    if (!$trainer || !$module) return;
    if ($module === 'NERO') $module = 'ROCKET';
    $own=$scope===null;
    if($own)$pdo->beginTransaction();
    elseif(!$pdo->inTransaction())throw new LogicException('Scoped module roll requires context');
    try {
        $query = $pdo->prepare("SELECT b.* FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
            WHERE m.trainer_id=? AND b.status='active'".($scope!==null?' AND b.campaign_id=?':'')." ORDER BY b.id DESC LIMIT 1 FOR UPDATE");
        $query->execute([$trainer,...($scope!==null?[$scope]:[])]);
        $row = $query->fetch();
        $state = $row ? pokelar_json_decode_array($row['state_json']) : [];
        if ($row && in_array($module,$state['moduleGrants'][$trainer] ?? [],true) && ($state['moduleRules'][$module] ?? '') !== 'blocked') {
            if($scope!==null){
                pokelar_cam_battle_roster_guard($pdo,$scope,$state,(int)$row['id']);
                if(!is_int($state['round']??null)||$state['round']<1)throw new DomainException('Round da verificare.',409);
            }
            $faces = $body['results'] ?? [];
            if (is_array($faces) && array_is_list($faces) && count($faces) <= 100) {
                $faces = array_values(array_filter($faces,static fn($face) => is_int($face) && $face >= 1 && $face <= 6));
                $entry = ['kind'=>'module_roll','label'=>'Prova modulo · '.$module,'trainerId'=>$trainer,'public'=>false,
                    'roll'=>['mode'=>'digital','pool'=>count($faces),'faces'=>$faces,'successes'=>count(array_filter($faces,static fn($face)=>$face>=4)),
                        'automatic'=>0,'difficulty'=>1,'formula'=>pokelar_battle_text($body['actionName'] ?? '',200)]];
                $pdo->prepare('INSERT INTO battle_events (battle_id,round_number,request_id,actor_user_id,data_json) VALUES (?,?,?,?,?)')
                    ->execute([$row['id'],$state['round'],'dice-log-'.$logId,$user['id'],json_encode($entry)]);
                $pdo->prepare('UPDATE battle_encounters SET revision=revision+1 WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$row['id'],...($scope!==null?[$scope]:[])]);
            }
        }
        if($own)$pdo->commit();
    } catch (Throwable $error) {
        if($own&&$pdo->inTransaction())$pdo->rollBack();
        throw $error;
    }
}
