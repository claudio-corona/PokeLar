<?php
declare(strict_types=1);

function pokelar_mega_species(array $species): bool
{
    return (bool) preg_match('/(?:^|-)mega(?:-|$)/',pokelar_slug(
        ($species['catalog_form_key'] ?? '').' '.($species['name'] ?? '').' '.($species['form_name'] ?? '')));
}

function pokelar_mega_item_category(string $category): bool
{
    return in_array(pokelar_slug($category),['megapietra','megapietre','mega-stone','mega-stones'],true);
}

function pokelar_mega_device_ids(PDO $pdo,?string $scope=null): array
{
    $q=$pdo->prepare('SELECT settings_json FROM campaign_config WHERE id=?');$q->execute([$scope??'master']);
    $settings = pokelar_json_decode_array($q->fetchColumn() ?: null);
    return array_values(array_filter($settings['megaDeviceItemIds'] ?? [],static fn($id): bool => is_int($id) && $id>0));
}

function pokelar_mega_device_name(string $name): bool
{
    return in_array(pokelar_slug($name),['pietrachiave','key-stone','megabracciale','mega-bracelet'],true);
}

function pokelar_mega_devices(PDO $pdo,int $trainer,?string $scope=null): array
{
    $q = $pdo->prepare('SELECT i.id,i.item_name,c.id AS catalog_id,c.name,c.slug FROM trainer_inventory i
        JOIN items c ON c.id=i.item_id WHERE i.trainer_id=? AND i.quantity>0
        AND NOT EXISTS (SELECT 1 FROM trainer_pokemon p WHERE p.held_inventory_id=i.id)'.
        ($scope!==null?' AND '.pokelar_item_scope_sql('c','?'):'').' ORDER BY i.id');
    $q->execute([$trainer,...($scope!==null?[$scope]:[])]);
    $compatible = pokelar_mega_device_ids($pdo,$scope);
    $result = [];
    foreach ($q->fetchAll() as $item) {
        if (in_array((int)$item['catalog_id'],$compatible,true) || pokelar_mega_device_name($item['name']) ||
            pokelar_mega_device_name($item['slug'])) $result[(int)$item['id']] = ['id'=>(int)$item['id'],'name'=>$item['item_name']];
    }
    return $result;
}

function pokelar_mega_catalog(PDO $pdo,array $species,?string $scope=null): array
{
    $metadata = pokelar_json_decode_array($species['evolution_json'] ?? null);
    $links = [];
    if (isset($metadata['mega']) && is_array($metadata['mega'])) {
        foreach ($metadata['mega'] as $entry) {
            if (is_int($entry['speciesId'] ?? null) && is_int($entry['itemId'] ?? null)) {
                $links[] = [pokelar_progression_species($pdo,$entry['speciesId']),$entry['itemId'],''];
            }
        }
    } else {
        foreach (preg_split('/\R/u',(string)($metadata['description'] ?? '')) as $line) {
            if (!preg_match('/^To:\s*([^,]+),\s*Item:\s*([^,]+)\s*$/iu',trim($line),$match) ||
                !pokelar_mega_species(['name'=>$match[1]])) continue;
            $links[] = [pokelar_evolution_species($pdo,trim($match[1])),0,trim($match[2])];
        }
    }
    if (!$links) return [];
    $stone = $pdo->prepare('SELECT id,name,category FROM items i WHERE '.($scope===null?'(id=? OR name=? OR slug=?)':'(id=? OR (name=? OR slug=?) AND ?=0) AND '.pokelar_item_scope_sql('i','?')));
    $result = [];
    foreach ($links as [$form,$itemId,$itemName]) {
        if (!$form || !pokelar_mega_species($form) || empty($species['dex_number']) ||
            ltrim($form['dex_number'],'#0')!==ltrim($species['dex_number'],'#0')) continue;
        $stone->execute([$itemId,$itemName,pokelar_slug($itemName),...($scope!==null?[$itemId,$scope]:[])]);
        $items = $stone->fetchAll();
        if (count($items)!==1 || !pokelar_mega_item_category($items[0]['category'])) continue;
        $result[(int)$form['id']] = ['species'=>$form,'stoneId'=>(int)$items[0]['id'],'stoneName'=>$items[0]['name']];
    }
    return $result;
}

