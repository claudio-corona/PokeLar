<?php
declare(strict_types=1);
require_once __DIR__.'/item_medicine.php';
require_once __DIR__.'/campaign_time.php';
require_once __DIR__.'/item_vitamins.php';
require_once __DIR__.'/item_use_rules.php';

function pokelar_mc08_happiness(mixed $value): ?int {
    if ($value===null||$value==='') return null;
    $score=pokelar_relationship($value);
    if ($score===null||is_bool($value)||is_float($value)) throw new DomainException('Felicità deve essere un valore intero da 0 a 5.',400);
    return $score;
}
function pokelar_mc08_legacy_profile(mixed $profile): bool {
    if (!is_array($profile)||!is_array($profile['effects']??null)) return false;
    foreach ($profile['effects'] as $effect) if (is_array($effect)&&($effect['type']??null)==='happiness') return true;
    return false;
}
function pokelar_mc08_assert_profile(mixed $profile): void {
    if (pokelar_mc08_legacy_profile($profile)) throw new DomainException('Profilo storico con Felicità percentuale: il Master deve riconciliarlo prima dell’utilizzo.',409);
}

// The profile belongs to the catalog entry. Inventory copies only hold stock and doses.
function pokelar_item_profile_core(mixed $profile): ?array
{
    if ($profile === null) return null;
    $target = $profile['target'] ?? '';
    $effects = $profile['effects'] ?? null;
    if (!in_array($target, ['trainer','pokemon','either'], true) || !is_array($effects) ||
        !array_is_list($effects) || !$effects) {
        throw new DomainException('Seleziona un bersaglio e almeno un effetto.');
    }
    $validated = [];
    foreach ($effects as $effect) {
        $type = $effect['type'] ?? '';
        if ($type === 'manual' && is_string($effect['note'] ?? null) && trim($effect['note']) !== '') {
            $validated[] = ['type'=>'manual','note'=>mb_substr(trim($effect['note']),0,2000)];
            continue;
        }
        if ($type === 'trait' && $target === 'pokemon' && in_array($effect['stat'] ?? '', ['str','dex','vit','spe','ins'], true)
            && is_int($effect['amount'] ?? null) && $effect['amount'] !== 0 && abs($effect['amount']) <= 10) {
            $validated[] = ['type'=>$type,'stat'=>$effect['stat'],'amount'=>$effect['amount']];
            continue;
        }
        if ($type === 'cure' && $target === 'pokemon' && isset(POKELAR_BATTLE_CONDITIONS[$effect['condition'] ?? ''])) {
            $validated[] = ['type'=>$type,'condition'=>$effect['condition']];
            continue;
        }
        $amount = $effect['amount'] ?? null;
        if (!is_int($amount) || $amount === 0 || !in_array($type, ['healing','will','hunger','happinessScore'], true) ||
            ($type === 'healing' && $amount < 1) ||
            ($type === 'happinessScore' && ($target !== 'pokemon' || abs($amount) > 100)) ||
            abs($amount) > 2147483647) {
            throw new DomainException('Effetto, quantità o bersaglio non valido.');
        }
        $validated[] = ['type'=>$type,'amount'=>$amount];
    }
    return ['target'=>$target,'effects'=>$validated];
}

