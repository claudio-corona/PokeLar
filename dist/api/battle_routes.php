<?php
declare(strict_types=1);

require_once __DIR__ . '/battle_will.php';

function pokelar_battle_int(mixed $value, int $min, int $max): int
{
    if (!is_int($value) || $value < $min || $value > $max) throw new DomainException('Valore numerico fuori intervallo.');
    return $value;
}

function pokelar_battle_text(mixed $value, int $max): string
{
    return is_string($value) ? mb_substr(trim($value), 0, $max) : '';
}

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

function pokelar_battle_projection(PDO $pdo, array $row, bool $master, int $trainer): array
{
    $state = pokelar_json_decode_array($row['state_json']);
    if (in_array($row['status'], ['active','paused'], true) && empty($state['participants'][$state['activeKey']]['active'])) {
        $state['activeKey'] = pokelar_battle_turn_order($state['participants'])[0] ?? null;
    }
    $events = $pdo->prepare('SELECT round_number, data_json, created_at FROM battle_events WHERE battle_id = ? ORDER BY id DESC');
    $events->execute([$row['id']]);
    $journal = [];
    foreach ($events as $event) {
        $data = pokelar_json_decode_array($event['data_json']);
        if (!$master && empty($data['public']) && ($data['trainerId'] ?? null) !== $trainer) continue;
        if (!$master) {
            unset($data['details'], $data['applied']);
            if (($data['trainerId'] ?? null) !== $trainer) unset($data['roll']);
        }
        $journal[] = $data + ['round' => (int) $event['round_number'], 'time' => $event['created_at']];
    }

    $participants = [];
    foreach ($state['participants'] ?? [] as $entry) {
        $own = $trainer > 0 && ($entry['trainerId'] ?? null) === $trainer;
        if (!$master && !$own) {
            if (empty($entry['active'])) continue;
            $entry = array_intersect_key($entry, array_flip(['key','team','active','initiative','publicName','visible','appearance','isPokemon']));
            if (!empty($entry['visible'])) $entry['photo'] = $state['participants'][$entry['key']]['photo'] ?? null;
            unset($entry['trainerId']);
        } elseif ($entry['pokemonId'] ?? null) {
            $pokemon = $entry['pokemon'] ?? pokelar_admin_fetch_single_pokemon($pdo, $entry['pokemonId']);
            if ($pokemon && !isset($entry['pokemon'])) {
                $entry['pokemon'] = array_intersect_key($pokemon, array_flip([
                    'name','species','spriteUrl','dexNumber','types','rank','hpCurrent','hpMax','willCurrent','willMax',
                    'statusCondition','heldItemName','stats','skills','moves','abilities','derived','trainingPoints',
                ]));
            }
        }
        if ($master || $own) {
            $vitals = $entry['pokemon'] ?? pokelar_battle_vitals($pdo, $entry);
            if ($vitals) {
                $uses = pokelar_battle_will_state($state, $entry['key']);
                $entry['will'] = $uses + ['current'=>$vitals['willCurrent'], 'max'=>$vitals['willMax'],
                    'pain'=>pokelar_battle_pain($vitals), 'able'=>$vitals['hpCurrent'] > 0];
                $entry['will']['spentLast'] = $uses['spentLast'] && $vitals['willCurrent'] === 0;
            }
        }
        $entry['own'] = $own;
        $participants[] = $entry;
    }
    $state['participants'] = $participants;
    if (!$master) {
        $state['moduleGrants'] = $state['moduleGrants'][$trainer] ?? [];
        unset($state['notes'], $state['awards'], $state['will']);
        $state['effects'] = array_values(array_filter($state['effects'] ?? [], static fn($effect) => empty($effect['secret'])));
        $state['reactable'] = array_values(array_map(static fn(array $action) => ['id'=>$action['id'],'label'=>'Azione in arrivo'],
            array_filter($state['pending'] ?? [], static fn(array $action) =>
                $action['trainerId'] !== $trainer && (bool) array_filter($action['targets'], static fn(string $key) =>
                    in_array($key, array_column(array_filter($participants, static fn(array $entry) => $entry['own']), 'key'), true)))));
        $state['pending'] = array_values(array_map(static function (array $action): array {
            unset($action['damageByTarget']);
            return $action;
        }, array_filter($state['pending'] ?? [], static fn(array $action) => $action['trainerId'] === $trainer)));
        $bundle = pokelar_fetch_trainer_bundle($pdo, $trainer);
        $state['inventory'] = array_values(array_filter($bundle['borsaItems'] ?? [],
            static fn($item) => ($item['section'] ?? '') === 'TASCA'));
        $rosterFields = array_fill_keys(['dbId','name','species','dexNumber','spriteUrl','isReserve','hpCurrent','hpMax'], true);
        $state['roster'] = array_map(static fn(array $member) => array_intersect_key($member, $rosterFields), $bundle['members'] ?? []);
    }
    return ['id'=>(int) $row['id'], 'name'=>$row['name'], 'status'=>$row['status'], 'revision'=>(int) $row['revision'],
        'state'=>$state, 'events'=>array_reverse($journal)];
}

function pokelar_battle_resolve_inventory(PDO $pdo, int $trainer, int $inventory, int $quantity): string
{
    pokelar_lock_trainer_inventory($pdo, $trainer);
    $query = $pdo->prepare('SELECT ti.*, i.is_consumable FROM trainer_inventory ti LEFT JOIN items i ON i.id=ti.item_id WHERE ti.trainer_id=? AND ti.id=? FOR UPDATE');
    $query->execute([$trainer, $inventory]);
    $item = $query->fetch();
    if (!$item || (int) $item['quantity'] < $quantity || !in_array($item['section'], ['TASCA','BORSA','HEALING'], true)) {
        throw new DomainException('Strumento non disponibile.');
    }
    $maxUses = (int) ($item['max_uses'] ?? 0);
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
        $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-? WHERE id=?')->execute([$quantity,$inventory]);
    }
    return (string) ($item['item_name'] ?? 'Strumento');
}

