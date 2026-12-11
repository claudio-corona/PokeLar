<?php
declare(strict_types=1);

function pokelar_battle_has_type(array $pokemon, string $type): bool
{
    $types = preg_split('/[\s\/,;|]+/u', (string) ($pokemon['types'] ?? ''), -1, PREG_SPLIT_NO_EMPTY);
    return in_array($type, array_map('pokelar_type_key', $types), true);
}

/** Return null for an incomplete or unrecognised formula, so the Master can supply the reserve. */
function pokelar_battle_formula_pool(?string $formula, array $pokemon, mixed $power = null): ?int
{
    if (!$formula) return null;
    $aliases = [
        'str'=>'str forza strength for attacco atk', 'dex'=>'dex des destrezza dexterity velocita vel',
        'vit'=>'vit vitalita vitality', 'spe'=>'spe speciale special spatk attacco-speciale',
        'ins'=>'ins int intuito percezione insight', 'acc'=>'acc precisione accuracy',
        'tou'=>'tou grinta robustezza tough', 'coo'=>'coo classe cool', 'bea'=>'bea bellezza beauty',
        'cut'=>'cut tenerezza grazia cute', 'cle'=>'cle acume clever',
        'will'=>'will willpower volonta', 'happiness'=>'felicita happiness', 'loyalty'=>'lealta loyalty',
    ];
    $tokens = preg_split('/(\b(?:o|or|oppure)\b|[()\/+−–-])/iu', $formula, -1, PREG_SPLIT_DELIM_CAPTURE);
    $tokens = array_values(array_filter(array_map('trim', $tokens), static fn(string $token): bool => $token !== ''));
    $cursor = 0;
    $expression = null;
    $atom = static function () use (&$expression, &$cursor, $tokens, $pokemon, $aliases, $power): ?int {
        $token = $tokens[$cursor++] ?? '';
        if ($token === '(') {
            $value = $expression();
            return ($tokens[$cursor++] ?? '') === ')' ? $value : null;
        }
        if (!preg_match('/^[\p{L}\p{M}\d ]+$/u', $token)) return null;
        if (ctype_digit($token)) return (int) $token;
        $key = pokelar_slug($token);
        if (in_array($key, ['potenza','power','potenza-base','danno-base','danno'], true)) {
            return ctype_digit((string) $power) ? (int) $power : null;
        }
        foreach ($aliases as $stat => $names) {
            if (in_array($key, explode(' ', $names), true)) {
                $value = $pokemon['stats'][$stat] ?? match ($stat) {
                    'will' => $pokemon['willCurrent'] ?? null,
                    'happiness', 'loyalty' => $pokemon[$stat] ?? null,
                    default => null,
                };
                return $value === null ? null : (int) $value;
            }
        }
        $skill = pokelar_skill_key($token);
        if (!$skill) return null;
        $skills = $pokemon['skills'] ?? [];
        if (isset($skills[$skill])) return (int) $skills[$skill];
        foreach ($skills as $name => $value) {
            if (pokelar_skill_key((string) $name) === $skill) return (int) $value;
        }
        return 0;
    };
    $alternative = static function () use ($atom, &$cursor, $tokens): ?int {
        $value = $atom();
        while ($value !== null && in_array(mb_strtolower($tokens[$cursor] ?? ''), ['o','or','/'], true)) {
            $cursor++;
            $next = $atom();
            $value = $next === null ? null : max($value, $next);
        }
        return $value;
    };
    $sum = static function () use ($alternative, &$cursor, $tokens): ?int {
        $operator = in_array($tokens[$cursor] ?? '', ['+','-','−','–'], true) ? $tokens[$cursor++] : '+';
        $total = 0;
        while (true) {
            $value = $alternative();
            if ($value === null) return null;
            $total += $operator === '+' ? $value : -$value;
            $operator = $tokens[$cursor] ?? '';
            if (!in_array($operator, ['+','-','−','–'], true)) return $total;
            $cursor++;
        }
    };
    $expression = static function () use ($sum, &$cursor, $tokens): ?int {
        $value = $sum();
        while ($value !== null && mb_strtolower($tokens[$cursor] ?? '') === 'oppure') {
            $cursor++;
            $next = $sum();
            $value = $next === null ? null : max($value, $next);
        }
        return $value;
    };
    $value = $expression();
    return $value !== null && $cursor === count($tokens) ? max(0, $value) : null;
}

function pokelar_battle_fixed_damage(array $rules): ?int
{
    // These catalogue entries specify unconditional amounts. Other fixed/variable damage remains for the Master.
    return match ($rules['slug'] ?? '') {
        'dragon-rage' => 2,
        'sonic-boom' => 1,
        default => null,
    };
}

function pokelar_battle_damage_bonuses(array $move, array $rules, array $pokemon, array $accuracy): array
{
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $properties = pokelar_slug((string) ($rules['properties_text'] ?? ''));
    $highCritical = !empty($pokemon['_battleHighCritical']) || preg_match('/critico-(elevato|facilitato)|high-critical/', $properties) ||
        pokelar_item_held_bonus($pokemon,'highCritical',$move,$rules)>0;
    $margin = ($highCritical ? 2 : 3) - (int) pokelar_battle_has_ability($pokemon,'super-luck','supersorte');
    if (pokelar_battle_is_support($move) || !isset($accuracy['successes'])) return ['stab'=>0,'critical'=>0];
    return [
        'stab' => (int) ($type !== null && pokelar_battle_has_type($pokemon, $type)),
        'critical' => empty($move['declineCritical']) && pokelar_battle_effective_successes($accuracy) >= (int) ($accuracy['difficulty'] ?? 1) + $margin ?
            (pokelar_battle_has_ability($pokemon,'sniper','cecchino') ? 3 : 2) : 0,
    ];
}

function pokelar_battle_reaction_rule(array $rules): ?array
{
    $reaction = pokelar_slug((string) ($rules['reaction'] ?? ''));
    if (preg_match('/^(reazione|reaction)(?:-(tardiva|late))?-(\d+)$/', $reaction,$match)) {
        return ['timing'=>$match[2] ? 'late' : 'early','number'=>(int) $match[3]];
    }
    if (preg_match('/^late-reaction-(\d+)$/', $reaction,$match)) {
        return ['timing'=>'late','number'=>(int) $match[1]];
    }
    return null;
}

function pokelar_battle_reaction_root(array $state,string $parentId): string
{
    while ($parent = $state['pending'][$parentId] ?? null) {
        if (!empty($parent['reactionRoot'])) return $parent['reactionRoot'];
        if (empty($parent['reactionTo'])) break;
        $parentId = $parent['reactionTo'];
    }
    return $parentId;
}

function pokelar_battle_check_reaction_rule(array $rule, ?array $parent): void
{
    if (!$parent) return;
    if ($rule['timing']==='early' && $parent['timing']==='late') {
        throw new DomainException('Una Reazione normale non può rispondere a una Reazione tardiva.');
    }
    if ($rule['timing']===$parent['timing'] && $rule['number'] <= $parent['number']) {
        throw new DomainException('Per controreagire nella stessa fase serve un numero di Reazione più alto.');
    }
}

function pokelar_battle_check_reaction_order(array $state, array $action): void
{
    $reactsTo = $action['reactionTo'] ?? null;
    $rule = $action['reactionRule'] ?? null;
    if (!$reactsTo || !$rule) return;
    if ($rule['timing'] === 'late' && (isset($state['pending'][$reactsTo]) ||
        isset($state['pending'][$action['reactionRoot'] ?? pokelar_battle_reaction_root($state,$reactsTo)]))) {
        throw new DomainException('Risolvi prima l’azione a cui risponde la Reazione Tardiva.');
    }
    foreach ($state['pending'] as $other) {
        $otherRule = $other['reactionRule'] ?? null;
        if ($other['id'] === $action['id'] || ($other['reactionTo'] ?? null) !== $reactsTo ||
            ($otherRule['timing'] ?? null) !== $rule['timing']) continue;
        $first = $rule['timing'] === 'early' ? $otherRule['number'] > $rule['number'] : $otherRule['number'] < $rule['number'];
        if ($first) throw new DomainException('Risolvi prima la reazione con precedenza.');
    }
}

function pokelar_battle_capture_seal(string $itemName): ?int
{
    // iconv transliteration under LC_CTYPE=C replaces é with '?'.
    // Normalize the official spelling before the shared slug conversion.
    return match (pokelar_slug(str_replace(['é','É',"e\u{0301}","E\u{0301}"],['e','E','e','E'],$itemName))) {
        'poke-ball', 'pokeball' => 4,
        'mega-ball', 'megaball', 'great-ball' => 6,
        'ultra-ball', 'ultraball' => 8,
        default => null,
    };
}

function pokelar_battle_status_key(string $label): string
{
    return match (pokelar_slug($label)) {
        'avvelenato', 'avvelenata', 'avvelenamento', 'poisoned', 'poison' => 'poison',
        'intossicato', 'intossicata', 'intossicazione', 'badly-poisoned', 'toxic' => 'toxic',
        'paralisi', 'paralizzato', 'paralizzata', 'paralysis' => 'paralysis',
        'sonno', 'addormentato', 'addormentata', 'sleep' => 'sleep',
        'congelato', 'congelata', 'congelamento', 'freeze', 'frozen' => 'freeze',
        'bruciatura-di-1-grado', 'bruciatura-di-primo-grado', 'ustione', 'ustionato', 'ustionata', 'bruciatura', 'bruciato', 'bruciata', 'burn' => 'burn',
        'bruciatura-di-2-grado', 'bruciatura-di-secondo-grado', 'second-degree-burn' => 'majorBurn',
        'bruciatura-di-3-grado', 'bruciatura-di-terzo-grado', 'third-degree-burn' => 'severeBurn',
        'scottatura-i','scottatura-di-primo-grado' => 'burn',
        'scottatura-ii','scottatura-di-secondo-grado' => 'majorBurn',
        'scottatura-iii','scottatura-di-terzo-grado' => 'severeBurn',
        'avvelenamento-grave','iperavvelenamento' => 'toxic',
        'confusione','confuso','confusa' => 'confusion',
        'tentennamento','flinch' => 'flinch',
        'innamoramento','infatuazione' => 'attraction',
        'inibizione','disable' => 'disable',
        default => '',
    };
}

function pokelar_battle_capture_preview(array $pokemon): array
{
    $difficulty = [3,4,6,8,9,10][pokelar_rank_index($pokemon['rank'] ?? null) ?? -1] ?? null;
    $hp = (int) $pokemon['hpCurrent'];
    $statuses = preg_split('/\s*[,;|\/]\s*/u',(string) ($pokemon['statusCondition'] ?? ''),-1,PREG_SPLIT_NO_EMPTY);
    $ailments = array_unique(array_filter(array_map('pokelar_battle_status_key',$statuses)));
    $healthBonus = $hp === 1 ? 2 : (2 * $hp <= $pokemon['hpMax'] ? 1 : 0);
    return ['difficulty'=>$difficulty,'bonus'=>$hp > 0 ? $healthBonus + count($ailments) : 0,'knockedOut'=>$hp === 0];
}

