<?php
declare(strict_types=1);
require_once __DIR__ . '/activity_will.php';
require_once __DIR__ . '/campaign_activity_sessions.php';
require_once __DIR__.'/item_triggers.php';
require_once __DIR__.'/pokemon_evolution.php';
require_once __DIR__.'/pokemon_mega.php';
require_once __DIR__.'/pokemon_skill_cleanup.php';
require_once __DIR__.'/campaign_activity_training_guard.php';

const POKELAR_RANKS = [
    ['name'=>'Starter',  'attributes'=>0,  'social'=>0,  'skills'=>5,  'skillCap'=>1, 'targets'=>1,  'rankCost'=>null, 'retrainCost'=>1],
    ['name'=>'Rookie',   'attributes'=>2,  'social'=>2,  'skills'=>10, 'skillCap'=>2, 'targets'=>2,  'rankCost'=>5,  'retrainCost'=>10],
    ['name'=>'Standard', 'attributes'=>4,  'social'=>4,  'skills'=>14, 'skillCap'=>3, 'targets'=>3,  'rankCost'=>15, 'retrainCost'=>20],
    ['name'=>'Advanced', 'attributes'=>6,  'social'=>6,  'skills'=>17, 'skillCap'=>4, 'targets'=>4,  'rankCost'=>25, 'retrainCost'=>25],
    ['name'=>'Expert',   'attributes'=>8,  'social'=>8,  'skills'=>19, 'skillCap'=>5, 'targets'=>5,  'rankCost'=>30, 'retrainCost'=>30],
    ['name'=>'Ace',      'attributes'=>10, 'social'=>10, 'skills'=>20, 'skillCap'=>5, 'targets'=>6,  'rankCost'=>35, 'retrainCost'=>35],
    ['name'=>'Master',   'attributes'=>10, 'social'=>10, 'skills'=>22, 'skillCap'=>5, 'targets'=>8,  'rankCost'=>40, 'retrainCost'=>40],
    ['name'=>'Champion', 'attributes'=>14, 'social'=>14, 'skills'=>25, 'skillCap'=>5, 'targets'=>10, 'rankCost'=>50, 'retrainCost'=>45],
];

const POKELAR_TRAINER_ATTRIBUTE_LIMIT = 5;
const POKELAR_TRAINER_AGE_BONUSES = [
    'Child' => ['attributes'=>0, 'social'=>0],
    'Teen' => ['attributes'=>2, 'social'=>2],
    'Adult' => ['attributes'=>4, 'social'=>4],
    'Senior' => ['attributes'=>3, 'social'=>6],
];
const POKELAR_ATTRIBUTES = ['str'=>'strength','dex'=>'dexterity','vit'=>'vitality','spe'=>'special','ins'=>'insight'];
const POKELAR_SOCIAL = ['tough','cool','beauty','cute','clever'];
const POKELAR_SKILLS = [
    'brawl'=>['Rissa','FIGHT','Lotta'], 'evasion'=>['Schivata','FIGHT','Evasione'],
    'throw'=>['Lancio','FIGHT'], 'weapon'=>['Armi','FIGHT'], 'channel'=>['Canalizzazione','FIGHT','Canalizzare'],
    'clash'=>['Contrasto','FIGHT','Scontro'], 'alert'=>['Allerta','SURVIVE'],
    'athletic'=>['Atletica','SURVIVE','Athletics'], 'nature'=>['Natura','SURVIVE'], 'stealth'=>['Furtività','SURVIVE'],
    'empathy'=>['Empatia','SOCIAL'], 'charm'=>['Fascino','SOCIAL','Allure'], 'etiquette'=>['Etichetta','SOCIAL','Galateo'],
    'intimidate'=>['Intimidire','SOCIAL'], 'perform'=>['Esibizione','SOCIAL','Intrattenere','Esibire'],
    'crafts'=>['Artigianato','KNOW','Craft'], 'lore'=>['Conoscenza Pokémon','KNOW','Storia','Conoscenza'], 'medicine'=>['Medicina','KNOW'],
    'science'=>['Scienza','KNOW'], 'cooking'=>['Cucina','EXTRA'],
];

function pokelar_rank_index(?string $name): ?int
{
    $key = pokelar_slug(trim((string) $name));
    $aliases = [
        'iniziale'=>0, 'principiante'=>0, 'asso'=>5, 'dilettante'=>1, 'esordiente'=>1, 'debuttante'=>1, 'intermedio'=>2,
        'esperto'=>4, 'avanzato'=>3, 'maestro'=>6, 'campione'=>7,
    ];
    foreach (POKELAR_RANKS as $i => $rank) {
        if (strtolower($rank['name']) === $key) return $i;
    }
    return $aliases[$key] ?? null;
}

function pokelar_skill_key(string $name): ?string
{
    $key = pokelar_slug(preg_replace('/\s*\([^)]*\)\s*$/u', '', $name));
    foreach (POKELAR_SKILLS as $id => $definition) {
        if ($key === $id || $key === pokelar_slug($definition[0]) || in_array($key, array_map('pokelar_slug', array_slice($definition, 2)), true)) return $id;
    }
    return null;
}

function pokelar_progression_skill_keys(bool $pokemon): array
{
    $excluded = $pokemon ? ['throw','weapon','crafts','lore','science','cooking','empathy','medicine'] : ['channel','charm','clash'];
    return array_diff(array_keys(POKELAR_SKILLS), $excluded);
}

function pokelar_relationship(mixed $value): ?int
{
    return is_scalar($value) && preg_match('/^[0-5]$/D', trim((string) $value)) ? (int) $value : null;
}

const POKELAR_COMBAT_DEFAULTS=['damageMode'=>'standard','actionLimit'=>5,'autoRoll'=>false,'autoPass'=>false];

function pokelar_combat_settings(PDO $pdo,string $campaign,bool $lock=false):array{
    $q=$pdo->prepare('SELECT settings_json FROM campaign_config WHERE id=?'.($lock?' FOR UPDATE':''));
    $q->execute([$campaign]);
    return pokelar_json_decode_array($q->fetchColumn()?:null);
}
function pokelar_save_combat_settings(PDO $pdo,string $campaign,array $body,string $email):array{
    $settings=pokelar_combat_settings($pdo,$campaign,true);
    $rules=$body['combatRules']??null;
    if(!is_array($rules)||array_diff_key($rules,POKELAR_COMBAT_DEFAULTS)||
        !in_array($rules['damageMode']??null,['standard','average','maximum','lucky'],true)||
        !in_array($rules['actionLimit']??null,[1,2,3,4,5],true)||
        !is_bool($rules['autoRoll']??null)||!is_bool($rules['autoPass']??null)||
        !in_array($body['defenseMode']??null,['tabletop','separate','separate_hp_limit'],true))
        throw new DomainException('Regole non valide.',400);
    $technical = $body['technicalMoves'] ?? null;
    if ($technical !== null) {
        if (!is_array($technical) || count($technical)>1000) throw new DomainException('Compatibilità MT/TR non valida.',400);
        $verify = $pdo->prepare("SELECT 1 FROM pokemon_species s JOIN items i ON i.id=? JOIN moves m ON m.id=? WHERE s.id=?");
        $seen = [];
        foreach ($technical as $entry) {
            if (!is_array($entry) || !in_array($entry['type'] ?? null,['MT','TR'],true) ||
                !is_int($entry['speciesId'] ?? null) || !is_int($entry['itemId'] ?? null) || !is_int($entry['moveId'] ?? null)) {
                throw new DomainException('Selezione MT/TR non valida.',400);
            }
            $verify->execute([$entry['itemId'],$entry['moveId'],$entry['speciesId']]);
            $key = implode(':',[$entry['speciesId'],$entry['itemId'],$entry['moveId']]);
            if (!$verify->fetchColumn() || isset($seen[$key])) throw new DomainException('Compatibilità duplicata o voce di catalogo assente.',400);
            $profile=pokelar_item_trigger_profile($pdo,$entry['itemId'],'teach');
            if ($profile) {
                $moveCheck=$pdo->prepare('SELECT category,power FROM moves WHERE id=?');$moveCheck->execute([$entry['moveId']]);
                if (!pokelar_item_teach_allowed($profile,$moveCheck->fetch(),$entry['type'])) throw new DomainException('Categoria, Potenza o supporto non compatibile con il profilo MT/DT.',400);
            }
            $seen[$key] = true;
        }
    }
    $settings['defenseMode']=$body['defenseMode'];
    $settings['combatRules']=$rules;
    if($technical!==null)$settings['technicalMoves']=array_values($technical);
    $pdo->prepare('UPDATE campaign_config SET settings_json=?,updated_by_email=? WHERE id=?')
        ->execute([json_encode($settings,JSON_THROW_ON_ERROR),$email,$campaign]);
    return ['ok'=>true];
}

function pokelar_defense_mode(PDO $pdo,?string $scope=null): string
{
    $q=$pdo->prepare('SELECT settings_json FROM campaign_config WHERE id=?');
    $q->execute([$scope??'master']);$raw=$q->fetchColumn();
    $mode = pokelar_json_decode_array($raw ?: null)['defenseMode'] ?? 'tabletop';
    return in_array($mode,['separate','separate_hp_limit'],true) ? $mode : 'tabletop';
}

