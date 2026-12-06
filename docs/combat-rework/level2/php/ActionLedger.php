<?php
declare(strict_types=1);
namespace Pokelar\CombatRework;

use DomainException;

/** Candidate pure helpers. Inputs are SERVER state, never raw client charges. */
final class ActionLedger
{
    public static function normalize(array $charges): array
    {
        if (!array_is_list($charges)) throw new DomainException('Cariche non valide.');
        $map = [];
        foreach ($charges as $row) {
            if (!is_array($row) || !is_string($row['key'] ?? null) || $row['key']==='' ||
                !is_int($row['cost'] ?? null) || $row['cost'] < 0 || $row['cost'] > 5) {
                throw new DomainException('Carica azione non valida.');
            }
            if ($row['cost'] === 0) continue;
            $map[$row['key']] = ($map[$row['key']] ?? 0) + $row['cost'];
        }
        $result = [];
        foreach ($map as $key=>$cost) {
            if ($cost>5) throw new DomainException('Costo oltre cinque azioni.');
            $result[]=['key'=>(string)$key,'cost'=>$cost];
        }
        return $result;
    }

    public static function add(array &$counts, array $charges): void
    {
        foreach (self::normalize($charges) as $charge) {
            $key=$charge['key']; $counts[$key]=($counts[$key] ?? 0)+$charge['cost'];
        }
    }

    /** Keep historical event semantics; [] is explicitly free, not legacy. */
    public static function resolved(array &$counts,array $event): void
    {
        if (($event['kind'] ?? '')!=='resolve' || in_array($event['decision'] ?? '',['','cancel'],true)) return;
        if (array_key_exists('actionCharges',$event)) {
            self::add($counts,$event['actionCharges']); return;
        }
        $key=$event['actionKey'] ?? $event['key'] ?? '';
        if ($key!=='' && !empty($event['countsAction'])) {
            // Legacy cost is not normalized/reinterpreted (historical counts).
            $counts[$key]=($counts[$key] ?? 0)+($event['actionCost'] ?? 1);
        }
    }

    /** Legacy reservation callback must preserve ALL current exclusions. It receives one pending entry. */
    public static function pending(array $state,array $counts,callable $legacy,?string $excludeId=null): array
    {
        foreach ($state['pending'] ?? [] as $id=>$row) {
            if ($excludeId!==null && (string)($row['id'] ?? $id)===$excludeId) continue;
            if (!empty($row['counted'])) continue;
            if (array_key_exists('actionCharges',$row)) self::add($counts,$row['actionCharges']);
            else self::add($counts,$legacy($row));
        }
        return $counts;
    }

    /** Apply once AFTER raw events and pending aggregation, never to already grouped counts. */
    public static function grouped(array $counts,array $groups): array
    {
        $total=[];
        foreach ($groups as $slot=>$group) $total[$group]=($total[$group] ?? 0)+($counts[$slot] ?? 0);
        foreach ($groups as $slot=>$group) $counts[$slot]=$total[$group];
        return $counts;
    }

    /** Input counts must be raw. Shared Switcher budget also checks combined new charges. */
    public static function check(array $rawCounts,array $charges,array $groups=[]): void
    {
        $charges=self::normalize($charges);
        $after=$rawCounts; self::add($after,$charges); $after=self::grouped($after,$groups);
        foreach ($charges as $row) if (($after[$row['key']] ?? 0)>5) {
            throw new DomainException('Cinque azioni del round esaurite.');
        }
    }

    public static function command(array $trainer): array
    {
        self::assertTrainer($trainer);
        return !empty($trainer['inArena']) ? [['key'=>$trainer['key'],'cost'=>1]] : [];
    }