function pokelar_battle_resolve_capture(PDO $pdo, array &$state, array $pending, array $body,?string $scope=null,?int $battleId=null): array
{
    if($scope!==null){
        if(!$pdo->inTransaction()||$battleId===null)throw new LogicException('Scoped capture requires a locked encounter');
        $root=pokelar_cam_battle_row($pdo,$scope,$battleId);
        $saved=pokelar_json_decode_array($root['state_json']);
        $pendingId=$pending['id']??null;
        if(!in_array($root['status'],['active','paused'],true)||!is_string($pendingId)||
            ($saved['pending'][$pendingId]??null)!==$pending||($pending['kind']??null)!=='capture'||
            !is_array($pending['targets']??null)||!array_is_list($pending['targets'])||count($pending['targets'])!==1||
            !is_string($pending['targets'][0])||!is_int($pending['trainerId']??null)||!is_int($pending['inventoryId']??null)||
            ($pending['quantity']??null)!==1)
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
        // Bind the persisted pending keys to their original identities.
        foreach([$pending['key']??null,$pending['targets'][0]] as $key){
            if(!is_string($key)||!isset($saved['participants'][$key],$state['participants'][$key]))
                pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
            foreach(['key','sourceId','kind','pokemonId','trainerId','active'] as $field)
                if(($saved['participants'][$key][$field]??null)!==($state['participants'][$key][$field]??null))
                    throw new DomainException('Partecipante della cattura cambiato.',409);
        }
        $source=$state['participants'][$pending['key']??'']??[];
        if(($source['kind']??null)!=='trainer'||empty($source['active'])||
            ($source['trainerId']??null)!==$pending['trainerId'])
            throw new DomainException('Allenatore non disponibile nella lotta.',409);
        if(pokelar_battle_item_restricted($state,$source))throw new DomainException('Magicozona o Divieto impedisce di usare strumenti.');
    }
    $victimKey = $pending['targets'][0];
    $victim = $state['participants'][$victimKey] ?? null;
    $pokemon = !empty($victim['pokemonId']) ? ($scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$victimKey,$scope):pokelar_battle_card($pdo,$state,$victim['pokemonId'])) : null;
    if (!$pokemon || $pokemon['trainerId'] !== null || empty($victim['active'])) {
        throw new DomainException('Il Pokémon non è più disponibile come bersaglio della cattura.');
    }
    $trainerId = (int) $pending['trainerId'];
    $inventoryId = (int) $pending['inventoryId'];
    pokelar_lock_trainer_inventory($pdo,$trainerId,$scope);
    $query = $pdo->prepare('SELECT ti.* FROM trainer_inventory ti'.($scope!==null?' JOIN trainers t ON t.id=ti.trainer_id':'').'
        WHERE ti.id=? AND ti.trainer_id=? AND ti.quantity>0'.($scope!==null?' AND t.campaign_id=? AND t.is_archived=0':'').' FOR UPDATE');
    $query->execute([$inventoryId,$trainerId,...($scope!==null?[$scope]:[])]);
    $ball = $query->fetch();
    if (!$ball || !preg_match('/ball|sfera/iu',(string) $ball['item_name'])) {
        throw new DomainException('La Poké Ball selezionata non è più disponibile.');
    }
    pokelar_inventory_require_free($pdo,$ball,1,$scope);
    $catalogBall = pokelar_pokeball_catalog_item($pdo,isset($ball['item_id']) ? (int)$ball['item_id'] : null,$scope);
    if (!$catalogBall) throw new DomainException('La Poké Ball nell’inventario non è collegata al catalogo.');
    if($scope!==null&&!in_array($ball['section'],['TASCA','BORSA','HEALING'],true))throw new DomainException('Poké Ball non disponibile.',409);
    $consume=static function()use($pdo,$inventoryId,$trainerId,$scope):void{
        $q=$pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1 WHERE id=? AND trainer_id=? AND quantity>0'.
            ($scope!==null?' AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''));
        $q->execute([$inventoryId,$trainerId,...($scope!==null?[$scope]:[])]);
        if($q->rowCount()!==1)throw new DomainException('Poké Ball non disponibile.',409);
    };
    $throw = $pending['roll'] ?? null;
    if (!$throw) throw new DomainException('Registra prima il tiro di lancio della Poké Ball.');
    if (empty($throw['passed']) || !empty($body['captureDefended'])) {
        if (!empty($body['captureBroken'])) {
            $consume();
            if (pokelar_battle_fetch_ball($pdo,$state,$pending,$ball,$scope)) return ['captureResult'=>'Lancio interrotto · Raccattapalle'];
            return ['captureResult'=>'Lancio interrotto · Poké Ball rotta'];
        }
        return ['captureResult'=>empty($throw['passed']) ? 'Lancio fallito' : 'Lancio respinto'];
    }
    $capture = pokelar_battle_capture_preview($pokemon);
    $difficulty = $capture['difficulty'] ?? pokelar_battle_int($body['captureDifficulty'] ?? null,1,100);
    $profile=pokelar_item_trigger_profile($pdo,isset($ball['item_id']) ? (int)$ball['item_id'] : null,'capture',$scope);
    $seal=$profile ? pokelar_item_capture_seal($profile,pokelar_battle_live_pokemon($pdo,$state,$victim,$pokemon,$scope),(int)$state['round'],[
        'night'=>($body['captureNight'] ?? false)===true,'cave'=>($body['captureCave'] ?? false)===true,'weightKg'=>$body['captureWeightKg'] ?? null]) : null;
    $pool = $seal['pool'] ?? pokelar_battle_capture_seal($ball['item_name']) ?? pokelar_battle_int($body['capturePool'] ?? null,1,9);
    if ($pool===0 && empty($seal['guaranteed'])) throw new DomainException('Nessun dado del sigillo disponibile: risoluzione Master.');
    $input = $body['captureRoll'] ?? null;
    if (empty($seal['guaranteed']) && (!is_array($input) || !isset($input['mode']) || ($input['mode'] === 'successes' && !isset($input['successes'])))) {
        throw new DomainException('Registra il tiro del sigillo della Poké Ball.');
    }
    $roll = !empty($seal['guaranteed']) ? ['mode'=>'guaranteed','pool'=>0,'successes'=>0,'automatic'=>$difficulty,'passed'=>true,'difficulty'=>$difficulty,'formula'=>'Master Ball · sigillo garantito'] : pokelar_battle_roll(array_replace($input,['pool'=>$pool,'difficulty'=>$difficulty,'automatic'=>$capture['bonus'],'formula'=>'Efficacia del sigillo']));
    if ($roll['successes'] > $pool) throw new DomainException('I successi del sigillo superano il numero di dadi.');
    $consume();
    if ($roll['passed'] && !$capture['knockedOut'] && !empty($body['captureEscape']) &&
        pokelar_battle_has_ability($pokemon,'run-away','fugafacile')) {
        $base = pokelar_battle_int($body['captureEscapePool'] ?? null,0,100);
        $bonus = $state['combatEffects'][$victimKey]['runAwayDice'] ?? 0;
        $escape = pokelar_battle_roll(['mode'=>'digital','pool'=>min(100,$base+$bonus),
            'difficulty'=>pokelar_battle_int($body['captureEscapeDifficulty'] ?? null,1,100),'formula'=>'Fugafacile · fuga dalla Poké Ball']);
        unset($state['combatEffects'][$victimKey]['runAwayDice']);
        if ($escape['passed']) {
            $state['recoverableBalls'][] = $ball;
            return ['captureResult'=>'Fugafacile · il Pokémon esce dalla Poké Ball','sealRoll'=>$roll,'escapeRoll'=>$escape,'captured'=>false];
        }
    }
    if ($roll['passed']) {
        $ko = $capture['knockedOut'];
        pokelar_battle_capture($pdo,$victim['pokemonId'],$trainerId,!empty($body['reserve']),min(5,($ko ? 0 : 2)+($seal['happinessBonus'] ?? 0)),$ko ? 0 : 1,(int)$catalogBall['id'],$scope,$battleId);
        $state['participants'][$victimKey]['active'] = false;
        if($scope!==null){
            // Preserve historical key/team, but make ownership canonical.
            // The new owner is already a represented trainer in this scene.
            $q=$pdo->prepare('SELECT name,trainer_type FROM trainers WHERE id=? AND campaign_id=?');$q->execute([$trainerId,$scope]);$owner=$q->fetch(PDO::FETCH_ASSOC);
            if(!$owner)throw new DomainException('Allenatore non disponibile.',409);
            $state['participants'][$victimKey]['trainerId']=$trainerId;
            $state['participants'][$victimKey]['isPlayer']=$owner['trainer_type']==='PG';
            $state['participants'][$victimKey]['owner']=$owner['name'];
            pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
        }
        $result = 'Pokémon catturato';
    } elseif (pokelar_battle_fetch_ball($pdo,$state,$pending,$ball,$scope)) {
        $result = 'Fallimento · Raccattapalle a fine round';
    } elseif ($roll['successes'] + $capture['bonus'] <= $difficulty - 3) {
        $result = 'Fallimento critico · Poké Ball inutilizzabile';
    } else {
        $state['recoverableBalls'][] = $ball;
        $result = 'Fallimento · Poké Ball recuperabile a fine scena';
    }
    $resultData=['captureResult'=>$result,'sealRoll'=>$roll,'captured'=>$roll['passed']];
    if($roll['passed'])$resultData['locationExits']=[['key'=>$victimKey,'outcome'=>'captured','ownerId'=>$trainerId]];
    return $resultData;
}

function pokelar_battle_restore_balls(PDO $pdo, array &$state, string $queue = 'recoverableBalls',?string $scope=null): void
{
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped ball restoration requires context lock');
        if(!in_array($queue,['recoverableBalls','roundBalls'],true))throw new LogicException('Unknown ball queue');
        // Validate every record before a queue can restore any quantity.
        foreach($state[$queue]??[] as $ball){
            if(!is_array($ball)||!is_numeric($ball['trainer_id']??null)||!is_numeric($ball['id']??null)||
                !is_numeric($ball['item_id']??null)||!is_string($ball['item_name']??null))
                throw new DomainException('Registro Poké Ball non valido.',409);
            pokelar_lock_trainer_inventory($pdo,(int)$ball['trainer_id'],$scope);
            pokelar_pokeball_catalog_item($pdo,(int)$ball['item_id'],$scope);
        }
    }
    foreach ($state[$queue] ?? [] as $ball) {
        $trainer = (int) $ball['trainer_id'];
        pokelar_lock_trainer_inventory($pdo,$trainer,$scope);
        $restore = $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity+1 WHERE id=? AND trainer_id=? AND item_id <=> ? AND item_name=?'.($scope!==null?' AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=trainer_inventory.trainer_id AND t.campaign_id=?)':''));
        $restore->execute([$ball['id'],$trainer,$ball['item_id'],$ball['item_name'],...($scope!==null?[$scope]:[])]);
        if ($restore->rowCount() === 0) {
            if($scope===null){
                $exists = $pdo->prepare('SELECT id FROM items WHERE id=?');
                $exists->execute([$ball['item_id']]);
                if (!$exists->fetchColumn()) $ball['item_id'] = null;
            }
            pokelar_append_inventory($pdo,$trainer,$ball,1,'BORSA',null,$scope);
        }
    }
    unset($state[$queue]);
}

function pokelar_battle_statuses(string $label): array
{
    return preg_split('/\s*[,;|\/]\s*/u',$label,-1,PREG_SPLIT_NO_EMPTY);
}