function pokelar_derived(array $attributes, array $skills, ?string $rank, ?int $baseHp, string $mode): array
{
    $index = pokelar_rank_index($rank);
    $bonus = $index !== null && $index >= 6 ? 3 : 0;
    $skillBonus = $bonus ? 2 : 0;
    $normalized = [];
    foreach ($skills as $key => $value) {
        $id = pokelar_skill_key((string) $key);
        if ($id && (!isset($normalized[$id]) || $id === $key)) $normalized[$id] = (int) $value;
    }
    $vit = isset($attributes['vit']) ? (int) $attributes['vit'] : null;
    $ins = isset($attributes['ins']) ? (int) $attributes['ins'] : null;
    $plus = static fn(?int $value, int $amount): ?int => $value === null ? null : $value + $amount;
    return [
        'defense'=>$plus($vit, $bonus), 'specialDefense'=>$plus($mode !== 'tabletop' ? $ins : $vit, $bonus),
        'evasion'=>$plus($attributes['dex'] ?? null, ($normalized['evasion'] ?? 0) + $skillBonus),
        'physicalClash'=>$plus($attributes['str'] ?? null, ($normalized['clash'] ?? 0) + $skillBonus),
        'specialClash'=>$plus($attributes['spe'] ?? null, ($normalized['clash'] ?? 0) + $skillBonus),
        'initiative'=>$plus($attributes['dex'] ?? null, ($normalized['alert'] ?? 0) + $bonus),
        'maxWill'=>$plus($ins, 3 + $bonus), 'maxHp'=>$baseHp === null ? null : $plus($vit, $baseHp + $bonus),
        'moveLimit'=>$plus($ins, 3), 'targetLimit'=>$index === null ? null : POKELAR_RANKS[$index]['targets'],
        'skillBonus'=>$skillBonus, 'defenseMode'=>$mode,
    ];
}

function pokelar_trainer_traits(array $row, array $skills): array
{
    $attributes = [];
    foreach (POKELAR_ATTRIBUTES as $key => $field) {
        if ($key !== 'spe') $attributes[$key] = (int) $row[$field];
    }
    return ['attributes'=>$attributes,'social'=>array_map('intval', array_intersect_key($row, array_flip(POKELAR_SOCIAL))), 'skills'=>$skills];
}

function pokelar_pokemon_traits(array $row, array $species): array
{
    $stats = pokelar_json_decode_array($row['stats_json']);
    $base = pokelar_json_decode_array($species['base_stats_json'] ?? null);
    $social = pokelar_json_decode_array($row['social_stats_json']);
    $baseSocial = pokelar_json_decode_array($species['social_base_json'] ?? null);
    foreach (array_combine(POKELAR_SOCIAL, ['tou','coo','bea','cut','cle']) as $key => $short) {
        if (!isset($social[$key])) $social[$key] = $stats[$short] ?? $baseSocial[$key] ?? $baseSocial[$short] ?? null;
    }
    $raw = pokelar_filter_removed_pokemon_skills(pokelar_json_decode_array($row['skills_json']));
    $skills = [];
    foreach ($raw as $key => $value) {
        $id = pokelar_skill_key((string) $key);
        if ($id && (!isset($skills[$id]) || $key === $id)) $skills[$id] = (int) $value;
    }
    $attrs = array_map('intval', array_filter(array_intersect_key($stats + $base, POKELAR_ATTRIBUTES), 'is_numeric'));
    return ['attributes'=>$attrs, 'social'=>array_map('intval', array_filter(array_intersect_key($social, array_flip(POKELAR_SOCIAL)), 'is_numeric')), 'skills'=>$skills];
}

function pokelar_progression_version(array $row): string
{
    return hash('sha256', (string) ($row['progression_json'] ?? '').':'.($row['training_points'] ?? ''));
}

function pokelar_disobedience(?string $rank, ?string $ownerRank): ?string
{
    $pokemon = pokelar_rank_index($rank);
    $trainer = pokelar_rank_index($ownerRank);
    if ($pokemon === null || $trainer === null) return null;
    return match (max(0,$pokemon-$trainer)) {0=>'none',1=>'low',default=>'high'};
}

function pokelar_progression_state(array $row): array
{
    return pokelar_json_decode_array($row['progression_json'] ?? null) + [
        'pending'=>['attributes'=>0,'social'=>0,'skills'=>0], 'allocated'=>[], 'freeMoveRank'=>null, 'readyEvolution'=>null,
    ];
}

function pokelar_promote(array &$state, int $rank): void
{
    foreach (['attributes','social','skills'] as $bucket) {
        $state['pending'][$bucket] += POKELAR_RANKS[$rank + 1][$bucket] - POKELAR_RANKS[$rank][$bucket];
    }
}

function pokelar_promotion_preview(?int $rank): ?array
{
    if ($rank === null || !isset(POKELAR_RANKS[$rank+1])) return null;
    $next = POKELAR_RANKS[$rank+1];
    $preview = ['current'=>POKELAR_RANKS[$rank]['name'],'next'=>$next];
    foreach (['attributes','social','skills'] as $bucket) $preview['gains'][$bucket] = $next[$bucket] - POKELAR_RANKS[$rank][$bucket];
    return $preview;
}

function pokelar_progression_limits(array $state, array $traits, ?array $species, ?array $pokemon, ?int $rank): array
{
    $configured = $pokemon === null ? ($state['limits'] ?? []) :
        pokelar_json_decode_array($pokemon['attr_limits_json']) + pokelar_json_decode_array($species['attr_limits_json'] ?? null);
    $limits = [];
    foreach ($traits['attributes'] as $key => $value) {
        $limit = $configured[$key.'Max'] ?? $configured[$key] ?? ($pokemon === null ? POKELAR_TRAINER_ATTRIBUTE_LIMIT : null);
        if (is_numeric($limit) && $limit > 0) $limits[$key] = (int) $limit + ($rank === 7 ? 2 : 0);
    }
    return $limits;
}

// Provide the editor with the same caps used by advancement, including personal limits.
function pokelar_trainer_editor_limits(array $state=[]): array
{
    $traits=['attributes'=>array_diff_key(POKELAR_ATTRIBUTES,['spe'=>true])];
    $result=[];
    foreach(POKELAR_RANKS as $index=>$rank){
        $limits=pokelar_progression_limits($state,$traits,null,null,$index);
        foreach($limits as $key=>$limit)$result[$rank['name']][POKELAR_ATTRIBUTES[$key]]=$limit;
    }
    return $result;
}

function pokelar_apply_distribution(array &$state, array $traits, array $limits, int $rank, array $allocation, bool $retrain, bool $pokemon): array
{
    if (array_diff(array_keys($allocation), ['attributes','social','skills'])) throw new DomainException('Categoria di progressione non valida.');
    $totalSpent = 0;
    foreach (['attributes','social','skills'] as $bucket) {
        $pending = (int) ($state['pending'][$bucket] ?? 0);
        $previous = $state['allocated'][$bucket] ?? [];
        $changes = $allocation[$bucket] ?? [];
        if (!is_array($changes)) throw new DomainException('Distribuzione non valida.');
        if ($retrain) {
            foreach ($previous as $key => $value) {
                if (($traits[$bucket][$key] ?? 0) < $value) throw new DomainException('La scheda è stata modificata. Fai verificare i punti dal Master.');
                $traits[$bucket][$key] -= $value;
            }
            $pending += array_sum($previous);
            $state['allocated'][$bucket] = [];
        }
        $allowed = $bucket === 'skills' ? pokelar_progression_skill_keys($pokemon) : ($bucket === 'social' ? POKELAR_SOCIAL : array_keys($traits['attributes']));
        foreach ($changes as $key => $amount) {
            if (!is_int($amount) || $amount < 0 || !in_array($key, $allowed, true) || $amount > $pending) {
                throw new DomainException('Punti disponibili o campo non validi.');
            }
            if (!$amount) continue;
            $value = ($traits[$bucket][$key] ?? 0) + $amount;
            $cap = match ($bucket) {
                'attributes' => $limits[$key] ?? null, 'skills' => POKELAR_RANKS[$rank]['skillCap'], default => null,
            };
            if ($bucket === 'attributes' && $cap === null) throw new DomainException('Manca il limite di un attributo. Chiedi al Master di configurarlo.');
            if ($cap !== null && $value > $cap) throw new DomainException("Limite superato per $key.");
            $traits[$bucket][$key] = $value;
            $pending -= $amount;
            $totalSpent += $amount;
            $state['allocated'][$bucket][$key] = ($state['allocated'][$bucket][$key] ?? 0) + $amount;
        }
        if ($retrain && $pending !== 0) throw new DomainException('Distribuisci tutti i punti prima di confermare il Re-Training.');
        $state['pending'][$bucket] = $pending;
    }
    if (!$totalSpent) throw new DomainException('Seleziona almeno un punto da distribuire.');
    return $traits;
}

function pokelar_progression_species(PDO $pdo, ?int $id): array
{
    $query = $pdo->prepare('SELECT * FROM pokemon_species WHERE id=?');
    $query->execute([$id]);
    return $query->fetch() ?: [];
}

function pokelar_own_skills(PDO $pdo, int $trainerId): array
{
    $query = $pdo->prepare('SELECT skill_key, skill_name, value FROM trainer_skills WHERE trainer_id=?');
    $query->execute([$trainerId]);
    $skills = [];
    foreach ($query->fetchAll() as $row) {
        $key = pokelar_skill_key($row['skill_key']) ?? pokelar_skill_key($row['skill_name']);
        if ($key && (!isset($skills[$key]) || $row['skill_key'] === $key)) $skills[$key] = (int) $row['value'];
    }
    return $skills;
}

function pokelar_learnset(array $species, bool $includeUnranked = false): array
{
    $result = [];
    foreach (pokelar_json_decode_array($species['learnset_json'] ?? null) as $group) {
        $rank = pokelar_rank_index(is_array($group) && is_string($group['rank'] ?? null) ? $group['rank'] : null);
        if ($rank === null && !$includeUnranked) continue;
        $moves = is_array($group) ? ($group['moves'] ?? []) : (is_string($group) ? [$group] : []);
        if (!is_array($moves)) continue;
        foreach ($moves as $name) {
            if (!is_string($name) || trim($name) === '') continue;
            $key = pokelar_slug($name);
            if (!isset($result[$key]) || ($rank !== null && ($result[$key]['rank'] === null || $rank < $result[$key]['rank']))) $result[$key] = ['name'=>$name,'rank'=>$rank];
        }
    }
    return $result;
}