function pokelar_item_profile(mixed $profile): ?array
{
    if ($profile===null) return null;
    if (pokelar_mc08_legacy_profile($profile)) throw new DomainException('Profilo storico con Felicità percentuale: riconcilia esplicitamente gli effetti.',422);
    if (($profile['rule'] ?? null)==='rareCandy') {
        $expected=['target'=>'pokemon','rule'=>'rareCandy','choose'=>'one_attribute_or_trait','amount'=>1,
            'duration'=>'permanent','replacePrevious'=>true,'allowBeyondLimit'=>true,'stackWithVitamins'=>true,'progressionCost'=>0];
        foreach ($expected as $key=>$value) if (($profile[$key] ?? null)!==$value) throw new DomainException('Profilo Caramella Rara non supportato.');
        return $expected;
    }
    if (!is_array($profile) || !in_array($profile['target'] ?? '',['trainer','pokemon','either'],true) ||
        !is_array($profile['effects'] ?? null) || !array_is_list($profile['effects']) || !$profile['effects']) throw new DomainException('Profilo non valido.');
    $effects=[];
    foreach ($profile['effects'] as $effect) {
        if (!is_array($effect)) throw new DomainException('Effetto non valido.');
        if ($guarded=pokelar_item_guarded_effect($effect)) {$effects[]=$guarded;continue;}
        $delay=$effect['delayHours'] ?? 0;
        $duration=$effect['durationHours'] ?? null;
        if (!is_int($delay) || $delay<0 || ($duration!==null && (!is_int($duration) || $duration<1))) throw new DomainException('Ritardo o durata non validi.');
        $type=$effect['type'] ?? '';
        if (in_array($type,['campaignTrait','satiety','permanentTrait'],true)) {
            if ($type!=='permanentTrait' && $duration===null) throw new DomainException('Indica la durata in ore di campagna.');
            if ($type==='permanentTrait' && $duration!==null) throw new DomainException('Un incremento permanente non ha scadenza.');
            $value=['type'=>$type];
            if ($type!=='satiety') {
                if (!in_array($effect['stat'] ?? '',['str','dex','vit','spe','ins','tough','cool','beauty','cute','clever',...($type==='campaignTrait' ? POKELAR_VITAMIN_TRAITS : [])],true) ||
                    !is_int($effect['amount'] ?? null) || !$effect['amount'] || ($type==='permanentTrait' && $effect['amount']<1)) throw new DomainException('Parametro o quantità non validi.');
                $value+=['stat'=>$effect['stat'],'amount'=>$effect['amount']];
            }
        } else {
            if ($duration!==null || ($type==='trait' && $delay>0)) throw new DomainException('Durata non supportata per questo effetto. Usa un modificatore di campagna.');
            $value=pokelar_item_profile_core(['target'=>$profile['target'],'effects'=>[$effect]])['effects'][0];
        }
        if (array_key_exists('respectAttributeLimit',$effect)) {
            if ($type!=='campaignTrait' || !is_bool($effect['respectAttributeLimit'])) throw new DomainException('Limite attributo non valido.');
            $value['respectAttributeLimit']=$effect['respectAttributeLimit'];
        }
        if ($type==='campaignTrait' && in_array($value['stat'],POKELAR_VITAMIN_TRAITS,true) && $profile['target']!=='pokemon') {
            throw new DomainException('Questo parametro è disponibile soltanto sui Pokémon.');
        }
        if ($delay || array_key_exists('delayHours',$effect)) $value['delayHours']=$delay;
        if ($duration!==null || array_key_exists('durationHours',$effect)) $value['durationHours']=$duration;
        $effects[]=$value;
    }
    return ['target'=>$profile['target'],'effects'=>$effects];
}

function pokelar_item_temporal(array $effect): bool
{
    return ($effect['delayHours'] ?? 0)>0 || in_array($effect['type'],['campaignTrait','satiety','rareCandy','campaignFlag','restHealing'],true);
}