function pokelar_battle_status_immune(array $pokemon, string $kind): bool
{
    if (!empty($pokemon['ignoreStatusImmunity'])) return false;
    if (pokelar_battle_has_ability($pokemon,'comatose','sonno-assoluto') &&
        isset(POKELAR_BATTLE_CONDITIONS[$kind])) return true;
    if (in_array($kind,['poison','toxic'],true) && !empty($pokemon['ignorePoisonImmunity'])) return false;
    $types = match ($kind) {
        'poison', 'toxic' => ['poison','steel'],
        'burn', 'majorBurn', 'severeBurn' => ['fire'],
        'freeze' => ['ice'],
        'paralysis' => ['electric'],
        default => [],
    };
    foreach ($types as $type) {
        if (pokelar_battle_has_type($pokemon,$type)) return true;
    }
    $abilities = match ($kind) {
        'burn','majorBurn','severeBurn'=>['water-veil','idrovelo','thermal-exchange','termoscambio'], 'freeze'=>['magma-armor','magmascudo'],
        'paralysis'=>['limber','scioltezza'], 'sleep'=>['insomnia','insonnia','vital-spirit','spiritovivo'],
        'confusion'=>['own-tempo','mente-locale'], 'flinch'=>['inner-focus','forza-interiore'],
        'attraction'=>['oblivious','indifferenza'], default=>[],
    };
    return $abilities && pokelar_battle_has_ability($pokemon,...$abilities);
}

function pokelar_battle_status_damage(string $kind, int $rounds): int
{
    return (POKELAR_BATTLE_CONDITIONS[$kind][3] ?? 0) + $rounds * (POKELAR_BATTLE_CONDITIONS[$kind][4] ?? 0);
}

function pokelar_battle_weather(array $state, array $pokemon = []): string
{
    if (!empty($state['airLock']) || pokelar_battle_has_ability($pokemon,'cloud-nine','antimeteo')) return '';
    $effects = array_reverse($state['effects'] ?? [],true);
    foreach ($effects as $effect) {
        if (($effect['kind'] ?? '') === 'Meteo') {
            $name=pokelar_slug($effect['name']);
            if (pokelar_item_held_bonus($pokemon,'ignoreWeatherEffects') && in_array($name,['sole-cocente','pioggia','grandine'],true)) return '';
            return $name;
        }
    }
    return '';
}

function pokelar_battle_environment(array $state, array $move, array $target, bool $physical, array $attacker = []): array
{
    $weather = pokelar_battle_weather($state,$target);
    $attackWeather = pokelar_battle_weather($state,$attacker);
    $type = pokelar_type_key((string) ($move['type'] ?? ''));
    $extremeDice = ['temporale'=>'water','desertico'=>'fire','vento-misterioso'=>'flying'];
    $dice = 2*(int) (($extremeDice[$attackWeather] ?? '') === $type) + (int) (($attackWeather === 'pioggia' && $type === 'water') ||
        ($attackWeather === 'sole-cocente' && $type === 'fire') || ($attackWeather === 'neve' && $type === 'ice'));
    $defense = (int) (($physical && $weather === 'neve' && pokelar_battle_has_type($target,'ice')) ||
        (!$physical && $weather === 'tempesta-di-sabbia' && pokelar_battle_has_type($target,'rock')));
    $reduction = (int) (($weather === 'pioggia' && $type === 'fire') || ($weather === 'sole-cocente' && $type === 'water'));
    return compact('dice','defense','reduction');
}

function pokelar_battle_damage_defense(array $state, array $move, array $rules, array $target, array $attacker = []): array
{
    $physical = !in_array(pokelar_slug((string) ($move['category'] ?? '')),['special','speciale'],true);
    $defense=pokelar_battle_mechanics($rules,'damageDefense')[0]['defense'] ?? ($physical ? 'physical' : 'special');
    $field = pokelar_battle_environment($state,$move,$target,$defense==='physical',$attacker);
    $ignores = pokelar_battle_v6_move($rules)==='shadow-force' || preg_match('/ignora.*difesa|ignore.*defen[cs]e/',pokelar_slug((string) ($rules['properties_text'] ?? '')));
    $field['defense'] = $ignores ? 0 : ($target['derived'][$defense==='physical' ? 'defense' : 'specialDefense'] ?? 0) + $field['defense'];
    if (pokelar_battle_mechanics($rules,'sunWaterDamage') && pokelar_battle_weather($state,$attacker)==='sole-cocente') {
        $field['reduction']=0;
        $field['dice']+=2;
    }
    return $field;
}

function pokelar_battle_apply_status(PDO $pdo, array &$state, string $key, array $pokemon, string $label, array $origin = [],?string $scope=null,bool $closeoutCleanup=false): array
{
    if($scope!==null){
        $canonical=pokelar_battle_scoped_condition_card($pdo,$state,$key,$scope,$closeoutCleanup||!empty($state['participants'][$key]['active']),$closeoutCleanup);
        if($closeoutCleanup){
            // Cleanup can only remove volatile conditions. It cannot apply
            // damage, trigger a berry, or alter a persistent condition.
            $persistent=array_filter(pokelar_battle_statuses($canonical['statusCondition']),static fn(string $status):bool=>
                (POKELAR_BATTLE_CONDITIONS[pokelar_battle_status_key($status)][1]??null)!=='volatile');
            if($label!==implode(', ',$persistent)||$origin!==[])
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        }
        if($canonical['dbId']!==($pokemon['dbId']??null)||$canonical['statusCondition']!==($pokemon['statusCondition']??null))
            throw new DomainException('Scheda condizione non più disponibile.',409);
        // Keep only the explicit immunity bypass produced by the engine.
        if(!empty($pokemon['ignoreStatusImmunity']))$canonical['ignoreStatusImmunity']=true;
        $pokemon=$canonical;
    }
    $pokemon = pokelar_battle_combat_type($state,$key,$pokemon);
    $old = array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) $pokemon['statusCondition']));
    $reflectionCard=null;
    // Before changing any status, verify the reciprocal target for the
    // existing Destiny Knot contract. No unscoped card or recursive replay.
    if($scope!==null&&!$closeoutCleanup&&empty($origin['heldReflection'])&&
        !in_array('attraction',$old,true)&&
        in_array('attraction',array_map('pokelar_battle_status_key',pokelar_battle_statuses($label)),true)&&
        pokelar_item_held_bonus($pokemon,'reflectCondition')&&
        !pokelar_battle_new_condition_blocked($state,$pokemon,'attraction')&&isset($origin['sourceKey'])){
        $sourceKey=$origin['sourceKey'];
        if(!is_string($sourceKey)||$sourceKey===$key||!isset($state['participants'][$sourceKey])||
            empty($state['participants'][$sourceKey]['active']))
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        $other=$state['participants'][$sourceKey];
        if(($other['kind']??null)==='pokemon')
            $reflectionCard=pokelar_battle_scoped_condition_card($pdo,$state,$sourceKey,$scope,true);
        elseif(($other['kind']??null)!=='trainer')
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
    }
    $current = [];
    $initial = [];
    $poisonHealRounds = max($state['conditions'][$key]['poison']['poisonHealRounds'] ?? 0,
        $state['conditions'][$key]['toxic']['poisonHealRounds'] ?? 0);
    foreach (pokelar_battle_statuses($label) as $status) {
        $kind = pokelar_battle_status_key($status);
        if ($kind !== '' && !in_array($kind,$old,true) && pokelar_battle_new_condition_blocked($state,$pokemon,$kind)) continue;
        $current[$kind ?: pokelar_slug($status)] = $status;
        if ($kind !== '' && !isset($state['conditions'][$key][$kind])) {
            $state['conditions'][$key][$kind] = $origin + ['appliedRound'=>$state['round'],'elapsed'=>0];
            if ($poisonHealRounds && in_array($kind,['poison','toxic'],true)) $state['conditions'][$key][$kind]['poisonHealRounds'] = $poisonHealRounds;
        }
        if ($kind !== '' && !in_array($kind,$old,true) && !pokelar_battle_has_ability($pokemon,'magic-guard','magicscudo') &&
            !(in_array($kind,['poison','toxic'],true) && pokelar_battle_has_ability($pokemon,'poison-heal','velencura')) &&
            !(in_array($kind,['burn','majorBurn'],true) && pokelar_battle_has_ability($pokemon,'water-bubble','bolladacqua','heatproof','antifuoco')) && !(in_array($kind,['poison','toxic'],true) && empty($pokemon['ignorePoisonImmunity']) &&
                empty($pokemon['ignoreStatusImmunity']) && pokelar_battle_has_ability($pokemon,'immunity','immunita')) && ($damage = pokelar_battle_status_damage($kind,0))) {
            $initial[$kind] = $damage;
        }
    }
    foreach (array_keys($state['conditions'][$key] ?? []) as $kind) {
        if (!isset($current[$kind])) unset($state['conditions'][$key][$kind]);
    }

    $status = implode(', ',array_values($current)) ?: 'Sano';
    if (isset($state['battleForms'][$pokemon['dbId']]['mega'])) {
        $state['battleForms'][$pokemon['dbId']]['mega']['vitals']['status'] = $status;
    } else {
        $pdo->prepare('UPDATE trainer_pokemon SET status_condition=? WHERE id=?'.($scope!==null?' AND campaign_id=?':''))->execute([$status,$pokemon['dbId'],...($scope!==null?[$scope]:[])]);
    }
    if (isset($current['attraction']) && !in_array('attraction',$old,true) && empty($origin['heldReflection']) &&
        pokelar_item_held_bonus($pokemon,'reflectCondition') && isset($state['participants'][$origin['sourceKey'] ?? ''])) {
        $other=$state['participants'][$origin['sourceKey']];
        $otherCard=$scope!==null?$reflectionCard:(!empty($other['pokemonId']) ? pokelar_battle_card($pdo,$state,$other['pokemonId']) : null);
        if ($otherCard && ($scope===null||$otherCard['hpCurrent']>0) && !pokelar_battle_new_condition_blocked($state,$otherCard,'attraction')) {
            $labels=pokelar_battle_statuses($otherCard['statusCondition']);
            if(!in_array('attraction',array_map('pokelar_battle_status_key',$labels),true)){
                $labels[]='Innamoramento';
                pokelar_battle_apply_status($pdo,$state,$other['key'],$otherCard,implode(', ',$labels),['sourceKey'=>$key,'heldReflection'=>true,'origin'=>'Destincomune'],$scope);
            }
        }
    }
    $applied=$initial ? pokelar_battle_apply_hp($pdo,$pokemon['dbId'],-array_sum($initial),$state,true,false,false,0,null,$scope) : [];
    if (array_diff(array_keys($current),$old) && isset($state['participants'][$key])) pokelar_item_auto_berry($pdo,$state,$state['participants'][$key],true,$scope);
    return $applied;
}