function pokelar_known_moves(PDO $pdo, int $id): array
{
    $q = $pdo->prepare('SELECT id, move_id, move_name, learning_source FROM trainer_pokemon_moves WHERE trainer_pokemon_id=? AND is_learned=1 ORDER BY slot_order, id');
    $q->execute([$id]);
    return $q->fetchAll();
}

function pokelar_catalog_move(PDO $pdo, string $name): array
{
    $q = $pdo->prepare('SELECT * FROM moves WHERE name_en=? OR name_it=? OR slug=? ORDER BY id LIMIT 1');
    $q->execute([$name, $name, pokelar_slug($name)]);
    return $q->fetch() ?: [];
}

function pokelar_species_move_pool(PDO $pdo, array $species): array
{
    $pool = [];
    foreach (pokelar_learnset($species, true) as $entry) {
        $move = pokelar_catalog_move($pdo, $entry['name']);
        if (!$move) continue;
        $id = (int) $move['id'];
        $rank = $entry['rank'];
        if (isset($pool[$id]) && ($rank === null || ($pool[$id]['rank'] !== null && $pool[$id]['rank'] <= $rank))) continue;
        $pool[$id] = ['id'=>$id, 'name'=>$move['name_it'], 'nameEn'=>$move['name_en'], 'rank'=>$rank, 'type'=>$move['move_type'],
            'category'=>$move['category'], 'accuracyFormula'=>$move['accuracy_formula'], 'damageFormula'=>$move['damage_formula'],
            'effects'=>$move['effect_description']];
    }
    return $pool;
}

function pokelar_initial_moves(PDO $pdo, array $species, ?int $rank, ?int $limit, mixed $requested, ?array $pool = null): array
{
    if (!is_array($requested) || !array_is_list($requested)) throw new DomainException('Selezione delle mosse iniziali non valida.');
    if (!$requested) return [];
    if ($rank === null || $limit === null || count($requested) > $limit) {
        throw new DomainException('Verifica il rango e il limite di mosse iniziali (Intuizione + 3).');
    }
    $pool ??= pokelar_species_move_pool($pdo, $species);
    $selected = [];
    foreach ($requested as $entry) {
        $id = is_array($entry) ? ($entry['moveId'] ?? null) : null;
        if ($id === null && is_array($entry) && is_string($entry['name'] ?? null)) {
            $id = (int) (pokelar_catalog_move($pdo, $entry['name'])['id'] ?? 0);
        }
        $option = is_int($id) ? ($pool[$id] ?? null) : null;
        if (!$option || $option['rank'] === null || $option['rank'] > $rank || isset($selected[$id])) {
            throw new DomainException('Scegli mosse distinte dal movepool della specie e forma, al rango attuale o inferiore.');
        }
        $selected[$id] = [
            'moveId'=>$id, 'name'=>$option['name'], 'type'=>$option['type'], 'category'=>$option['category'],
            'accuracyFormula'=>$option['accuracyFormula'], 'damageFormula'=>$option['damageFormula'], 'effects'=>$option['effects'],
            'isLearned'=>true, 'isPrepared'=>true,
        ];
    }
    return array_values($selected);
}

function pokelar_generate_initial_pokemon(PDO $pdo, array $species, int $rank): array
{
    $traits = pokelar_pokemon_traits(['stats_json'=>null, 'social_stats_json'=>null, 'skills_json'=>null], $species);
    if (count($traits['attributes']) !== count(POKELAR_ATTRIBUTES) || min($traits['attributes']) < 1) {
        throw new DomainException('Completa gli attributi base della specie o forma prima di generare il Pokémon.');
    }
    $traits['social'] += array_fill_keys(POKELAR_SOCIAL, 1);
    $traits['skills'] = array_fill_keys(pokelar_progression_skill_keys(true), 0);
    $limits = [
        'attributes'=>pokelar_progression_limits([], $traits, $species, ['attr_limits_json'=>null], $rank),
        'social'=>array_fill_keys(POKELAR_SOCIAL, 5),
        'skills'=>array_fill_keys(array_keys($traits['skills']), POKELAR_RANKS[$rank]['skillCap']),
    ];
    $progression = ['pending'=>[], 'allocated'=>[]];
    foreach ($traits as $bucket => &$values) {
        $remaining = POKELAR_RANKS[$rank][$bucket];
        $allocated = [];
        while ($remaining > 0) {
            $choices = array_filter($values, static fn(int $value, string $key): bool => $value < ($limits[$bucket][$key] ?? $value), ARRAY_FILTER_USE_BOTH);
            if (!$choices) break;
            $key = array_rand($choices);
            $values[$key]++;
            $allocated[$key] = ($allocated[$key] ?? 0) + 1;
            $remaining--;
        }
        $progression['pending'][$bucket] = $remaining;
        $progression['allocated'][$bucket] = $allocated;
    }
    unset($values);
    $natures = $pdo->query("SELECT name_en FROM pokemon_natures WHERE TRIM(name_en) <> ''")->fetchAll(PDO::FETCH_COLUMN);
    if (!$natures) throw new DomainException('L’enciclopedia Nature è vuota.');
    return ['stats'=>$traits['attributes'], 'socialStats'=>$traits['social'], 'skills'=>$traits['skills'],
        'nature'=>$natures[array_rand($natures)], 'progression'=>$progression];
}

function pokelar_move_options(PDO $pdo, array $species, array $state, ?int $rank, array $known, ?int $bond): array
{
    if ($rank === null) return [];
    $links = pokelar_species_evolution($species);
    $stage = $links['stage'];
    $learnset = pokelar_learnset($species);
    $candidates = [];
    foreach ($learnset as $entry) $candidates[] = $entry + ['pre'=>false];
    $frontier = $links['from'];
    $seen = [];
    for ($depth = 0; $depth < 2; $depth++) {
        $next = [];
        foreach ($frontier as $pre) {
            $origin = pokelar_evolution_link_species($pdo,$pre);
            if (!$origin || isset($seen[$origin['id']])) continue;
            $seen[$origin['id']] = true;
            $next = [...$next, ...pokelar_species_evolution($origin)['from']];
            foreach (array_diff_key(pokelar_learnset($origin), $learnset) as $entry) $candidates[] = $entry + ['pre'=>true];
        }
        $frontier = $next;
    }
    $options = [];
    foreach ($candidates as $entry) {
        $move = pokelar_catalog_move($pdo, $entry['name']);
        if (!$move || isset($options[$move['id']])) continue;
        if (array_filter($known, static fn(array $k): bool =>
            (int) $k['move_id'] === (int) $move['id'] || in_array(pokelar_slug($k['move_name']), [pokelar_slug($move['name_it']), pokelar_slug($move['name_en'] ?? '')], true))) continue;
        $distance = $entry['rank'] - $rank;
        $eligibleForRankUp = !$entry['pre'] && $distance <= 0 && ($state['freeMoveRank'] ?? null) === $rank;
        $attributesPending = $eligibleForRankUp && !empty($state['pending']['attributes']);
        $free = $eligibleForRankUp && !$attributesPending;
        $source = match (true) {
            $entry['pre'] => 'pre_evolution', $distance > 0 => 'over_rank', $free => 'rank_up', default => 'learnset',
        };
        $cost = match ($source) {
            'rank_up' => 0,
            'over_rank' => $stage ? [1=>5, 2=>15, 3=>20][$stage] * $distance : null,
            'pre_evolution' => [2=>5,3=>10][$stage] ?? null,
            default => $stage ? $stage * ($distance === 0 ? 2 : 1) : null,
        };
        $reason = match (true) {
            $attributesPending => 'Distribuisci prima i punti attributo del nuovo rango.',
            $entry['pre'] && $distance > 0 => 'Rango insufficiente per la mossa esclusiva.',
            $source === 'over_rank' && ($bond ?? -1) < 7 => 'Servono Felicità e Lealtà per un totale di almeno 7.',
            $cost === null => 'Stadio evolutivo da verificare nel catalogo Pokérole.',
            default => null,
        };
        $options[$move['id']] = ['id'=>(int) $move['id'],'name'=>$move['name_it'],'rank'=>POKELAR_RANKS[$entry['rank']]['name'],
            'source'=>$source,'cost'=>$cost,'reason'=>$reason];
    }
    foreach (pokelar_learnset($species, true) as $entry) {
        if ($entry['rank'] !== null) continue;
        $move = pokelar_catalog_move($pdo, $entry['name']);
        if (!$move || isset($options[$move['id']]) ||
            array_filter($known, static fn(array $knownMove): bool => (int) $knownMove['move_id'] === (int) $move['id'] ||
                in_array(pokelar_slug($knownMove['move_name']), [pokelar_slug($move['name_it']),pokelar_slug($move['name_en'] ?? '')], true))) continue;
        $options[$move['id']] = ['id'=>(int) $move['id'],'name'=>$move['name_it'],'rank'=>null,'source'=>'learnset','cost'=>null,
            'reason'=>'Rango di apprendimento non documentato per questa forma.'];
    }
    return $options;
}

function pokelar_inventory_consume(PDO $pdo, int $trainerId, int $rowId,?string $scope=null,?int $holder=null): void
{
    if($scope!==null){
        pokelar_cam_inventory_guard($pdo,$trainerId,$rowId,$scope);
        $q=$pdo->prepare('SELECT quantity,max_uses FROM trainer_inventory WHERE id=? AND trainer_id=? FOR UPDATE');$q->execute([$rowId,$trainerId]);$stock=$q->fetch();
        if(!$stock||$stock['max_uses']!==null||(int)$stock['quantity']<=pokelar_inventory_reserved($pdo,$rowId,$holder??0,$scope))
            throw new DomainException('Strumento riservato o dosi da verificare.',409);
    }
    $q = $pdo->prepare('SELECT quantity,units_json,used_count FROM trainer_inventory WHERE trainer_id=? AND id=? FOR UPDATE');
    $q->execute([$trainerId,$rowId]);
    $row = $q->fetch();
    if (!$row || (int) $row['quantity'] <= 0) throw new DomainException('Strumento non disponibile.');
    if (!empty($row['used_count']) || pokelar_json_decode_array($row['units_json'])) {
        throw new DomainException('Fai verificare gli utilizzi dello strumento dal Master.');
    }
    if ((int) $row['quantity'] === 1) {
        $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id=NULL,held_item_id=NULL,held_item_name=NULL WHERE trainer_id=? AND held_inventory_id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$trainerId,$rowId,...($scope!==null?[$scope]:[])]);
    }
    // Retain the slot identity so a simultaneous inventory update cannot select a different row.
    $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1 WHERE trainer_id=? AND id=?')->execute([$trainerId,$rowId]);
}

