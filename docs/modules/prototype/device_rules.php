<?php
declare(strict_types=1);

// Pure candidate: no DB, no world mutation, no new clock.
// Rate is a policy argument, not an approved gameplay default.
function pokelar_device_battery_after(?int $charge, string $trainerType, bool $archived, ?int $oldHour, int $newHour, int $drainPerPhase): ?int
{
    if ($charge !== null && ($charge < 0 || $charge > 100)) throw new DomainException('Invalid battery.');
    if ($drainPerPhase < 1 || $drainPerPhase > 100) throw new DomainException('Invalid phase drain.');
    if ($newHour < 0 || ($oldHour !== null && ($oldHour < 0 || $newHour < $oldHour))) throw new DomainException('Invalid campaign time.');
    if ($trainerType !== 'PG' || $archived || $charge === null || $oldHour === null) return $charge;
    $phases = intdiv($newHour, 8) - intdiv($oldHour, 8);
    // Avoid multiplication overflow on large time jumps.
    if ($phases >= intdiv($charge + $drainPerPhase - 1, $drainPerPhase)) return 0;
    return $charge - $phases * $drainPerPhase;
}

// Only a comparison of the ACCESS credential level, NOT authorization to
// reveal documents, bypass a minigame or mutate an entity.
function pokelar_device_access_level_met(int $level, int $requiredLevel): bool
{
    if ($level < 1 || $level > 3 || $requiredLevel < 1 || $requiredLevel > 3) throw new DomainException('Invalid ACCESS level.');
    return $level >= $requiredLevel;
}