function pokelar_battle_end_round_effects(PDO $pdo, array &$state, ?callable $ongoingRoller = null,?string $scope=null): array
{
    // Preflight every ordinary active Pokemon before a tick can mutate
    // persistent HP or conditions. Held and form domains remain gated.
    if($scope!==null){
        if(!$pdo->inTransaction())throw new LogicException('Scoped round requires context lock');
        foreach($state['participants'] as $member)
            if(!empty($member['active'])&&!empty($member['pokemonId']))
                pokelar_battle_scoped_condition_card($pdo,$state,$member['key'],$scope,true);
    }
    $results = [];
    pokelar_battle_timing_cleanup($pdo,$state,$scope);
    $badDreams = pokelar_battle_field_has_ability_in_scope($pdo,$state,$scope,'bad-dreams','sogniamari');
    foreach ($state['participants'] as $key => $participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (!$pokemon || $pokemon['hpCurrent'] <= 0) continue;
        $pokemon = pokelar_battle_combat_type($state,$key,$pokemon);
        $weather = pokelar_battle_weather($state,$pokemon);
        $damage = [];
        $healing = 0;
        $cures = [];
        $ongoingRoll=pokelar_battle_ongoing_tick($state,$participant,$pokemon,$ongoingRoller);
        if($ongoingRoll && $ongoingRoll['amount']) $damage['Danno continuato']=$ongoingRoll['amount'];
        $poisonHeal = pokelar_battle_has_ability($pokemon,'poison-heal','velencura');
        foreach (array_unique(array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) $pokemon['statusCondition']))) as $kind) {
            if ($poisonHeal && in_array($kind,['poison','toxic'],true)) {
                $healing = 1;
                $rounds = ($state['conditions'][$key][$kind]['poisonHealRounds'] ?? 0) + 1;
                $state['conditions'][$key][$kind]['poisonHealRounds'] = $rounds;
                if ($rounds >= 3) $cures[] = $kind;
                continue;
            }
            if (!$kind || (empty($state['conditions'][$key][$kind]['corroded']) && empty($state['conditions'][$key][$kind]['bypassedImmunity']) &&
                    pokelar_battle_status_immune($pokemon,$kind)) ||
                pokelar_battle_has_ability($pokemon,'magic-guard','magicscudo') ||
                (in_array($kind,['burn','majorBurn'],true) && pokelar_battle_has_ability($pokemon,'water-bubble','bolladacqua','heatproof','antifuoco')) ||
                (in_array($kind,['poison','toxic'],true) && empty($state['conditions'][$key][$kind]['corroded']) &&
                    empty($state['conditions'][$key][$kind]['bypassedImmunity']) &&
                    pokelar_battle_has_ability($pokemon,'immunity','immunita'))) continue;
            $rounds = $state['conditions'][$key][$kind]['elapsed'] ?? 0;

            if ($amount = pokelar_battle_status_damage($kind,$rounds)) {
                $damage[$kind] = $amount;
                $state['conditions'][$key][$kind]['elapsed'] = $rounds + 1;
            }
        }
        $covered = array_filter($state['effects'] ?? [],static fn(array $effect): bool =>
            $effect['kind'] === 'Copertura' && in_array(pokelar_slug($effect['name']),['riparo-completo','copertura-completa'],true)
            && ($effect['team'] === '' || $effect['team'] === $participant['team'])
            && (empty($effect['protectedKey']) || $effect['protectedKey'] === $participant['key']));
        if (!$covered && !pokelar_battle_weather_damage_blocked($pokemon,$weather) && (in_array($weather,['bufera','grandine'],true) && !pokelar_battle_has_type($pokemon,'ice') ||
            $weather === 'tempesta-di-sabbia' && !pokelar_battle_has_type($pokemon,'rock') &&
            !pokelar_battle_has_type($pokemon,'ground') && !pokelar_battle_has_type($pokemon,'steel'))) {
            $damage[$weather] = 1;
        }
        if ($weather === 'sole-cocente' && !pokelar_battle_weather_damage_blocked($pokemon,$weather) &&
            pokelar_battle_has_ability($pokemon,'dry-skin','pellearsa')) $damage['Pellearsa'] = 1;
        if ($weather === 'sole-cocente' && !pokelar_battle_weather_damage_blocked($pokemon,$weather) &&
            pokelar_battle_has_ability($pokemon,'solar-power','solarpotere')) $damage['Solarpotere'] = 1;
        $perishRound = $state['combatEffects'][$key]['perishBodyRound'] ?? null;
        if ($perishRound !== null && $perishRound <= $state['round']) {
            if (!pokelar_battle_has_ability($pokemon,'magic-guard','wonder-guard')) $damage['Ultimotocco'] = $pokemon['hpCurrent'];
            unset($state['combatEffects'][$key]['perishBodyRound']);
        }
        $terrain = $state['effects']['managed-terrain'] ?? [];
        if (pokelar_battle_terrain_type($state) === 'grass' && ($terrain['team'] ?? null) === $participant['team'] && ($terrain['healingActive'] ?? true) && !isset($terrain['fieldRule'])) {
            $room = max(0,3-($state['healing'][$key] ?? 0));
            $healing += (int) ($room > 0);
        }
        $known = array_values(array_filter(array_map('pokelar_battle_status_key',pokelar_battle_statuses($pokemon['statusCondition']))));
        if ($badDreams && (in_array('sleep',$known,true) || pokelar_battle_has_ability($pokemon,'comatose','sonno-assoluto')) &&
            !pokelar_battle_has_ability($pokemon,'magic-guard','wonder-guard')) $damage['Sogniamari'] = 1;
        if ($weather === 'pioggia') {
            if (pokelar_battle_has_ability($pokemon,'rain-dish','copripioggia')) $healing++;
            if (pokelar_battle_has_ability($pokemon,'hydration','idratazione')) $cures = $known;
        }
        if (in_array($weather,['neve','bufera','grandine'],true) && pokelar_battle_has_ability($pokemon,'ice-body','corpogelo')) $healing++;
        if ($known && pokelar_battle_has_ability($pokemon,'shed-skin','muta','natural-cure','alternacura') &&
            in_array(6,pokelar_battle_opportunity(3,[],$pokemon,false,false),true)) $cures[] = $known[array_rand($known)];
        if ($cures) {
            $labels = array_filter(pokelar_battle_statuses($pokemon['statusCondition']),static fn(string $label): bool =>
                !in_array(pokelar_battle_status_key($label),$cures,true));
            pokelar_battle_apply_status($pdo,$state,$key,$pokemon,implode(', ',$labels),[],$scope);
        }
        if ($damage || $healing || $cures || $ongoingRoll) $results[] = [
            'key'=>$key, 'name'=>$participant['name'], 'effects'=>$damage,'healing'=>$healing,'cures'=>$cures,'ongoingRoll'=>$ongoingRoll['roll'] ?? null,
            'applied'=>pokelar_battle_apply_hp($pdo,$participant['pokemonId'],(isset($damage['Ultimotocco']) ? 0 : $healing)-array_sum($damage),$state,true,false,false,0,null,$scope),
        ];
    }
    foreach ($state['participants'] as $key=>$participant) {
        if (empty($participant['active']) || empty($participant['pokemonId'])) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$participant['pokemonId'],$scope);
        if (($pokemon['hpCurrent'] ?? 0) <= 0 || !pokelar_battle_has_ability($pokemon,'healer','curacuore')) continue;
        $options = [];
        foreach ($state['participants'] as $allyKey=>$ally) {
            if ($allyKey === $key || $ally['team'] !== $participant['team'] || empty($ally['active']) || empty($ally['pokemonId'])) continue;
            $card = pokelar_battle_card($pdo,$state,$ally['pokemonId'],$scope);
            if (($card['hpCurrent'] ?? 0) <= 0) continue;
            foreach (pokelar_battle_statuses($card['statusCondition']) as $status) {
                $kind = pokelar_battle_status_key($status);
                if (!isset(POKELAR_BATTLE_CONDITIONS[$kind]) || POKELAR_BATTLE_CONDITIONS[$kind][1] === 'volatile') continue;
                $options[$allyKey . '|' . $kind] = $ally['name'] . ' · ' . $status;
            }
        }
        if ($options) {
            $state['combatEffects'][$key]['healerRound'] = $state['round'] + 1;
            $state['combatEffects'][$key]['healerOptions'] = $options;
        }
    }
    return [...$results,...pokelar_battle_field_tick($pdo,$state,$ongoingRoller,$scope),...pokelar_battle_v6_round($pdo,$state,$ongoingRoller,$scope)];
}

function pokelar_battle_recover_status(PDO $pdo, int $battleId, array &$state, ?array $participant, array $body,?string $scope=null): array
{
    $key = $participant['key'] ?? '';
    if (empty($participant['active']) || empty($participant['pokemonId']) || $key !== ($state['activeKey'] ?? null) || $state['pending']) {
        throw new DomainException('La prova di recupero è disponibile nel turno del Pokémon.');
    }
    $kind = $body['condition'] ?? '';
    $target = match ($kind) {
        'sleep' => 5, 'attraction' => 3, 'burn' => 4, 'majorBurn' => 6, 'severeBurn' => 8,
        default => throw new DomainException('Questa condizione richiede un trattamento diverso.'),
    };
    if($scope!==null){
        $root=pokelar_cam_battle_row($pdo,$scope,$battleId);
        if($root['status']!=='active'||($state['participants'][$key]??null)!==$participant)
            pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');
        pokelar_cam_battle_roster_guard($pdo,$scope,$state,$battleId);
    }
    $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$key,$scope):pokelar_battle_card($pdo,$state,$participant['pokemonId']);
    if (!$pokemon || $pokemon['hpCurrent'] <= 0) throw new DomainException('Il Pokémon non può effettuare la prova.');
    $statuses = pokelar_battle_statuses((string) $pokemon['statusCondition']);
    if (!in_array($kind,array_map('pokelar_battle_status_key',$statuses),true)) {
        throw new DomainException('La condizione non è presente.');
    }
    $condition = $state['conditions'][$key][$kind] ?? [];
    if ($kind === 'sleep' && pokelar_battle_has_ability($pokemon,'early-bird','sveglialampo') &&
        pokelar_slug((string) ($condition['origin'] ?? '')) !== 'riposo') $target = 2;
    $turn = (int) ($state['turnSequence'] ?? 0);
    $turnId = $state['round'] . ':' . $turn;
    if (($condition['lastTest'] ?? '') === $turnId) throw new DomainException('Il Pokémon ha già tentato il recupero in questo turno.');
    if ($kind === 'sleep') {
        pokelar_battle_check_move_usage($pdo,$battleId,$state,$key,'move',null,null,[],$scope);
    }
    $formula = match ($kind) {'sleep'=>'Percezione','attraction'=>'Lealtà o Percezione',default=>'Destrezza + Atletica'};
    $pool = pokelar_battle_formula_pool($formula,$pokemon) ?? 0;
    $input = is_array($body['roll'] ?? null) ? $body['roll'] : ['mode'=>'digital'];
    $roll = pokelar_battle_combat_roll(array_replace($input,['pool'=>$pool,'difficulty'=>1,'automatic'=>0,'formula'=>$formula]),$state,$participant,$pokemon);
    $total = ($kind === 'attraction' ? 0 : ($condition['successes'] ?? 0)) + pokelar_battle_effective_successes($roll);
    if ($kind === 'attraction' && $total >= $target) {
        $state['conditions'][$key][$kind]['clearTurn'] = $turn;
        $state['conditions'][$key][$kind]['lastTest'] = $turnId;
        return ['kind'=>'condition_check','key'=>$key,'public'=>false,'roll'=>$roll,'label'=>'Innamoramento superato per il turno'];
    }
    if ($total >= $target) {
        if ($kind==='sleep') unset($state['closeout'][$participant['pokemonId']]['nightmare']);
        $statuses = array_filter($statuses,static fn(string $status): bool => pokelar_battle_status_key($status) !== $kind);
        pokelar_battle_apply_status($pdo,$state,$key,$pokemon,implode(', ',$statuses),[],$scope);
    } else {
        $state['conditions'][$key][$kind] = array_replace($condition,['successes'=>$total,'lastTest'=>$turnId]);
        if ($kind==='sleep' && !empty($state['closeout'][$participant['pokemonId']]['nightmare'])) {
            pokelar_battle_apply_hp($pdo,$participant['pokemonId'],-1,$state,false,false,false,0,null,$scope);
        }
    }
    return ['kind'=>'resolve','key'=>$key,'trainerId'=>$participant['trainerId'],'decision'=>'confirm','public'=>false,
        'countsAction'=>$kind === 'sleep','actionKind'=>$kind === 'sleep' ? 'move' : 'condition_check','actionTurn'=>$turn,'roll'=>$roll,
        'label'=>$participant['name'] . ' · Recupero ' . min($total,$target) . '/' . $target];
}