function pokelar_alpha_hp_bonus(array $profile): int
{
    return ($profile['alpha'] ?? false) === true ? 2 : 0;
}

function pokelar_pokemon_derived(array $pokemon, array $species, string $mode): array
{
    $traits = pokelar_pokemon_traits($pokemon, $species);
    $baseHp = $species['base_hp'] ?? $pokemon['hp_base'] ?? null;
    if ($baseHp!==null) $baseHp+=(int)($pokemon['_campaignDerived']['baseHp'] ?? 0);
    $derived = pokelar_derived($traits['attributes'],$traits['skills'],$pokemon['rank_label'], $baseHp === null ? null : (int) $baseHp,$mode);
    if ($mode === 'separate_hp_limit' && $derived['maxHp'] !== null) {
        $limits = pokelar_json_decode_array($pokemon['attr_limits_json'] ?? null) + pokelar_json_decode_array($species['attr_limits_json'] ?? null);
        $vit = $traits['attributes']['vit'] ?? null;
        $ins = $traits['attributes']['ins'] ?? null;
        if ($vit !== null && $ins !== null && ($limits['ins'] ?? 0) > ($limits['vit'] ?? 0)) {
            $derived['maxHp'] += $ins - $vit;
        }
    }
    $bonus = pokelar_alpha_hp_bonus(pokelar_json_decode_array($pokemon['battle_profile_json'] ?? null));
    if ($derived['maxHp'] !== null && $bonus) $derived['maxHp'] = max(1,$derived['maxHp']) + $bonus;
    foreach (['defense','specialDefense'] as $stat) {
        if ($derived[$stat]!==null) $derived[$stat]+=(int)($pokemon['_campaignDerived'][$stat] ?? 0);
    }
    if ($derived['maxWill']!==null) $derived['maxWill']+=(int)($pokemon['_campaignDerived']['willMax'] ?? 0);
    return $derived;
}

function pokelar_progression_payload(PDO $pdo, array $trainer, ?array $pokemon, array $species, bool $full,?string $scope=null): array
{
    $row = $pokemon ?? $trainer;
    $rank = pokelar_rank_index($row['rank_label']);
    $ownerRank = pokelar_rank_index($trainer['rank_label'] ?? null);
    $state = pokelar_progression_state($row);
    $traits = $pokemon ? pokelar_pokemon_traits($pokemon, $species) : pokelar_trainer_traits($trainer, pokelar_own_skills($pdo,(int) $trainer['id']));
    $mode = pokelar_defense_mode($pdo,$row['campaign_id']??null);
    $derived = $pokemon ? pokelar_pokemon_derived($pokemon,$species,$mode)
        : pokelar_derived($traits['attributes'],$traits['skills'],$row['rank_label'],4,$mode);
    if (!$pokemon) $derived['physicalClash'] = null;
    $payload = [
        'rank'=>$rank === null ? null : POKELAR_RANKS[$rank], 'promotion'=>pokelar_promotion_preview($rank),
        'pending'=>$state['pending'], 'allocated'=>$state['allocated'], 'baseBreakdown'=>$state['baseBreakdown'] ?? [], 'limits'=>pokelar_progression_limits($state,$traits,$species,$pokemon,$rank),
        'values'=>$traits,'derived'=>$derived,
    ];
    if ($pokemon) {
        try {
            $cleanup=pokelar_pokemon_skill_cleanup_row($pokemon);
            $payload['skillCleanupRequired']=(bool)($cleanup['removed']||$cleanup['warnings']);
        } catch (DomainException) {$payload['skillCleanupRequired']=true;}
        foreach (['allocated','baseBreakdown'] as $bucket) {
            if (is_array($payload[$bucket]['skills']??null))
                $payload[$bucket]['skills']=pokelar_filter_removed_pokemon_skills($payload[$bucket]['skills']);
        }
    }
    if (!$pokemon) return $payload + ($full ? ['megaDevices'=>array_values(pokelar_mega_devices($pdo,(int)$trainer['id'],$scope)),
        'megaDevice'=>$state['megaDevice'] ?? null] : []);
    $known = pokelar_known_moves($pdo,(int) $pokemon['id']);
    $happiness = pokelar_relationship($pokemon['happiness']);
    $loyalty = pokelar_relationship($pokemon['loyalty']);
    $bond = $happiness === null || $loyalty === null ? null : $happiness+$loyalty;
    $megaForms = [];
    $megaNormal = null;
    if ($full) {
        foreach (pokelar_mega_options($pdo,$pokemon,$species,$state,null,$scope) as $form) {
            $form['preview'] = null;
            if (($form['saved']['rank'] ?? null)===$form['rank']) {
                try {
                    $form['preview'] = pokelar_mega_build_preview($pdo,(int)$pokemon['id'],$form,$form['saved'],$scope);
                } catch (DomainException $error) {
                    $form['profileError'] = $error->getMessage();
                }
            }
            unset($form['_species'],$form['rankIndex']);
            $megaForms[] = $form;
        }
        if ($megaForms && ($card = pokelar_admin_fetch_single_pokemon($pdo,(int)$pokemon['id'],[],$scope))) $megaNormal = pokelar_mega_preview_card($card);
    }
    // Preview only: identical projected traits and rank to train_roll.
    $trainingPreview=null;
    $training=$state['training']??null;
    $phase=$training['phase']??null;
    if(in_array($phase,['pokemon','trainer'],true)&&empty($training['dismissed'])){
        $rollingPokemon=$phase==='pokemon';
        $test=$training[$rollingPokemon?'pokemonTest':'trainerTest']??null;
        if(is_array($test)&&array_is_list($test)&&count($test)===2){
            try{
                $rollingTraits=$rollingPokemon?pokelar_pokemon_traits(pokelar_campaign_project($pdo,$pokemon,true),$species):pokelar_trainer_traits(pokelar_campaign_project($pdo,$trainer,false),pokelar_own_skills($pdo,(int)$trainer['id']));
                $rollingRank=pokelar_rank_index($rollingPokemon?$pokemon['rank_label']:$trainer['rank_label']);
                $pool=pokelar_training_pool($rollingTraits,$rollingRank,$test[0],$test[1],$rollingPokemon);
                $stats=$rollingTraits['attributes']+$rollingTraits['social'];
                $trainingPreview=['phase'=>$phase,'pool'=>$pool,'attribute'=>(int)$stats[$test[0]],'skill'=>(int)($rollingTraits['skills'][$test[1]]??0),'rankBonus'=>$rollingRank!==null&&$rollingRank>=6?2:0];
            }catch(DomainException $e){/* Invalid legacy configuration: no authoritative preview. */}
        }
    }
    return $payload + [
        'trainingPreview'=>$trainingPreview,
        'points'=>(int) $pokemon['training_points'], 'freeMoveRank'=>$state['freeMoveRank'], 'ownerRank'=>$ownerRank === null ? null : POKELAR_RANKS[$ownerRank]['name'],
        'canRankUp'=>$rank !== null && $ownerRank !== null && $rank < $ownerRank,
        'knownMoves'=>$known,'happiness'=>$happiness,'loyalty'=>$loyalty,
        'disobedience'=>pokelar_disobedience($pokemon['rank_label'],$trainer['rank_label']),
        'stage'=>pokelar_species_evolution($species)['stage'],
        'moves'=>$full ? array_values(pokelar_move_options($pdo,$species,
            (!empty($state['pending']['attributes']) || count($known) < ($derived['moveLimit'] ?? 0)) ? $state : array_replace($state,['freeMoveRank'=>null]),$rank,$known,$bond)) : [],
        'evolutions'=>$full ? array_values(array_map(static function (array $candidate): array {
            unset($candidate['_record'],$candidate['_abilities'],$candidate['_itemName'],$candidate['_consume']);
            return $candidate;
        },pokelar_evolution_options($pdo,$species,$pokemon,$state,$scope))) : [],
        'readyEvolution'=>$state['readyEvolution'],
        'megaDevices'=>$full ? array_values(pokelar_mega_devices($pdo,(int)$trainer['id'],$scope)) : [],
        'megaDevice'=>pokelar_progression_state($trainer)['megaDevice'] ?? null,
        'megaTrainerId'=>(int)$trainer['id'],
        'megaForms'=>$megaForms,'megaNormal'=>$megaNormal,
        'megaSaveBlock'=>$megaForms ? pokelar_evolution_battle_block($pdo,$pokemon) : null,
        'megaSummary'=>$full ? pokelar_mega_sheet_summary($pdo,$pokemon,$species,$trainer,$scope) : null,
        'training'=>empty($state['training']['dismissed'])?($state['training']??null):null,
        'trainingWill'=>['pokemon'=>max(0,(int)$pokemon['will_current']),'trainer'=>max(0,(int)$trainer['will_current'])],
        'trainingRequest'=>$state['trainingRequest']??null,
        'activityDay'=>isset($trainer['campaign_id'])?pokelar_as_day_from_hour($pdo->query("SELECT campaign_hour FROM campaign_config WHERE id=".$pdo->quote($trainer['campaign_id']))->fetchColumn()):null,
    ];
}

