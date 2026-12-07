<?php
declare(strict_types=1);
namespace Pokelar\CombatPreparation;
/** Isolated request planner. No mutations, SQL or dispatch. Adapter must call canonical engine. */
final class FieldInput {
    public static function catalog(): array {
        return json_decode(file_get_contents(__DIR__.'/../field-catalog.json'),true,512,JSON_THROW_ON_ERROR);
    }
    public static function plan(array $input,array $teams,array $participants,bool $master): array {
        if (!$master) throw new \DomainException('Master richiesto');
        $id=$input['presetId']??null;
        $row=null;
        foreach(self::catalog() as $candidate) if($candidate['id']===$id || in_array($id,$candidate['aliases'],true)) {$row=$candidate;break;}
        if(!$row) throw new \DomainException('Preset non valido');
        $scope=$input['scope']??null;
        if(!in_array($scope,$row['scopes'],true)) throw new \DomainException('Ambito non valido');
        $rounds=$input['rounds']??null;
        if($rounds!==null&&(!is_int($rounds)||$rounds<1||$rounds>100)) throw new \DomainException('Durata non valida');
        $secret=$input['secret']??false;
        if(!is_bool($secret)) throw new \DomainException('Visibilità non valida');
        $team='';$key=null;
        if($scope==='team') {
            $team=$input['team']??null;
            if(!is_string($team)||$team===''||!in_array($team,$teams,true)) throw new \DomainException('Schieramento non valido');
        } elseif($scope==='participant') {
            $key=$input['participantKey']??null;
            $target=is_string($key)?($participants[$key]??null):null;
            if(!$target||empty($target['active'])) throw new \DomainException('Soggetto non attivo');
            $team=$target['team'];
            if($row['adapter']==='substitute'&&(empty($target['pokemonId'])||!empty($target['hasSubstitute']))) throw new \DomainException('Sostituto non disponibile');
        }
        $out=['presetId'=>$row['id'],'adapter'=>$row['adapter'],'scope'=>$scope,'team'=>$team,'participantKey'=>$key,'rounds'=>$rounds,'secret'=>$secret];
        if($row['adapter']==='visibility') {
            $penalty=$input['penalty']??null;
            if(!is_int($penalty)||$penalty<1||$penalty>6) throw new \DomainException('Penalità non valida');
            $out['penalty']=$penalty;
        }
        if($row['adapter']==='annotation') {
            $name=$input['annotation']??null;
            if(!is_string($name)||trim($name)===''||strlen($name)>120) throw new \DomainException('Annotazione non valida');
            $out['annotation']=trim($name);
        }
        return $out;
    }
    // Removal is a separate intent. Never synthesize a weather named "Nessuno".
    public static function clear(string $category,bool $master): array {
        if(!$master||!in_array($category,['Meteo','Terreno'],true)) throw new \DomainException('Rimozione non autorizzata');
        return ['adapter'=>'clear-singleton','category'=>$category];
    }
}