function pokelar_battle_target_mode(string $catalogTarget, string $slug = ''): string
{
    if ($slug === 'lunar-blessing') return 'singleEnemy';
    if (in_array($slug,['healing-wish','lunar-dance'],true)) return 'self';
    if (in_array($slug,['dark-pulse','uproar','thrash','raging-fury','outrage','petal-dance'],true)) return 'randomEnemy';
    $target = pokelar_slug($catalogTarget);
    return match (true) {
        $target === 'area' => 'area',
        $target === 'chi-la-usa' || str_starts_with($target,'chi-la-usa-in-forma') => 'self',
        $target === 'un-alleato' => 'ally',
        $target === 'alleati-a-portata' => 'allies',
        $target === 'chi-la-usa-o-un-alleato' => 'selfOrAlly',
        str_starts_with($target,'chi-la-usa-e-gli-alleati') => 'selfAndAllies',
        $target === 'lato-alleato-del-campo' => 'alliedSide',
        $target === 'lato-avversario-del-campo' => 'enemySide',
        in_array($target,['intero-campo','campo-di-battaglia','battlefield'],true) => 'field',
        str_starts_with($target,'un-nemico-casuale') => 'randomEnemy',
        str_starts_with($target,'tutti-i-nemici') => 'enemies',
        $target === 'un-nemico-o-un-alleato' => 'single',
        str_starts_with($target,'un-nemico') => 'singleEnemy',
        str_starts_with($target,'un-') || $target === 'single-target' => 'single',
        default => '',
    };
}

function pokelar_battle_target_allowed(array $source, array $candidate, string $mode): bool
{
    $self = $candidate['key'] === $source['key'];
    $ally = $candidate['team'] === $source['team'];
    return match ($mode) {
        'self', 'field' => $self,
        'ally', 'allies' => $ally && !$self,
        'singleEnemy', 'randomEnemy', 'enemies', 'enemySide' => !$ally,
        'selfOrAlly', 'selfAndAllies', 'alliedSide' => $ally,
        'single', 'area' => !$self,
        default => true,
    };
}

function pokelar_battle_validate_move_targets(array $state, array $source, array $targets, string $catalogTarget, string $slug = ''): void
{
    $mode = pokelar_battle_target_mode($catalogTarget,$slug);
    if (in_array($mode,['self','ally','singleEnemy','randomEnemy','single','alliedSide','enemySide','field','selfOrAlly'],true) && count($targets) !== 1) {
        throw new DomainException('Questa mossa richiede un solo bersaglio.');
    }
    if ($mode === 'selfAndAllies' && !in_array($source['key'],$targets,true)) {
        throw new DomainException('Includi chi usa la mossa.');
    }
    foreach ($targets as $key) {
        $candidate = $state['participants'][$key] ?? null;
        if (!$candidate || !pokelar_battle_target_allowed($source,$candidate,$mode)) {
            throw new DomainException('Il bersaglio non rispetta la portata della mossa.');
        }
    }
}