// SQL fragment with fixed identifiers only. Local inventory belongs to its
// owner; official and current-campaign models share a namespace-aware view.
function pokelar_item_scope_sql(string $alias,string $ownerScope):string
{
    if(!in_array($alias,['i','c','ci'],true)||!in_array($ownerScope,[
        '(SELECT t.campaign_id FROM trainers t WHERE t.id=ti.trainer_id)','?'],true))throw new LogicException('Invalid item scope expression');
    return "(($alias.scope_kind='official' AND $alias.campaign_id IS NULL AND $alias.scope_namespace='G' AND $alias.is_custom=0) OR
        ($alias.scope_kind='campaign' AND $alias.campaign_id=$ownerScope AND $alias.scope_namespace=CONCAT('C:',$alias.campaign_id) AND $alias.is_custom=1))";
}
function pokelar_item_catalog_join(bool $scoped=false): string
{
    // An explicit ID never falls back to another model. Exact-name fallback
    // must be unambiguous among accessible models, not the global table.
    $owner='(SELECT t.campaign_id FROM trainers t WHERE t.id=ti.trainer_id)';
    return ' LEFT JOIN items i ON i.id = COALESCE(ti.item_id,
        (SELECT MIN(c.id) FROM items c WHERE c.name=ti.item_name'.
        ($scoped?' AND '.pokelar_item_scope_sql('c',$owner):'').' HAVING COUNT(*)=1)) '.
        ($scoped?' AND '.pokelar_item_scope_sql('i',$owner):'');
}

function pokelar_item_revision(array $row): string
{
    return hash('sha256', json_encode(array_map(static fn($k) => (string) ($row[$k] ?? ''),
        ['catalog_category','catalog_effect','id','quantity','max_uses','used_count','units_json','use_profile_json','catalog_uses','is_consumable']), JSON_THROW_ON_ERROR));
}

function pokelar_apply_item_effects(PDO $pdo, array $profile, array $row, bool $pokemon, ?array &$battle = null, ?array $participant = null, string $source = '', bool $otherEffectApplied = false): array
{
    pokelar_mc08_assert_profile($profile);
    $mode = pokelar_defense_mode($pdo,$row['campaign_id']??null);
    $effective=pokelar_campaign_project($pdo,$row,$pokemon);
    $limits = $pokemon
        ? pokelar_pokemon_derived($effective, pokelar_progression_species($pdo, (int) $row['species_id']), $mode)
        : pokelar_derived(pokelar_trainer_traits($effective, [])['attributes'], [], $row['rank_label'], 4, $mode);
    $mega = $pokemon && $battle!==null && isset($battle['battleForms'][$row['id']]['mega']);
    if ($mega) {
        $card = pokelar_battle_card($pdo,$battle,(int)$row['id']);
        $limits = $card['derived'];
        $row = array_replace($row,['hp_current'=>$card['hpCurrent'],'will_current'=>$card['willCurrent'],
            'status_condition'=>$card['statusCondition'],'battle_conditions_json'=>null]);
    }
    $fields = ['healing'=>['hp_current',$limits['maxHp'] ?? $row['hp_max'],'HP'],
        'will'=>['will_current',$limits['maxWill'] ?? $row['will_max'],'Volontà'],
        'happinessScore'=>['happiness',5,'Felicità'],
        'hunger'=>['hunger_percent',100,'Sazietà (%)']];
    $changes = [];
    $updates = [];
    $manual = [];
    foreach ($profile['effects'] as $effect) {
        $hpRoom=$pokemon && in_array($effect['type'],['healing','revive'],true) ?
            pokelar_battle_hp_room($pdo,$battle ?? [],($participant ?? [])+['pokemonId'=>(int)$row['id']],
                ['hpCurrent'=>(int)$row['hp_current'],'hpMax'=>(int)$fields['healing'][1]],$row['campaign_id']??null) : null;
        if ($effect['type']==='revive') {
            if ((int)$row['hp_current']!==0) throw new DomainException('Il destinatario deve essere svenuto.');
            if ($battle!==null && !empty($effect['outsideBattleOnly'])) throw new DomainException('Questo risveglio si usa fuori lotta.');
            $max=(int)($limits['maxHp'] ?? $row['hp_max']);
            $value=min($effect['mode']==='fullHp' ? $max : 1,$hpRoom ?? $max);
            if ($value===0) {$manual[]='Recupero PS impedito dalle ferite o da Anticura.';continue;}
            if ($pokemon) pokelar_clear_potion_stabilization($pdo,(int)$row['id'],$row['campaign_id']??null);
            $updates['hp_current']=$row['hp_current']=$value;
            $changes[]='Risveglio · HP 0 → '.$value;
            continue;
        }
        if ($effect['type']==='healing' && (!empty($effect['requireConscious']) || !empty($effect['normalDamageOnly']) || isset($effect['maxLethalDamageHealed']))) {
            if (!empty($effect['requireConscious']) && (int)$row['hp_current']<=0) throw new DomainException('Lo strumento non risveglia un bersaglio svenuto.');
            if ($battle!==null && !empty($effect['outsideBattleOnly'])) throw new DomainException('Questo alimento si usa fuori lotta.');
            if ($battle!==null && $participant) {
                $missing=max(0,($limits['maxHp'] ?? $row['hp_max'])-(int)$row['hp_current']);
                $lethal=min($missing,$battle['combatEffects'][$participant['key']]['lethalHp'] ?? 0);
                $normal=$missing-$lethal;
                $allowed=min($lethal,$effect['maxLethalDamageHealed'] ?? 0);
                $effect['amount']=min($effect['amount'],$normal+$allowed);
            }
            if ((int)$row['hp_current']>=($limits['maxHp'] ?? $row['hp_max'])) { $manual[]='Consumo come premio · nessuna cura necessaria';continue; }
        }
        if ($effect['type'] === 'permanentTrait') {
            pokelar_campaign_permanent($pdo,$row,$pokemon,$effect);
            $changes[]='Incremento permanente validato dalla progressione';
            continue;
        }
        if ($effect['type'] === 'manual') {
            $manual[] = 'Consumo registrato. Risoluzione del Master: '.$effect['note'];
            continue;
        }
        if ($effect['type'] === 'trait') {
            if (!$participant || $battle === null) throw new DomainException('Usa questo strumento nel Battle Organizer.');
            $card = pokelar_battle_card($pdo,$battle,(int) $row['id']);
            $before = $battle;
            $delta = pokelar_battle_apply_trait($battle,$participant,$card,$effect['stat'],$effect['amount'],$source,true);
            if ($before !== $battle) $changes[] = strtoupper($effect['stat']).': '.sprintf('%+d',$delta);
            continue;
        }
        if ($effect['type'] === 'cure') {
            $field = 'status_condition';
            $labels = pokelar_battle_statuses($row[$field]);
            $remaining = array_filter($labels, static fn($s) => pokelar_battle_status_key($s) !== $effect['condition']);
            if (count($remaining) === count($labels)) continue;
            $value = implode(', ', $remaining) ?: 'Sano';
            $saved = pokelar_json_decode_array($row['battle_conditions_json'] ?? null);
            unset($saved[$effect['condition']]);
            $updates['battle_conditions_json'] = $row['battle_conditions_json'] = pokelar_json_encode_nullable($saved);
            if ($participant) unset($battle['conditions'][$participant['key']][$effect['condition']]);
            $changes[] = 'Rimossa: '.POKELAR_BATTLE_CONDITIONS[$effect['condition']][0];
        } else {
            [$field,$max,$label] = $fields[$effect['type']];
            if ($effect['type'] === 'happinessScore' && !is_numeric($row[$field])) throw new DomainException('Felicità non impostata come valore numerico sulla scheda.');
            if (!isset($row[$field])) throw new DomainException("$label non impostata sulla scheda.");
            $current = min((int) $max, max(0, (int) $row[$field]));
            $amount = $effect['amount'];
            if ($hpRoom!==null && $amount>0) {
                if ($hpRoom===0 && $max>$current) {$manual[]='Recupero PS impedito dalle ferite o da Anticura.';continue;}
                $amount=min($amount,$hpRoom);
            }
            if ($battle !== null && $effect['type'] === 'healing') {
                $k = $participant['key'];
                $amount = min($amount,max(0,3-($battle['healing'][$k] ?? 0)));
                $battle['healing'][$k] = ($battle['healing'][$k] ?? 0) + min($amount,$max-$current);
            }
            $value = max(0, min((int) $max, $current + $amount));
            if ($value === $current) continue;
            $changes[] = "$label: $current → $value";
        }
        $updates[$field] = $row[$field] = $value;
    }
    if (!$changes && !$manual && !$otherEffectApplied) throw new DomainException('Nessun effetto applicabile alla scheda.');
    if ($mega) {
        pokelar_battle_write_vitals($pdo,$battle,['pokemonId'=>(int)$row['id']],$updates['hp_current'] ?? null,$updates['will_current'] ?? null);
        if (isset($updates['status_condition'])) $battle['battleForms'][$row['id']]['mega']['vitals']['status'] = $updates['status_condition'];
        unset($updates['hp_current'],$updates['will_current'],$updates['status_condition'],$updates['battle_conditions_json']);
    }
    if (!$updates) return [...$changes,...$manual];
    $table = $pokemon ? 'trainer_pokemon' : 'trainers';
    $set = implode(', ', array_map(static fn($f) => "$f=?", array_keys($updates)));
    $scope=$row['campaign_id']??null;
    $pdo->prepare("UPDATE $table SET $set WHERE id=?".($scope!==null?' AND campaign_id=?':''))
        ->execute([...array_values($updates),$row['id'],...($scope!==null?[$scope]:[])]);
    return [...$changes,...$manual];
}

function pokelar_consume_item(PDO $pdo, array $item,?string $scope=null): void
{
    if (pokelar_catalog_mega_equipment($pdo,(int)($item['catalog_id'] ?? $item['item_id'] ?? 0),(string)($item['item_name'] ?? ''),$scope)) {
        throw new DomainException('L’equipaggiamento Mega non è consumabile.');
    }
    if ((int) $item['quantity'] < 1) throw new DomainException('Quantità insufficiente.');
    $units = $item['units_json'] === null ? [] : json_decode($item['units_json'], true, 512, JSON_THROW_ON_ERROR);
    $max = (int) ($item['max_uses'] ?? $item['catalog_uses']);
    if (!$units && $max > 0) {
        $units = array_map(static fn($i) => ['unitIndex'=>$i,'maxUses'=>$max,'usedCount'=>$i === 1 ? (int) $item['used_count'] : 0],
            range(1, (int) $item['quantity']));
    }
    if ($units) {
        foreach ($units as $i => $unit) {
            if ($unit['usedCount'] >= $unit['maxUses']) continue;
            $units[$i]['usedCount']++;
            $pdo->prepare('UPDATE trainer_inventory SET used_count=?, units_json=? WHERE id=?')
                ->execute([$units[0]['usedCount'], json_encode($units, JSON_THROW_ON_ERROR), $item['id']]);
            return;
        }
        throw new DomainException('Dosi esaurite.');
    }
    if ($item['is_consumable'] || ($item['is_consumable'] === null && pokelar_item_action((string) $item['category']))) {
        $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1 WHERE id=?')->execute([$item['id']]);
    }
}

function pokelar_locked_use_item(PDO $pdo, int $trainer, int $inventory,?string $scope=null): ?array
{
    $query = $pdo->prepare('SELECT ti.*, i.id AS catalog_id,i.use_profile_json,i.is_consumable,i.category AS catalog_category,i.effect AS catalog_effect,
        COALESCE(i.default_max_uses,i.healing_units) AS catalog_uses FROM trainer_inventory ti'.
        pokelar_item_catalog_join($scope!==null).' WHERE ti.trainer_id=? AND ti.id=?'.
        ($scope!==null?' AND EXISTS(SELECT 1 FROM trainers t WHERE t.id=ti.trainer_id AND t.campaign_id=?)':'').' FOR UPDATE');
    $query->execute([$trainer,$inventory,...($scope!==null?[$scope]:[])]);
    return $query->fetch() ?: null;
}

function pokelar_use_item(PDO $pdo, array $actor, array $body,?string $scope=null): array
{
    $trainer = (int) ($actor['trainer_id'] ?? 0);
    $inventory = $body['inventoryId'] ?? null;
    $pokemon = $body['pokemonId'] ?? null;
    $manual = ($body['manualWounds'] ?? false) === true;
    $count = $body['units'] ?? 1;
    if (!is_int($count) || $count < 1 || $count > 2147483647) throw new DomainException('Unità non valide.');
    $key = $body['requestId'] ?? '';
    if (!$trainer || (isset($body['trainerId']) && $body['trainerId'] !== $trainer) ||
        !is_int($inventory) || $inventory < 1 || ($pokemon !== null && (!is_int($pokemon) || $pokemon < 1)) ||
        !is_string($key) || !preg_match('/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/Di', $key)) {
        throw new DomainException('Allenatore o richiesta di utilizzo non validi.');
    }
    $own=$scope===null;
    if($own)$pdo->beginTransaction();
    elseif(!$pdo->inTransaction()||empty($actor['id']))throw new LogicException('Scoped item use requires authorized transaction');
    try {
        $clock=pokelar_campaign_lock($pdo,$scope);
        pokelar_lock_trainer_inventory($pdo,$trainer,$scope);
        $receipt = $pdo->prepare('SELECT * FROM item_use_receipts WHERE trainer_id=? AND request_id=? FOR UPDATE');
        $receipt->execute([$trainer,$key]);
        if ($old = $receipt->fetch()) {
            if($scope!==null&&($old['cam_actor_user_id']===null||(string)$old['cam_actor_user_id']!==(string)$actor['id']))
                pokelar_cam_deny(409,'RECEIPT_NOT_AVAILABLE');
            if ((bool) $old['manual_wounds'] !== $manual || (int) $old['units'] !== $count || (int) $old['inventory_id'] !== $inventory || (int) $old['pokemon_id'] !== (int) $pokemon) {
                throw new DomainException('Richiesta già utilizzata per un altro bersaglio o strumento.');
            }
            if (pokelar_campaign_ready($pdo)) {
                $choice=$pdo->prepare("SELECT effect_json FROM campaign_item_effects WHERE trainer_id=? AND request_id=? AND JSON_UNQUOTE(JSON_EXTRACT(effect_json,'$.type'))='rareCandy'".($scope!==null?' AND campaign_id=?':''));
                $choice->execute([$trainer,$key,...($scope!==null?[$scope]:[])]);
                if ($snapshot=$choice->fetchColumn()) {
                    if ((json_decode($snapshot,true)['stat'] ?? null)!==($body['rareStat'] ?? null)) throw new DomainException('La scelta della richiesta è cambiata.');
                }
            }
            $result = json_decode($old['result_json'], true, 512, JSON_THROW_ON_ERROR);
        } else {
            if($scope!==null)pokelar_cam_inventory_guard($pdo,$trainer,$inventory,$scope);
            $item = pokelar_locked_use_item($pdo,$trainer,$inventory,$scope);
            if($scope!==null&&(!$item||$item['catalog_id']===null))throw new DomainException('Modello dello strumento da verificare.');
            $configured = $item ? pokelar_item_use_profile($item) : null;
            pokelar_mc08_assert_profile($configured);
            $medicine = pokelar_item_dose_medicine($configured) ?? ($item ? pokelar_item_medicine($item['item_name']) : null);
            if ($configured && array_filter($configured['effects'] ?? [],static fn($e)=>!empty($e['requiresRest']))) $medicine=null;
            if (($medicine['kind'] ?? '')==='drink' && array_intersect(['hunger','satiety'],array_column($configured['effects'] ?? [],'type'))) {
                $hasHealing = false;
                foreach ($configured['effects'] as &$effect) {
                    if ($effect['type']!=='healing') continue;
                    $effect = array_replace($effect,['requiresRest'=>true,'normalDamageOnly'=>true,
                        'outsideBattleOnly'=>true,'requireConscious'=>true,'delayHours'=>1]);
                    $hasHealing = true;
                }
                unset($effect);
                if (!$hasHealing) $configured['effects'][] = ['type'=>'manual','note'=>$medicine['note']];
                $medicine = null;
            }
            if (!$item || (!$medicine && !$configured)) throw new DomainException('Strumento configurato non disponibile.');
            if (pokelar_catalog_mega_equipment($pdo,(int)($item['catalog_id']??$item['item_id']),$item['item_name'],$scope)) {
                throw new DomainException('L’equipaggiamento Mega si usa tramite la Progressione e la Megaevoluzione.');
            }
            pokelar_inventory_require_free($pdo,$item,count(pokelar_json_decode_array($item['units_json'])) || $medicine ? 1 : $count,$scope);
            if($scope!==null&&pokelar_inventory_reserved($pdo,$inventory,0,$scope)>0&&
                ($medicine||!empty($item['units_json'])||!empty($item['max_uses'])||!empty($item['catalog_uses'])))
                throw new DomainException('Rimuovi l’assegnazione prima di consumare dosi da questa riga.');
            if (pokelar_item_revision($item) !== ($body['revision'] ?? null)) throw new DomainException('Inventario cambiato. Aggiorna la Borsa.');
            $profile = $medicine ?? $configured;
            if (!$medicine && $pokemon && array_filter($profile['effects'] ?? [],static fn(array $effect): bool => $effect['type']==='hunger')) {
                $berry = pokelar_battle_berry_rule($item['item_name']);
                if (!empty($berry['hp']) && !in_array('healing',array_column($profile['effects'],'type'),true)) {
                    $profile['effects'][] = ['type'=>'healing','amount'=>$berry['hp'],'requireConscious'=>true];
                }
                $cures = array_column(array_filter($profile['effects'],static fn(array $effect): bool => $effect['type']==='cure'),'condition');
                foreach (array_diff($berry['conditions'] ?? [],$cures) as $condition) {
                    $profile['effects'][] = ['type'=>'cure','condition'=>$condition];
                }
            }
            if (($profile['rule'] ?? null)==='rareCandy') {
                $stat=$body['rareStat'] ?? null;
                if (!in_array($stat,['str','dex','vit','spe','ins','tough','cool','beauty','cute','clever','defense','specialDefense'],true)) throw new DomainException('Scegli un attributo o tratto per la Caramella Rara.');
                $profile=['target'=>'pokemon','effects'=>[['type'=>'rareCandy','stat'=>$stat,'amount'=>1]]];
            }
            if ($profile && !$pokemon && pokelar_item_action((string) ($item['catalog_category'] ?? $item['category']))) {
                $profile['target'] = 'either';
                $profile['effects'] = array_map(static fn(array $effect): array =>
                    in_array($effect['type'],['healing','will','manual','campaignTrait','permanentTrait','satiety','hunger'],true) ? $effect :
                    ['type'=>'manual','note'=>'Effetto specifico dei Pokémon. Il Master risolve l’utilizzo sull’Allenatore.'],
                    $profile['effects'] ?? []);
            }
            if (!$profile || !in_array($profile['target'], ['either',$pokemon ? 'pokemon' : 'trainer'], true)) {
                throw new DomainException('Bersaglio incompatibile.');
            }
            $target = $pdo->prepare(($pokemon ? 'SELECT * FROM trainer_pokemon WHERE id=? AND trainer_id=?'
                : 'SELECT * FROM trainers WHERE id=?').($scope!==null?' AND campaign_id=?':'').' FOR UPDATE');
            $target->execute([...($pokemon ? [$pokemon,$trainer] : [$trainer]),...($scope!==null?[$scope]:[])]);
            if (!($row = $target->fetch())) throw new DomainException('Bersaglio non disponibile.');
            $encounters = $pdo->prepare("SELECT b.state_json FROM battle_encounters b JOIN battle_memberships m ON b.id=m.battle_id
                WHERE m.trainer_id=? AND b.status IN ('active','paused')".($scope!==null?' AND b.campaign_id=?':''));
            $encounters->execute([$trainer,...($scope!==null?[$scope]:[])]);
            foreach ($encounters->fetchAll(PDO::FETCH_COLUMN) as $json) {
                foreach (pokelar_json_decode_array($json)['participants'] ?? [] as $member) {
                    if (!empty($member['active']) && (int) $member['trainerId'] === $trainer) {
                        throw new DomainException('Risolvi lo strumento nel Battle Organizer per il partecipante in lotta.');
                    }
                }
            }
            if ($medicine) {
                $result = pokelar_use_medicine($pdo,$item,$medicine,$row,(bool) $pokemon,$count,$manual,$key,$clock);
            } else {
                if ($count !== 1) throw new DomainException('Seleziona un solo utilizzo.');
                pokelar_consume_item($pdo,$item,$scope);
                $ordinary=[];
                $result=[];
                foreach ($profile['effects'] as $index=>$effect) {
                    if ($manual && ($effect['type']==='healing' || $effect['type']==='revive')) { $result[]='Il Master risolve le ferite letali e la cura manualmente.';continue; }
                    if (!empty($effect['requiresRest'])) $effect['type']='restHealing';
                    if (pokelar_item_temporal($effect)) {
                        if ($clock===null || $clock['campaign_hour']===null) throw new DomainException('Il Master deve prima impostare il tempo della campagna.');
                        pokelar_campaign_schedule($pdo,$trainer,$pokemon,$item,$effect,$key,$index,(int)$clock['campaign_hour'],$scope);
                        $result[]=match($effect['type']) {'restHealing'=>'Cura in attesa di un’ora di riposo confermata dal Master','campaignFlag'=>'Repellente attivo per 8 ore · promemoria del Master',default=>'Effetto registrato: '.$effect['type']};
                    } else $ordinary[]=$effect;
                }
                if ($ordinary) $result=[...$result,...pokelar_apply_item_effects($pdo,['effects'=>$ordinary],$row,(bool)$pokemon,otherEffectApplied:$result!==[])];
            }
            $receipt = $pdo->prepare('INSERT INTO item_use_receipts (trainer_id,request_id,inventory_id,pokemon_id,units,manual_wounds,result_json'.($scope!==null?',cam_actor_user_id':'').') VALUES (?,?,?,?,?,?,?'.($scope!==null?',?':'').')');
            $receipt->execute([$trainer,$key,$inventory,$pokemon,$count,(int) $manual,json_encode($result, JSON_THROW_ON_ERROR),...($scope!==null?[$actor['id']]:[])]);
            pokelar_log_operation($pdo,$actor,'item_use','trainer_inventory',(string) $inventory,
                ['pokemonId'=>$pokemon,'changes'=>$result,'requestId'=>$key],true,$scope);
        }
        if($own)$pdo->commit();
        return $result;
    } catch (Throwable $e) {
        if($own&&$pdo->inTransaction())$pdo->rollBack();
        throw $e;
    }
}
