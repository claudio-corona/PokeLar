<?php
declare(strict_types=1);
namespace Pokelar\Locations;
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }

require_once __DIR__.'/../battle_moves_v6.php';

/** Candidate full-object schemas; PATCH adapters merge only allowlisted fields
 * from a trusted current snapshot before invoking this validator. */
final class ArchiveInput {
    public static function id(mixed $v,bool $nullable=false):?int {
        if($v===null&&$nullable)return null;
        if(!is_int($v)||$v<1||$v>9007199254740991)throw new \InvalidArgumentException('INVALID_ID');return $v;
    }
    private static function text(mixed $v,int $limit,bool $required=false):?string {
        if($v===null&&!$required)return null;
        if(!is_string($v)||!preg_match('//u',$v)||strlen($v)>$limit*4||preg_match('/[\x00]/',$v))throw new \InvalidArgumentException('INVALID_TEXT');
        $v=trim($v);if($required&&$v==='')throw new \InvalidArgumentException('REQUIRED_TEXT');
        if(preg_match_all('/./us',$v)>$limit)throw new \InvalidArgumentException('TEXT_TOO_LONG');return $v;
    }
    private static function flag(mixed $v):int {if(!is_bool($v))throw new \InvalidArgumentException('INVALID_BOOLEAN');return (int)$v;}
    private static function order(mixed $v):int{if(!is_int($v)||$v<-2147483648||$v>2147483647)throw new \InvalidArgumentException('INVALID_ORDER');return $v;}
    private static function pick(mixed $v,array $choices):string{if(!in_array($v,$choices,true))throw new \InvalidArgumentException('INVALID_ENUM');return $v;}
    private static function accessLevel(mixed $v):int{if(!is_int($v)||$v<0||$v>3)throw new \InvalidArgumentException('INVALID_ACCESS_LEVEL');return $v;}
    private static function fields(array $b,array $names):void{if(array_diff(array_keys($b),$names))throw new \InvalidArgumentException('UNEXPECTED_FIELD');}
    private static function point(array $b):array {
        $p=LocationRules::position(['locationId'=>self::id($b['locationId']??null),'mapId'=>self::id($b['mapId']??null,true),'x'=>$b['x']??null,'y'=>$b['y']??null]);
        return ['location_id'=>$p['locationId'],'map_id'=>$p['mapId'],'x'=>$p['x'],'y'=>$p['y']];
    }
    // COM-25: explicitly configured natural environment IDs, no inference
    // from names/categories or inheritance. Special terrain belongs to Battle.
    public static function battleEnvironments(mixed $v):?array {
        if($v===null)return null;
        if(!is_array($v)||!array_is_list($v)||count($v)>11||
            count($v)!==count(\pokelar_battle_v6_natural_ids($v)))
            throw new \InvalidArgumentException('INVALID_BATTLE_ENVIRONMENTS');
        return \pokelar_battle_v6_natural_ids($v);
    }
    public static function parse(string $kind,array $b):array {
        switch($kind){
            case 'location':
                self::fields($b,['name','publicName','category','parentId','description','masterNotes','coverAssetId','isPublished','isSecret','sortOrder','battleEnvironments']);
                $env=self::battleEnvironments($b['battleEnvironments']??null);
                return ['name'=>self::text($b['name']??null,160,true),'public_name'=>self::text($b['publicName']??null,160),'category'=>self::text($b['category']??null,80),'battle_environments_json'=>$env===null?null:json_encode($env,JSON_THROW_ON_ERROR),'parent_id'=>self::id($b['parentId']??null,true),'description'=>self::text($b['description']??null,16000),'master_notes'=>self::text($b['masterNotes']??null,16000),'cover_asset_id'=>self::id($b['coverAssetId']??null,true),'is_published'=>self::flag($b['isPublished']??false),'is_secret'=>self::flag($b['isSecret']??true),'sort_order'=>self::order($b['sortOrder']??0)];
            case 'map':
                self::fields($b,['locationId','name','assetId','defaultVisible','initialVisibility','sortOrder']);
                return ['location_id'=>self::id($b['locationId']??null),'name'=>self::text($b['name']??null,160,true),'asset_id'=>self::id($b['assetId']??null),'default_visible'=>self::flag($b['defaultVisible']??false),'initial_visibility'=>self::pick($b['initialVisibility']??'hidden',['full','partial','hidden']),'sort_order'=>self::order($b['sortOrder']??0)];
            case 'area':
                self::fields($b,['locationId','mapId','polygon','defaultVisible']);
                if(!is_array($b['polygon']??null))throw new \InvalidArgumentException('INVALID_POLYGON');
                foreach($b['polygon'] as $point){if(!is_array($point))throw new \InvalidArgumentException('INVALID_POINT');self::fields($point,['x','y']);}
                return ['location_id'=>self::id($b['locationId']??null),'map_id'=>self::id($b['mapId']??null),'polygon_json'=>json_encode(Geometry::polygon($b['polygon']),JSON_THROW_ON_ERROR),'default_visible'=>self::flag($b['defaultVisible']??false)];
            case 'poi':
                self::fields($b,['locationId','mapId','x','y','name','poiType','iconKey','description','masterNotes','stateLabel','defaultVisible','archiveDocumentId','itemId']);
                $icon=self::text($b['iconKey']??null,80);if($icon!==null&&!preg_match('/^[a-z0-9_-]+$/D',$icon))throw new \InvalidArgumentException('INVALID_ICON');
                return self::point($b)+['name'=>self::text($b['name']??null,160,true),'poi_type'=>self::text($b['poiType']??null,80),'icon_key'=>$icon,'description'=>self::text($b['description']??null,16000),'master_notes'=>self::text($b['masterNotes']??null,16000),'state_label'=>self::text($b['stateLabel']??null,120),'default_visible'=>self::flag($b['defaultVisible']??false),'archive_document_id'=>self::id($b['archiveDocumentId']??null,true),'item_id'=>self::id($b['itemId']??null,true)];
            case 'link':
                self::fields($b,['name','linkType','from','to','bidirectional','accessState','requirementsNote','defaultVisible','requiresMasterApproval','minAccessLevel']);
                $out=['name'=>self::text($b['name']??null,160,true),'link_type'=>self::text($b['linkType']??null,80),'is_bidirectional'=>self::flag($b['bidirectional']??true),'access_state'=>self::pick($b['accessState']??'blocked',['available','blocked']),'min_access_level'=>self::accessLevel($b['minAccessLevel']??0),'requirements_note'=>self::text($b['requirementsNote']??null,16000),'default_visible'=>self::flag($b['defaultVisible']??false),'requires_master_approval'=>self::flag($b['requiresMasterApproval']??true)];
                $ends=[];foreach(['from','to'] as $side){if(!is_array($b[$side]??null))throw new \InvalidArgumentException('INVALID_ENDPOINT');self::fields($b[$side],['locationId','mapId','x','y']);$ends[$side]=self::point($b[$side]);foreach($ends[$side] as $k=>$v)$out[$side.'_'.$k]=$v;}
                if($ends['from']===$ends['to'])throw new \InvalidArgumentException('IDENTICAL_ENDPOINTS');return $out;
            default:throw new \InvalidArgumentException('INVALID_RESOURCE');
        }
    }
    /** Rebuild editable fields from a trusted SQL row (never a raw player body). */
    public static function fromStored(string $kind,array $r):array {
        $ids=static fn($k)=>$r[$k]===null?null:(int)$r[$k];
        $coord=static fn($k)=>$r[$k]===null?null:(float)$r[$k];
        return match($kind){
            'location'=>['name'=>$r['name'],'publicName'=>$r['public_name'],'category'=>$r['category'],'battleEnvironments'=>($r['battle_environments_json']??null)===null?null:self::battleEnvironments(json_decode($r['battle_environments_json'],true,512,JSON_THROW_ON_ERROR)),'parentId'=>$ids('parent_id'),'description'=>$r['description'],'masterNotes'=>$r['master_notes'],'coverAssetId'=>$ids('cover_asset_id'),'isPublished'=>(bool)$r['is_published'],'isSecret'=>(bool)$r['is_secret'],'sortOrder'=>(int)$r['sort_order']],
            'map'=>['locationId'=>$ids('location_id'),'name'=>$r['name'],'assetId'=>$ids('asset_id'),'defaultVisible'=>(bool)$r['default_visible'],'initialVisibility'=>$r['initial_visibility'],'sortOrder'=>(int)$r['sort_order']],
            'area'=>['locationId'=>$ids('location_id'),'mapId'=>$ids('map_id'),'polygon'=>json_decode($r['polygon_json'],true,512,JSON_THROW_ON_ERROR),'defaultVisible'=>(bool)$r['default_visible']],
            'poi'=>['locationId'=>$ids('location_id'),'mapId'=>$ids('map_id'),'x'=>$coord('x'),'y'=>$coord('y'),'name'=>$r['name'],'poiType'=>$r['poi_type'],'iconKey'=>$r['icon_key'],'description'=>$r['description'],'masterNotes'=>$r['master_notes'],'stateLabel'=>$r['state_label'],'defaultVisible'=>(bool)$r['default_visible'],'archiveDocumentId'=>$ids('archive_document_id'),'itemId'=>$ids('item_id')],
            'link'=>['name'=>$r['name'],'linkType'=>$r['link_type'],'bidirectional'=>(bool)$r['is_bidirectional'],'accessState'=>$r['access_state'],'minAccessLevel'=>(int)($r['min_access_level']??0),'requirementsNote'=>$r['requirements_note'],'defaultVisible'=>(bool)$r['default_visible'],'requiresMasterApproval'=>(bool)$r['requires_master_approval'],'from'=>['locationId'=>$ids('from_location_id'),'mapId'=>$ids('from_map_id'),'x'=>$coord('from_x'),'y'=>$coord('from_y')],'to'=>['locationId'=>$ids('to_location_id'),'mapId'=>$ids('to_map_id'),'x'=>$coord('to_x'),'y'=>$coord('to_y')]],
            default=>throw new \InvalidArgumentException('INVALID_RESOURCE')
        };
    }
    public static function patch(string $kind,array $stored,array $patch):array {
        $base=self::fromStored($kind,$stored);self::fields($patch,array_keys($base));
        if($kind==='link')foreach(['from','to'] as $side)if(array_key_exists($side,$patch)){
            if(!is_array($patch[$side]))throw new \InvalidArgumentException('INVALID_ENDPOINT');
            self::fields($patch[$side],array_keys($base[$side]));$patch[$side]=array_replace($base[$side],$patch[$side]);
        }
        return self::parse($kind,array_replace($base,$patch));
    }
}