function pokelar_mega_options(PDO $pdo,array $pokemon,array $species,array $state,?array $catalog = null,?string $scope=null): array
{
    $rank = pokelar_rank_index($pokemon['rank_label']);
    if ($rank===null) return [];
    $result = [];
    foreach (($catalog ?? pokelar_mega_catalog($pdo,$species,$scope)) as $id=>$option) {
        $form = $option['species'];
        $base = pokelar_pokemon_traits(['stats_json'=>null,'social_stats_json'=>null,'skills_json'=>null],$form);
        $base['social'] += array_fill_keys(POKELAR_SOCIAL,1);
        $base['skills'] = array_fill_keys(pokelar_progression_skill_keys(true),0);
        $limits = pokelar_progression_limits([],$base,$form,['attr_limits_json'=>null],$rank);
        $types = pokelar_json_decode_array($form['types_json']);
        $abilities = array_values(array_filter(pokelar_species_abilities($pdo,$form),static fn(array $a): bool => $a['abilityId']!==null));
        $moves = array_values(array_filter(pokelar_species_move_pool($pdo,$form),
            static fn(array $move): bool => $move['rank']!==null && $move['rank']<=$rank));
        $verified = count($base['attributes'])===count(POKELAR_ATTRIBUTES) && count($limits)===count(POKELAR_ATTRIBUTES) &&
            (int)$form['base_hp']>0 && $types && $abilities && $moves;
        foreach ($base['attributes'] as $key=>$score) if ($score<1 || $score>($limits[$key] ?? 0)) $verified = false;
        foreach ($types as $type) if (!is_string($type) || pokelar_type_key($type)===null) $verified = false;
        $saved = $state['megaProfiles'][$id] ?? null;
        $result[$id] = ['id'=>$id,'name'=>$form['catalog_name'] ?: $form['name'],'types'=>array_values(array_filter($types,'is_string')),
            'stoneId'=>$option['stoneId'],'stoneName'=>$option['stoneName'],'rank'=>$pokemon['rank_label'],'rankIndex'=>$rank,
            'base'=>$base,'limits'=>['attributes'=>$limits,'social'=>array_fill_keys(POKELAR_SOCIAL,5),
                'skills'=>array_fill_keys(array_keys($base['skills']),POKELAR_RANKS[$rank]['skillCap'])],
            'budget'=>array_intersect_key(POKELAR_RANKS[$rank],$base),
            'abilities'=>array_map(static fn(array $a): array => ['id'=>$a['abilityId'],'name'=>$a['name']],$abilities),
            'moves'=>$moves,'saved'=>$saved,
            'reason'=>$verified ? null : 'La forma Mega richiede basi, limiti, PS, tipi, abilità e repertorio verificati.',
            '_species'=>$form];
    }
    return $result;
}

