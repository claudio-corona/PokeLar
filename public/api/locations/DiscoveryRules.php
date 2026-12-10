<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }


/** G1/G2 pure plans. Only authorized, successfully committed physical PG entry
 * may call discovery; a Pokémon or MAP consultation never does. */
final class DiscoveryRules {
    public static function onEntry(bool $authorizedEntry,bool $isPlayerPhysicalEntry,bool $published,bool $groupManualHidden,?bool $individualManualHidden):bool {
        return $authorizedEntry&&$isPlayerPhysicalEntry&&$published&&!($individualManualHidden??$groupManualHidden);
    }
    /** Clear visibility overrides only; preserve knowledge and masking. Explicit
     * identification materializes knowledge for the supplied current PG audience. */
    public static function groupVisibility(string $visibility,array $viewerRows,bool $presence):array {
        if(!in_array($visibility,$presence?['hidden','unknown','identified']:['hidden','identified'],true))throw new \InvalidArgumentException('INVALID_VISIBILITY');
        $out=[];foreach($viewerRows as $id=>$row){
            $row['visibility']=null;$row['anonymousKindOverride']=null;
            $row['manualHidden']=null;
            if($presence&&$visibility==='identified')$row['identityKnown']=true;
            $out[$id]=$row;
        }
        return ['defaultVisibility'=>$visibility,'manualHidden'=>!$presence&&$visibility==='hidden','viewers'=>$out];
    }
    /** G4: for still-present, conscious, outside Pokémon only. Caller handles
     * capture/recall/flee/KO, and checks prior behaviour/owner/context without teleport. */
    public static function afterBattle(?string $before,bool $stillOutside,bool $followPlausible):?string {
        if(!in_array($before,[null,'ball','follow','stay'],true))throw new \InvalidArgumentException('INVALID_MODE');
        if(!$stillOutside)return null; // No reconciliation of ball/flee/capture here.
        return $before==='follow'&&$followPlausible?'follow':'stay';
    }
}
