<?php
declare(strict_types=1);

function pokelar_temporary_species(array $species): bool
{
    $data = pokelar_json_decode_array($species['evolution_json'] ?? null);
    return ($data['temporary'] ?? false) === true ||
        (bool) preg_match('/(?:^|-)(?:mega|gigantamax|dynamax|terastal|primal|battle-bond)(?:-|$)/',
            pokelar_slug(implode(' ', [$species['name'] ?? '', $species['form_name'] ?? '', $species['catalog_form_key'] ?? ''])));
}

function pokelar_species_evolution(array $row): array
{
    $data = pokelar_json_decode_array($row['evolution_json'] ?? null);
    $links = ['from'=>[], 'to'=>[], 'stage'=>$data['stage'] ?? null];
    foreach (preg_split('/\R/u', (string) ($data['description'] ?? '')) as $line) {
        if (!preg_match('/^(From|To):\s*([^,]+)(?:,\s*(.*))?$/iu', trim($line), $parts)) continue;
        $name = trim($parts[2]);
        if (pokelar_temporary_species(['name'=>$name])) continue;
        $conditions = [];
        foreach (preg_split('/,\s*/u', $parts[3] ?? '') as $clause) {
            $pair = explode(':', $clause, 2);
            if (count($pair) === 2) $conditions[strtolower(trim($pair[0]))] = trim($pair[1]);
        }
        $links[strtolower($parts[1])][] = ['name'=>$name, 'conditions'=>$conditions, 'text'=>$parts[3] ?? ''];
    }
    // A structured direction, when present, is authoritative for that direction.
    foreach (['from','to'] as $direction) {
        if (!isset($data[$direction]) || !is_array($data[$direction])) continue;
        $links[$direction] = [];
        foreach ($data[$direction] as $entry) {
            if (!is_array($entry) || !is_int($entry['speciesId'] ?? null) || $entry['speciesId']<=0 ||
                ($entry['temporary'] ?? false) === true || !is_array($entry['conditions'] ?? null)) continue;
            $conditions = array_change_key_case($entry['conditions']);
            $text = [];
            foreach ($conditions as $key=>$value) {
                if (is_scalar($value)) $text[] = $key.': '.(is_bool($value) ? ($value ? 'sì' : 'no') : $value);
            }
            $links[$direction][] = ['speciesId'=>$entry['speciesId'],'conditions'=>$conditions,
                'text'=>is_string($entry['text'] ?? null) ? $entry['text'] : implode(', ', $text)];
        }
    }
    if (!in_array($links['stage'], [1,2,3], true)) {
        $links['stage'] = (!$links['from'] && !$links['to']) || pokelar_temporary_species($row) ? null :
            ($links['from'] ? ($links['to'] ? 2 : 3) : 1);
    }
    return $links;
}

function pokelar_evolution_species(PDO $pdo, string $name): array
{
    $form = preg_replace('/\s*\(([^()]+?)\s+Form\)$/i', '-$1', $name);
    $regional = preg_replace_callback('/-(Galar|Hisui|Alola|Paldea)$/i', static fn(array $m): string =>
        '-'.['galar'=>'Galarian','hisui'=>'Hisuian','alola'=>'Alolan','paldea'=>'Paldean'][strtolower($m[1])], $form);
    $aliases = [$name,$form,$regional];
    $query = $pdo->prepare('SELECT * FROM pokemon_species WHERE name=? OR form_name=? OR catalog_name=? OR catalog_form_key=?');
    foreach (array_unique($aliases) as $alias) {
        $query->execute([$alias,$alias,$alias,pokelar_slug($alias)]);
        $rows = $query->fetchAll();
        if ($rows) return count($rows) === 1 ? $rows[0] : [];
    }
    return [];
}

function pokelar_evolution_link_species(PDO $pdo,array $entry): array
{
    return isset($entry['speciesId']) ? pokelar_progression_species($pdo,$entry['speciesId']) :
        pokelar_evolution_species($pdo,$entry['name']);
}

