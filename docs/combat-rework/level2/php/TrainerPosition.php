<?php
declare(strict_types=1);
namespace Pokelar\CombatRework;
use DomainException;

/** State-only transition helpers; caller validates authorization, round boundary and action ledger. */
final class TrainerPosition
{
    private static function trainer(array $p): void
    {
        if (!empty($p['pokemonId']) || empty($p['active']) || empty($p['trainerId'])) throw new DomainException('Allenatore non disponibile.');
    }
    public static function label(array $p): string
    {
        if (!empty($p['inArena'])) return 'arena';
        return !empty($p['coverRef']) ? 'cover' : 'trainer_area';
    }
    public static function request(array $p,bool $enter,bool $official,bool $draft,bool $safeConfirmed=false): array
    {
        self::trainer($p);
        if ($enter && $official) throw new DomainException('Mischia non consentita in lotta ufficiale.');
        if (!$enter && !$safeConfirmed) throw new DomainException('Zona sicura non confermata dal Master.');
        if ($enter===!empty($p['inArena'])) { unset($p['pendingArena']); return $p; }
        if ($draft) { $p['inArena']=$enter; unset($p['pendingArena'],$p['coverRef'],$p['coverLocated']); }
        else $p['pendingArena']=$enter;
        return $p;
    }
    public static function cancel(array $p): array { unset($p['pendingArena']); return $p; }
    public static function boundary(array $p,bool $official,bool $safeStillValid): array
    {
        if (!array_key_exists('pendingArena',$p)) return $p;
        self::trainer($p);
        $enter=$p['pendingArena'];
        if (($enter && $official) || (!$enter && !$safeStillValid)) return self::cancel($p);
        $p['inArena']=$enter; unset($p['pendingArena'],$p['coverRef'],$p['coverLocated']);
        return $p;
    }
    public static function search(array $p,string $decision,?string $coverId=null): array
    {
        self::trainer($p);
        if (empty($p['inArena'])) throw new DomainException('Cerca copertura solo in mischia.');
        if ($decision==='cancel') return $p;
        if ($decision==='fail') return $p; // No new cover; do not delete previously located valid cover.
        if ($decision!=='confirm' || !$coverId) throw new DomainException('Il Master deve indicare un riparo integrale.');
        $p['coverLocated']=$coverId;
        return $p;
    }
    public static function reach(array $p,string $coverId,bool $stillValid): array
    {
        self::trainer($p);
        if (empty($p['inArena']) || ($p['coverLocated'] ?? null)!==$coverId || !$stillValid || $coverId==='') {
            throw new DomainException('Copertura non più disponibile.');
        }
        $p['inArena']=false; $p['coverRef']=$coverId; unset($p['coverLocated'],$p['pendingArena']);
        return $p;
    }
    /** Master-only, loss of a cover; not an action by the trainer. */
    public static function invalidate(array $p,string $coverId): array
    {
        if (($p['coverLocated'] ?? null)===$coverId) unset($p['coverLocated']);
        if (($p['coverRef'] ?? null)===$coverId) {
            unset($p['coverRef'],$p['pendingArena']); $p['inArena']=true;
        }
        return $p;
    }
}