function pokelar_write_traits(PDO $pdo, int $trainerId, ?array $pokemon, array $traits,?string $scope=null): void
{
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    if ($pokemon) {
        pokelar_assert_pokemon_skill_cleanup_ready($pokemon);
        pokelar_assert_pokemon_skill_input($traits['skills']);
        $stats = array_replace(pokelar_json_decode_array($pokemon['stats_json']), $traits['attributes']);
        $social = array_replace(pokelar_json_decode_array($pokemon['social_stats_json']), $traits['social']);
        $skills = pokelar_json_decode_array($pokemon['skills_json']);
        foreach (array_keys($skills) as $key) {
            if (pokelar_skill_key((string) $key)) unset($skills[$key]);
        }
        $pdo->prepare('UPDATE trainer_pokemon SET stats_json=?,social_stats_json=?,skills_json=? WHERE id=?'.$where)->execute([
            pokelar_json_encode_nullable($stats),pokelar_json_encode_nullable($social),pokelar_json_encode_nullable($skills + $traits['skills']),$pokemon['id'],...$args,
        ]);
        return;
    }
    $columns = [];
    foreach ($traits['attributes'] as $key => $value) $columns[POKELAR_ATTRIBUTES[$key]] = $value;
    $columns += $traits['social'];
    $set = implode(',',array_map(static fn(string $col): string => "$col=?",array_keys($columns)));
    $pdo->prepare("UPDATE trainers SET $set WHERE id=?".$where)->execute([...array_values($columns),$trainerId,...$args]);
    $upsert = $pdo->prepare('INSERT INTO trainer_skills (trainer_id,skill_key,skill_name,category,value) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE value=VALUES(value)');
    $q = $pdo->prepare('SELECT id,skill_key,skill_name FROM trainer_skills WHERE trainer_id=?');
    $q->execute([$trainerId]);
    $aliases = $q->fetchAll();
    foreach ($traits['skills'] as $key => $value) {
        $matches = array_values(array_filter($aliases, static fn(array $row): bool =>
            (pokelar_skill_key($row['skill_key']) ?? pokelar_skill_key($row['skill_name'])) === $key));
        if ($matches) {
            foreach ($matches as $row) $pdo->prepare('UPDATE trainer_skills SET value=? WHERE id=?')->execute([$value,$row['id']]);
        } else {
            $upsert->execute([$trainerId,$key,POKELAR_SKILLS[$key][0],POKELAR_SKILLS[$key][1],$value]);
        }
    }
}

function pokelar_teach_move(PDO $pdo, array $pokemon, array $known, array $move, string $source, mixed $forget, ?int $limit): void
{
    if ($limit === null) throw new DomainException('Manca Intuizione sulla scheda.');
    foreach ($known as $entry) {
        if ((int) $entry['move_id'] === (int) $move['id'] || in_array(pokelar_slug($entry['move_name']),
                [pokelar_slug($move['name_it']),pokelar_slug($move['name_en'] ?? '')],true)) {
            throw new DomainException('Il Pokémon conosce già questa mossa.');
        }
    }
    $oldOver = $source === 'over_rank' ? array_values(array_filter($known,static fn(array $row): bool => $row['learning_source'] === 'over_rank')) : [];
    if ($oldOver) {
        if (count($oldOver) !== 1) throw new DomainException('Fai verificare le mosse Over-Ranking dal Master.');
        $forget = (int) $oldOver[0]['id'];
    }
    $ids = array_map('intval',array_column($known,'id'));
    if ($forget && (!is_int($forget) || !in_array($forget,$ids,true))) throw new DomainException('Seleziona una mossa conosciuta.');
    if (count($known) - ($forget ? 1 : 0) >= $limit) throw new DomainException('Scegli una mossa da dimenticare e verifica il limite di mosse conosciute.');
    if ($forget) {
        $pdo->prepare('UPDATE trainer_pokemon_moves SET is_learned=0,is_prepared=0 WHERE id=? AND trainer_pokemon_id=?')->execute([$forget,$pokemon['id']]);
    }
    $q = $pdo->prepare('SELECT id FROM trainer_pokemon_moves WHERE trainer_pokemon_id=? AND move_id=? AND is_learned=0 ORDER BY id LIMIT 1');
    $q->execute([$pokemon['id'],$move['id']]);
    $previous = $q->fetchColumn();
    if ($previous !== false) {
        $pdo->prepare('UPDATE trainer_pokemon_moves SET learning_source=?,is_learned=1 WHERE id=?')->execute([$source,$previous]);
        return;
    }
    $q = $pdo->prepare('SELECT COALESCE(MAX(slot_order),0)+1 FROM trainer_pokemon_moves WHERE trainer_pokemon_id=?');
    $q->execute([$pokemon['id']]);
    $pdo->prepare(
        'INSERT INTO trainer_pokemon_moves (trainer_pokemon_id,move_id,slot_order,move_name,move_type,category,accuracy_formula,damage_formula,effects,is_learned,is_prepared,learning_source)
         VALUES (?,?,?,?,?,?,?,?,?,1,0,?)'
    )->execute([$pokemon['id'],$move['id'],$q->fetchColumn(),$move['name_it'],$move['move_type'],$move['category'],
        $move['accuracy_formula'],$move['damage_formula'],$move['effect_description'],$source]);
}

function pokelar_technical_moves(PDO $pdo, array $pokemon,?string $scope=null): array
{
    $q=$pdo->prepare('SELECT settings_json FROM campaign_config WHERE id=?');$q->execute([$scope??'master']);
    $settings = pokelar_json_decode_array($q->fetchColumn() ?: null);
    $result = [];
    foreach ($settings['technicalMoves'] ?? [] as $entry) {
        if (!is_array($entry) || (int) ($entry['speciesId'] ?? 0) !== (int) $pokemon['species_id'] ||
             !in_array($entry['type'] ?? null,['MT','TR'],true)) continue;
        $q = $pdo->prepare('SELECT i.id,i.item_id,i.item_name,m.name_it,m.category,m.power FROM trainer_inventory i JOIN moves m ON m.id=?
            WHERE i.trainer_id=? AND i.item_id=? AND i.quantity>0');
        if($scope!==null&&!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$entry['itemId']??null))continue;
        $q->execute([(int) ($entry['moveId'] ?? 0),$pokemon['trainer_id'],(int) ($entry['itemId'] ?? 0)]);
        foreach ($q->fetchAll() as $row) {
            if($scope!==null&&pokelar_inventory_reserved($pdo,(int)$row['id'],0,$scope)>0)continue;
            $profile=pokelar_item_trigger_profile($pdo,$row['item_id']!==null ? (int)$row['item_id'] : null,'teach');
            if (!pokelar_item_teach_allowed($profile,$row,$entry['type'])) continue;
            $result[] = [
            'id'=>(int) $row['id'],'moveId'=>(int) $entry['moveId'],'name'=>$row['name_it'],'itemName'=>$row['item_name'],'type'=>$entry['type'],'cost'=>5,
        ];
        }
    }
    return $result;
}

function pokelar_roll_pool(int $pool): array
{
    if ($pool < 1 || $pool > 50) throw new DomainException('Riserva non valida. Verifica la scheda.');
    $dice = [];
    for ($i=0; $i<$pool; $i++) $dice[] = random_int(1,6);
    return ['dice'=>$dice,'successes'=>count(array_filter($dice,static fn(int $d): bool => $d>=4))];
}

function pokelar_training_pool(array $traits, ?int $rank, mixed $attribute, mixed $skill, bool $pokemon): int
{
    $stats = $traits['attributes'] + $traits['social'];
    if (!is_string($attribute) || !isset($stats[$attribute]) || !is_string($skill) ||
        !in_array($skill, pokelar_progression_skill_keys($pokemon), true)) {
        throw new DomainException('Scegli l’attributo e la Skill previsti per la prova.');
    }
    return (int) $stats[$attribute] + ($traits['skills'][$skill] ?? 0) + ($rank !== null && $rank>=6 ? 2 : 0);
}

function pokelar_training_tests(PDO $pdo,array $pokemon,array $trainer,array $species,array $body):array
{
    $tests=[];
    foreach(['pokemonTest'=>true,'trainerTest'=>false] as $field=>$isPokemonTest){
        $test=$body[$field]??null;
        if(!is_array($test)||!array_is_list($test)||count($test)!==2)throw new DomainException('Configura entrambe le prove.');
        $traits=$isPokemonTest?pokelar_pokemon_traits(pokelar_campaign_project($pdo,$pokemon,true),$species):pokelar_trainer_traits(pokelar_campaign_project($pdo,$trainer,false),pokelar_own_skills($pdo,(int)$trainer['id']));
        pokelar_training_pool($traits,pokelar_rank_index($isPokemonTest?$pokemon['rank_label']:$trainer['rank_label']),$test[0],$test[1],$isPokemonTest);
        $tests[$field]=$test;
    }
    return $tests;
}