// A trainer is not a Pokemon of Normal type. Direct attacks can reach
// exposed trainers; field/side and Pokemon-only recipients retain their
// existing semantics. Human condition effects are handled by the Master.
function pokelar_battle_exposed_trainer(array $p):bool{
    return !empty($p['active'])&&empty($p['pokemonId'])&&!empty($p['trainerId'])&&!empty($p['inArena']);
}
function pokelar_battle_move_recipient(array $state,array $candidate,string $mode):bool{
    if(empty($candidate['active']))return false;
    if(!empty($candidate['pokemonId']))return true;
    return empty($state['official'])&&pokelar_battle_exposed_trainer($candidate)&&
        in_array($mode,['single','singleEnemy','randomEnemy','area','enemies'],true);
}
function pokelar_battle_target_candidates(PDO $pdo, array $state, array $source, array $rules, string $mode, bool $release = false,bool $allowManualGrant=false,?string $scope=null): array
{
    $candidates = [];
    $hpQuery = null;
    foreach ($state['participants'] as $key=>$candidate) {
        if (!pokelar_battle_move_recipient($state,$candidate,$mode) || !pokelar_battle_target_allowed($source,$candidate,$mode)) continue;
        if ($key !== $source['key']) {
            try {
                $grant=$allowManualGrant&&!empty($candidate['manualOutOfRange'])?$key:null;
                if (!$release) pokelar_battle_target_access($state,$source,$candidate,$rules,$grant);
                else pokelar_battle_manual_range_access($source,$candidate,$grant);
            } catch (DomainException $error) {
                continue;
            }
        }
        if(empty($candidate['pokemonId'])){
            if((pokelar_battle_vitals($pdo,$candidate,false,$state,$scope)['hpCurrent']??0)<=0)continue;
        }elseif (in_array($mode,['area','enemies','randomEnemy'],true)) {
            $id = $candidate['pokemonId'];
            $query = $hpQuery ??= $pdo->prepare('SELECT hp_current FROM trainer_pokemon WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
            $query->execute([$id,...($scope!==null?[$scope]:[])]);
            if ((int)($state['battleForms'][$id]['mega']['vitals']['hp'] ?? $query->fetchColumn()) <= 0) continue;
        }
        $candidates[] = $key;
    }
    return $candidates;
}

function pokelar_battle_area_targets(array $state, array $source, array $candidates, int $limit): array
{
    $enemies = array_values(array_filter($candidates,static fn(string $key): bool => $state['participants'][$key]['team'] !== $source['team']));
    return array_slice(array_values(array_unique([...$enemies,...$candidates])),0,$limit);
}

function pokelar_battle_clash_scope(string $incoming, string $response): bool
{
    $incomingMode = pokelar_battle_target_mode($incoming);
    $responseMode = pokelar_battle_target_mode($response);
    return match ($incomingMode) {
        'area' => $responseMode === 'area',
        default => true,
    };
}

function pokelar_battle_effective_pokemon(array $pokemon): array
{
    $social = $pokemon['socialStats'] ?? [];
    foreach (['tou'=>'tough','coo'=>'cool','bea'=>'beauty','cut'=>'cute','cle'=>'clever'] as $short => $key) {
        if (isset($social[$key])) $pokemon['stats'][$short] = $social[$key];
    }
    $statuses = array_map('pokelar_battle_status_key',pokelar_battle_statuses((string) ($pokemon['statusCondition'] ?? '')));
    if (in_array('paralysis',$statuses,true) && !pokelar_battle_has_ability($pokemon,'quick-feet','piedisvelti') && !pokelar_battle_status_immune($pokemon,'paralysis') && isset($pokemon['stats']['dex'])) {
        $reduction = min(2,max(0,(int) $pokemon['stats']['dex']));
        $pokemon['stats']['dex'] -= $reduction;
        foreach (['evasion','initiative'] as $key) {
            if (isset($pokemon['derived'][$key])) $pokemon['derived'][$key] = max(0,$pokemon['derived'][$key] - $reduction);
        }
    }
    return $pokemon;
}

function pokelar_battle_snapshot_final(PDO $pdo, array &$state,?string $scope=null): void
{
    $fields = array_flip(['name','species','spriteUrl','dexNumber','types','rank','hpCurrent','hpMax','willCurrent','willMax',
        'statusCondition','pokeballItemId','pokeballName','pokeballImageUrl','heldItemName','stats','skills','moves','abilities','derived','trainingPoints']);
    foreach ($state['participants'] as &$member) {
        $member['modifiers'] = [];
        if (!$member['pokemonId']) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if ($pokemon) $member['pokemon'] = array_intersect_key($pokemon,$fields);
    }
    unset($member);
}

function pokelar_battle_end_scene_will(PDO $pdo, array $state,?string $scope=null): array
{
    $knockedOut = [];
    foreach ($state['participants'] as $participant) {
        if (empty($state['will'][$participant['key']]['spentLast'])) continue;
        $vitals = pokelar_battle_vitals($pdo,$participant,true,$state,$scope);
        if (!$vitals || $vitals['hpCurrent'] <= 0 || $vitals['willCurrent'] > 0) continue;
        $table = $participant['pokemonId'] ? 'trainer_pokemon' : 'trainers';
        $pdo->prepare("UPDATE {$table} SET hp_current=0 WHERE id=?".($scope!==null?' AND campaign_id=?':''))->execute([$participant['sourceId'],...($scope!==null?[$scope]:[])]);
        $knockedOut[] = $participant['name'];
    }
    return $knockedOut;
}

function pokelar_battle_validate_official_lineup(array $state): void
{
    if (empty($state['official'])) return;
    $counts = [];
    foreach ($state['participants'] as $member) {
        if (empty($member['active'])) continue;
        if (!$member['pokemonId'] && !empty($member['inArena'])) {
            throw new DomainException('Nelle lotte ufficiali gli Allenatori restano nella propria area.');
        }
        $trainer = $member['trainerId'];
        if (!$member['pokemonId'] || !$trainer) continue;
        $counts[$trainer] = ($counts[$trainer] ?? 0) + 1;
        if ($counts[$trainer] > 2) throw new DomainException('Nelle lotte ufficiali ogni Allenatore può schierare al massimo due Pokémon.');
    }
}

function pokelar_battle_lineup_cost(array &$state, int $trainerId, int $changes): int
{
    $previous = $state['lineupChanges'][$trainerId] ?? 0;
    $state['lineupChanges'][$trainerId] = $previous + $changes;
    foreach ($state['participants'] as $member) {
        if ($member['trainerId'] === $trainerId && !$member['pokemonId'] && !empty($member['inArena'])) return $changes;
    }
    return max(0,$previous + $changes - 2) - max(0,$previous - 2);
}

function pokelar_battle_trainer_action_key(array $state, array $participant): string
{
    foreach ($state['participants'] as $member) {
        if ($member['trainerId'] && $member['trainerId'] === $participant['trainerId'] && !$member['pokemonId'] && !empty($member['active'])) {
            return $member['key'];
        }
    }
    return $participant['key'];
}

function pokelar_battle_obedience(PDO $pdo, array $participant, array $pokemon,?string $scope=null): ?string
{
    if (!$participant['trainerId']) return 'none';
    $owner = $pdo->prepare('SELECT rank_label FROM trainers WHERE id=?'.($scope!==null?' AND campaign_id=?':''));
    $owner->execute([$participant['trainerId'],...($scope!==null?[$scope]:[])]);
    return pokelar_disobedience($pokemon['rank'] ?? null,$owner->fetchColumn() ?: null);
}

function pokelar_battle_extra_status(PDO $pdo, array &$state, array $move, array $victim, array $source = [], ?array $override = null, ?callable $roller = null, ?array $resolvedRules = null,?string $scope=null): array
{
    $rules = $resolvedRules ?? pokelar_battle_move_rules($pdo,$move);
    static $catalog;
    if ($override === null) $catalog ??= json_decode(file_get_contents(__DIR__ . '/battle-status-catalog.json'),true,flags:JSON_THROW_ON_ERROR);
    [$status,$dice] = $override ?? $catalog[$rules['slug'] ?? ''] ?? match ($rules['slug'] ?? '') {
        'poison-powder' => ['Avvelenamento',0],
        'toxic' => ['Intossicazione',0],
        'sleep-powder', 'sing', 'hypnosis', 'spore', 'rest' => ['Sonno',0],
        'thunder-wave' => ['Paralisi',0],
        'hurricane' => ['Confusione',3],
        'confuse-ray','supersonic' => ['Confusione',0],
        'air-slash','bite','headbutt' => ['Tentennamento',3],
        'will-o-wisp' => ['Bruciatura',0],
        'ember' => ['Bruciatura',1],
        'flamethrower' => ['Bruciatura di 2° grado',1],
        'thunder' => ['Paralisi',3],
        'thunder-shock', 'thundershock' => ['Paralisi',1],
        'blizzard', 'ice-beam' => ['Congelamento',1],
        default => [null,0],
    };
    if (!$status) return [];
    if($scope!==null){
        pokelar_battle_assert_scoped_ability_roster($pdo,$state,$scope);
        if(($state['participants'][$victim['key']??'']??null)!==$victim||empty($victim['active'])||
            !$source||($state['participants'][$source['key']??'']??null)!==$source)
            pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
        $canonicalRules=pokelar_battle_move_rules($pdo,$move);
        $yawn=$override===['Sonno',0]&&$roller===null&&$resolvedRules===null&&($canonicalRules['slug']??null)==='yawn';
        if(!$yawn){
            pokelar_battle_scoped_plain_move_guard($canonicalRules,$move);
            if(!in_array(pokelar_battle_status_key($status),['burn','paralysis','flinch'],true))
                pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            if($override!==null){
                $match=false;
                foreach($canonicalRules['addedProfile']['groups']??[] as $group)
                    foreach($group['effects'] as $effect)
                        if(($effect['kind']??null)==='condition'&&$effect['condition']===pokelar_battle_status_key($status)&&$group['chanceDice']===$dice&&
                            ($group['recipient']==='user'?$victim['key']===$source['key']:true))$match=true;
                if(!$match||$resolvedRules!==$canonicalRules)pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
            }
        }
    }
    $pokemon = $scope!==null?pokelar_battle_scoped_condition_card($pdo,$state,$victim['key'],$scope,true):pokelar_battle_card($pdo,$state,$victim['pokemonId']);
    if (!$pokemon || $pokemon['hpCurrent'] <= 0) return [];
    $pokemon = pokelar_battle_combat_type($state,$victim['key'],$pokemon);
    $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
    $properties = pokelar_slug((string) ($rules['properties_text'] ?? ''));
    $bypass = $source && $source['team'] !== $victim['team'] && pokelar_battle_breaks_effects($attacker);
    if ($bypass) $pokemon['ignoreStatusImmunity'] = true;
    $pokemon['_battleIgnoreForceFields']=pokelar_battle_bypasses_protection($attacker,$move,$rules,$source && $source['team']!==$victim['team']);
    if($scope!==null&&!$bypass&&!empty($pokemon['_battleIgnoreForceFields']))
        pokelar_cam_deny(503,'CAM_ROUTE_NOT_READY');
    if (!$bypass && str_contains($properties,'polvere') && pokelar_battle_has_type($pokemon,'grass')) return [];
    $kind = pokelar_battle_status_key($status);
    if ($kind==='flinch' && $dice>0 && $override===null) {
        $extra=pokelar_item_added_groups([],$attacker,$move);
        if ($extra) $dice+=$extra[0]['chanceDice'];
    }
    if (in_array($kind,['poison','toxic'],true) && pokelar_battle_has_ability($attacker,'corrosion','corrosione')) $pokemon['ignorePoisonImmunity'] = true;
    $weather = pokelar_battle_weather($state,$pokemon);
    if (pokelar_battle_new_condition_blocked($state,$pokemon,$kind) ||
        (!$bypass && $source && pokelar_battle_ally_status_blocked($pdo,$state,$victim,$source,$kind,$scope)) ||
        (!$bypass && $kind === 'freeze' && $weather === 'sole-cocente') ||
        (!$bypass && in_array($kind,['majorBurn','severeBurn'],true) && $weather === 'pioggia')) return [];
    if ($kind === 'freeze' && ($override === null || $dice > 0) && in_array($weather,['neve','bufera','grandine'],true)) $dice++;
    if (pokelar_item_blocks_added($pokemon,$rules)) return [];
    $enemy = ($source['team'] ?? $victim['team']) !== $victim['team'];
    $faces = $roller ? $roller($dice,$attacker,$pokemon,$enemy) : pokelar_battle_opportunity($dice,$attacker,$pokemon,$enemy,true);
    $result = ['condition'=>$status,'opportunity'=>$faces,'applied'=>false];
    if ($dice && !in_array(6,$faces,true)) return $result;
    $statuses = pokelar_battle_statuses((string) $pokemon['statusCondition']);
    $statuses = array_filter($statuses,static fn(string $name): bool => pokelar_slug($name) !== 'sano');
    $kinds = array_map('pokelar_battle_status_key',$statuses);
    $family = match ($kind) {
        'poison', 'toxic' => ['poison','toxic'],
        'burn', 'majorBurn', 'severeBurn' => ['burn','majorBurn','severeBurn'],
        default => [$kind],
    };
    $current = array_intersect($family,$kinds);
    if ($current) {
        $currentKind = end($current);
        $level = array_search($currentKind,$family,true);
        $requested = array_search($kind,$family,true);
        $breakpoint = max($requested,min(count($family)-1,$level+1));
        $kind = $family[$breakpoint];
        if ($currentKind === $kind || (in_array($kind,['majorBurn','severeBurn'],true) && $weather === 'pioggia')) return $result;
        $status = match ($kind) {
            'toxic'=>'Intossicazione','majorBurn'=>'Bruciatura di 2° grado','severeBurn'=>'Bruciatura di 3° grado',
            default=>$status,
        };
        $statuses = array_filter($statuses,static fn(string $name): bool => !in_array(pokelar_battle_status_key($name),$family,true));
    }
    if ($kind === 'flinch') {
        if (($state['flinchRound'][$victim['key']] ?? null) === $state['round']) return $result;
        pokelar_battle_register_flinch($state,$victim['key'],$pokemon);
    }
    $statuses[] = $status;
    $label = implode(', ',$statuses);
    if (mb_strlen($label) > 255) throw new DomainException('Troppe condizioni per la scheda. Aggiornale nei controlli del combattente.');
    $result['condition'] = $status;
    $result['applied'] = true;
    $result['damage'] = pokelar_battle_apply_status($pdo,$state,$victim['key'],$pokemon,$label,['origin'=>$rules['name_it'],'corroded'=>!empty($pokemon['ignorePoisonImmunity']),'bypassedImmunity'=>$bypass],$scope);
    return $result;
}

function pokelar_battle_move_healing(array $state, array $rules, array $pokemon = []): ?int
{
    if (($heal = pokelar_battle_mechanic_heal($rules,$state,$pokemon)) !== null) return (int)$heal['amount'];
    $slug = $rules['slug'] ?? '';
    if ($slug === 'heal-pulse' && pokelar_battle_has_ability($pokemon,'mega-launcher','megalancio')) return 5;
    if (in_array($slug,['recover','milk-drink','heal-order','soft-boiled','heal-pulse','slack-off','roost'],true)) return 3;
    if ($slug === 'rest') return 5;
    $weather = pokelar_battle_weather($state);
    if (pokelar_battle_v6_move($rules)==='moonlight') {
        if (in_array($weather,['pioggia','temporale','tempesta-di-sabbia','grandine','bufera'],true)) return 1;
        return in_array($weather,['sole-cocente','desertico'],true) || ($state['environment']['v6Night'] ?? pokelar_battle_is_night($state)) ? 5 : 3;
    }
    if ($slug === 'shore-up') return $weather === 'tempesta-di-sabbia' ? 5 : 3;
    if (in_array($slug,['synthesis','morning-sun','moonlight'],true)) {
        if ($weather === 'sole-cocente') return 5;
        if (in_array($weather,['pioggia','tempesta-di-sabbia','bufera','neve'],true)) return 1;
        return 3;
    }
    return null;
}

function pokelar_battle_healing_rule(string $itemName): array
{
    return match (pokelar_slug($itemName)) {
        'antidoto' => ['conditions'=>['poison','toxic']],
        'antigelo' => ['conditions'=>['freeze']],
        'antiparalisi' => ['conditions'=>['paralysis']],
        'sveglia','antisoporifero', 'risveglio' => ['conditions'=>['sleep']],
        'antiscottatura', 'antiscottature' => ['conditions'=>['burn','majorBurn','severeBurn']],
        'cura-totale', 'polvocura' => ['conditions'=>POKELAR_V6_AILMENTS],
        'pozione-max', 'ricarica-totale' => ['full'=>true,'blocksCampaignHealing'=>true,'conditions'=>pokelar_slug($itemName) === 'ricarica-totale' ? POKELAR_V6_AILMENTS : [],'unofficial'=>true],
        'revitalizzante' => ['revive'=>true],
        'revitalizzante-max' => ['revive'=>true,'full'=>true],
        'pozione', 'superpozione','iperpozione','super-pozione', 'iper-pozione', 'radicenergia', 'rimedio', 'preparato' => ['healingUnits'=>true],
        default => [],
    };
}

function pokelar_battle_has_ability(array $pokemon, string ...$names): bool
{
    foreach ($pokemon['abilities'] ?? [] as $ability) {
        if (empty($ability['isActive'])) continue;
        foreach (['nameEn','catalogName','name'] as $field) {
            if (in_array(pokelar_slug((string) ($ability[$field] ?? '')),$names,true)) return true;
        }
    }
    return false;
}

function pokelar_battle_stat_change(array $pokemon, string $stat, int $amount, bool $external): int
{
    $attribute = in_array($stat,['str','dex','vit','spe','ins'],true);
    if ($external && $amount < 0 && ($stat === 'str' && pokelar_battle_has_ability($pokemon,'hyper-cutter','ipertaglio') ||
        $attribute && pokelar_battle_has_ability($pokemon,'full-metal-body','metalprotezione'))) return 0;
    if ($amount < 0 && $stat === 'defense' && pokelar_battle_has_ability($pokemon,'big-pecks','pettinfuori')) return 0;
    if ($attribute && $external && (pokelar_battle_has_ability($pokemon,'clear-body','corpochiaro') ||
        ($amount < 0 && pokelar_battle_has_ability($pokemon,'white-smoke','fumochiaro')))) return 0;
    if ($attribute && pokelar_battle_has_ability($pokemon,'contrary','inversione')) $amount = -$amount;
    if ($attribute && pokelar_battle_has_ability($pokemon,'simple','disinvoltura')) $amount += $amount <=> 0;
    return $amount;
}

function pokelar_battle_stat_move(PDO $pdo, array &$state, array $rules, array $source, array $target, ?array $override = null, ?callable $roller = null, ?int $stackLimit = null,?string $scope=null): ?array
{
    static $catalog;
    if ($override === null) $catalog ??= json_decode(file_get_contents(__DIR__ . '/battle-stat-catalog.json'),true,flags:JSON_THROW_ON_ERROR);
    $rule = $override ?? $catalog[$rules['slug'] ?? ''] ?? null;
    if (!$rule) return null;
    [$stat,$amount,$self,$trait,$dice] = $rule;
    $recipient = $self ? $source : $target;
    if (empty($recipient['pokemonId'])) return null;
    $pokemon = pokelar_battle_card($pdo,$state,$recipient['pokemonId'],$scope);
    if (!$pokemon || (!$self && pokelar_item_blocks_added($pokemon,$rules))) return null;
    $attacker = empty($source['pokemonId']) ? [] : (pokelar_battle_card($pdo,$state,$source['pokemonId'],$scope) ?? []);
    $faces = $roller ? $roller($dice,$attacker,$pokemon,$source['team'] !== $recipient['team']) :
        pokelar_battle_opportunity($dice,$attacker,$pokemon,$source['team'] !== $recipient['team'],true);
    if ($dice && !in_array(6,$faces,true)) return ['trait'=>$trait,'amount'=>0,'source'=>$rules['name_it'],'opportunity'=>$faces];
    if ($amount < 0 && $source['team'] !== $recipient['team'] &&
        pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'flower-veil','fiorvelo')) return null;
    $bypass = !$self && $source['team'] !== $recipient['team'] && pokelar_battle_breaks_effects($attacker);
    $side = pokelar_slug((string) ($rules['target'] ?? '')) === 'lato-avversario-del-campo';
    if (!$bypass && $amount < 0 && $source['team'] !== $recipient['team'] &&
        (pokelar_battle_has_ability($pokemon,'mirror-armor','blindospecchio') ||
            ($side && pokelar_battle_team_protected_in_scope($pdo,$state,$recipient,$scope,'mirror-armor','blindospecchio')))) {
        if ($side) {
            $affected = [];
            foreach ($state['participants'] as $member) {
                if ($member['team'] !== $source['team'] || empty($member['active']) || empty($member['pokemonId'])) continue;
                $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
                if (($card['hpCurrent'] ?? 0) <= 0 ||
                    pokelar_battle_has_ability($card,'mirror-armor','blindospecchio')) continue;
                $reflected = pokelar_battle_apply_trait($state,$member,$card,$stat,$amount,'Blindospecchio',true,$recipient);
                if ($reflected) $affected[] = $member['name'];
            }
            return $affected ? ['trait'=>$trait,'amount'=>$amount,'source'=>'Blindospecchio',
                'recipient'=>implode(', ',$affected),'opportunity'=>$faces] : null;
        }
        if (!$attacker || pokelar_battle_has_ability($attacker,'mirror-armor','blindospecchio')) return null;
        $recipient = $source;
        $pokemon = $attacker;
    }
    if ($bypass) $pokemon['abilities'] = [];
    $amount = pokelar_battle_apply_trait($state,$recipient,$pokemon,$stat,$amount,$rules['name_it'],
        $source['key'] !== $recipient['key'] || !$self,
        $recipient['key'] === $source['key'] ? $target : $source,$stackLimit);
    if ($amount<0) pokelar_item_restore_lowered($pdo,$state,$recipient,$scope);
    if ($amount > 0) pokelar_battle_copy_opportunist($pdo,$state,$recipient,$stat,$amount,$scope);
    return ['trait'=>$trait,'amount'=>$amount,'source'=>$rules['name_it'],'recipient'=>$recipient['name'],'opportunity'=>$faces];
}