function pokelar_mega_profile(PDO $pdo,array $option,array $draft): array
{
    if ($option['reason']) throw new DomainException($option['reason']);
    $allocation = $draft['allocation'] ?? null;
    if (!is_array($allocation) || array_diff_key($allocation,$option['base'])) throw new DomainException('Distribuzione Mega non valida.');
    $traits = $option['base'];
    foreach ($traits as $bucket=>&$values) {
        $points = $allocation[$bucket] ?? [];
        if (!is_array($points) || array_diff_key($points,$values)) throw new DomainException('Distribuzione Mega non valida.');
        foreach ($points as $key=>$amount) {
            if (!is_int($amount) || $amount<0 || $amount>$option['budget'][$bucket] ||
                $values[$key]+$amount>$option['limits'][$bucket][$key]) {
                throw new DomainException('La distribuzione Mega supera i limiti della scheda.');
            }
            $values[$key] += $amount;
        }
        if (array_sum($points)!==$option['budget'][$bucket]) throw new DomainException('Distribuisci tutti i punti Mega previsti dal Rango.');
    }
    unset($values);
    $ability = $draft['abilityId'] ?? null;
    if (!in_array($ability,array_column($option['abilities'],'id'),true)) throw new DomainException('Scegli un’abilità della forma Mega.');
    $moveIds = $draft['moveIds'] ?? null;
    if (!is_array($moveIds) || !array_is_list($moveIds) || !$moveIds ||
        array_filter($moveIds,static fn($id): bool => !is_int($id))) throw new DomainException('Scegli le mosse della forma Mega.');
    $moves = pokelar_initial_moves($pdo,$option['_species'],$option['rankIndex'],$traits['attributes']['ins']+3,
        array_map(static fn(int $id): array => ['moveId'=>$id],$moveIds),array_column($option['moves'],null,'id'));
    foreach ($moves as &$move) $move['id'] = -10000-$move['moveId'];
    unset($move);
    return ['allocation'=>$allocation,'abilityId'=>$ability,'moveIds'=>$moveIds,'traits'=>$traits,'moves'=>$moves,'rank'=>$option['rank']];
}

function pokelar_mega_sheet_summary(PDO $pdo,array $pokemon,array $species,array $trainer,?string $scope=null): ?array
{
    $catalog = pokelar_mega_catalog($pdo,$species,$scope);
    if (!$catalog) return null;
    $trainerId = (int)$trainer['id'];
    $devices = pokelar_mega_devices($pdo,$trainerId,$scope);
    $device = pokelar_progression_state($trainer)['megaDevice'] ?? null;
    $held = $pdo->prepare('SELECT item_id FROM trainer_inventory WHERE id=? AND trainer_id=? AND quantity>0');
    $held->execute([$pokemon['held_inventory_id'],$trainerId]);
    $equipped = (int)$held->fetchColumn();
    $options = pokelar_mega_options($pdo,$pokemon,$species,pokelar_progression_state($pokemon),$catalog,$scope);
    $forms = [];
    foreach ($catalog as $id=>$link) {
        $option = $options[$id] ?? [];
        $status = 'Scheda Mega da configurare';
        if (!empty($option['saved'])) {
            if (($option['saved']['rank'] ?? null)!==$pokemon['rank_label']) $status = 'Riconfigura la scheda per il rango attuale';
            else {
                try {
                    pokelar_mega_profile($pdo,$option,$option['saved']);
                    $status = 'Scheda Mega valida';
                } catch (DomainException $error) {
                    $status = 'Scheda Mega da correggere · '.$error->getMessage();
                }
            }
        }
        $form = $link['species'];
        $forms[] = ['id'=>$id,'name'=>$form['catalog_name'] ?: $form['name'],'stoneName'=>$link['stoneName'],
            'stoneEquipped'=>$equipped===$link['stoneId'] && (int)$pokemon['held_item_id']===$link['stoneId'],
            'profileStatus'=>$option['reason'] ?? $status];
    }
    return ['deviceName'=>$devices[$device]['name'] ?? null,'invalidDevice'=>$device && !isset($devices[$device]),'forms'=>$forms];
}

function pokelar_mega_save(PDO $pdo,array &$state,array $pokemon,array $species,array $body,?string $scope=null): array
{
    $id = $body['speciesId'] ?? null;
    $option = is_int($id) ? (pokelar_mega_options($pdo,$pokemon,$species,$state,null,$scope)[$id] ?? null) : null;
    if (!$option) throw new DomainException('Forma Mega priva di associazione verificata.');
    if ($block=pokelar_evolution_battle_block($pdo,$pokemon)) throw new DomainException($block);
    $profile = pokelar_mega_profile($pdo,$option,$body);
    $state['megaProfiles'][$id] = array_intersect_key($profile,array_flip(['allocation','abilityId','moveIds','rank']));
    return ['speciesId'=>$id];
}

