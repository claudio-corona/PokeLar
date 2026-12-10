<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** Prototype only. Inputs are SERVER-resolved facts, never untrusted client flags. */
final class LocationRules
{
    public static function effectiveMode(string $party, ?string $override): string
    {
        foreach ([$party, $override ?? $party] as $mode) {
            if (!in_array($mode, ['free','request','locked'], true)) throw new \InvalidArgumentException('INVALID_MODE');
        }
        return $override ?? $party;
    }

    /** A1: party command clears overrides, including restrictive ones. Pure result. */
    public static function partyMode(string $mode, array $overrides): array
    {
        self::effectiveMode($mode, null);
        return ['default'=>$mode,'overrides'=>array_fill_keys(array_keys($overrides), null)];
    }

    /** Does not authorize an operation; returns its proposed disposition after external checks. */
    public static function disposition(string $type, string $mode, bool $eligible, bool $inBattle, bool $requiresMaster = false): string
    {
        self::effectiveMode($mode, null);
        if (!in_array($type, ['move','transfer','pokemon_command','collect_loot'], true)) throw new \InvalidArgumentException('INVALID_ACTION');
        if (!$eligible || $inBattle) return 'denied';
        // E18: movement is not the loot permission. Every eligible player collection is pending.
        if ($type === 'collect_loot') return 'pending';
        if ($mode === 'locked') return 'denied';
        return $requiresMaster || $mode === 'request' ? 'pending' : 'apply';
    }

    /** Access state is already resolved by its owner. No hidden destination is returned. */
    public static function transferDisposition(string $mode, bool $visible, bool $directionValid, bool $available, bool $requiresApproval, bool $destinationAuthorized, bool $inBattle): string
    {
        return self::disposition('transfer', $mode, $visible && $directionValid && $available, $inBattle, $requiresApproval || !$destinationAuthorized);
    }

    public static function revisionMatches(int $expected, int $current): bool
    {
        return $expected >= 0 && $current >= 0 && $expected === $current;
    }

    /** A3: pending requests become obsolete when their own subject revision changes. */
    public static function pendingStatus(string $status, int $expected, int $current): string
    {
        if (!in_array($status, ['pending','applied','rejected','cancelled'], true)) throw new \InvalidArgumentException('INVALID_STATUS');
        return $status === 'pending' && !self::revisionMatches($expected,$current) ? 'cancelled' : $status;
    }

    /** Physical position with nullable graphics. Canonical decimal grid of 8 places. */
    public static function position(array $p): array
    {
        $out=[];
        foreach (['locationId','mapId'] as $k) {
            $v=$p[$k]??null;
            if ($v!==null && (!is_int($v)||$v<1)) throw new \InvalidArgumentException('INVALID_ID');
            $out[$k]=$v;
        }
        if ($out['locationId']===null && $out['mapId']!==null) throw new \InvalidArgumentException('MAP_WITHOUT_LOCATION');
        $x=$p['x']??null; $y=$p['y']??null;
        if (($x===null)!==($y===null) || ($x!==null && $out['mapId']===null)) throw new \InvalidArgumentException('INVALID_COORDINATES');
        $out['x']=$x===null?null:Geometry::coordinate($x);
        $out['y']=$y===null?null:Geometry::coordinate($y);
        return $out;
    }

