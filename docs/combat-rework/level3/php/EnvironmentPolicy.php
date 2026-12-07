<?php
declare(strict_types=1);
namespace Pokelar\CombatPreparation;
/** Input activeTerrain must come from canonical engine, not raw effect names. */
final class EnvironmentPolicy {
    public static function rows(): array {return json_decode(file_get_contents(__DIR__.'/../environment-catalog.json'),true,512,JSON_THROW_ON_ERROR);}
    public static function splitLegacy(array $ids): array {
        $natural=[];$legacyTerrain=[];$unknown=[];
        $byId=array_column(self::rows(),null,'id');
        foreach($ids as $id){if(!is_string($id))continue;if(!isset($byId[$id])){$unknown[]=$id;continue;}if($byId[$id]['source']==='natural')$natural[]=$id;else $legacyTerrain[]=$id;}
        return ['natural'=>array_values(array_unique($natural)),'legacyTerrain'=>array_values(array_unique($legacyTerrain)),'unknown'=>array_values(array_unique($unknown))];
    }
    public static function allowed(array $natural,?string $activeTerrain,bool $master=false): array {
        $ids=self::splitLegacy($natural)['natural'];
        $out=[];foreach(self::rows() as $row) if($master || ($row['source']==='natural'&&in_array($row['id'],$ids,true)) || ($row['source']==='terrain'&&$row['id']===$activeTerrain))$out[]=$row['id'];
        return $out;
    }
    // Projection must already redact secret sources. Caller must decide visibility of active terrain.
    public static function choose(string $id,array $natural,?string $activeTerrain,bool $master): array {
        if(!in_array($id,self::allowed($natural,$activeTerrain,$master),true))throw new \DomainException('Ambiente non disponibile');
        return array_column(self::rows(),null,'id')[$id];
    }
}
