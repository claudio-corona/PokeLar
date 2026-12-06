<?php
declare(strict_types=1);
namespace Pokelar\CombatRework;

/** Candidate adapter for battle_routes.php. Pass the original item payer callback.
 * Do NOT use on already grouped counts or replace existing transaction logic.
 */
final class IntegrationBridge
{
    public static function legacyPending(array $state,array $action,callable $itemPayer): array
    {
        $kind=$action['kind'] ?? '';
        if (!empty($action['counted']) || !empty($action['freeDance']) ||
            in_array($kind,['deploy','ambush','held','noDefense','pass'],true) ||
            ($kind==='move' && !isset($action['roll'])) ||
            ($kind==='module' && ($state['moduleRules'][$action['module'] ?? ''] ?? 'approval')!=='action')) return [];
        $key=$action['actionKey'] ?? ($kind==='item' ? $itemPayer($state,$state['participants'][$action['key']] ?? []) : null) ?? $action['key'] ?? '';
        return $key!=='' ? [['key'=>$key,'cost'=>1]] : [];
    }
    public static function rawCounts(array $events,array $state,callable $itemPayer,?string $excludePending=null): array
    {
        $counts=[];
        foreach ($events as $event) ActionLedger::resolved($counts,$event);
        return ActionLedger::pending($state,$counts,static fn(array $action):array=>self::legacyPending($state,$action,$itemPayer),$excludePending);
    }
    public static function groups(array $state): array
    {
        return ($state['switcherBudgets']['round'] ?? null)===($state['round'] ?? 0) ? ($state['switcherBudgets']['groups'] ?? []) : [];
    }
    public static function assertBudget(array $events,array $state,array $charges,callable $itemPayer,?string $excludePending=null): void
    {
        ActionLedger::check(self::rawCounts($events,$state,$itemPayer,$excludePending),$charges,self::groups($state));
    }
    public static function nextDifficulty(array $events,array $state,string $key,callable $itemPayer,?string $excludePending=null): int
    {
        $counts=ActionLedger::grouped(self::rawCounts($events,$state,$itemPayer,$excludePending),self::groups($state));
        return ($counts[$key] ?? 0)+1;
    }
    /** Project old fields for readers while making actionCharges canonical for migrated consumers.
     * Single-payer fallback is exact; old readers cannot represent multi-payer events. Migrate all consumers together.
     */
    public static function eventCharges(array $event,array $charges,string $primaryKey): array
    {
        $charges=ActionLedger::normalize($charges);
        $primary=null;
        foreach($charges as $row) if ($row['key']===$primaryKey) $primary=$row;
        $primary ??= $charges[0] ?? ['key'=>$primaryKey,'cost'=>0];
        $event['actionCharges']=$charges;
        $event['actionKey']=$primary['key'];
        $event['actionCost']=$primary['cost'];
        $event['countsAction']=$charges!==[];
        return $event;
    }
}