function pokelar_handle_progression(PDO $pdo, array $cfg, string $method, string $route): void
{
    if ($route === '/progression/rules' && in_array($method,['GET','PUT'],true)) {
        $actor = $method === 'PUT' ? pokelar_require_master($pdo,$cfg) : pokelar_require_auth($pdo,$cfg);
        if ($method === 'PUT') {
            $body = pokelar_read_json_body();
            $mode = $body['defenseMode'] ?? null;
            if (!in_array($mode,['tabletop','separate','separate_hp_limit'],true)) pokelar_json(400,['ok'=>false,'error'=>'Modalità difese non valida.']);
            $technical = $body['technicalMoves'] ?? null;
            if ($technical !== null) {
                if (!is_array($technical) || count($technical)>1000) pokelar_json(400,['ok'=>false,'error'=>'Compatibilità MT/TR non valida.']);
                $verify = $pdo->prepare("SELECT 1 FROM pokemon_species s JOIN items i ON i.id=? JOIN moves m ON m.id=? WHERE s.id=?");
                $seen = [];
                foreach ($technical as $entry) {
                    if (!is_array($entry) || !in_array($entry['type'] ?? null,['MT','TR'],true) ||
                        !is_int($entry['speciesId'] ?? null) || !is_int($entry['itemId'] ?? null) || !is_int($entry['moveId'] ?? null)) {
                        pokelar_json(400,['ok'=>false,'error'=>'Selezione MT/TR non valida.']);
                    }
                    $verify->execute([$entry['itemId'],$entry['moveId'],$entry['speciesId']]);
                    $key = implode(':',[$entry['speciesId'],$entry['itemId'],$entry['moveId']]);
                    if (!$verify->fetchColumn() || isset($seen[$key])) pokelar_json(400,['ok'=>false,'error'=>'Compatibilità duplicata o voce di catalogo assente.']);
                    $profile=pokelar_item_trigger_profile($pdo,$entry['itemId'],'teach');
                    if ($profile) {
                        $moveCheck=$pdo->prepare('SELECT category,power FROM moves WHERE id=?');$moveCheck->execute([$entry['moveId']]);
                        if (!pokelar_item_teach_allowed($profile,$moveCheck->fetch(),$entry['type'])) pokelar_json(400,['ok'=>false,'error'=>'Categoria, Potenza o supporto non compatibile con il profilo MT/DT.']);
                    }
                    $seen[$key] = true;
                }
            }
            $pdo->beginTransaction();
            try {
                $pdo->prepare("INSERT IGNORE INTO campaign_config (id,updated_by_email) VALUES ('master',?)")->execute([$actor['email']]);
                $raw = $pdo->query("SELECT settings_json FROM campaign_config WHERE id='master' FOR UPDATE")->fetchColumn();
                $settings = pokelar_json_decode_array($raw ?: null);
                $settings['defenseMode'] = $mode;
                if ($technical !== null) $settings['technicalMoves'] = array_values($technical);
                $pdo->prepare("UPDATE campaign_config SET settings_json=?,updated_by_email=? WHERE id='master'")
                    ->execute([pokelar_json_encode_nullable($settings),$actor['email']]);
                $pdo->commit();
            } catch (Throwable $error) {
                if ($pdo->inTransaction()) $pdo->rollBack();
                throw $error;
            }
        }
        $raw = $pdo->query("SELECT settings_json FROM campaign_config WHERE id='master'")->fetchColumn();
        $settings = pokelar_json_decode_array($raw ?: null);
        pokelar_json(200,['ok'=>true,'defenseMode'=>pokelar_defense_mode($pdo),'ranks'=>POKELAR_RANKS,
            'trainerAgeBonuses'=>POKELAR_TRAINER_AGE_BONUSES,'trainerAttributeLimits'=>pokelar_trainer_editor_limits(),
            'technicalMoves'=>$actor['role']==='master' ? ($settings['technicalMoves'] ?? []) : []]);
    }
    if(!in_array($method,['GET','POST'],true)||!preg_match('#^/progression/(?:(pokemon|trainer)/(\d+)|(me))$#',$route,$match))return;
    $actor=pokelar_require_auth($pdo,$cfg);$body=$method==='POST'?pokelar_read_json_body():[];
    try{
        if($method==='POST')$pdo->beginTransaction();
        $result=pokelar_progression_service($pdo,$actor,$method,$match,$body);
        if($pdo->inTransaction()){
            if(($body['action']??null)==='preview_mega')$pdo->rollBack();else $pdo->commit();
        }
        pokelar_json(200,$result);
    }catch(DomainException $e){if($pdo->inTransaction())$pdo->rollBack();pokelar_json($e->getCode()?:409,['ok'=>false,'error'=>$e->getMessage()]);}
    catch(Throwable $e){if($pdo->inTransaction())$pdo->rollBack();throw $e;}
}