    /** Plan only; no DB writes, no automatic approval. External ownership/roster/battle checks mandatory.
     *  $remoteApproved is true ONLY in the Master-approved resolution path, never client input.
     */
    public static function pokemonPlan(string $command, ?string $mode, array $pokemon, array $owner, ?array $target, bool $eligible, bool $inBattle, string $movementMode, bool $remoteApproved = false): array
    {
        if (!in_array($command,['release','recall','follow','stay','goto'],true)) throw new \InvalidArgumentException('INVALID_COMMAND');
        if (!in_array($mode,[null,'ball','follow','stay'],true)) throw new \InvalidArgumentException('INVALID_POKEMON_MODE');
        $p=self::position($pokemon); $o=self::position($owner);
        if ($mode===null || $o['locationId']===null || !$eligible || $inBattle) return ['disposition'=>'denied'];
        if ($mode==='ball' && $p['locationId']!==null) throw new \InvalidArgumentException('BALL_HAS_POSITION');
        if ($mode==='follow' && ($p['locationId']===null || $p!==$o)) throw new \InvalidArgumentException('INCONSISTENT_FOLLOWER');
        $remote=$mode!=='ball' && ($p['locationId']!==$o['locationId'] || $p['mapId']!==$o['mapId']);
        $next=$p; $nextMode=$mode;
        switch ($command) {
            case 'release':
                if ($mode!=='ball') return ['disposition'=>'denied'];
                $next=$o; $nextMode='follow'; break;
            case 'recall':
                if ($mode==='ball'||$p['locationId']===null) return ['disposition'=>'denied'];
                $next=self::position([]); $nextMode='ball'; break;
            case 'follow':
                if ($mode==='ball'||$p['locationId']===null) return ['disposition'=>'denied'];
                $next=$o; $nextMode='follow'; break;
            case 'stay':
                if ($mode==='ball'||$p['locationId']===null) return ['disposition'=>'denied'];
                $nextMode='stay'; break;
            case 'goto':
                if ($mode==='ball'||$p['locationId']===null||$target===null) return ['disposition'=>'denied'];
                // The caller must resolve/authorize target room and map. No cross-map jump.
                $next=self::position($target);
                if ($next['locationId']===null||$p['mapId']===null||$next['mapId']!==$p['mapId']||$next['x']===null) return ['disposition'=>'denied'];
                $nextMode='stay'; break;
        }
        $d=self::disposition('pokemon_command',$movementMode,true,false,$remote&&!$remoteApproved);
        return $d==='apply' ? ['disposition'=>'apply','mode'=>$nextMode,'position'=>$next] : ['disposition'=>$d];
    }

    /** Compute a move plan from an already authorized destination and roster.
     * The caller must persist trainer and followers atomically, and revalidate ownership. */
    public static function followerPlan(array $target, array $pokemonRows): array
    {
        $dest=self::position($target);
        if ($dest['locationId']===null) throw new \InvalidArgumentException('OWNER_NOT_PLACED');
        $out=[];
        foreach ($pokemonRows as $row) {
            if (($row['mode']??null)!=='follow') continue;
            $id=$row['pokemonId']??null;
            if (!is_int($id)||$id<1||isset($out[$id])) throw new \InvalidArgumentException('INVALID_ROSTER');
            $out[$id]=$dest;
        }
        return $out;
    }

    /** B8: hidden prevails; masking prevails over knowledge. Context gate must be server-derived. */
    public static function visibility(string $default, ?string $override, bool $known, bool $masked, bool $contextAllowed): string
    {
        foreach ([$default,$override??$default] as $v) if (!in_array($v,['hidden','unknown','identified'],true)) throw new \InvalidArgumentException('INVALID_VISIBILITY');
        $v=$override??$default;
        if (!$contextAllowed||$v==='hidden') return 'hidden';
        if ($masked) return 'unknown';
        return $v==='identified'||$known?'identified':'unknown';
    }

    /** Allowlisted marker only. No raw row, real IDs or original URL. Not a complete scene/media ACL. */
    public static function marker(array $source, string $visibility, string $kind, ?string $authorizedLabel = null, ?string $authorizedAvatar = null): ?array
    {
        if ($visibility==='hidden') return null;
        if (!in_array($visibility,['unknown','identified'],true)) throw new \InvalidArgumentException('INVALID_VISIBILITY');
        $p=self::position($source);
        if ($p['locationId']===null||($source['mode']??null)==='ball') return null;
        $key=$source['publicKey']??'';
        if (!is_string($key)||!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iD',$key)) throw new \InvalidArgumentException('INVALID_PUBLIC_KEY');
        $labels=['person'=>'Persona sconosciuta','pokemon'=>'Pokémon sconosciuto','presence'=>'Presenza sconosciuta'];
        if (!isset($labels[$kind])) throw new \InvalidArgumentException('INVALID_KIND');
        $out=['publicKey'=>$key,'visibility'=>$visibility,'x'=>$p['x'],'y'=>$p['y']];
        if ($visibility==='unknown') return $out+['anonymousKind'=>$kind,'label'=>$labels[$kind]];
        if ($authorizedLabel===null||$authorizedLabel==='') throw new \InvalidArgumentException('MISSING_PUBLIC_LABEL');
        $out['label']=$authorizedLabel;
        if ($authorizedAvatar!==null) $out['avatarUrl']=$authorizedAvatar;
        return $out;
    }
}
