<?php
declare(strict_types=1);

// Pokérole 3.0, pp. 118–121. Accept both the printed names and existing catalog slugs.
function pokelar_potion_capacity(string $name): int
{
    return match (pokelar_slug($name)) {
        'pozione'=>2, 'superpozione','super-pozione'=>4, 'iperpozione','iper-pozione'=>14, default=>0,
    };
}

function pokelar_item_medicine(string $name): ?array
{
    $capacity = pokelar_potion_capacity($name);
    if ($capacity) return ['kind'=>'potion','capacity'=>$capacity,'target'=>'either'];
    $hp = match (pokelar_slug($name)) {
        'succo-di-bacca'=>2,'acqua-fresca'=>4,'gassosa'=>5,'lemonsucco','lemonsoda'=>6,'latte-mumu','latte-momu'=>8,default=>0,
    };
    if ($hp) return ['kind'=>'drink','target'=>'either','note'=>"Monouso. Dopo circa un’ora di riposo in gioco il Master può ripristinare fino a $hp HP di danno normale."];
    $rule = pokelar_battle_healing_rule($name);
    if (!empty($rule['revive'])) return null;
    if (!empty($rule['full'])) return ['kind'=>'full','target'=>'pokemon','note'=>'Monouso. Il Master gestisce il blocco di ulteriori cure fino al giorno di gioco successivo.'];
    if (isset($rule['conditions']) || !empty($rule['allConditions'])) return ['kind'=>'cure','target'=>'pokemon'];
    return null;
}

function pokelar_item_outside_only(string $name, string $category): bool
{
    return (pokelar_item_medicine($name)['kind'] ?? '') === 'drink' ||
        in_array(pokelar_slug($category), ['sweets','dessert','desserts','dolci','energy-drinks','bevande-energetiche'],true);
}

function pokelar_spend_potion(PDO $pdo, array $row, int $count, int $capacity): void
{
    $quantity = (int) $row['quantity'];
    $units = json_decode($row['units_json'] ?: '[]', true, 512, JSON_THROW_ON_ERROR);
    if ($quantity < 1 || $count < 1) throw new DomainException('Flacone non disponibile.');
    if ($units) {
        $left = $count;
        foreach ($units as $i => &$unit) {
            $available = max(0,$capacity - (int) $unit['usedCount']);
            $take = min($left,$available);
            $unit['usedCount'] += $take;
            $unit['maxUses'] = $capacity;
            $left -= $take;
            if ($unit['usedCount'] >= $capacity) unset($units[$i]);
        }
        unset($unit);
        if ($left) throw new DomainException('Unità insufficienti.');
        $units = array_values($units);
        $quantity = count($units);
        $used = array_sum(array_column($units,'usedCount'));
    } else {
        $used = (int) $row['used_count'] + $count;
        if ($used > $capacity*$quantity) throw new DomainException('Unità insufficienti.');
        $quantity -= intdiv($used,$capacity);
        $used %= $capacity;
    }
    if ($quantity === 0) {
        $pdo->prepare('UPDATE trainer_pokemon SET held_inventory_id=NULL,held_item_id=NULL,held_item_name=NULL WHERE trainer_id=? AND held_inventory_id=?')->execute([$row['trainer_id'],$row['id']]);
        $pdo->prepare('DELETE FROM trainer_inventory WHERE id=?')->execute([$row['id']]);
    } else {
        $pdo->prepare('UPDATE trainer_inventory SET quantity=?,max_uses=?,used_count=?,units_json=? WHERE id=?')
            ->execute([$quantity,$capacity,$used,$units ? json_encode($units,JSON_THROW_ON_ERROR) : null,$row['id']]);
    }
}

function pokelar_use_medicine(PDO $pdo, array $stock, array $medicine, array $row, bool $pokemon, int $count, bool $manual): array
{
    if ((int) $stock['quantity'] < 1) throw new DomainException('Strumento esaurito.');
    if ($medicine['kind'] === 'potion') {
        if (!$manual && (int) $row['hp_current'] <= 0) throw new DomainException('Una pozione non risveglia un bersaglio svenuto.');
        if ($pokemon && !$manual) {
            $effective=pokelar_campaign_project($pdo,$row,true);
            $derived=pokelar_pokemon_derived($effective,pokelar_progression_species($pdo,(int)$row['species_id']),pokelar_defense_mode($pdo));
            $locked=pokelar_battle_locked_wounds($pdo,(int)$row['id']);
            if ($locked && $count>max(0,$derived['maxHp']-(int)$row['hp_current']-$locked)) throw new DomainException('Adegua la dose ai PS curabili.');
        }
        pokelar_spend_potion($pdo,$stock,$count,$medicine['capacity']);
        if ($manual) return ["$count unità consumate. Il Master registra la cura delle ferite sulla scheda."];
        $effects = [['type'=>'healing','amount'=>$count]];
    } else {
        if ($count !== 1) throw new DomainException('Strumento monouso.');
        $pdo->prepare('UPDATE trainer_inventory SET quantity=quantity-1 WHERE id=?')->execute([$stock['id']]);
        if ($medicine['kind'] === 'drink') return [$medicine['note']];
        $rule = pokelar_battle_healing_rule($stock['item_name']);
        $effects = [];
        if (!empty($rule['full'])) $effects[] = ['type'=>'healing','amount'=>2147483647];
        foreach ($rule['conditions'] ?? (!empty($rule['allConditions']) ? array_keys(POKELAR_BATTLE_CONDITIONS) : []) as $kind) {
            $effects[] = ['type'=>'cure','condition'=>$kind];
        }
    }
    $changes = pokelar_apply_item_effects($pdo,['effects'=>$effects],$row,$pokemon);
    if (isset($medicine['note'])) $changes[] = $medicine['note'];
    return $changes;
}

// Category aliases preserve old inventories while the catalog uses Italian labels.
function pokelar_item_action(string $category): ?string
{
    return match (pokelar_slug($category)) {
        'sweets','dolci','food','alimenti','berries','bacche' => 'Mangia',
        'energy-drinks','bevande-energetiche' => 'Bevi',
        default => null,
    };
}

function pokelar_item_use_profile(array $item): ?array
{
    if (!empty($item['use_profile_json'])) {
        return pokelar_item_profile(json_decode($item['use_profile_json'],true,512,JSON_THROW_ON_ERROR));
    }
    if (!pokelar_item_action((string) ($item['catalog_category'] ?? $item['category'] ?? ''))) return null;
    return ['target'=>'pokemon','effects'=>[['type'=>'manual','note'=>
        trim((string) ($item['catalog_effect'] ?? '')) ?: 'Effetto da risolvere con il Master.']]];
}