function pokelar_progression_service(PDO $pdo,array $actor,string $method,array $match,array $body,?string $scope=null):array
{
    $master = $actor['role'] === 'master';
    $own = (int) ($actor['trainer_id'] ?? 0);
    $isPokemon = ($match[1] ?? '') === 'pokemon';
    $id = !empty($match[2]) ? (int) $match[2] : $own;
    $where=$scope!==null?' AND campaign_id=?':'';$args=$scope!==null?[$scope]:[];
    if($scope!==null&&!$pdo->inTransaction())throw new LogicException('Scoped progression requires context lock');
    $lock = $method === 'POST'||$scope!==null ? ' FOR UPDATE' : '';
        $trainerId = $id;
        if ($isPokemon) {
            $q = $pdo->prepare('SELECT trainer_id FROM trainer_pokemon WHERE id=?'.$where);
            $q->execute([$id,...$args]);
            $trainerId = (int) $q->fetchColumn();
        }
        if($scope!==null&&!$trainerId)throw new DomainException('Scheda non disponibile.',404);
        if (!$master && ($trainerId !== $own || !$own)) throw new DomainException('Questa scheda appartiene a un altro allenatore.',403);
        $q = $pdo->prepare('SELECT * FROM trainers WHERE id=?'.$where.$lock);
        $q->execute([$trainerId,...$args]);
        $trainer = $q->fetch();
        if (!$trainer) throw new DomainException('Allenatore collegato non disponibile.',404);
        $pokemon = null;
        $species = [];
        if ($isPokemon) {
            $q = $pdo->prepare('SELECT * FROM trainer_pokemon WHERE id=? AND trainer_id=?'.$where.$lock);
            $q->execute([$id,$trainerId,...$args]);
            $pokemon = $q->fetch();
            if (!$pokemon) throw new DomainException('Pokémon non disponibile.',404);
            $species = pokelar_progression_species($pdo,isset($pokemon['species_id']) ? (int) $pokemon['species_id'] : null);
        }
        $payload = pokelar_progression_payload($pdo,$trainer,$pokemon,$species,$method==='GET',$scope);
        if ($method === 'GET') {
            if ($pokemon) {
                $payload['technicalMoves']=pokelar_technical_moves($pdo,$pokemon,$scope);
                $q = $pdo->prepare('SELECT action,points_delta AS delta,points_after AS balance,created_at AS createdAt,details_json FROM pokemon_training_history WHERE pokemon_id=? ORDER BY id DESC LIMIT 20');
                $q->execute([$id]);
                $payload['history'] = $q->fetchAll();
                foreach($payload['history'] as &$history){
                    $detail=pokelar_json_decode_array($history['details_json']);
                    if($history['action']==='train_roll')$detail=['roll'=>array_slice($detail['rolls']??[],-1),'willRecovery'=>($detail['phase']??null)==='complete'?($detail['willRecovery']??[]):[]];
                    $history['wp']=pokelar_activity_will_summary($detail);unset($history['details_json']);
                }
                unset($history);
            }
            if($scope!==null&&isset($payload['megaDevice'])&&!in_array($payload['megaDevice'],array_column($payload['megaDevices']??[],'id'),true))$payload['megaDevice']=null;
            return ['ok'=>true,'progression'=>$payload];
        }
        $row = $pokemon ?? $trainer;
        $rank = pokelar_rank_index($row['rank_label']);
        $state = pokelar_progression_state($row);
        $action = $body['action'] ?? null;
        if(in_array($action,['train_request','train_start','train_clear','train_fail','train_configure','train_roll'],true)&&pokelar_as_training_cutover_done($pdo,$scope??($trainer['campaign_id']??'master')))
            throw new DomainException('Usa Allenamento nelle Attività Secondarie.',409);
        if ($pokemon && in_array($action,['document_traits','allocate','retrain'],true)) pokelar_assert_pokemon_skill_cleanup_ready($pokemon);
        if($scope!==null&&!in_array($action,['trainer_promote','rank_up','limits','document_traits','allocate','retrain','finish_rank_up','award','bonds','learn','tutor','train_request','train_start','train_clear','train_fail','train_configure','train_roll','technical','equip_mega_device','configure_mega','preview_mega','prepare_evolution','cancel_evolution','evolve'],true))
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        if($scope!==null&&$pokemon&&($block=pokelar_evolution_battle_block($pdo,$pokemon))!==null)throw new DomainException($block,409);
        if($scope!==null)pokelar_lock_trainer_inventory($pdo,$trainerId,$scope);
        if ($action === 'preview_mega') {
            if (!$pokemon || !is_int($body['speciesId'] ?? null)) throw new DomainException('Seleziona una forma Mega.');
            $option = pokelar_mega_options($pdo,$pokemon,$species,$state,null,$scope)[$body['speciesId']] ?? null;
            if (!$option) throw new DomainException('Forma Mega priva di associazione verificata.');
            $preview = pokelar_mega_build_preview($pdo,$id,$option,$body,$scope);
            return ['ok'=>true,'preview'=>$preview];
        }
        $masterActions = ['trainer_promote','limits','document_traits','award','bonds','train_start','train_clear','train_fail','train_configure','evolve','tutor'];
        if (in_array($action,$masterActions,true) && !$master) throw new DomainException('Operazione riservata al Master.',403);
        if (!$pokemon && !in_array($action,['trainer_promote','limits','allocate','document_traits','equip_mega_device'],true)) throw new DomainException('Operazione allenatore non valida.');
        if ($pokemon && in_array($action,['trainer_promote','limits','equip_mega_device'],true)) throw new DomainException('Operazione Pokémon non valida.');
        $request = $body['requestId'] ?? '';
        if (!is_string($request) || !preg_match('/^[a-zA-Z0-9_-]{12,64}$/D',$request)) throw new DomainException('Richiesta priva di identificativo.');
        $stamp=$scope!==null?['actor'=>(string)$actor['id'],'hash'=>hash('sha256',json_encode($body,JSON_THROW_ON_ERROR))]:null;
        if (!$pokemon && in_array($request,$state['requests'] ?? [],true)) {
            if($scope!==null&&($state['camRequestActors'][$request]??null)!==$stamp)pokelar_cam_deny(409,'RECEIPT_NOT_AVAILABLE');
            return ['ok'=>true,'alreadySaved'=>true];
        }
        if ($pokemon) {
            $q = $pdo->prepare('SELECT id,details_json FROM pokemon_training_history WHERE pokemon_id=? AND request_id=?');
            $q->execute([$id,$request]);
            if ($old=$q->fetch()) {
                if($scope!==null&&(pokelar_json_decode_array($old['details_json'])['camRequest']??null)!==$stamp)pokelar_cam_deny(409,'RECEIPT_NOT_AVAILABLE');
                return ['ok'=>true,'alreadySaved'=>true];
            }
        }
        $delta = 0;
        $detail = [];
        $points = (int) ($pokemon['training_points'] ?? 0);
        $spend = static function(int $amount) use (&$delta,$points): void {
            if ($amount < 0 || $amount > $points) throw new DomainException('Training Points insufficienti.');
            $delta = -$amount;
        };
        $nextRank = $row['rank_label'];
        switch ($action) {
            case 'trainer_promote':
            case 'rank_up':
                if (!$payload['promotion'] || ($body['fromRank'] ?? null) !== $payload['rank']['name']) throw new DomainException('Il rango è cambiato o non ha un avanzamento disponibile.');
                if ($pokemon) {
                    if (!$payload['canRankUp']) throw new DomainException('Il Pokémon non può superare il rango dell’allenatore.');
                    $spend($payload['promotion']['next']['rankCost']);
                    $state['freeMoveRank'] = $rank+1;
                }
                pokelar_promote($state,$rank);
                $nextRank = POKELAR_RANKS[$rank+1]['name'];
                break;
            case 'limits':
                $limits = $body['limits'] ?? [];
                if (!is_array($limits) || array_diff(array_keys($limits),array_keys($payload['values']['attributes']))) throw new DomainException('Attributi non validi.');
                foreach ($limits as $value) if (!is_int($value) || $value < 1 || $value > 99) throw new DomainException('Indica limiti verificati sulla scheda.');
                $state['limits'] = $limits;
                break;
            case 'document_traits':
                if ($rank === null) throw new DomainException('Rango non riconosciuto.');
                $review = $body['sources'] ?? [];
                if (!is_array($review) || array_diff(array_keys($review), ['attributes','social','skills'])) {
                    throw new DomainException('Origine dei punti non valida.');
                }
                $classified = [];
                $tracked = [];
                foreach (['attributes','social','skills'] as $bucket) {
                    $entries = is_array($review[$bucket] ?? null) ? $review[$bucket] : [];
                    if (array_diff(array_keys($entries),array_keys($payload['values'][$bucket]))) {
                        throw new DomainException('Campo della scheda non valido.');
                    }
                    foreach ($entries as $key => $values) {
                        if (!is_array($values) || array_diff(array_keys($values),['rank','age','master'])) throw new DomainException('Origine non valida.');
                        foreach ($values as $value) if (!is_int($value) || $value < 0) throw new DomainException('I punti devono essere interi.');
                        if (array_sum($values)>$payload['values'][$bucket][$key]) throw new DomainException('La ripartizione supera il valore registrato.');
                        $tracked[$bucket][$key] = $values['rank'] ?? 0;
                        $classified[$bucket][$key] = ['age'=>$values['age'] ?? 0,'master'=>$values['master'] ?? 0];
                    }
                    if (array_sum($tracked[$bucket] ?? []) + $state['pending'][$bucket] > POKELAR_RANKS[$rank][$bucket]) {
                        throw new DomainException('La ripartizione supera la dotazione di rango.');
                    }
                }
                $state['allocated'] = $tracked;
                $state['baseBreakdown'] = $classified;
                break;
            case 'allocate':
            case 'retrain':
                if ($rank === null) throw new DomainException('Il rango della scheda non è riconosciuto.');
                if ($action === 'retrain') {
                    if (!array_sum(array_map('array_sum',$state['allocated']))) throw new DomainException('Nessun punto di rango tracciato da ridistribuire.');
                    $spend(POKELAR_RANKS[$rank]['retrainCost']);
                }
                if (!is_array($body['allocation'] ?? null)) throw new DomainException('Distribuzione non valida.');
                $traits = pokelar_apply_distribution($state,$payload['values'],$payload['limits'],$rank,$body['allocation'],$action==='retrain',$isPokemon);
                if ($pokemon && isset($traits['attributes']['ins']) && count($payload['knownMoves'])>$traits['attributes']['ins']+3) {
                    throw new DomainException('La nuova Intuizione ridurrebbe il limite sotto le mosse conosciute.');
                }
                pokelar_write_traits($pdo,$trainerId,$pokemon,$traits,$scope);
                break;
            case 'finish_rank_up':
                $state['freeMoveRank'] = null;
                break;
            case 'award':
                $delta = $body['points'] ?? null;
                if (!is_int($delta) || $delta===0 || $points+$delta < 0 || $points+$delta>4294967295) throw new DomainException('Variazione TP non valida.');
                $detail = ['reason'=>mb_substr(trim((string) ($body['reason'] ?? '')),0,200)];
                break;
            case 'bonds':
                $happy = pokelar_relationship($body['happiness'] ?? null);
                $loyal = pokelar_relationship($body['loyalty'] ?? null);
                if ($happy===null || $loyal===null) throw new DomainException('Felicità e Lealtà devono essere comprese tra 0 e 5.');
                $pdo->prepare('UPDATE trainer_pokemon SET happiness=?,loyalty=? WHERE id=?'.$where)->execute([$happy,$loyal,$id,...$args]);
                break;
            case 'learn':
            case 'technical':
            case 'tutor':
                $moveId = $body['moveId'] ?? null;
                if (!is_int($moveId) || $moveId<1) throw new DomainException('Scegli una mossa del catalogo.');
                $q = $pdo->prepare('SELECT * FROM moves WHERE id=?');
                $q->execute([$moveId]);
                $move = $q->fetch();
                if (!$move) throw new DomainException('Mossa non disponibile.');
                if ($action === 'learn') {
                    $bond = $payload['happiness'] === null || $payload['loyalty'] === null ? null : $payload['happiness']+$payload['loyalty'];
                    $learnState = (!empty($state['pending']['attributes']) || count($payload['knownMoves']) < ($payload['derived']['moveLimit'] ?? 0)) ? $state :
                        array_replace($state,['freeMoveRank'=>null]);
                    $option = pokelar_move_options($pdo,$species,$learnState,$rank,$payload['knownMoves'],$bond)[$moveId] ?? null;
                    if (!$option || $option['reason']) throw new DomainException($option['reason'] ?? 'Mossa non apprendibile dalla specie.');
                    $spend($option['cost']);
                    $source = $option['source'];
                    if ($source==='rank_up' && !empty($body['forgetMoveId'])) throw new DomainException('L’apprendimento gratuito usa solo i posti liberi.');
                    if (isset($body['expectedCost']) && $body['expectedCost'] !== $option['cost']) throw new DomainException('Il costo è cambiato. Riapri la scheda.');
                } elseif ($action === 'technical') {
                    $source = null;
                    foreach (pokelar_technical_moves($pdo,$pokemon,$scope) as $item) {
                        if ($item['id']===($body['inventoryId'] ?? null) && $item['moveId']===$moveId) {$source=$item['type'];break;}
                    }
                    if (!$source) throw new DomainException('Serve una MT o TR compatibile e registrata per la specie.');
                    $spend(5);
                    if ($source==='TR') pokelar_inventory_consume($pdo,$trainerId,$body['inventoryId'],$scope);
                } else {
                    $source = 'tutor';
                }
                pokelar_teach_move($pdo,$pokemon,$payload['knownMoves'],$move,$source,$body['forgetMoveId'] ?? null,$payload['derived']['moveLimit']);
                $detail = ['moveId'=>$moveId,'source'=>$source];
                break;
            case 'equip_mega_device':
                pokelar_mega_device_save($pdo,$state,$trainerId,$body['inventoryId'] ?? null,$scope);
                break;
            case 'configure_mega':
                $detail = pokelar_mega_save($pdo,$state,$pokemon,$species,$body,$scope);
                break;
            case 'prepare_evolution':
            case 'cancel_evolution':
            case 'evolve':
                [$delta,$detail] = pokelar_evolution_action($pdo,$state,$pokemon,$species,$action,$body,$master,$scope);
                break;
            case 'train_request':
                if(!$pokemon)throw new DomainException('Seleziona un Pokémon.');
                if(in_array($state['training']['phase']??null,['pokemon','trainer'],true))throw new DomainException('Completa la sessione in corso.');
                $activity=$body['activity']??null;
                if(!is_string($activity)||trim($activity)===''||mb_strlen($activity)>1000)throw new DomainException('Descrivi l’attività di allenamento.');
                if(!empty($state['trainingRequest']))throw new DomainException('Richiesta già in attesa del Master.');
                $state['trainingRequest']=['activity'=>trim($activity),'actorId'=>(string)$actor['id']];
                break;
            case 'train_clear':
                if(!$pokemon||!in_array($state['training']['phase']??null,['complete','failed'],true))throw new DomainException('Puoi rimuovere soltanto sessioni concluse.',409);
                // Keep the durable receipt, day fence, rewards and resource ledger.
                $state['training']['dismissed']=true;
                $detail=['sessionDismissed'=>true,'activityOperationId'=>$state['training']['activityOperationId']??null];
                break;
            case 'train_fail':
                if(!$pokemon)throw new DomainException('Seleziona un Pokémon.');
                $training=$state['training']??[];
                $active=in_array($training['phase']??null,['pokemon','trainer'],true);
                if(!$active){
                    if(empty($state['trainingRequest']))throw new DomainException('Nessuna richiesta da chiudere.',409);
                    $day=$scope!==null?pokelar_as_day_from_hour(pokelar_as_root($pdo,$scope)['campaign_hour']):($body['gameDay']??null);
                    if(!is_int($day)||$day<0)throw new DomainException('Imposta il giorno di gioco.',409);
                    if(isset($training['gameDay'])&&$day<=$training['gameDay'])throw new DomainException('Il Pokémon si è già allenato in quel giorno di gioco.',409);
                    $training=['activity'=>$state['trainingRequest']['activity'],'gameDay'=>$day,'durationHours'=>2,'costUT'=>2,'rolls'=>[]];
                }
                if($scope!==null&&!isset($training['activityOperationId']))$training['activityOperationId']=pokelar_activity_training_begin($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body)['id'];
                $training['phase']='failed';$training['earned']=0;$training['masterDecision']='failed';
                unset($state['trainingRequest']);
                if($scope!==null)pokelar_activity_training_record($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body,$training);
                $state['training']=$training;$detail=$training;
                break;
            case 'train_configure':
                if(!$pokemon||!in_array($state['training']['phase']??null,['pokemon','trainer'],true))throw new DomainException('Nessuna sessione di allenamento attiva.');
                $tests=pokelar_training_tests($pdo,$pokemon,$trainer,$species,$body);
                foreach($tests as $field=>$test)
                    if(!empty($state['training']['rolls'])&&isset($state['training'][$field])&&$state['training'][$field]!==$test)
                        throw new DomainException('Conserva le prove già utilizzate.');
                if(array_key_exists('tpAward',$body)){
                    if($body['tpAward']!==null&&(!is_int($body['tpAward'])||$body['tpAward']<0||$body['tpAward']>10000))throw new DomainException('TP non validi.');
                    $state['training']['tpAward']=$body['tpAward'];
                }
                $state['training']=array_replace($state['training'],$tests);
                break;
            case 'train_start':
                if (in_array($state['training']['phase'] ?? null,['pokemon','trainer'],true)) throw new DomainException('Completa la sessione in corso.');
                if(!$pokemon)throw new DomainException('Seleziona un Pokémon.');
                $activity = mb_substr(trim((string) ($body['activity'] ?? '')),0,1000);
                $difficulty = $body['difficulty'] ?? null;
                $day = $scope!==null?pokelar_as_day_from_hour(pokelar_as_root($pdo,$scope)['campaign_hour']):($body['gameDay']??null);
                if ($activity==='' || !is_int($difficulty) || $difficulty<1 || $difficulty>50) throw new DomainException('Indica attività e difficoltà.');
                if (!is_int($day) || $day < 0 || $day > 100000) throw new DomainException('Indica il giorno di gioco.');
                if (isset($state['training']['gameDay'])&&$day <= $state['training']['gameDay']) throw new DomainException('Il Pokémon si è già allenato in quel giorno di gioco.');
                $obedience = $payload['disobedience'];
                if ($obedience === 'high') throw new DomainException('Il Pokémon rifiuta l’allenamento per disobbedienza estrema.');
                if($scope!==null)$operationId=pokelar_activity_training_begin($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body)['id'];
                unset($state['trainingRequest']);
                $state['training'] = ['phase'=>'pokemon','activity'=>$activity,'difficulty'=>$difficulty,'rolls'=>[],'durationHours'=>2,
                    'gameDay'=>$day,'costUT'=>2,'reducedAward'=>$obedience === 'low'];
                if(array_key_exists('tpAward',$body)){
                    if($body['tpAward']!==null&&(!is_int($body['tpAward'])||$body['tpAward']<0||$body['tpAward']>10000))throw new DomainException('TP non validi.');
                    $state['training']['tpAward']=$body['tpAward'];
                }
                if(isset($body['pokemonTest'])||isset($body['trainerTest']))
                    $state['training']=array_replace($state['training'],pokelar_training_tests($pdo,$pokemon,$trainer,$species,$body));
                if(isset($operationId)){
                    $state['training']['activityOperationId']=$operationId;
                    pokelar_activity_training_record($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body,$state['training']);
                }
                break;
            case 'train_roll':
                if($master)throw new DomainException('Le prove di allenamento devono essere tirate dal giocatore.',403);
                $training = $state['training'] ?? [];
                $phase = $training['phase'] ?? '';
                if ($phase!==($body['phase'] ?? null) || count($training['rolls'] ?? [])!==($body['attempt'] ?? null)) throw new DomainException('Aggiorna lo stato della sessione.');
                $attribute = $body['attribute'] ?? null;
                $skill = $body['skill'] ?? null;
                $testField=$phase==='pokemon'?'pokemonTest':'trainerTest';
                if(!$master&&(!isset($training['pokemonTest'],$training['trainerTest'])||($training[$testField]??null)!==[$attribute,$skill]))
                    throw new DomainException('Il Master deve configurare le prove. Usa la prova autorizzata.',403);
                if(isset($training[$testField])&&$training[$testField]!==[$attribute,$skill])throw new DomainException('Usa la prova configurata dal Master.');
                if($scope!==null&&!isset($training['activityOperationId'])){
                    $operation=pokelar_activity_training_begin($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body);
                    $training['activityOperationId']=$operation['id'];$training['costUT']=2;
                }
                $push=$body['pushFate']??false;
                if(!is_bool($push))throw new DomainException('Pushing Fate non valido.',400);
                $rollingPokemon=$phase==='pokemon';
                $rollingTraits=$rollingPokemon?pokelar_pokemon_traits(pokelar_campaign_project($pdo,$pokemon,true),$species):pokelar_trainer_traits(pokelar_campaign_project($pdo,$trainer,false),pokelar_own_skills($pdo,$trainerId));
                $pool=pokelar_training_pool($rollingTraits,pokelar_rank_index($rollingPokemon?$pokemon['rank_label']:$trainer['rank_label']),$attribute,$skill,$rollingPokemon);
                $will=pokelar_activity_push_fate($pdo,['key'=>'training','pokemonId'=>$rollingPokemon?$id:null,'trainerId'=>$trainerId,'sourceId'=>$rollingPokemon?$id:$trainerId],$push,$pool,$scope);
                if ($phase==='pokemon') {
                    if (isset($training['pokemonTest']) && $training['pokemonTest'] !== [$attribute,$skill]) {
                        throw new DomainException('Ripeti la stessa prova del primo tentativo.');
                    }
                    $roll = pokelar_roll_pool(pokelar_training_pool(pokelar_pokemon_traits(pokelar_campaign_project($pdo,$pokemon,true),$species),$rank,$attribute,$skill,true));
                    $roll=pokelar_activity_fate_roll($roll,$will);
                    $training['pokemonTest'] = [$attribute,$skill];
                    $training['rolls'][] = $roll;
                    if ($roll['successes'] >= $training['difficulty']) $training['phase'] = 'trainer';
                    elseif (count($training['rolls'])>=2) $training['phase'] = 'failed';
                } elseif ($phase==='trainer') {
                    $traits = pokelar_trainer_traits(pokelar_campaign_project($pdo,$trainer,false),pokelar_own_skills($pdo,$trainerId));
                    $roll = pokelar_roll_pool(pokelar_training_pool($traits,pokelar_rank_index($trainer['rank_label']),$attribute,$skill,false));
                    $roll=pokelar_activity_fate_roll($roll,$will);
                    $training['rolls'][] = $roll + ['bonus'=>$training['difficulty']];
                    $delta = $roll['successes']+$training['difficulty'];
                    if (!empty($training['reducedAward']) || (!isset($training['reducedAward']) && $payload['disobedience'] === 'low')) {
                        $delta = intdiv($delta,2);
                    }
                    if(isset($training['tpAward']))$delta=$training['tpAward'];
                    $training['phase'] = 'complete';
                    $training['earned'] = $delta;
                    $training['willRecovery']=pokelar_activity_training_recovery($pdo,$id,$trainerId,$scope!==null?(int)pokelar_as_day_from_hour(pokelar_as_root($pdo,$scope)['campaign_hour']):(int)$training['gameDay'],$state,$scope);
                } else throw new DomainException('La sessione è terminata.');
                if($scope!==null&&isset($training['activityOperationId']))pokelar_activity_training_record($pdo,$scope,$trainerId,(string)$actor['id'],$request,$body,$training);
                $state['training'] = $training;
                $detail = $training;
                break;
            default:
                throw new DomainException('Operazione di progressione non valida.');
        }
        if ($pokemon) {
            $state['lastMutation'] = $request;
            if ($points+$delta <0 || $points+$delta>4294967295) throw new DomainException('Saldo TP fuori intervallo.');
            $pdo->prepare('UPDATE trainer_pokemon SET rank_label=?,training_points=?,progression_json=? WHERE id=?'.$where)
                ->execute([$nextRank,$points+$delta,pokelar_json_encode_nullable($state),$id,...$args]);
            if($scope!==null)$detail['camRequest']=$stamp;
            $pdo->prepare('INSERT INTO pokemon_training_history (pokemon_id,request_id,actor_email,action,points_delta,points_after,details_json) VALUES (?,?,?,?,?,?,?)')
                ->execute([$id,$request,$actor['email'],$action,$delta,$points+$delta,pokelar_json_encode_nullable($detail)]);
        } else {
            $state['requests'] = array_slice([...($state['requests'] ?? []),$request],-100);
            if($scope!==null){$state['camRequestActors'][$request]=$stamp;$state['camRequestActors']=array_intersect_key($state['camRequestActors'],array_flip($state['requests']));}
            $pdo->prepare('UPDATE trainers SET rank_label=?,progression_json=? WHERE id=?'.$where)->execute([$nextRank,pokelar_json_encode_nullable($state),$id,...$args]);
            pokelar_log_operation($pdo,$actor,'progression_'.$action,'trainers',(string)$id,['rank'=>$nextRank],$scope!==null,$scope);
        }
        if($scope!==null&&$pokemon){
            if($action==='evolve')pokelar_porygon_prune($pdo,$trainerId,$scope);
            pokelar_log_operation($pdo,$actor,'progression_'.$action,'trainer_pokemon',(string)$id,['delta'=>$delta,'requestId'=>$request],true,$scope);
        }
        return ['ok'=>true,'delta'=>$delta];

}