function pokelar_mega_device_save(PDO $pdo,array &$state,int $trainer,mixed $inventory,?string $scope=null): void
{
    if ($inventory===null) {
        unset($state['megaDevice']);
        return;
    }
    if (!is_int($inventory) || !isset(pokelar_mega_devices($pdo,$trainer,$scope)[$inventory])) {
        throw new DomainException('Scegli un dispositivo compatibile presente nell’inventario dell’Allenatore.');
    }
    $state['megaDevice'] = $inventory;
}

function pokelar_catalog_mega_equipment(PDO $pdo,?int $id,string $name='',?string $scope=null): bool
{
    if (pokelar_mega_device_name($name)) return true;
    if (!$id && trim($name)==='') return false;
    $q = $pdo->prepare('SELECT id,name,slug,category FROM items i WHERE '.($scope===null?'(id=? OR (?<>\'\' AND slug=?))':'(id=? OR (?<>\'\' AND slug=? AND ?=0)) AND '.pokelar_item_scope_sql('i','?')));
    $slug = $name==='' ? '' : pokelar_slug($name);
    $q->execute([$id,$slug,$slug,...($scope!==null?[$id??0,$scope]:[])]);
    foreach ($q->fetchAll() as $row) {
        if (pokelar_mega_item_category($row['category']) || pokelar_mega_device_name($row['name']) ||
            pokelar_mega_device_name($row['slug']) || in_array((int)$row['id'],pokelar_mega_device_ids($pdo,$scope),true)) return true;
    }
    return false;
}

function pokelar_mega_equipped_locked(PDO $pdo,int $pokemon): bool
{
    $q = $pdo->prepare('SELECT id,trainer_id,held_item_id,held_item_name FROM trainer_pokemon WHERE id=?');
    $q->execute([$pokemon]);
    $row = $q->fetch();
    return $row && pokelar_catalog_mega_equipment($pdo,(int)$row['held_item_id'],(string)$row['held_item_name']) &&
        pokelar_evolution_battle_block($pdo,$row,false)!==null;
}

function pokelar_mega_inventory_locked(PDO $pdo,int $inventory): bool
{
    $q = $pdo->prepare('SELECT id FROM trainer_pokemon WHERE held_inventory_id=?');
    $q->execute([$inventory]);
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $pokemon) {
        if (pokelar_mega_equipped_locked($pdo,(int)$pokemon)) return true;
    }
    return false;
}

function pokelar_mega_active(PDO $pdo,int $trainer,int $pokemon,?string $scope=null): bool
{
    if (!pokelar_table_exists($pdo,'battle_encounters')) return false;
    $q = $pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON b.id=m.battle_id
        WHERE m.trainer_id=? AND b.status IN ('active','paused')".($scope!==null?' AND b.campaign_id=?':''));
    $q->execute([$trainer,...($scope!==null?[$scope]:[])]);
    foreach ($q->fetchAll(PDO::FETCH_COLUMN) as $json) {
        if (isset(pokelar_json_decode_array($json)['battleForms'][$pokemon]['mega'])) return true;
    }
    return false;
}


function pokelar_mega_build_preview(PDO $pdo,int $pokemonId,array $option,array $draft,?string $scope=null): ?array
{
    $profile = pokelar_mega_profile($pdo,$option,$draft);
    $ability = array_values(array_filter($option['abilities'],static fn(array $a): bool => $a['id']===$profile['abilityId']));
    $profile += ['abilities'=>$ability,'vitals'=>['status'=>'Sano']];
    $card = pokelar_admin_fetch_single_pokemon($pdo,$pokemonId,['speciesId'=>$option['id'],'mega'=>$profile],$scope);
    return $card ? pokelar_mega_preview_card($card) : null;
}

function pokelar_mega_preview_card(array $card): array
{
    return array_intersect_key($card,array_flip(['name','species','dexNumber','spriteUrl','types','stats','socialStats','skills','hpMax','willMax','abilities','moves']));
}