function pokelar_battle_live_pokemon(PDO $pdo, array $state, array $participant, array $pokemon,?string $scope=null): array
{
    $pokemon = pokelar_item_unproject_held($pokemon);
    $pokemon = pokelar_battle_effective_pokemon($pokemon);
    $pokemon = pokelar_battle_combat_type($state,$participant['key'],$pokemon);
    if (pokelar_battle_field_has($state,'gravity')) {
        $pokemon['_battleGravity']=true;
        $pokemon['_battleGroundVulnerable']=true;
    }
    $positive = pokelar_battle_passive_ability_stats($state,$pokemon);
    unset($pokemon['alliedAbilities'],$pokemon['fieldAbilities']);
    $negative = [];
    $abilityStats = empty($pokemon['abilitiesSuppressed']) ? ($state['combatEffects'][$participant['key']]['abilityStats'] ?? []) : [];
    foreach ($abilityStats as $stats) {
        foreach ($stats as $stat => $amount) {
            if ($amount > 0) $positive[$stat] = max($positive[$stat] ?? 0,$amount);
            if ($amount < 0) $negative[$stat] = min($negative[$stat] ?? 0,$amount);
        }
    }
    $deltas = $positive;
    if (pokelar_battle_has_ability($pokemon,'slow-start','lentoinizio') &&
        $state['round'] - ($state['combatEffects'][$participant['key']]['enteredRound'] ?? 1) >= 3) {
        foreach (['str','dex'] as $stat) $deltas[$stat] = max(2,$deltas[$stat] ?? 0);
    }
    foreach ($negative as $stat=>$amount) $deltas[$stat] = ($deltas[$stat] ?? 0) + $amount;
    $itemTraits=pokelar_item_held_traits($pokemon);
    $charging=$state['combatEffects'][$participant['key']]['charge']['rule']['whileCharging'] ?? [];
    if (($charging['kind'] ?? '')==='temporaryStat') $itemTraits[$charging['stat']]['up']['amount']=max($charging['amount'],$itemTraits[$charging['stat']]['up']['amount'] ?? 0);
    foreach ($state['statEffects'][$participant['key']] ?? [] as $stat=>$directions) {
        foreach ($directions as $direction=>$effect) {
            if (abs($effect['amount'])>abs($itemTraits[$stat][$direction]['amount'] ?? 0)) $itemTraits[$stat][$direction]=$effect;
        }
    }
    foreach (pokelar_battle_field_records($state,'sideStat',$participant) as $record) {
        $rule=$record['fieldRule'];$amount=pokelar_battle_stat_change($pokemon,$rule['stat'],$rule['amount'],false);$direction=$amount>0 ? 'up' : 'down';
        if (abs($amount)>abs($itemTraits[$rule['stat']][$direction]['amount'] ?? 0)) $itemTraits[$rule['stat']][$direction]=['amount'=>$amount];
    }
    foreach ($itemTraits as $stat => $directions) {
        $deltas[$stat] = ($deltas[$stat] ?? 0) + ($directions['up']['amount'] ?? 0) + ($directions['down']['amount'] ?? 0);
    }
    if (empty($pokemon['abilitiesSuppressed']) && !empty($state['combatEffects'][$participant['key']]['speedBoost'])) {
        $deltas['dex'] = ($deltas['dex'] ?? 0) + $state['combatEffects'][$participant['key']]['speedBoost'];
    }
    if (!empty($state['combatEffects'][$participant['key']]['competitive']) && pokelar_battle_has_ability($pokemon,'competitive','tenacia')) {
        $deltas['spe'] = ($deltas['spe'] ?? 0) + 2;
    }
    if (!empty($state['combatEffects'][$participant['key']]['defiant']) && pokelar_battle_has_ability($pokemon,'defiant','agonismo')) {
        $deltas['str'] = ($deltas['str'] ?? 0) + 2;
    }
    if (!empty($participant['active'])) {
        $others = array_filter($state['participants'],static fn(array $other): bool => $other['key'] !== $participant['key']);
        if ($others && empty($state['terrainSuppressed'])) {
            $ruin = [
                'tablets-of-ruin'=>['amuleto-nefasto','str'],
                'beads-of-ruin'=>['monile-nefasto','specialDefense'],
                'sword-of-ruin'=>['spada-nefasta','defense'],
                'vessel-of-ruin'=>['vaso-nefasto','spe'],
            ];
            $immuneToRuin = false;
            foreach ($ruin as $slug=>[$label,$stat]) {
                if (pokelar_battle_has_ability($pokemon,$slug,$label)) $immuneToRuin = true;
            }
            $allied = $hostile = $present = [];
            $reflectedIntimidate = false;
            foreach (pokelar_battle_roster_abilities($pdo,$state,$others,$scope) as $key=>$slugs) {
                $friend = $state['participants'][$key]['team'] === $participant['team'];
                if (!$friend && array_intersect(['mirror-armor','blindospecchio'],$slugs) &&
                    pokelar_battle_has_ability($pokemon,'intimidate','prepotenza')) $reflectedIntimidate = true;
                foreach ($slugs as $slug) {
                    $present[$slug] = true;
                    if ($friend) $allied[$slug] = true;
                    else $hostile[$slug] = true;
                }
            }
            $intimidated = (isset($hostile['intimidate']) || isset($hostile['prepotenza'])) &&
                !pokelar_battle_has_ability($pokemon,'mirror-armor','blindospecchio');
            if ($intimidated || $reflectedIntimidate) {
                if (pokelar_battle_has_ability($pokemon,'guard-dog','cane-da-guardia')) {
                    $deltas['str'] = ($deltas['str'] ?? 0)+max(0,2-($positive['str'] ?? 0));
                } elseif (!pokelar_battle_has_ability($pokemon,'inner-focus','forza-interiore') &&
                    !isset($allied['flower-veil']) && !isset($allied['fiorvelo']) && !pokelar_battle_has_ability($pokemon,'flower-veil','fiorvelo')) {
                    $deltas['str'] = ($deltas['str'] ?? 0) + pokelar_battle_stat_change($pokemon,'str',-1,true);
                }
                if (pokelar_battle_has_ability($pokemon,'rattled','paura') &&
                    !isset($state['combatEffects'][$participant['key']]['abilityStats']['rattled'])) {
                    $deltas['dex'] = ($deltas['dex'] ?? 0) + max(0,1-($positive['dex'] ?? 0));
                }
            }
            if (!$immuneToRuin) {
                foreach ($ruin as $slug=>[$label,$stat]) {
                    if (isset($present[$slug]) || isset($present[$label])) {
                        $threat = isset($hostile[$slug]) || isset($hostile[$label]);
                        if ($threat && $stat === 'str' && pokelar_battle_has_ability($pokemon,'guard-dog','cane-da-guardia')) {
                            $deltas['str'] = ($deltas['str'] ?? 0)+max(0,2-($positive['str'] ?? 0));
                            continue;
                        }
                        if ($threat && pokelar_battle_has_ability($pokemon,'mirror-armor','blindospecchio')) continue;
                        $deltas[$stat] = ($deltas[$stat] ?? 0) + pokelar_battle_stat_change($pokemon,$stat,-2,true);
                    }
                }
            }
            $pokemon['alliedAbilities'] = $allied;
            $pokemon['fieldAbilities'] = $present;
            if (isset($allied['battery']) || isset($allied['batteria'])) {
                $deltas['spe'] = ($deltas['spe'] ?? 0)+pokelar_battle_stat_change($pokemon,'spe',1,true);
            }
            if (pokelar_battle_weather($state) === 'sole-cocente' &&
                (isset($allied['flower-gift']) || isset($allied['regalfiore']))) {
                foreach (['str','specialDefense'] as $stat) {
                    $delta = pokelar_battle_stat_change($pokemon,$stat,2,true);
                    $deltas[$stat] = ($deltas[$stat] ?? 0)+($delta < 0 ? $delta : max(0,$delta-($positive[$stat] ?? 0)));
                }
            }
            if ((isset($allied['minus']) || isset($allied['meno'])) && pokelar_battle_has_ability($pokemon,'plus','piu') ||
                isset($allied['plus']) && pokelar_battle_has_ability($pokemon,'minus','meno')) {
                $deltas['spe'] = ($deltas['spe'] ?? 0) + max(0,2-($positive['spe'] ?? 0));
            }
        }
    }
    $defenseBasis=pokelar_battle_field_has($state,'defenseBasis') ? ['vit'=>$pokemon['stats']['vit'] ?? 1,'ins'=>$pokemon['stats']['ins'] ?? 1] : null;
    $pokemon['_battleRaisedAttributes']=0;
    foreach ($deltas as $stat => $delta) {
        if ($delta === 0) continue;
        if (isset($pokemon['stats'][$stat])) {
            $before = (int) $pokemon['stats'][$stat];
            $after = $delta > 0 && empty($pokemon['_battleMega']) ? max($before,min(10,$before+$delta)) : max(1,$before+$delta);
            $pokemon['stats'][$stat] = $after;
            if (isset(POKELAR_ATTRIBUTES[$stat])) $pokemon['_battleRaisedAttributes']+=max(0,$after-$before);
            $affected = match ($stat) {
                'str'=>['physicalClash'], 'dex'=>['evasion','initiative'], 'spe'=>['specialClash'],
                default=>[],
            };
            foreach ($affected as $key) {
                if (isset($pokemon['derived'][$key])) $pokemon['derived'][$key] += $after-$before;
            }
        } elseif (isset($pokemon['derived'][$stat])) {
            $before = $pokemon['derived'][$stat];
            $pokemon['derived'][$stat] = $delta > 0 ? max($before,min(10,$before+$delta)) : max(1,$before+$delta);
        } elseif (isset($pokemon['socialStats'][$stat])) {
            $before=$pokemon['socialStats'][$stat];
            $value=$delta>0 && empty($pokemon['_battleMega']) ? max($before,min(10,$before+$delta)) : max(1,$before+$delta);
            $pokemon['socialStats'][$stat]=$value;
            $short=['tough'=>'tou','cool'=>'coo','beauty'=>'bea','cute'=>'cut','clever'=>'cle'][$stat] ?? null;
            if ($short) $pokemon['stats'][$short]=$value;
        }
    }
    if ($defenseBasis!==null) {
        $optional=($pokemon['derived']['defenseMode'] ?? 'tabletop')!=='tabletop';
        $pokemon['derived']['defense']+=($pokemon['stats']['ins'] ?? 1)-$defenseBasis['vit'];
        $pokemon['derived']['specialDefense']+=($optional ? ($pokemon['stats']['vit'] ?? 1)-$defenseBasis['ins'] : ($pokemon['stats']['ins'] ?? 1)-$defenseBasis['vit']);
    }
    return pokelar_battle_closeout_stats($state,$pokemon);
}