function pokelar_battle_capture(PDO $pdo, int $pokemon, int $trainer, bool $reserve, ?int $happiness, ?int $loyalty): void
{
    $owner = $pdo->prepare('SELECT id FROM trainers WHERE id=? AND is_archived=0 FOR UPDATE');
    $owner->execute([$trainer]);
    if (!$owner->fetchColumn()) throw new DomainException('Allenatore non disponibile.');
    $query = $pdo->prepare('SELECT trainer_id,species_id,battle_profile_json FROM trainer_pokemon WHERE id=? FOR UPDATE');
    $query->execute([$pokemon]);
    $row = $query->fetch();
    if (!$row || $row['trainer_id'] !== null) throw new DomainException('Il Pokémon non è più selvatico.');
    $profile = pokelar_json_decode_array($row['battle_profile_json']);
    if (($profile['capturable'] ?? true) === false) throw new DomainException('Il Master ha contrassegnato questo esemplare come non catturabile.');
    $slot = $pdo->prepare('SELECT COALESCE(MAX(slot_number),0)+1 FROM trainer_pokemon WHERE trainer_id=? AND is_reserve=?');
    $slot->execute([$trainer, (int) $reserve]);
    $next = (int) $slot->fetchColumn();
    if (!$reserve && $next > 6) throw new DomainException('Squadra piena. Usa la riserva.');
    $profile['state'] = 'catturato';
    $pdo->prepare('UPDATE trainer_pokemon SET trainer_id=?,is_reserve=?,slot_number=?,happiness=COALESCE(?,happiness),
        loyalty=COALESCE(?,loyalty),battle_profile_json=? WHERE id=?')
        ->execute([$trainer,(int) $reserve,$next,$happiness,$loyalty,json_encode($profile),$pokemon]);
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
    $query = $pdo->prepare('SELECT types FROM trainer_pokemon WHERE id=?');
    $query->execute([$id]);
    $types = (string) $query->fetchColumn();
    $new = ['state'=>in_array($state, ['libero','incontrato','in combattimento','fuggito','catturato','KO'], true) ? $state : 'libero',
        'location'=>pokelar_battle_text($profile['location'] ?? '', 150), 'behavior'=>pokelar_battle_text($profile['behavior'] ?? '', 1000),
        'capturable'=>($profile['capturable'] ?? true) === true, 'alpha'=>($profile['alpha'] ?? false) === true,
        'typeOverrides'=>$effects];
    $pdo->prepare('UPDATE trainer_pokemon SET battle_profile_json=?, type_matchups_json=?
        WHERE id=?')->execute([json_encode($new),json_encode(pokelar_type_matchups($types,$effects)), $id]);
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

function pokelar_battle_deploy_candidate(PDO $pdo, array $participants, int $trainer, int $pokemonId): array
{
    $find = $pdo->prepare('SELECT p.id,p.trainer_id,p.name,p.sprite_url,t.trainer_type,t.name AS owner_name
        FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id
        WHERE p.id=? AND p.trainer_id=? AND p.hp_current>0 AND t.is_archived=0 FOR UPDATE');
    $find->execute([$pokemonId,$trainer]);
    $pokemon = $find->fetch();
    if (!$pokemon) throw new DomainException('Il Pokémon non appartiene alla tua squadra o non può entrare in campo.');
    foreach ($participants as $entry) {
        if (($entry['pokemonId'] ?? null) !== $pokemonId) continue;
        if ($entry['trainerId'] !== $trainer || $entry['active']) throw new DomainException('Il Pokémon è già schierato o appartiene a un altro partecipante.');
        return [$pokemon,$entry['key']];
    }
    if (count($participants) >= 80) throw new DomainException('Il campo è pieno.');
    return [$pokemon,null];
}

function pokelar_battle_request_deploy(PDO $pdo, array &$state, int $trainer, array $body, string $request): array
{
    $owned = array_values(array_filter($state['participants'], static fn(array $entry) => ($entry['trainerId'] ?? null) === $trainer));
    $trainers = array_values(array_filter($owned, static fn(array $entry) => $entry['kind'] === 'trainer'));
    $active = array_values(array_filter($owned, static fn(array $entry) => $entry['active']));
    $source = $trainers[0] ?? $active[0] ?? $owned[0] ?? null;
    if (!$source || count($state['pending']) >= 120) throw new DomainException('Schieramento non disponibile.');
    $pokemonId = pokelar_battle_int($body['pokemonId'] ?? null,1,PHP_INT_MAX);
    foreach ($state['pending'] as $pending) {
        if (($pending['deployPokemonId'] ?? null) === $pokemonId) throw new DomainException('C’è già una richiesta di ingresso per questo Pokémon.');
    }
    [$pokemon] = pokelar_battle_deploy_candidate($pdo,$state['participants'],$trainer,$pokemonId);
    $label = 'Metti in campo · '.$pokemon['name'];
    $state['pending'][$request] = ['id'=>$request,'key'=>$source['key'],'trainerId'=>$trainer,'kind'=>'deploy',
        'label'=>$label,'note'=>'','targets'=>[],'deployPokemonId'=>$pokemonId];
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$trainer,'public'=>false,'key'=>$source['key']];
}

function pokelar_handle_battle(PDO $pdo, array $cfg, string $method, string $route): void
{
    if (!preg_match('#^/battle(?:/(me|capture|\d+))?$#D', $route, $match)) return;
    $actor = pokelar_require_auth($pdo, $cfg);
    $master = $actor['role'] === 'master';
    $trainer = (int) ($actor['trainer_id'] ?? 0);
    $target = $match[1] ?? '';
    if ($target === 'me' && $method === 'GET') {
        $query = $pdo->prepare("SELECT b.* FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
            WHERE m.trainer_id=? AND b.status IN ('active','paused') ORDER BY b.id DESC LIMIT 1");
        $query->execute([$trainer]);
        $battle = $query->fetch();
        if ($battle && (string) ($battle['id'].'-'.$battle['revision']) === ($_GET['version'] ?? '')) {
            pokelar_json(200, ['unchanged'=>true]);
        }
        pokelar_json(200, ['battle'=>$battle ? pokelar_battle_projection($pdo,$battle,false,$trainer) : null]);
    }
    if ($method === 'GET' && $target === '' && $master) {
        pokelar_json(200, ['battles'=>$pdo->query('SELECT id,name,status FROM battle_encounters ORDER BY id DESC')->fetchAll()]);
    }
    $id = (int) $target;
    if ($method === 'GET' && $id && $master) {
        $query = $pdo->prepare('SELECT * FROM battle_encounters WHERE id=?');
        $query->execute([$id]);
        $row = $query->fetch();
        if ($row) pokelar_json(200, ['battle'=>pokelar_battle_projection($pdo,$row,true,$trainer)]);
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
            pokelar_battle_capture($pdo, pokelar_battle_int($body['pokemonId'] ?? null,1,PHP_INT_MAX),
                pokelar_battle_int($body['trainerId'] ?? null,1,PHP_INT_MAX), !empty($body['reserve']),
                isset($body['happiness']) ? pokelar_battle_int($body['happiness'],0,5) : null,
                isset($body['loyalty']) ? pokelar_battle_int($body['loyalty'],0,5) : null);
            pokelar_log_operation($pdo,$actor,'battle_capture','trainer_pokemon',(string) $body['pokemonId']);
            $pdo->commit();
            pokelar_json(200, ['ok'=>true]);
        }
        if (!$id) {
            $name = pokelar_battle_text($body['name'] ?? '',120);
            if (!$name) throw new DomainException('Indica il nome del combattimento.');
            $state = ['round'=>1,'participants'=>[],'effects'=>[],'pending'=>[],'activeKey'=>null,'allowNormal'=>false,
                'location'=>'','description'=>'','notes'=>'','outcome'=>'','awards'=>[],'moduleRules'=>[],'moduleGrants'=>[]];
            $pdo->prepare('INSERT INTO battle_encounters (name,state_json) VALUES (?,?)')->execute([$name,json_encode($state)]);
            $id = (int) $pdo->lastInsertId();
            $pdo->commit();
            pokelar_json(201, ['id'=>$id]);
        }
        // Serialize membership changes across encounters before locking any encounter.
        if (in_array($action,['start','add'],true)) {
            $pdo->exec("INSERT IGNORE INTO campaign_config (id) VALUES ('master')");
            $pdo->query("SELECT id FROM campaign_config WHERE id='master' FOR UPDATE")->fetchColumn();
        }
        $query = $pdo->prepare('SELECT * FROM battle_encounters WHERE id=? FOR UPDATE');
        $query->execute([$id]);
        $row = $query->fetch();
        if ($deleting) {
            if ($row) {
                if ($row['status'] !== 'ended') throw new DomainException('Puoi eliminare solo i combattimenti conclusi.');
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
            if (!$belongs->fetchColumn() || $row['status'] !== 'active' || !in_array($action, ['submit','spend_will','push_fate'], true)) {
                pokelar_json(403, ['error'=>'Azione non disponibile in questo combattimento.']);
            }
        }
        if ($row['status'] === 'ended' && $action !== 'award') throw new DomainException('Combattimento concluso.');
        if (!is_string($request) || !preg_match('/^[a-zA-Z0-9_-]{12,64}$/D',$request)) throw new DomainException('Richiesta senza identificativo.');
        $previous = $pdo->prepare('SELECT 1 FROM battle_events WHERE battle_id=? AND actor_user_id=? AND request_id=?');
        $previous->execute([$id,$actor['id'],$request]);
        if ($previous->fetchColumn()) {
            $pdo->commit();
            pokelar_json(200,['ok'=>true,'duplicate'=>true]);
        }
        $state = pokelar_json_decode_array($row['state_json']);
        $status = $row['status'];
        $round = $state['round'];
        $entry = ['kind'=>$action,'label'=>'Controlli tattici aggiornati','public'=>false];
        $key = pokelar_battle_text($body['key'] ?? '',50);
        $participant = $state['participants'][$key] ?? null;

        switch ($action) {
            case 'settings':
                $row['name'] = pokelar_battle_text($body['name'] ?? '',120) ?: $row['name'];
                foreach (['location'=>150,'description'=>1000,'notes'=>2000] as $field=>$max) {
                    if (isset($body[$field])) $state[$field] = pokelar_battle_text($body[$field],$max);
                }
                if (isset($body['registerDex'])) $state['registerDex'] = $body['registerDex'] === true;
                break;
            case 'add':
                $kind = $body['kind'] ?? '';
                $selected = pokelar_battle_int($body['sourceId'] ?? null,1,PHP_INT_MAX);
                $team = pokelar_battle_text($body['team'] ?? '',40);
                if (!$team || !in_array($kind,['trainer','pokemon'],true)) throw new DomainException('Seleziona uno schieramento e un partecipante.');
                $key = bin2hex(random_bytes(8));
                $present = array_filter($state['participants'], static fn(array $entry) => $entry['sourceId'] === $selected && $entry['kind'] === $kind);
                if ($present || count($state['participants']) >= 80) throw new DomainException('Partecipante già presente o campo pieno.');
                $find = $pdo->prepare($kind === 'pokemon' ? 'SELECT p.id,p.trainer_id,p.name,p.sprite_url,t.trainer_type,t.name AS owner_name
                    FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id WHERE p.id=? AND COALESCE(t.is_archived,0)=0' :
                    'SELECT id,id AS trainer_id,name,image_url AS sprite_url,trainer_type,name AS owner_name FROM trainers WHERE id=? AND is_archived=0');
                $find->execute([$selected]);
                $source = $find->fetch();
                if (!$source) throw new DomainException('Partecipante non disponibile.');
                $state['participants'][$key] = pokelar_battle_participant($key,$source,$kind,$team,!empty($body['visible']),empty($body['reserve']));
                $entry['label'] = 'Nuovo partecipante sul campo';
                $entry['public'] = $status !== 'draft';
                break;
            case 'participant':
                if (!$participant) throw new DomainException('Partecipante non trovato.');
                foreach (['publicName'=>120,'appearance'=>120] as $field=>$max) {
                    if (isset($body[$field])) $state['participants'][$key][$field] = pokelar_battle_text($body[$field],$max);
                }
                foreach (['visible','active'] as $field) if (isset($body[$field])) $state['participants'][$key][$field] = $body[$field] === true;
                if (!empty($body['focus'])) {
                    if (!$state['participants'][$key]['active']) throw new DomainException('Il combattente deve essere in campo.');
                    $state['activeKey'] = $key;
                }
                if (isset($body['initiative'])) $state['participants'][$key]['initiative'] = pokelar_battle_int($body['initiative'],-99,999);
                if (isset($body['rollInitiative']) && $participant['pokemonId']) {
                    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
                    $base = $pokemon['derived']['initiative'] ?? null;
                    if ($base === null) throw new DomainException('Iniziativa base mancante. Inserisci il risultato del tavolo.');
                    $face = random_int(1,6);
                    $state['participants'][$key]['initiative'] = $base + $face;
                    $entry['details'] = ['initiativeBase'=>$base,'die'=>$face,'initiative'=>$base+$face,'mode'=>'digital'];
                    $entry['label'] = 'Iniziativa registrata';
                }
                if (isset($body['modifier'])) {
                    $modifier = pokelar_battle_text($body['modifier'],150);
                    $state['participants'][$key]['modifiers'] = $modifier === '' ? [] : [$modifier];
                }
                if ($participant['pokemonId'] && (isset($body['hp']) || isset($body['will']) || isset($body['condition']))) {
                    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
                    if (!$pokemon) throw new DomainException('Esemplare non disponibile.');
                    $hp = isset($body['hp']) ? pokelar_battle_int($body['hp'],0,$pokemon['hpMax']) : null;
                    $will = isset($body['will']) ? pokelar_battle_int($body['will'],0,$pokemon['willMax']) : null;
                    $condition = isset($body['condition']) ? pokelar_battle_text($body['condition'],64) ?: 'Sano' : null;
                    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=COALESCE(?,hp_current),will_current=COALESCE(?,will_current),status_condition=COALESCE(?,status_condition) WHERE id=?')
                        ->execute([$hp,$will,$condition,$participant['pokemonId']]);
                }
                break;
            case 'start':
            case 'resume':
            case 'pause':
            case 'end':
                $allowed = ['start'=>['draft'],'resume'=>['paused'],'pause'=>['active'],'end'=>['active','paused']];
                if (!in_array($status,$allowed[$action],true)) throw new DomainException('Transizione del combattimento non valida.');
                if ($action === 'start' && !$state['participants']) throw new DomainException('Aggiungi almeno un partecipante.');
                if ($action === 'end') {
                    if ($state['pending']) throw new DomainException('Risolvi o annulla le azioni ancora in attesa.');
                    $state['outcome'] = pokelar_battle_text($body['outcome'] ?? '',1000);
                    foreach ($state['participants'] as &$finished) {
                        $finished['modifiers'] = [];
                        if (!$finished['pokemonId']) continue;
                        $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$finished['pokemonId']);
                        if ($pokemon) $finished['pokemon'] = array_intersect_key($pokemon,array_flip([
                            'name','species','spriteUrl','dexNumber','types','rank','hpCurrent','hpMax','willCurrent','willMax',
                            'statusCondition','heldItemName','stats','skills','moves','abilities','derived','trainingPoints',
                        ]));
                    }
                    unset($finished);
                    $state['effects'] = [];
                }
                $status = match ($action) {'start','resume'=>'active','pause'=>'paused','end'=>'ended'};
                $state['allowNormal'] = $action === 'pause' && !empty($body['allowNormal']);
                $entry = ['kind'=>$action,'label'=>match ($action) {'start'=>'Combattimento avviato','resume'=>'Combattimento ripreso',
                    'pause'=>'Combattimento in pausa','end'=>'Combattimento concluso'},'public'=>true];
                break;
            case 'field':
                $effectName = pokelar_battle_text($body['name'] ?? '',120);
                if (isset($body['remove'])) {
                    unset($state['effects'][$key]);
                    $entry['label'] = 'Effetto campo rimosso';
                } else {
                    $kind = $body['kind'] ?? '';
                    if (!$effectName || !in_array($kind,['Meteo','Terreno','Barriera','Copertura','Pericolo','Altro'],true)) throw new DomainException('Effetto campo non valido.');
                    $effectId = $key ?: $request;
                    $state['effects'][$effectId] = ['key'=>$effectId,'kind'=>$kind,'name'=>$effectName,'rounds'=>isset($body['rounds']) ?
                        pokelar_battle_int($body['rounds'],1,100) : null,'team'=>pokelar_battle_text($body['team'] ?? '',40),'secret'=>!empty($body['secret'])];
                    $entry['label'] = 'Effetto campo registrato';
                }
                $entry['public'] = true;
                break;
            case 'next':
                if ($status !== 'active' || $state['pending']) throw new DomainException('Risolvi le azioni pendenti prima di avanzare.');
                foreach ($state['effects'] as $effectKey=>&$effect) {
                    if ($effect['rounds'] !== null && --$effect['rounds'] <= 0) unset($state['effects'][$effectKey]);
                }
                unset($effect);
                foreach ($state['participants'] as &$member) $member['modifiers'] = [];
                unset($member);
                $state['moduleGrants'] = [];
                $state['round']++;
                $state['activeKey'] = pokelar_battle_turn_order($state['participants'])[0] ?? null;
                $entry['label'] = 'Fine round ' . $round;
                $entry['public'] = true;
                break;
            case 'module_rules':
                $module = strtoupper(pokelar_battle_text($body['module'] ?? '',32));
                $rule = $body['rule'] ?? '';
                if (!$module || !in_array($rule,['free','action','check','approval','blocked'],true)) throw new DomainException('Regola modulo non valida.');
                $state['moduleRules'][$module] = $rule;
                $entry['label'] = 'Autorizzazione modulo aggiornata';
                break;
            case 'submit':
                $entry = ($body['kind'] ?? '') === 'deploy'
                    ? pokelar_battle_request_deploy($pdo,$state,$trainer,$body,$request)
                    : pokelar_battle_submit($pdo,$state,$participant,$actor,$master,$body,$request);
                break;
            case 'spend_will':
                $purpose = $body['purpose'] ?? null;
                if ($status !== 'active' || !in_array($purpose, ['pain','reroll'], true)) throw new DomainException('Uso della Volontà non disponibile.');
                $spend = pokelar_battle_spend_will($pdo, $state, $participant, $actor, $master, $purpose);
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
                $entry = pokelar_battle_stage_move_roll($pdo, $state, $body, $action);
                break;
            case 'advance_turn':
                if ($status !== 'active' || $state['pending']) throw new DomainException('Risolvi le azioni in attesa prima di cambiare turno.');
                $order = pokelar_battle_turn_order($state['participants']);
                $position = array_search($state['activeKey'], $order, true);
                $state['activeKey'] = $order[$position === false ? 0 : ($position + 1) % count($order)] ?? null;
                $entry['label'] = 'Turno successivo';
                break;
            case 'resolve':
                $entry = pokelar_battle_resolve($pdo,$state,$body,$status);
                break;
            default:
                throw new DomainException('Comando non riconosciuto.');
        }

        if (in_array($status, ['active','paused'], true) && empty($state['participants'][$state['activeKey']]['active'])) {
            $state['activeKey'] = pokelar_battle_turn_order($state['participants'])[0] ?? null;
        }
        if ($action === 'start' || $action === 'add') {
            $add = $pdo->prepare('INSERT IGNORE INTO battle_memberships (battle_id,trainer_id) VALUES (?,?)');
            $busy = $pdo->prepare("SELECT 1 FROM battle_memberships m JOIN battle_encounters b ON b.id=m.battle_id
                WHERE m.trainer_id=? AND b.id<>? AND b.status IN ('active','paused') LIMIT 1");
            foreach ($state['participants'] as $member) {
                if (!$member['isPlayer']) continue;
                $memberId = $member['trainerId'];
                if ($status !== 'draft') {
                    $busy->execute([$memberId,$id]);
                    if ($busy->fetchColumn()) throw new DomainException('Un PG partecipa già a un combattimento attivo.');
                }
                $add->execute([$id,$memberId]);
            }
        }
        $pdo->prepare('UPDATE battle_encounters SET name=?,status=?,state_json=?,revision=revision+1 WHERE id=?')
            ->execute([$row['name'],$status,json_encode($state,JSON_THROW_ON_ERROR),$id]);
        $pdo->prepare('INSERT INTO battle_events (battle_id,round_number,request_id,actor_user_id,data_json) VALUES (?,?,?,?,?)')
            ->execute([$id,$round,$request,$actor['id'],json_encode($entry,JSON_THROW_ON_ERROR)]);
        $pdo->commit();
        pokelar_json(200, ['ok'=>true]);
    } catch (DomainException $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        pokelar_json(409, ['error'=>$error->getMessage()]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function pokelar_battle_submit(PDO $pdo, array &$state, ?array $participant, array $actor, bool $master, array $body, string $request): array
{
    $kind = $body['kind'] ?? '';
    $owner = (int) ($participant['trainerId'] ?? 0);
    if (!$participant || empty($participant['active']) || (!$master && $owner !== (int) $actor['trainer_id'])) {
        throw new DomainException('Puoi usare soltanto i tuoi partecipanti attivi.');
    }
    $kinds = ['move'=>'Utilizza mossa','evade'=>'Evasione','clash'=>'Contrasto fisico','specialClash'=>'Contrasto speciale',
        'react'=>'Reazione','held'=>'Strumento tenuto','pass'=>'Passa','command'=>'Comando','item'=>'Utilizza strumento',
        'capture'=>'Tentativo di cattura','switch'=>'Cambio Pokémon','withdraw'=>'Ritiro','skill'=>'Prova di Skill',
        'module'=>'Utilizza modulo','flee'=>'Fuga','other'=>'Azione al tavolo'];
    if (!is_string($kind) || !isset($kinds[$kind]) || count($state['pending']) >= 120) throw new DomainException('Azione non disponibile.');
    if (in_array($kind,['move','evade','clash','specialClash','react','held'],true) && !$participant['pokemonId']) {
        throw new DomainException('Seleziona un Pokémon.');
    }
    $targets = $body['targets'] ?? [];
    if (!is_array($targets) || !array_is_list($targets) || count($targets)>20) throw new DomainException('Bersagli non validi.');
    foreach ($targets as $key) {
        if (!is_string($key) || !isset($state['participants'][$key]) || (empty($state['participants'][$key]['active']) && $kind !== 'switch')) throw new DomainException('Bersaglio non disponibile.');
    }
    $targets = array_values(array_unique($targets));
    $label = $kinds[$kind];
    $move = null;
    $pokemon = $participant['pokemonId'] ? pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']) : null;
    $rollInput = is_array($body['roll'] ?? null) ? $body['roll'] : null;
    if ($kind === 'move' || in_array($kind,['clash','specialClash'],true)) {
        foreach ($pokemon['moves'] ?? [] as $known) {
            if ($known['id'] === ($body['moveId'] ?? null) && $known['isLearned']) { $move = $known; break; }
        }
        if (!$move) throw new DomainException('Seleziona una mossa appresa.');
        $label .= ' · ' . $move['name'];
        if ($kind === 'move' && isset($pokemon['derived']['targetLimit']) && count($targets)>$pokemon['derived']['targetLimit'] && !$master) {
            throw new DomainException('Limite di bersagli del Pokémon superato.');
        }
    }
    if ($rollInput && in_array($kind,['evade','clash','specialClash'],true)) {
        $derived = ['evade'=>['evasion','Destrezza + Evasione'],'clash'=>['physicalClash','Forza + Contrasto'],
            'specialClash'=>['specialClash','Speciale + Contrasto']][$kind];
        $rollInput['pool'] = $pokemon['derived'][$derived[0]] ?? $rollInput['pool'] ?? 0;
        $rollInput['formula'] = $derived[1];
    }
    $module = null;
    if ($kind === 'module') {
        $module = strtoupper(pokelar_battle_text($body['module'] ?? '',32));
        if (!$module || pokelar_equipped_module_level($pdo,$owner,$module)<1 ||
            ($state['moduleRules'][$module] ?? 'approval') === 'blocked') throw new DomainException('Modulo non disponibile.');
        $label .= ' · '.$module;
        if (in_array($state['moduleRules'][$module] ?? 'approval',['free','action'],true)) {
            $state['moduleGrants'][$owner] = array_values(array_unique([...($state['moduleGrants'][$owner] ?? []),$module]));
        }
    }
    $inventory = null;
    $quantity = 1;
    if (in_array($kind,['item','capture'],true)) {
        $inventory = pokelar_battle_int($body['inventoryId'] ?? null,1,PHP_INT_MAX);
        $quantity = pokelar_battle_int($body['quantity'] ?? 1,1,99);
        $entry = $pdo->prepare('SELECT item_name,quantity,section FROM trainer_inventory WHERE id=? AND trainer_id=?');
        $entry->execute([$inventory,$owner]);
        $item = $entry->fetch();
        if (!$item || $quantity > (int) $item['quantity'] || (!$master && $item['section'] !== 'TASCA')) {
            throw new DomainException('Strumento non disponibile nella Tasca Rapida.');
        }
        if ($kind === 'capture' && !preg_match('/ball|sfera/iu',(string) $item['item_name'])) throw new DomainException('Seleziona una Poké Ball.');
        if ($kind === 'capture' && (count($targets)!==1 || !empty($state['participants'][$targets[0]]['trainerId'])
            || empty($state['participants'][$targets[0]]['pokemonId']))) throw new DomainException('Seleziona un solo Pokémon selvatico.');
        $label .= ' · '.$item['item_name'];
    }
    $reactionTo = $body['reactionTo'] ?? null;
    if ($reactionTo !== null && (!is_string($reactionTo) || !isset($state['pending'][$reactionTo]) ||
        (!$master && !in_array($participant['key'],$state['pending'][$reactionTo]['targets'],true)))) {
        throw new DomainException('L’azione da contrastare non è più in attesa.');
    }
    if ($reactionTo !== null) $state['pending'][$reactionTo]['accuracyLocked'] = true;
    $vitals = $rollInput ? $pokemon ?? pokelar_battle_vitals($pdo, $participant) : null;
    if ($kind === 'move') {
        if (!$targets || array_filter($targets, static fn(string $target): bool => empty($state['participants'][$target]['pokemonId']))) {
            throw new DomainException('Seleziona almeno un Pokémon come bersaglio.');
        }
        $roll = pokelar_battle_accuracy($rollInput, $state, $participant, $vitals);
    } else {
        $roll = $rollInput ? pokelar_battle_combat_roll($rollInput, $state, $participant, $vitals) : null;
    }
    $state['pending'][$request] = ['id'=>$request,'key'=>$participant['key'],'trainerId'=>$owner,
        'kind'=>$kind,'label'=>$label,'note'=>pokelar_battle_text($body['note'] ?? '',500),'targets'=>$targets,
        'roll'=>$roll,'move'=>$move,'module'=>$module,'inventoryId'=>$inventory,'quantity'=>$quantity,'reactionTo'=>$reactionTo];
    return ['kind'=>'submit','label'=>$label,'trainerId'=>$owner,'public'=>false,'key'=>$participant['key'],'roll'=>$roll];
}

function pokelar_battle_apply_hp(PDO $pdo, int $id, int $delta): array
{
    $lock = $pdo->prepare('SELECT hp_current FROM trainer_pokemon WHERE id=? FOR UPDATE');
    $lock->execute([$id]);
    if ($lock->fetchColumn() === false) throw new DomainException('Esemplare non più disponibile.');
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$id);
    $old = $pokemon['hpCurrent'];
    $new = max(0,min($pokemon['hpMax'],$old+$delta));
    $pdo->prepare('UPDATE trainer_pokemon SET hp_current=? WHERE id=?')->execute([$new,$id]);
    return ['before'=>$old,'after'=>$new,'delta'=>$new-$old];
}

function pokelar_battle_is_support(array $move): bool
{
    return in_array(pokelar_slug((string) ($move['category'] ?? '')), ['support','supporto','status','stato'], true);
}

function pokelar_battle_damage(PDO $pdo, array $victim, array $move, array $rollInput, array $body, array $state, ?array $source): array
{
    $details = [];
    $category = pokelar_slug((string) ($move['category'] ?? ''));
    $support = pokelar_battle_is_support($move);
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$victim['pokemonId']);
    if (!$pokemon) throw new DomainException('Bersaglio non disponibile.');
    $physical = !in_array($category,['special','speciale'],true);
    $defense = $pokemon['derived'][$physical ? 'defense' : 'specialDefense'] ?? 0;
    if (isset($rollInput['beforeDefense'])) {
        $before = pokelar_battle_int($rollInput['beforeDefense'],0,100);
        $modifiers = [];
        foreach (['situational','stab','critical'] as $modifier) {
            $modifiers[$modifier] = pokelar_battle_int($rollInput[$modifier] ?? 0,-50,50);
        }
        $pool = $before + array_sum($modifiers) - $defense;
        if ($pool <= 0 && ($rollInput['mode'] ?? '') === 'digital') {
            throw new DomainException('Riserva esaurita: registra i dadi o i successi dopo aver risolto l’eventuale Chance Die al tavolo.');
        }
        if ($pool > 0 || ($rollInput['mode'] ?? '') !== 'physical') $rollInput['pool'] = max(0,$pool);
        $details['defense'] = $defense;
        $details['poolModifiers'] = $modifiers;
    }
    $result = pokelar_battle_combat_roll($rollInput, $state, $source, $source ? pokelar_battle_vitals($pdo, $source) : null, true);
    $effect = pokelar_type_modifier((string) ($move['type'] ?? $body['attackType'] ?? ''),(string) $pokemon['types'],
        $pokemon['battleProfile']['typeOverrides'] ?? [],!$support);
    if (array_key_exists('effectOverride',$body)) {
        $effect = $body['effectOverride'] === 'immune' ? null : pokelar_battle_int($body['effectOverride'],-2,2);
    }
    $damage = $support ? 0 : pokelar_damage_after_type(max(0, $result['successes'] - ($result['painPenalty'] ?? 0)), $effect);
    $details['damageRoll'] = $result;
    $details['effect'] = $effect;
    return ['damage'=>$damage, 'details'=>$details];
}

function pokelar_battle_turn_order(array $participants): array
{
    $active = array_filter($participants, static fn(array $entry): bool => !empty($entry['active']));
    uasort($active, static fn(array $a, array $b): int => ($b['initiative'] ?? -100) <=> ($a['initiative'] ?? -100));
    return array_keys($active);
}

function pokelar_battle_stage_move_roll(PDO $pdo, array &$state, array $body, string $stage): array
{
    $id = $body['pendingId'] ?? null;
    $move = is_string($id) ? ($state['pending'][$id] ?? null) : null;
    if (($move['kind'] ?? '') !== 'move') throw new DomainException('Mossa non disponibile.');
    $target = $body['targetKey'] ?? null;
    if (!is_string($target) || empty($state['participants'][$target]['pokemonId']) ||
        (count($move['targets']) && !in_array($target, $move['targets'], true))) {
        throw new DomainException('Seleziona un bersaglio valido per questa mossa.');
    }
    $entry = ['kind'=>$stage, 'key'=>$move['key'], 'public'=>false];
    $source = $state['participants'][$move['key']] ?? null;
    if ($stage === 'roll_accuracy') {
        if (isset($move['roll']) && $move['targets']) throw new DomainException('Precisione già registrata.');
        if (!isset($move['roll'])) {
            $roll = pokelar_battle_accuracy($body['roll'] ?? null, $state, $source, $source ? pokelar_battle_vitals($pdo, $source) : null);
            $state['pending'][$id]['roll'] = $roll;
            $entry['roll'] = $roll;
            $entry['trainerId'] = $move['trainerId'];
        }
        if (!$move['targets']) $state['pending'][$id]['targets'] = [$target];
        return $entry + ['label'=>'Precisione · '.$move['label']];
    }
    if (empty($move['roll']['passed'])) throw new DomainException('Serve un tiro di precisione riuscito prima del danno.');
    if (pokelar_battle_is_support($move['move'] ?? [])) throw new DomainException('Questa mossa di supporto non infligge danno.');
    if (isset($move['damageByTarget'][$target])) throw new DomainException('Danno già registrato per questo bersaglio.');
    $input = $body['roll'] ?? null;
    if (!is_array($input) || !isset($input['mode']) ||
        ($input['mode'] === 'successes' ? !isset($input['successes']) :
            !isset($input['beforeDefense']) && ($input['pool'] ?? 0) <= 0)) {
        throw new DomainException('Registra un tiro di danno.');
    }
    $damage = pokelar_battle_damage($pdo, $state['participants'][$target], $move['move'] ?? [], $input, $body, $state, $source);
    $state['pending'][$id]['damageByTarget'][$target] = $damage;
    return $entry + ['label'=>'Danno · '.$move['label'], 'details'=>$damage['details'] + ['damage'=>$damage['damage']]];
}

function pokelar_battle_accuracy(mixed $input, array $state, ?array $participant, ?array $vitals): array
{
    if (!is_array($input) || !isset($input['mode']) || ($input['mode'] === 'successes' && !isset($input['successes']))) {
        throw new DomainException('Registra il tiro di precisione dopo aver scelto mossa e bersaglio.');
    }
    $input['difficulty'] = pokelar_battle_int($input['difficulty'] ?? 1, 1, 100);
    if (($input['mode'] === 'digital' || $input['mode'] === 'physical') && ($input['pool'] ?? 0) <= 0) {
        throw new DomainException('Indica una riserva di precisione o registra i successi ottenuti al tavolo.');
    }
    return pokelar_battle_combat_roll($input, $state, $participant, $vitals);
}

function pokelar_battle_resolve(PDO $pdo, array &$state, array $body, string $status): array
{
    $id = $body['pendingId'] ?? '';
    $pending = is_string($id) ? ($state['pending'][$id] ?? null) : null;
    if (!is_string($id) || ($id !== '' && !$pending) || !in_array($status,['active','paused'],true)) {
        throw new DomainException('Azione non disponibile.');
    }
    $decision = $body['decision'] ?? 'confirm';
    if (!in_array($decision,['confirm','cancel','fail'],true)) throw new DomainException('Esito non valido.');
    $target = $body['targetKey'] ?? ($pending['targets'][0] ?? '');
    $move = ($pending['kind'] ?? '') === 'move';
    $stagedDamage = null;
    if ($move && $decision !== 'cancel') {
        if (!is_string($target) || !in_array($target, $pending['targets'], true)) throw new DomainException('Seleziona un bersaglio della mossa.');
        if (!isset($pending['roll'])) throw new DomainException('Registra prima il tiro di precisione.');
        if ($decision === 'confirm') {
            if (empty($pending['roll']['passed'])) throw new DomainException('La precisione è fallita.');
            if (!pokelar_battle_is_support($pending['move'] ?? [])) {
                $stagedDamage = $pending['damageByTarget'][$target] ?? null;
                if (!$stagedDamage) throw new DomainException('Registra il tiro di danno prima della conferma.');
            }
        }
        if (isset($body['roll']) || isset($body['damageRoll']) || isset($body['damage'])) {
            throw new DomainException('Usa i tiri registrati per risolvere la mossa.');
        }
    }
    if ($pending) {
        if ($decision !== 'cancel' && array_filter($state['pending'],static fn(array $item) => ($item['reactionTo'] ?? null) === $id)) {
            throw new DomainException('Risolvi prima le risposte difensive in attesa.');
        }
        $remaining = array_values(array_diff($pending['targets'], is_string($target) ? [$target] : []));
        if ($decision !== 'cancel' && $pending['kind'] === 'move' && count($pending['targets']) > 1) {
            if (count($pending['targets']) === count($remaining)) throw new DomainException('Seleziona uno dei bersagli in attesa.');
            $state['pending'][$id]['targets'] = $remaining;
            unset($state['pending'][$id]['damageByTarget'][$target]);
            $state['pending'][$id]['counted'] = !empty($pending['counted']) || !empty($body['countsAction']);
            $state['pending'][$id]['accuracyLocked'] = true;
        } else unset($state['pending'][$id]);
    }
    $key = $pending['key'] ?? ($body['key'] ?? '');
    $source = is_string($key) ? ($state['participants'][$key] ?? null) : null;
    $name = pokelar_battle_text($body['label'] ?? '',120) ?: ($pending['label'] ?? 'Azione al tavolo');
    $entry = ['kind'=>'resolve','label'=>$name,'trainerId'=>$source['trainerId'] ?? null,'key'=>$key,'public'=>!empty($body['public']),
        'decision'=>$decision,'countsAction'=>!empty($body['countsAction']) && empty($pending['counted']),'actionKind'=>$pending['kind'] ?? 'other',
        'note'=>pokelar_battle_text($body['note'] ?? '',1000),'roll'=>$pending['roll'] ?? null];
    if (empty($body['public'])) $entry['public'] = false;
    if ($decision === 'cancel') return $entry;
    if (!empty($pending['reactionTo'])) {
        $initial = $state['pending'][$pending['reactionTo']]['roll'] ?? null;
        $reaction = $pending['roll'] ?? null;
        if ($initial && $reaction) {
            $entry['details']['comparison'] = ['attack'=>pokelar_battle_effective_successes($initial),
                'reaction'=>pokelar_battle_effective_successes($reaction)];
        }
    }
    if (isset($body['roll'])) {
        if (!is_array($body['roll'])) throw new DomainException('Tiro non valido.');
        $entry['roll'] = pokelar_battle_combat_roll($body['roll'], $state, $source, $source ? pokelar_battle_vitals($pdo, $source) : null);
    }
    if (!empty($body['consume']) && isset($pending['inventoryId'])) {
        $entry['details']['usedItem'] = pokelar_battle_resolve_inventory($pdo,$pending['trainerId'],$pending['inventoryId'],$pending['quantity']);
    }
    if ($decision === 'fail') return $entry;
    if (($pending['kind'] ?? '') === 'deploy') {
        if (!$source || $source['trainerId'] !== $pending['trainerId']) throw new DomainException('Schieramento non disponibile.');
        [$pokemon,$existing] = pokelar_battle_deploy_candidate($pdo,$state['participants'],$pending['trainerId'],$pending['deployPokemonId']);
        if ($existing !== null) {
            $state['participants'][$existing]['active'] = true;
        } else {
            $newKey = bin2hex(random_bytes(8));
            $state['participants'][$newKey] = pokelar_battle_participant($newKey,$pokemon,'pokemon',$source['team'],false,true);
        }
        return $entry;
    }
    if (!empty($pending['module']) && ($state['moduleRules'][$pending['module']] ?? 'approval') !== 'blocked') {
        $owner = $pending['trainerId'];
        $state['moduleGrants'][$owner] = array_values(array_unique([...($state['moduleGrants'][$owner] ?? []),$pending['module']]));
    }


    $victim = is_string($target) ? ($state['participants'][$target] ?? null) : null;
    if (!empty($body['captured']) && ($pending['kind'] ?? '') === 'capture' && $victim && $victim['pokemonId']) {
        pokelar_battle_capture($pdo,$victim['pokemonId'],$pending['trainerId'],!empty($body['reserve']),
            isset($body['happiness']) ? pokelar_battle_int($body['happiness'],0,5) : null,
            isset($body['loyalty']) ? pokelar_battle_int($body['loyalty'],0,5) : null);
        $state['participants'][$target]['active'] = false;
        $entry['details']['captured'] = true;
    }
    if ((!$victim || !$victim['pokemonId']) && ($stagedDamage || isset($body['damageRoll']) || isset($body['damage']) || isset($body['heal']))) {
        throw new DomainException('Seleziona il Pokémon che riceve il danno o la cura.');
    }
    if ($victim && $victim['pokemonId'] && ($stagedDamage || isset($body['damageRoll']) || isset($body['damage']) || isset($body['heal']))) {
        $damage = isset($body['damage']) ? pokelar_battle_int($body['damage'],0,999) : 0;
        if (isset($body['damageRoll'])) {
            if (!is_array($body['damageRoll'])) throw new DomainException('Tiro di danno non valido.');
            $staged = pokelar_battle_damage($pdo, $victim, $pending['move'] ?? [], $body['damageRoll'], $body, $state, $source);
            $damage = $staged['damage'];
            $entry['details'] = array_merge($entry['details'] ?? [], $staged['details']);
        }
        if ($stagedDamage) {
            $damage = $stagedDamage['damage'];
            $entry['details'] = array_merge($entry['details'] ?? [], $stagedDamage['details']);
        }
        $heal = isset($body['heal']) ? pokelar_battle_int($body['heal'],0,999) : 0;
        $entry['details']['damage'] = $damage;
        $entry['details']['healing'] = $heal;
        $entry['applied'] = pokelar_battle_apply_hp($pdo,$victim['pokemonId'],$heal-$damage);
    }
    if (!empty($body['withdraw']) && $source) $state['participants'][$key]['active'] = false;
    if (!empty($body['activate']) && $victim && $victim['trainerId'] === ($source['trainerId'] ?? null)) $state['participants'][$target]['active'] = true;
    return $entry;
}

function pokelar_handle_battle_dex(PDO $pdo, array $cfg, string $method, string $route): void
{
    if ($method !== 'POST' || !preg_match('#^/battle/(\d+)/dex$#D',$route,$match)) return;
    $actor = pokelar_require_auth($pdo,$cfg);
    $trainer = (int) ($actor['trainer_id'] ?? 0);
    $level = pokelar_equipped_module_level($pdo,$trainer,'DEX');
    $body = pokelar_read_json_body();
    $query = $pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
        WHERE b.id=? AND m.trainer_id=? AND b.status='active'");
    $query->execute([(int) $match[1],$trainer]);
    $state = pokelar_json_decode_array($query->fetchColumn() ?: null);
    $targetKey = pokelar_battle_text($body['key'] ?? '',50);
    $participant = $state['participants'][$targetKey] ?? null;
    if (!$level || !$participant || !$participant['active'] || !$participant['pokemonId'] ||
        !in_array('DEX',$state['moduleGrants'][$trainer] ?? [],true) || ($state['moduleRules']['DEX'] ?? '') === 'blocked') {
        pokelar_json(403,['error'=>'Scansione di combattimento non autorizzata.']);
    }
    $pokemon = pokelar_admin_fetch_single_pokemon($pdo,$participant['pokemonId']);
    if (!$pokemon) pokelar_json(404,['error'=>'Bersaglio non disponibile.']);
    $visible = ['name','species','speciesId','types','dexNumber','nature','spriteUrl','formName'];
    if ($level >= 2) $visible = [...$visible,'rank','stats','socialStats','hpMax','abilities'];
    if ($level >= 3) {
        $visible = [...$visible,'skills','moves'];
        $pokemon['moves'] = array_values(array_filter($pokemon['moves'],static fn($move) => $move['isLearned']));
    }
    $dex = ['authorizedDexLevel'=>$level,'dexLevel'=>$level,'pokemonName'=>$pokemon['name'],'dexNumber'=>$pokemon['dexNumber'] ?? '',
        'speciesId'=>$pokemon['speciesId'],'pokemon'=>array_intersect_key($pokemon,array_flip($visible)),'lastUpdated'=>''];
    if (pokelar_equipped_module_level($pdo,$trainer,'MED') > 0) $dex['currentHp'] = $pokemon['hpCurrent'];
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
    $pdo->beginTransaction();
    try {
        $pdo->prepare('INSERT INTO dex_scan_logs (trainer_id,species_id,pokemon_name,dex_number,dex_level_used,scanned_by_email)
            VALUES (?,?,?,?,?,?)')->execute([$trainer,$dex['speciesId'],$dex['pokemonName'],$dex['dexNumber'],$level,$actor['email']]);
        $entry = null;
        if ($dex['speciesId'] && !empty($state['registerDex'])) {
            $pdo->prepare('INSERT INTO trainer_pokedex (trainer_id,species_id,seen,caught) VALUES (?,?,1,0)
                ON DUPLICATE KEY UPDATE seen=1')->execute([$trainer,$dex['speciesId']]);
            $entry = pokelar_pokedex_entry($pdo,$trainer,$dex['speciesId']);
        }
        $pdo->commit();
        pokelar_json(200,['dexTarget'=>$dex,'trainerId'=>$trainer,'entry'=>$entry]);
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}

function pokelar_battle_log_module_roll(PDO $pdo, array $user, array $body, int $logId): void
{
    $trainer = (int) ($user['trainer_id'] ?? 0);
    $module = strtoupper(pokelar_battle_text($body['moduleId'] ?? '',32));
    if (!$trainer || !$module) return;
    if ($module === 'NERO') $module = 'ROCKET';
    $pdo->beginTransaction();
    try {
        $query = $pdo->prepare("SELECT b.* FROM battle_encounters b JOIN battle_memberships m ON m.battle_id=b.id
            WHERE m.trainer_id=? AND b.status='active' ORDER BY b.id DESC LIMIT 1 FOR UPDATE");
        $query->execute([$trainer]);
        $row = $query->fetch();
        $state = $row ? pokelar_json_decode_array($row['state_json']) : [];
        if ($row && in_array($module,$state['moduleGrants'][$trainer] ?? [],true) && ($state['moduleRules'][$module] ?? '') !== 'blocked') {
            $faces = $body['results'] ?? [];
            if (is_array($faces) && array_is_list($faces) && count($faces) <= 100) {
                $faces = array_values(array_filter($faces,static fn($face) => is_int($face) && $face >= 1 && $face <= 6));
                $entry = ['kind'=>'module_roll','label'=>'Prova modulo · '.$module,'trainerId'=>$trainer,'public'=>false,
                    'roll'=>['mode'=>'digital','pool'=>count($faces),'faces'=>$faces,'successes'=>count(array_filter($faces,static fn($face)=>$face>=4)),
                        'automatic'=>0,'difficulty'=>1,'formula'=>pokelar_battle_text($body['actionName'] ?? '',200)]];
                $pdo->prepare('INSERT INTO battle_events (battle_id,round_number,request_id,actor_user_id,data_json) VALUES (?,?,?,?,?)')
                    ->execute([$row['id'],$state['round'],'dice-log-'.$logId,$user['id'],json_encode($entry)]);
                $pdo->prepare('UPDATE battle_encounters SET revision=revision+1 WHERE id=?')->execute([$row['id']]);
            }
        }
        $pdo->commit();
    } catch (Throwable $error) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $error;
    }
}