    /** For medicine applied to a fielded Pokémon ONLY. Caller checks item/official/ownership/turn/HP. */
    public static function pokemonMedicine(array $trainer,array $recipient,?string $activeKey): array
    {
        self::assertTrainer($trainer);
        if (empty($recipient['active']) || empty($recipient['pokemonId']) || $trainer['team']!==$recipient['team']) {
            throw new DomainException('Pokémon da curare non compatibile.');
        }
        $charges=[['key'=>$trainer['key'],'cost'=>1]];
        if (!empty($trainer['inArena'])) {
            if ($activeKey!==$trainer['key']) throw new DomainException('Attendi il turno dell’Allenatore.');
        } else {
            if ($activeKey!==$recipient['key'] || ($recipient['trainerId'] ?? null)!==$trainer['trainerId']) {
                throw new DomainException('Attendi il turno del tuo Pokémon da curare.');
            }
            $charges[]=['key'=>$recipient['key'],'cost'=>1];
        }
        return $charges;
    }

    /** Quote not a mutation. Already approved policy: 2 shared free operations, then 1 each. */
    public static function lineup(array $trainer,int $committed,int $reserved,int $operations): array
    {
        self::assertTrainer($trainer);
        if ($committed<0 || $reserved<0 || !in_array($operations,[1,2],true)) throw new DomainException('Quota formazione non valida.');
        $before=$committed+$reserved;
        $cost=!empty($trainer['inArena']) ? $operations : max(0,$before+$operations-2)-max(0,$before-2);
        return ['actionCharges'=>$cost ? [['key'=>$trainer['key'],'cost'=>$cost]] : [],
            'lineupOperations'=>$operations,'freeRemaining'=>!empty($trainer['inArena']) ? 0 : max(0,2-$before-$operations)];
    }

    /** New lineup requests reserve both paid actions and the free-operation quota.
     * Serialize changes for one trainer while an older legacy lineup request is pending.
     * Requote after cancellation/out-of-order resolution; never silently charge more.
     */
    public static function lineupReserved(array $state,int $trainerId,?string $excludeId=null): int
    {
        $reserved=0;
        foreach ($state['pending'] ?? [] as $id=>$row) {
            if ($excludeId!==null && (string)($row['id'] ?? $id)===$excludeId) continue;
            if (($row['trainerId'] ?? null)!==$trainerId || !in_array($row['kind'] ?? '',['deploy','withdraw','switch'],true) || !empty($row['counted'])) continue;
            if (!isset($row['lineupOperations']) || !in_array($row['lineupOperations'],[1,2],true)) {
                throw new DomainException('Risolvi prima la richiesta di formazione già in attesa.');
            }
            $reserved+=$row['lineupOperations'];
        }
        return $reserved;
    }

    /** Require FIFO among normal lineup requests for one trainer (not Switcher moves).
     * This is a conservative implementation choice, not a Pokerole rule.
     */
    public static function assertLineupFirst(array $state,int $trainerId,string $requestId): void
    {
        foreach ($state['pending'] ?? [] as $id=>$row) {
            if (($row['trainerId'] ?? null)!==$trainerId || !in_array($row['kind'] ?? '',['deploy','withdraw','switch'],true) || !empty($row['counted'])) continue;
            if ((string)($row['id'] ?? $id)!==$requestId) throw new DomainException('Risolvi prima la richiesta di formazione precedente.');
            return;
        }
        throw new DomainException('Richiesta di formazione non trovata.');
    }

    /** Emit committed charges once, including failures; cancellation and subsequent target resolutions emit []. */
    public static function resolutionCharges(array $pending,string $decision): array
    {
        if (!in_array($decision,['confirm','fail','cancel'],true)) throw new DomainException('Esito non valido.');
        if ($decision==='cancel' || !empty($pending['counted'])) return [];
        if (!array_key_exists('actionCharges',$pending)) throw new DomainException('Azione legacy: usare risoluzione esistente.');
        return self::normalize($pending['actionCharges']);
    }

    private static function assertTrainer(array $trainer): void
    {
        if (empty($trainer['active']) || !empty($trainer['pokemonId']) || empty($trainer['trainerId']) || !is_string($trainer['key'] ?? null)) {
            throw new DomainException('Allenatore non disponibile.');
        }
    }
}