function pokelar_species_abilities(PDO $pdo,array $species): array
{
    $find = $pdo->prepare('SELECT id,name_it,mechanical_effects,description FROM abilities
        WHERE name_en=? OR name_it=? ORDER BY id LIMIT 1');
    $result = [];
    foreach (pokelar_json_decode_array($species['abilities_json'] ?? null) as $name) {
        if (!is_string($name) || trim($name)==='') continue;
        $find->execute([$name,$name]);
        $ability = $find->fetch();
        $key = $ability ? 'id:'.$ability['id'] : pokelar_slug($name);
        $result[$key] = ['abilityId'=>$ability ? (int)$ability['id'] : null, 'name'=>$ability['name_it'] ?? $name,
            'description'=>$ability['mechanical_effects'] ?? $ability['description'] ?? '', 'isActive'=>true];
    }
    return array_values($result);
}

function pokelar_evolution_item_names(string $name): array
{
    $aliases = [
        'fire-stone'=>'Pietrafocaia','water-stone'=>'Pietraidrica','thunder-stone'=>'Pietratuono',
        'leaf-stone'=>'Pietrafoglia','moon-stone'=>'Pietralunare','sun-stone'=>'Pietrasolare',
        'shiny-stone'=>'Pietrabrillo','dusk-stone'=>'Pietranera','black-augurite'=>'Neropietra','dawn-stone'=>'Pietralbore','ice-stone'=>'Pietragelo',
        'king-s-rock'=>'Roccia di Re','kings-rock'=>'Roccia di Re','metal-coat'=>'Metalcoperta','protector'=>'Copertura',
        'dragon-scale'=>'Squamadrago','dragon-fang'=>'Dentedidrago','electirizer'=>'Elettrotore',
        'magmarizer'=>'Magmatore','upgrade'=>'Upgrade','dubious-disc'=>'Discodubbio','reaper-cloth'=>'Terrorpanno',
        'sachet'=>'Bustina aromi','whipped-dream'=>'Dolcespuma','razor-claw'=>'Affilartigli',
        'auspicious-armor'=>'Armatura fausta','malicious-armor'=>'Armatura infausta',
        'peat-moss'=>'Peat Moss','everstone'=>'Pietrastante','razor-fang'=>'Affilodente','oval-stone'=>'Pietraovale',
        'sweet-apple'=>'Dolcemela','syrupy-apple'=>'Melamelassa','tart-apple'=>'Aspramela','gracidea-flower'=>'Gracidea',
    ];
    $slug = pokelar_slug($name);
    return array_unique([$name,$slug,$aliases[$slug] ?? $name,pokelar_slug($aliases[$slug] ?? $name)]);
}

function pokelar_evolution_items(PDO $pdo,array $pokemon,string $name,string $mode,?bool $consume,?int $selected=null,?string $scope=null): array
{
    $names = array_values(pokelar_evolution_item_names($name));
    $marks = implode(',',array_fill(0,count($names),'?'));
    $wearing = match($mode) {
        'held'=>' AND i.id=?',
        'bag'=>' AND NOT EXISTS (SELECT 1 FROM trainer_pokemon holder WHERE holder.held_inventory_id=i.id)',
        default=>'',
    };
    $chosen = $selected===null ? ' ORDER BY i.id' : ' AND i.id=? FOR UPDATE';
    $q = $pdo->prepare("SELECT i.id,i.item_name,i.used_count,i.units_json,c.name,c.slug,c.category,c.is_consumable,c.effect FROM trainer_inventory i
        JOIN items c ON i.item_id=c.id WHERE i.trainer_id=? AND i.quantity>0
        AND (c.name IN ($marks) OR c.slug IN ($marks))".($scope!==null?' AND '.pokelar_item_scope_sql('c','?'):'')." $wearing $chosen");
    $q->execute([(int)$pokemon['trainer_id'],...$names,...$names,...($scope!==null?[$scope]:[]),...($mode==='held' ? [(int)($pokemon['held_inventory_id'] ?? 0)] : []),
        ...($selected===null ? [] : [$selected])]);
    $items = [];
    foreach ($q->fetchAll() as $row) {
        $equipment = pokelar_mega_item_category($row['category']) || pokelar_mega_device_name($row['name']) ||
            pokelar_mega_device_name($row['slug']);
        $used = !$equipment && ($consume ?? ($mode==='bag' &&
            (int)$row['is_consumable']!==0 && preg_match('/\b(?:monouso|single-use)\b/iu',$row['effect'] ?? '')));
        if ($used && (!empty($row['used_count']) || pokelar_json_decode_array($row['units_json']))) continue;
        $items[] = ['id'=>(int)$row['id'],'name'=>$row['item_name'],'consume'=>$used];
    }
    return $items;
}

function pokelar_evolution_gender(string $value): ?string
{
    return match(pokelar_slug($value)) {
        'female','f','femmina'=>'female', 'male','m','maschio'=>'male', default=>null,
    };
}

function pokelar_evolution_requirements(PDO $pdo,array $entry,array $species,array $pokemon,array $known,?string $scope=null): array
{
    $conditions = $entry['conditions'];
    $label = static fn(string $key): string => is_scalar($conditions[$key] ?? null) ? trim((string)$conditions[$key]) : '';
    $cost = ['fast'=>10,'medium'=>30,'slow'=>50][strtolower($label('speed'))] ?? null;
    $reason = null;
    $checks = [];
    $master = [];
    if (array_key_exists('speed',$conditions) && $cost===null) $reason = 'Velocità di evoluzione non verificata.';
    if ($cost!==null) $checks[] = 'Preparazione: '.$cost.' TP';
    $special = $label('special');
    $item = $label('item') ?: $label('stone');
    $mode = $label('itemmode') ?: 'bag';
    if (preg_match('/^(?:Trade while holding|Wearing)\s+(?:an?\s+)?(.+)$/i',$special,$match)) {
        if ($item && pokelar_slug($item)!==pokelar_slug($match[1])) $reason ??= 'Strumento richiesto da verificare nel catalogo.';
        $item = $match[1];
        $mode = 'held';
    }
    $consume = $conditions['consumeitem'] ?? null;
    if (!in_array($mode,['bag','held','possess'],true) || ($mode==='possess' && $consume===true) || (array_key_exists('consumeitem',$conditions) && !is_bool($consume)) || (!$item && array_intersect(['item','stone','itemmode','consumeitem'],array_keys($conditions)))) {
        $reason ??= 'Requisito dello strumento incompleto.';
    }
    $items = $item && !$reason ? pokelar_evolution_items($pdo,$pokemon,$item,$mode,$consume,null,$scope) : [];
    if ($item && !$items) $reason ??= $mode==='held' ?
        'Il Pokémon deve tenere lo strumento compatibile collegato all’inventario.' : 'Serve uno strumento compatibile disponibile in Borsa.';
    if ($item) $checks[] = match($mode) {
        'held'=>'Strumento tenuto: ', 'possess'=>'Strumento posseduto: ', default=>'Strumento in Borsa: ',
    }.$item;

    $stat = strtolower($label('stat'));
    $value = $label('value');
    $traits = pokelar_pokemon_traits($pokemon,$species);
    $score = match($stat) {
        'happiness','loyalty'=>pokelar_relationship($pokemon[$stat] ?? null),
        'beauty'=>$traits['social']['beauty'] ?? null,
        default=>null,
    };
    if (in_array($stat,['happiness','loyalty','beauty'],true) && ctype_digit($value) && (int)$value<=99 &&
        ($stat==='beauty' || (int)$value<=5)) {
        $statLabel = ['happiness'=>'Felicità','loyalty'=>'Lealtà','beauty'=>'Bellezza'][$stat];
        $checks[] = $statLabel.' almeno '.$value;
        if ($score===null || $score<(int)$value) $reason ??= $statLabel.' insufficiente o non documentata.';
    } elseif (isset($conditions['stat']) || isset($conditions['value'])) {
        $master[] = trim($label('stat').' '.$value);
    }
    $move = $label('move');
    if (preg_match('/^(?:Learn(?:ing)?)\s+(.+?)(?:\s+and use it in battle)?$/i',$special,$match)) $move = $move ?: $match[1];
    if ($move) {
        $catalog = pokelar_catalog_move($pdo,$move);
        $aliases = array_map('pokelar_slug',array_filter([$move,$catalog['name_it'] ?? '',$catalog['name_en'] ?? '']));
        if (!array_filter($known,static fn(array $learned): bool => (!empty($catalog) && (int)$learned['move_id']===(int)$catalog['id']) ||
            in_array(pokelar_slug($learned['move_name']),$aliases,true))) $reason ??= 'Il Pokémon deve conoscere '.$move.'.';
        $checks[] = 'Mossa appresa: '.($catalog['name_it'] ?? $move);
    } elseif (array_key_exists('move',$conditions)) {
        $reason ??= 'Mossa richiesta non documentata.';
    }
    $gender = $label('gender');
    if (!$gender && pokelar_evolution_gender($special)!==null) $gender = $special;
    if ($gender) {
        $required = pokelar_evolution_gender($gender);
        if ($required===null) $master[] = $gender;
        elseif (pokelar_evolution_gender((string)($pokemon['gender'] ?? ''))!==$required) $reason ??= 'Genere richiesto assente o diverso.';
        if ($required!==null) $checks[] = $required==='female' ? 'Femmina' : 'Maschio';
    }
    if ($special && pokelar_evolution_gender($special)===null && !preg_match('/^Learn(?:ing)?\s+(?!.*and use it in battle$).+$/i',$special)) {
        $master[] = $special;
    }
    foreach (array_diff_key($conditions,array_flip(['speed','item','stone','itemmode','consumeitem','stat','value','move','gender','special'])) as $key=>$condition) {
        $master[] = is_scalar($condition) ? $key.': '.$condition : $key;
    }
    if (!$conditions && trim($entry['text'])!=='') $master[] = $entry['text'];
    $master = array_values(array_unique(array_filter($master,static fn(string $text): bool => trim($text)!=='')));
    if ((!$checks && !$master) || preg_match('/^(?:\?+|unknown|tbd|n\/a)$/i',$special ?: trim($entry['text']))) {
        $reason ??= 'Condizioni evolutive assenti o da documentare nel catalogo.';
    }

    return ['cost'=>$cost ?? (isset($conditions['speed']) ? null : 0),'items'=>$items,'requiresMaster'=>(bool)$master,
        'checks'=>$checks,'masterChecks'=>$master,'itemMode'=>$item ? $mode : null,'_itemName'=>$item,'_consume'=>$consume,
        'consumeItem'=>(bool)array_filter($items,static fn(array $i): bool => $i['consume']),'reason'=>$reason];
}

function pokelar_evolution_battle_block(PDO $pdo,array $pokemon,bool $includeForm=true): ?string
{
    $form = pokelar_json_decode_array($pokemon['battle_profile_json'] ?? null)['battlePersistentForm'] ?? [];
    if ($includeForm && $form && ($form['expiresAt'] ?? PHP_INT_MAX)>time()) return 'Attendi la fine della trasformazione temporanea.';
    if (!pokelar_table_exists($pdo,'battle_encounters')) return null;
    $q = $pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON b.id=m.battle_id
        WHERE m.trainer_id=? AND b.status IN ('draft','active','paused')".(isset($pokemon['campaign_id'])?' AND b.campaign_id=?':''));
    $q->execute([$pokemon['trainer_id'],...(isset($pokemon['campaign_id'])?[$pokemon['campaign_id']]:[])]);
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $json) {
        foreach (pokelar_json_decode_array($json)['participants'] ?? [] as $member) {
            if ((int)($member['pokemonId'] ?? 0)===(int)$pokemon['id']) return 'Rimuovi il Pokémon dalla lotta in preparazione o concludi l’incontro.';
        }
    }
    return null;
}

function pokelar_evolution_ability_plan(array $current,array $next): array
{
    $retained = [];
    $added = [];
    foreach ($next as $ability) {
        $match = null;
        foreach ($current as $existing) {
            if (($ability['abilityId'] && $ability['abilityId']===$existing['abilityId']) ||
                pokelar_slug($ability['name'])===pokelar_slug($existing['name']) ||
                pokelar_slug($ability['name'])===pokelar_slug((string)$existing['nameEn'])) {
                $match = $existing;
                break;
            }
        }
        if ($match) $retained[$match['id']] = $match;
        else $added[] = $ability;
    }
    $removed = array_values(array_filter($current, static fn(array $ability): bool => !isset($retained[$ability['id']])));
    return ['retained'=>array_values($retained),'added'=>$added,'removed'=>$removed];
}

function pokelar_evolution_plan(array $pokemon,array $species,array $target,array $state,string $mode,array $known,array $abilities): array
{
    $traits = pokelar_pokemon_traits($pokemon,$species);
    $previous = $traits['attributes'];
    $oldBase = pokelar_json_decode_array($species['base_stats_json'] ?? null);
    $newBase = pokelar_json_decode_array($target['base_stats_json'] ?? null);
    $limits = pokelar_json_decode_array($target['attr_limits_json'] ?? null);
    $types = pokelar_json_decode_array($target['types_json'] ?? null);
    $reason = null;
    foreach (POKELAR_ATTRIBUTES as $key=>$_) {
        $limit = $limits[$key.'Max'] ?? $limits[$key] ?? null;
        if (!isset($previous[$key]) || !is_numeric($oldBase[$key] ?? null) || (int)$oldBase[$key]<1 ||
            !is_numeric($newBase[$key] ?? null) || (int)$newBase[$key]<1 || !is_numeric($limit) || (int)$limit<(int)$newBase[$key]) {
            $reason = 'Basi o limiti degli attributi non documentati per questo passaggio.';
            continue;
        }
        // Keep allocated points and permanent changes while replacing only the species base.
        $traits['attributes'][$key] = max(1,(int)$newBase[$key]+$previous[$key]-(int)$oldBase[$key]);
        $limits[$key] = (int)$limit;
        $limits[$key.'Max'] = (int)$limit;
    }
    if (!is_numeric($target['base_hp'] ?? null) || (int)$target['base_hp']<=0 || !$types ||
        array_filter($types,static fn($type): bool => !is_string($type) || pokelar_type_key($type)===null)) {
        $reason ??= 'PS base o tipi della specie di arrivo da documentare.';
        $types = array_filter($types,'is_string');
    }
    if (!$abilities['retained'] && !$abilities['added']) $reason ??= 'Abilità della specie di arrivo da documentare.';
    $name = $target['catalog_name'] ?: $target['name'];
    $stats = array_replace(pokelar_json_decode_array($pokemon['stats_json']),$traits['attributes']);
    $social = pokelar_json_decode_array($pokemon['social_stats_json']) + $traits['social'];
    $after = array_replace($pokemon,[
        'species_id'=>$target['id'],'species_name'=>$name,'form_name'=>$target['form_name'],'dex_number'=>$target['dex_number'],
        'stats_json'=>pokelar_json_encode_nullable($stats),'social_stats_json'=>pokelar_json_encode_nullable($social),
        'hp_base'=>$target['base_hp'],'attr_limits_json'=>pokelar_json_encode_nullable($limits),'types'=>implode(' / ',$types),
        'sprite_url'=>$target['sprite_url'],
    ]);
    if (empty($pokemon['nickname']) && in_array($pokemon['name'],[$species['name'],$species['catalog_name'] ?? null,$pokemon['species_name']],true)) {
        $after['name'] = $name;
    }
    $beforeDerived = pokelar_pokemon_derived($pokemon,$species,$mode);
    $afterDerived = pokelar_pokemon_derived($after,$target,$mode);
    $vitals = [];
    foreach (['hp'=>['maxHp','hp_current','hp_max'],'will'=>['maxWill','will_current','will_max']] as $key=>[$derived,$current,$max]) {
        $oldMax = max(1,$beforeDerived[$derived] ?? (int)$pokemon[$max]);
        $after[$max] = max(1,$afterDerived[$derived] ?? (int)$pokemon[$max]);
        $oldCurrent = min($oldMax,max(0,(int)$pokemon[$current]));
        $after[$current] = min($after[$max],$oldCurrent);
        $vitals[$key] = ['before'=>$oldCurrent,'beforeMax'=>$oldMax,'after'=>$after[$current],'afterMax'=>$after[$max]];
    }
    $rank = pokelar_rank_index($pokemon['rank_label']);
    $newLimits = pokelar_progression_limits($state,$traits,$target,$after,$rank);
    $oldLimits = pokelar_progression_limits($state,['attributes'=>$previous],$species,$pokemon,$rank);
    $attributes = [];
    foreach ($traits['attributes'] as $key=>$value) {
        $attributes[$key] = ['before'=>$previous[$key] ?? null,'after'=>$value,'beforeLimit'=>$oldLimits[$key] ?? null,'afterLimit'=>$newLimits[$key] ?? null];
    }
    $oldLearnset = pokelar_learnset($species,true);
    $newLearnset = pokelar_learnset($target,true);
    $summary = array_map(static fn(array $entry): string =>
        ($entry['rank']===null ? '' : POKELAR_RANKS[$entry['rank']]['name'].': ').$entry['name'],$newLearnset);
    $after['learnset_summary'] = $summary ? implode("\n",$summary) : null;
    $after['evolution_line'] = pokelar_json_decode_array($target['evolution_json'] ?? null)['description'] ?? null;
    $after['type_matchups_json'] = pokelar_json_encode_nullable(pokelar_type_matchups($after['types'],
        pokelar_json_decode_array($pokemon['battle_profile_json'] ?? null)['typeOverrides'] ?? []));
    return ['record'=>$after,'reason'=>$reason,'preview'=>[
        'from'=>$pokemon['species_name'] ?: $species['name'],'to'=>$name,'form'=>$after['form_name'],
        'typesBefore'=>$pokemon['types'],'typesAfter'=>$after['types'],'attributes'=>$attributes,
        'vitals'=>$vitals,'abilities'=>array_map(static fn(array $list): array => array_column($list,'name'),$abilities),
        'knownMoves'=>array_column($known,'move_name'),'moveLimitBefore'=>$beforeDerived['moveLimit'],'moveLimitAfter'=>$afterDerived['moveLimit'],
        'newLearnset'=>array_values(array_column(array_diff_key($newLearnset,$oldLearnset),'name')),
    ]];
}

function pokelar_evolution_options(PDO $pdo,array $species,array $pokemon,array $state,?string $scope=null): array
{
    if (!$species || pokelar_temporary_species($species)) return [];
    $links = pokelar_species_evolution($species)['to'];
    if (!$links) return [];
    $known = pokelar_known_moves($pdo,(int)$pokemon['id']);
    $abilities = pokelar_fetch_pokemon_abilities(pokelar_prepare_pokemon_abilities($pdo),(int)$pokemon['id']);
    $mode = pokelar_defense_mode($pdo,$scope);
    $unavailable = pokelar_evolution_battle_block($pdo,$pokemon);
    if (!empty($pokemon['held_inventory_id']) && pokelar_evolution_items($pdo,$pokemon,'Everstone','held',false,null,$scope)) {
        $unavailable ??= 'Rimuovi la Pietrastante prima di evolvere.';
    }
    $result = [];
    foreach ($links as $entry) {
        $target = pokelar_evolution_link_species($pdo,$entry);
        if (!$target || (int)$target['id']===(int)$species['id'] || pokelar_temporary_species($target) ||
            ($target['dex_number'] && $species['dex_number'] && ltrim((string)$target['dex_number'],'#0')===ltrim((string)$species['dex_number'],'#0'))) continue;
        $requirements = pokelar_evolution_requirements($pdo,$entry,$species,$pokemon,$known,$scope);
        $targetId = (int)$target['id'];
        $key = hash('sha256',json_encode([$species['id'],$targetId,$entry['conditions'],$entry['text']],JSON_THROW_ON_ERROR));
        $changes = pokelar_evolution_ability_plan($abilities,pokelar_species_abilities($pdo,$target));
        $plan = pokelar_evolution_plan($pokemon,$species,$target,$state,$mode,$known,$changes);
        $preview = $plan['preview'];
        $request = $state['evolutionRequest'] ?? null;
        $isReady = (int)$state['readyEvolution']===$targetId && ($request===null || $request['branch']===$key);
        $costPaid = $isReady && $request===null;
        $token = hash('sha256',json_encode([
            $key,$pokemon['id'],$pokemon['trainer_id'],$pokemon['training_points'],$pokemon['progression_json'],
            $preview,$changes,$requirements,$unavailable,
        ],JSON_THROW_ON_ERROR));
        $reason = $requirements['reason'] ?? $plan['reason'] ?? $unavailable;
        $result[$key] = array_replace($requirements,[
            'id'=>$targetId,'branch'=>$key,'name'=>$preview['to'],'form'=>$preview['form'],'conditions'=>$entry['text'],
            'reason'=>$reason,'ready'=>$isReady,'costPaid'=>$costPaid,'previewToken'=>$token,'preview'=>$preview,
            '_record'=>$plan['record'],'_abilities'=>$changes,
        ]);
    }
    // Old requests had only a species ID. A duplicate destination requires a fresh branch selection.
    if (($state['evolutionRequest'] ?? null)===null && count(array_filter($result,static fn(array $entry): bool => $entry['ready']))>1) {
        foreach ($result as &$entry) {
            if (!$entry['ready']) continue;
            $entry['ready'] = $entry['costPaid'] = false;
        }
        unset($entry);
    }
    return $result;
}

function pokelar_apply_evolution(PDO $pdo,array $candidate,?string $scope=null): void
{
    $record = $candidate['_record'];
    $columns = ['name','species_id','species_name','form_name','dex_number','types','hp_base','sprite_url','stats_json','social_stats_json',
        'type_matchups_json','attr_limits_json','evolution_line','learnset_summary','hp_max','will_max','hp_current','will_current'];
    $set = implode(',',array_map(static fn(string $column): string => $column.'=?',$columns));
    $pdo->prepare("UPDATE trainer_pokemon SET $set WHERE id=?".($scope!==null?' AND campaign_id=?':''))->execute([...array_map(static fn(string $key) => $record[$key],$columns),$record['id'],...($scope!==null?[$scope]:[])]);
    $delete = $pdo->prepare('DELETE FROM trainer_pokemon_abilities WHERE trainer_pokemon_id=? AND id=?');
    foreach ($candidate['_abilities']['removed'] as $ability) $delete->execute([$record['id'],$ability['id']]);
    $insert = $pdo->prepare('INSERT INTO trainer_pokemon_abilities (trainer_pokemon_id,ability_id,ability_name,description,is_active) VALUES (?,?,?,?,?)');
    foreach ($candidate['_abilities']['added'] as $ability) {
        $insert->execute([$record['id'],$ability['abilityId'],$ability['name'],$ability['description'],(int)$ability['isActive']]);
    }
}

function pokelar_evolution_action(PDO $pdo,array &$state,array $pokemon,array $species,string $action,array $body,bool $master,?string $scope=null): array
{
    if ($action==='evolve' && !$master) throw new DomainException('Operazione riservata al Master.',403);
    $pending = $state['evolutionRequest'] ?? null;
    $ready = $state['readyEvolution'];
    if ($action==='cancel_evolution') {
        if ($ready===null) throw new DomainException('Nessuna richiesta di evoluzione in attesa.');
        $refund = 0;
        if ($pending===null) {
            $q = $pdo->prepare("SELECT action,points_delta,details_json FROM pokemon_training_history WHERE pokemon_id=?
                AND action IN ('prepare_evolution','evolve','cancel_evolution') ORDER BY id DESC LIMIT 1");
            $q->execute([$pokemon['id']]);
            $previous = $q->fetch();
            if (($previous['action'] ?? '')==='prepare_evolution' && (int)(pokelar_json_decode_array($previous['details_json'])['speciesId'] ?? 0)===(int)$ready) {
                $refund = max(0,-(int)$previous['points_delta']);
            }
        }
        $state['readyEvolution'] = null;
        unset($state['evolutionRequest']);
        return [$refund,['speciesId'=>$ready,'branch'=>$pending['branch'] ?? null,'declined'=>$master]];
    }
    $branch = $body['branch'] ?? null;
    if (!is_string($branch) || !preg_match('/^[a-f0-9]{64}$/D',$branch)) throw new DomainException('Seleziona un ramo evolutivo.');
    $candidate = pokelar_evolution_options($pdo,$species,$pokemon,$state,$scope)[$branch] ?? null;
    if (!$candidate || $candidate['reason']) throw new DomainException($candidate['reason'] ?? 'Ramo evolutivo non disponibile.');
    $token = $body['previewToken'] ?? null;
    if (!is_string($token) || !hash_equals($candidate['previewToken'],$token)) throw new DomainException('La scheda è cambiata. Riapri l’anteprima evolutiva.');
    $cost = $candidate['costPaid'] ? 0 : $candidate['cost'];
    if ($cost===null || $cost>(int)$pokemon['training_points']) throw new DomainException('Training Points insufficienti o costo non verificato.');
    if ($action==='prepare_evolution') {
        if ($ready!==null) throw new DomainException('Ritira la richiesta in attesa prima di selezionare un altro ramo.');
        $state['readyEvolution'] = $candidate['id'];
        $state['evolutionRequest'] = ['branch'=>$branch,'sourceId'=>(int)$species['id'],'targetId'=>$candidate['id']];
        return [0,['speciesId'=>$candidate['id'],'branch'=>$branch]];
    }
    if (!$candidate['ready']) throw new DomainException('Prima invia una richiesta per questo ramo.');
    if ($candidate['requiresMaster'] && ($body['conditionsConfirmed'] ?? null)!==true) {
        throw new DomainException('Conferma le condizioni evolutive che richiedono una verifica del Master.');
    }
    $itemId = $body['inventoryId'] ?? null;
    $consumed = false;
    if ($candidate['items']) {
        $items = array_column($candidate['items'],null,'id');
        if (!is_int($itemId) || !isset($items[$itemId])) throw new DomainException('Seleziona lo strumento evolutivo indicato.');
        $locked = pokelar_evolution_items($pdo,$pokemon,$candidate['_itemName'],$candidate['itemMode'],$candidate['_consume'],$itemId,$scope);
        if (!$locked || $locked[0]!==$items[$itemId]) throw new DomainException('Strumento evolutivo cambiato o non più disponibile.');
        $consumed = $locked[0]['consume'];
        if ($consumed) {
            pokelar_inventory_consume($pdo,(int)$pokemon['trainer_id'],$itemId,$scope,$candidate['itemMode']==='held'?(int)$pokemon['id']:null);
            if ($candidate['itemMode']==='held') {
                $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id=NULL,held_item_id=NULL,held_item_name=NULL
                    WHERE id=? AND held_inventory_id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$pokemon['id'],$itemId,...($scope!==null?[$scope]:[])]);
            }
        }
    }
    pokelar_apply_evolution($pdo,$candidate,$scope);
    $state['readyEvolution'] = null;
    unset($state['evolutionRequest']);
    return [-$cost,['speciesId'=>$candidate['id'],'previousSpeciesId'=>(int)$species['id'],'branch'=>$branch,
        'inventoryId'=>$candidate['items'] ? $itemId : null,'itemConsumed'=>$consumed,
        'conditionsConfirmed'=>($body['conditionsConfirmed'] ?? false)===true,'changes'=>$candidate['preview']]];
}