function pokelar_battle_apply_ability_trait(PDO $pdo, array &$state, array $recipient, array $pokemon, string $stat,
    int $amount, string $label, array $origin,?string $scope=null): int
{
    if ($amount < 0 && $recipient['team'] !== $origin['team'] &&
        pokelar_battle_has_ability($pokemon,'mirror-armor','blindospecchio')) {
        $other = pokelar_battle_card($pdo,$state,$origin['pokemonId'],$scope);
        if (($other['hpCurrent'] ?? 0) <= 0 || pokelar_battle_has_ability($other,'mirror-armor','blindospecchio')) return 0;
        return pokelar_battle_apply_trait($state,$origin,$other,$stat,$amount,$label,true,$recipient);
    }
    return pokelar_battle_apply_trait($state,$recipient,$pokemon,$stat,$amount,$label,true,$origin);
}

function pokelar_battle_apply_trait(array &$state, array $recipient, array $pokemon, string $stat, int $amount, string $label, bool $external, ?array $origin = null, ?int $stackLimit = null): int
{
    if ($amount>0 && isset($state['batonLocks'][$recipient['pokemonId'] ?? 0]) && isset(POKELAR_ATTRIBUTES[$stat])) return 0;
    if ($amount<0 && pokelar_battle_field_has($state,'preventStatReduction',$recipient)) return 0;
    if ($external && $amount<0 && pokelar_item_held_bonus($pokemon,'preventExternalStatReduction')) return 0;
    $hostile = $origin && $origin['team'] !== $recipient['team'];
    if ($hostile && $amount < 0 && $stat === 'str' && pokelar_battle_has_ability($pokemon,'guard-dog','cane-da-guardia')) {
        $state['combatEffects'][$recipient['key']]['abilityStats']['guard-dog'] = ['str'=>2];
        return 0;
    }
    $amount = pokelar_battle_stat_change($pokemon,$stat,$amount,$external);
    if ($amount === 0) return 0;
    $key = $recipient['key'];
    $direction = $amount > 0 ? 'up' : 'down';
    $record = $state['statEffects'][$key][$stat][$direction] ?? [];
    $current = $record['amount'] ?? 0;
    $total = $amount;
    if ($stackLimit!==null) {
        $stack = $record['stacks'][$label] ?? ['count'=>0,'amount'=>0];
        if ($stack['count'] >= $stackLimit) return 0;
        $total = $stack['amount']+$amount;
        $record['stacks'][$label]=['count'=>$stack['count']+1,'amount'=>$total];
        $state['statEffects'][$key][$stat][$direction]=$record;
    }
    if (abs($total) > abs($current)) {
        $state['statEffects'][$key][$stat][$direction] = array_replace($record,['amount'=>$total,'source'=>$label]);
    }
    if ($amount<0 && abs($total)>abs($current) && !empty($recipient['pokemonId'])) {
        $state['closeout'][$recipient['pokemonId']]['loweredRound']=$state['round'] ?? 0;
    }
    if ($amount < 0 && in_array($stat,['str','dex','vit','spe','ins'],true)) {
        if (pokelar_battle_has_ability($pokemon,'defiant','agonismo')) $state['combatEffects'][$key]['defiant'] = true;
        if ($hostile && pokelar_battle_has_ability($pokemon,'competitive','tenacia')) $state['combatEffects'][$key]['competitive'] = true;
    }
    return $amount;
}

function pokelar_battle_combat_type(array $state, string $key, array $pokemon): array
{
    $newType = $state['combatEffects'][$key]['battleType'] ?? $state['moveTypeChanges'][$pokemon['dbId'] ?? 0]['replace'] ?? null;
    if (pokelar_battle_has_ability($pokemon,'forecast','previsioni')) {
        $newType = match (pokelar_battle_weather($state,$pokemon)) {
            'sole-cocente'=>'fire','pioggia'=>'water','neve','grandine','bufera'=>'ice',
            'tempesta-di-sabbia'=>'rock',default=>$newType,
        };
    }
    if (pokelar_battle_has_ability($pokemon,'rks-system','sistema-primevo')) {
        $item = pokelar_slug((string) ($pokemon['heldItemName'] ?? ''));
        $newType = 'normal';
        foreach (pokelar_type_chart() as $type=>$data) {
            $name = pokelar_slug($data['name']);
            if (in_array($item,['rom-'.$name,'disco-'.$name,'disco-di-tipo-'.$name,$type.'-memory','memory-'.$type],true)) {
                $newType = $type;
                break;
            }
        }
    }
    if ($newType || ($newType==='' && !empty($state['moveTypeChanges'][$pokemon['dbId'] ?? 0]['allowTypeless']))) $pokemon['types'] = $newType;
    $terrainType = pokelar_battle_terrain_type($state);
    if ($terrainType && pokelar_battle_has_ability($pokemon,'mimicry','mimetismo')) {
        $types = preg_split('/[\s\/,;|]+/u',(string) ($pokemon['types'] ?? ''),-1,PREG_SPLIT_NO_EMPTY);
        $types[0] = $terrainType;
        $pokemon['types'] = implode(' / ',array_unique($types));
    }
    return pokelar_battle_add_battle_type($state,$pokemon);
}

function pokelar_battle_copy_opportunist(PDO $pdo, array &$state, array $recipient, string $stat, int $amount,?string $scope=null): void
{
    foreach ($state['participants'] as $member) {
        if (empty($member['active']) || empty($member['pokemonId']) || $member['team'] === $recipient['team']) continue;
        $pokemon = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (($pokemon['hpCurrent'] ?? 0) <= 0 || !pokelar_battle_has_ability($pokemon,'opportunist','scrocco')) continue;
        $current = $state['combatEffects'][$member['key']]['abilityStats']['opportunist'][$stat] ?? 0;
        $state['combatEffects'][$member['key']]['abilityStats']['opportunist'][$stat] = max($current,$amount);
    }
}

function pokelar_battle_fetch_ball(PDO $pdo, array &$state, array $pending, array $ball,?string $scope=null): bool
{
    $source = $state['participants'][$pending['key']] ?? null;
    if (!$source || !pokelar_battle_team_protected_in_scope($pdo,$state,$source,$scope,'ball-fetch','raccattapalle')) return false;
    $state['roundBalls'][] = $ball;
    return true;
}

function pokelar_battle_observed_passives(PDO $pdo, array $state,?string $scope=null): array
{
    $roster = pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope);
    if (!array_filter($roster,static fn(array $slugs): bool => (bool) array_intersect(['opportunist','scrocco'],$slugs))) return [];
    $result = [];
    foreach ($roster as $key=>$_) {
        $member = $state['participants'][$key];
        $card = pokelar_battle_card($pdo,$state,$member['pokemonId'],$scope);
        if (!$card) continue;
        $result[$key] = pokelar_battle_passive_ability_stats($state,$card);
    }
    return $result;
}

function pokelar_battle_copy_ability_increases(PDO $pdo, array &$state, array $before, array $pastPassives,?string $scope=null): void
{
    $roster = pokelar_battle_roster_abilities($pdo,$state,$state['participants'],$scope);
    if (!array_filter($roster,static fn(array $slugs): bool => (bool) array_intersect(['opportunist','scrocco'],$slugs))) return;
    $after = $state['combatEffects'] ?? [];
    $currentPassives = $pastPassives ? pokelar_battle_observed_passives($pdo,$state,$scope) : [];
    foreach ($roster as $key=>$_) {
        $recipient = $state['participants'][$key];
        if (isset($pastPassives[$key])) {
            foreach ($currentPassives[$key] ?? [] as $stat=>$amount) {
                if ($amount > max(0,$pastPassives[$key][$stat] ?? 0)) {
                    pokelar_battle_copy_opportunist($pdo,$state,$recipient,$stat,$amount,$scope);
                }
            }
        }
        foreach ($after[$key]['abilityStats'] ?? [] as $source=>$traits) {
            if ($source === 'opportunist') continue;
            foreach ($traits as $stat=>$amount) {
                if ($amount > max(0,$before[$key]['abilityStats'][$source][$stat] ?? 0)) {
                    pokelar_battle_copy_opportunist($pdo,$state,$recipient,$stat,$amount,$scope);
                }
            }
        }
        foreach (['speedBoost'=>['dex',1],'competitive'=>['spe',2],'defiant'=>['str',2]] as $source=>[$stat,$units]) {
            $value = (int) ($after[$key][$source] ?? 0);
            if ($value > (int) ($before[$key][$source] ?? 0)) {
                pokelar_battle_copy_opportunist($pdo,$state,$recipient,$stat,$value*$units,$scope);
            }
        }
    }
}
