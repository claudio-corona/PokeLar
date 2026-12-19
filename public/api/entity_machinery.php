<?php
declare(strict_types=1);
require_once __DIR__.'/progression.php';
require_once __DIR__.'/admin_routes.php';
// Adapted from Terminale-Silph 859f63e MachineryView and circuitEngine.
// Only pure evaluation and whitelisted provisional controls; no world writer.
function pokelar_machine_grid(mixed $g):?array{
    if($g===null)return null;
    if(!is_array($g)||array_diff(array_keys($g),['rows','cols','cells'])||!is_int($g['rows']??null)||!is_int($g['cols']??null)||$g['rows']<1||$g['cols']<1||$g['rows']>10||$g['cols']>10||
        !is_array($g['cells']??null)||!array_is_list($g['cells'])||count($g['cells'])>$g['rows']*$g['cols'])throw new DomainException('Griglia non valida.',400);
    $types=['empty','source','destination','elemental_cell','conductor','battery','resistor','switch','diverter','converter','accumulator','damaged','slot'];$energies=['standard','psico','fuoco','elettro'];$seen=[];$cells=[];
    foreach($g['cells'] as $c){
        if(!is_array($c)||array_diff(array_keys($c),['row','col','type','rotation','shape','energyType','energyAmount','requiredAmount','requiredType','convertToType','switchClosed','locked'])||
            !is_int($c['row']??null)||!is_int($c['col']??null)||$c['row']<0||$c['row']>=$g['rows']||$c['col']<0||$c['col']>=$g['cols']||
            !in_array($c['type']??null,$types,true)||!in_array($c['rotation']??null,[0,90,180,270],true))throw new DomainException('Cella non valida.',400);
        foreach(['energyType','requiredType','convertToType'] as $k)if(isset($c[$k])&&!in_array($c[$k],$energies,true))throw new DomainException('Energia non valida.',400);
        foreach(['energyAmount','requiredAmount'] as $k)if(isset($c[$k])&&(!is_int($c[$k])||$c[$k]<1||$c[$k]>200))throw new DomainException('Potenza non valida.',400);
        foreach(['switchClosed','locked'] as $k)if(isset($c[$k])&&!is_bool($c[$k]))throw new DomainException('Cella non valida.',400);
        if(isset($c['shape'])&&!in_array($c['shape'],['straight','corner','tee','cross'],true))throw new DomainException('Forma non valida.',400);
        $key=$c['row'].','.$c['col'];if(isset($seen[$key]))throw new DomainException('Cella duplicata.',400);$seen[$key]=true;$cells[]=$c;
    }return ['rows'=>$g['rows'],'cols'=>$g['cols'],'cells'=>$cells];
}
function pokelar_machine_config(mixed $raw):array{
    if(!is_array($raw)||array_diff(array_keys($raw),['elements','requiredStabilityMin','requiredStabilityMax','startupSequenceText','completionMessage','circuitGrid','backgroundImageUrl'])||
        !is_array($raw['elements']??null)||!array_is_list($raw['elements'])||count($raw['elements'])>30)throw new DomainException('Macchinario non valido.',400);
    $min=$raw['requiredStabilityMin']??40;$max=$raw['requiredStabilityMax']??60;
    if(!is_int($min)||!is_int($max)||$min<0||$max>100||$min>$max)throw new DomainException('Stabilità non valida.',400);
    $elements=[];$known=[];
    foreach($raw['elements'] as $v){
        if(!is_array($v)||array_diff(array_keys($v),['id','type','label','displayText','linkedKnobId','requiresElementIds','requiredForStart','itemId','x','y','width','height'])||
            !is_string($v['id']??null)||!preg_match('/^[A-Za-z0-9_-]{1,48}$/D',$v['id'])||isset($known[$v['id']])||
            !in_array($v['type']??null,['button','lever','knob','display','gauge','item_slot','circuit_grid','stability_meter'],true)||
            !is_string($v['label']??null)||mb_strlen($v['label'])>120)throw new DomainException('Controllo non valido.',400);
        $v+=['displayText'=>'','linkedKnobId'=>null,'requiresElementIds'=>[],'requiredForStart'=>false,'itemId'=>null];
        if(!is_string($v['displayText'])||mb_strlen($v['displayText'])>1000||!is_array($v['requiresElementIds'])||!array_is_list($v['requiresElementIds'])||
            array_filter($v['requiresElementIds'],fn($id)=>!is_string($id))||count(array_unique($v['requiresElementIds']))!==count($v['requiresElementIds'])||
            !is_bool($v['requiredForStart'])||($v['requiredForStart']&&$v['type']!=='lever')||
            ($v['requiresElementIds']&&!in_array($v['type'],['lever','button'],true))||($v['linkedKnobId']!==null&&(!is_string($v['linkedKnobId'])||!in_array($v['type'],['gauge','stability_meter'],true)))||
            ($v['type']==='item_slot'?(!is_int($v['itemId'])||$v['itemId']<1):$v['itemId']!==null))throw new DomainException('Collegamento controllo non valido.',400);
        $geometry=array_intersect_key($v,array_flip(['x','y','width','height']));
        if($geometry){
            if(count($geometry)!==4)throw new DomainException('Geometria incompleta.',400);
            foreach($geometry as $n)if((!is_int($n)&&!is_float($n))||!is_finite((float)$n)||$n<0||$n>100)throw new DomainException('Coordinate non valide.',400);
            if($v['width']<8||$v['height']<8||$v['x']+$v['width']>100.00001||$v['y']+$v['height']>100.00001)throw new DomainException('Controllo fuori dal pannello.',400);
        }
        $known[$v['id']]=$v['type'];$elements[]=$v;
    }
    foreach($elements as $v){
        if($v['linkedKnobId']!==null&&($known[$v['linkedKnobId']]??null)!=='knob')throw new DomainException('Manopola non disponibile.',400);
        foreach($v['requiresElementIds'] as $id)if(!isset($known[$id])||$id===$v['id']||
            ($v['type']==='button'?!in_array($known[$id],['knob','gauge','stability_meter','circuit_grid','item_slot','lever'],true):$known[$id]==='lever'))throw new DomainException('Prerequisito non valido.',400);
    }
    $grid=pokelar_machine_grid($raw['circuitGrid']??null);
    if(in_array('circuit_grid',$known,true)&&$grid===null)throw new DomainException('Configura la griglia.',400);
    $text=[];foreach(['startupSequenceText','completionMessage'] as $k){$v=$raw[$k]??'';if(!is_string($v)||mb_strlen($v)>1000)throw new DomainException('Testo non valido.',400);$text[$k]=$v;}
    $background=$raw['backgroundImageUrl']??null;
    if($background!==null&&(!is_string($background)||!preg_match('~^/api/media/asset/[1-9][0-9]*$~D',$background)))throw new DomainException('Sfondo non valido: carica un’immagine protetta.',400);
    return ['backgroundImageUrl'=>$background,'elements'=>$elements,'requiredStabilityMin'=>$min,'requiredStabilityMax'=>$max,'circuitGrid'=>$grid]+$text;
}
function pokelar_machine_ports(array $c):array{
    $t=$c['type'];if(in_array($t,['empty','damaged','slot','elemental_cell'],true)||($t==='switch'&&($c['switchClosed']??true)===false))return [];
    if(in_array($t,['source','destination'],true))return [0,1,2,3];
    $shape=$c['shape']??null;
    $ports=match(true){
        $t==='diverter'=>[0,1],$t==='switch'=>[0,2],$shape==='corner'=>[0,1],$shape==='tee'=>[0,1,2],
        $shape==='cross'||($shape===null&&in_array($t,['accumulator','battery','converter','resistor'],true))=>[0,1,2,3],default=>[0,2]};
    return array_map(fn($p)=>($p+intdiv($c['rotation'],90))%4,$ports);
}
function pokelar_machine_circuit(array $grid,array $overrides):array{
    $cells=[];$states=[];$queue=[];$bestFlows=[];$delta=[[-1,0],[0,1],[1,0],[0,-1]];
    // Same flow provenance as the client: each physical booster adds power once.
    $enqueue=function(string $key,int $power,string $type,array $used)use(&$queue,&$bestFlows):void{
        $flowKey=$key.'|'.$type.'|'.implode(';',$used);
        if(($bestFlows[$flowKey]??-1)>=$power)return;
        $bestFlows[$flowKey]=$power;$queue[]=[$key,$power,$type,$used];
    };
    foreach($grid['cells'] as $c){$key=$c['row'].','.$c['col'];$ov=$overrides[$key]??[];
        if(!is_array($ov)||array_diff(array_keys($ov),['rotation','switchClosed'])||(!empty($c['locked'])&&$ov)||
            (isset($ov['rotation'])&&!in_array($ov['rotation'],[0,90,180,270],true))||
            (isset($ov['switchClosed'])&&($c['type']!=='switch'||!is_bool($ov['switchClosed']))))throw new DomainException('Controllo circuito non valido.',400);
        $c=array_replace($c,$ov);$cells[$key]=$c;$source=$c['type']==='source';$power=$source?($c['energyAmount']??100):0;$type=$c['energyType']??'standard';
        $states[$key]=['power'=>$power,'type'=>$type,'ports'=>pokelar_machine_ports($c),'energized'=>$source];
        if($source)$enqueue($key,$power,$type,[]);
    }
    if(array_diff(array_keys($overrides),array_keys($cells)))throw new DomainException('Cella non disponibile.',400);
    for($i=0;$i<count($queue)&&$i<2000;$i++){
        [$key,$power,$type,$used]=$queue[$i];$c=$cells[$key];if($c['type']==='destination')continue;
        if($c['type']==='converter')$type=$c['convertToType']??$type;
        elseif($c['type']==='resistor')$power=max(10,$power-20);
        elseif(in_array($c['type'],['battery','accumulator'],true)&&!in_array($key,$used,true)){
            $power=min(200,$power+25);$used[]=$key;sort($used,SORT_STRING);
        }
        foreach($states[$key]['ports'] as $port){
            [$dr,$dc]=$delta[$port];$n=($c['row']+$dr).','.($c['col']+$dc);
            if(!isset($cells[$n])||in_array($cells[$n]['type'],['source','slot','elemental_cell'],true)||!in_array(($port+2)%4,$states[$n]['ports'],true))continue;
            $req=$cells[$n]['type']==='destination'?($cells[$n]['requiredType']??null):null;
            $specific=$req!==null&&$req!=='standard';
            $incomingMatches=!$specific||$type===$req;$storedMatches=!$specific||$states[$n]['type']===$req;
            if(!$states[$n]['energized']||($incomingMatches&&!$storedMatches)||($incomingMatches===$storedMatches&&$states[$n]['power']<$power)){
                $states[$n]['power']=$power;$states[$n]['type']=$type;$states[$n]['energized']=true;
            }
            if($cells[$n]['type']!=='destination')$enqueue($n,$power,$type,$used);
        }
    }
    $total=0;$satisfied=0;foreach($cells as $key=>$c)if($c['type']==='destination'){
        $total++;$req=$c['requiredType']??'standard';if($states[$key]['energized']&&$states[$key]['power']>=($c['requiredAmount']??40)&&($req==='standard'||$states[$key]['type']===$req))$satisfied++;
    }
    return ['total'=>$total,'satisfied'=>$satisfied,'success'=>$i>=count($queue)&&$total>0&&$total===$satisfied];
}
function pokelar_machine_evaluate(array $c,array $values,array $overrides,?int $itemId,int $quantity,array $installed=[]):array{
    $els=array_column($c['elements'],null,'id');if(array_diff(array_keys($values),array_keys($els)))throw new DomainException('Controllo non disponibile.',400);
    $first=null;foreach($els as $id=>$v)if($v['type']==='knob'){$first=$id;break;}
    $operational=[];$used=0;$slots=[];
    $circuit=$c['circuitGrid']===null?null:pokelar_machine_circuit($c['circuitGrid'],$overrides);
    if($c['circuitGrid']===null&&$overrides)throw new DomainException('Griglia non disponibile.',400);
    foreach($els as $id=>$v){
        $type=$v['type'];$value=$values[$id]??null;
        if(in_array($type,['lever','button','item_slot'],true)){
            if($value!==null&&!is_bool($value))throw new DomainException('Controllo non valido.',400);
        }elseif($type==='knob'){
            if($value!==null&&(!is_int($value)||$value<0||$value>100))throw new DomainException('Manopola non valida.',400);
        }elseif($value!==null)throw new DomainException('Controllo di sola lettura.',400);
        $operational[$id]=match($type){
            'knob'=>($value??35)>=$c['requiredStabilityMin']&&($value??35)<=$c['requiredStabilityMax'],
            'gauge','stability_meter'=>($v['linkedKnobId']??$first)!==null&&($values[$v['linkedKnobId']??$first]??35)>=$c['requiredStabilityMin']&&($values[$v['linkedKnobId']??$first]??35)<=$c['requiredStabilityMax'],
            'item_slot'=>isset($installed[$id])?$installed[$id]===$v['itemId']:$value===true&&$itemId===$v['itemId'],
            'circuit_grid'=>$circuit['success']??false,
            'lever','button'=>$value===true,default=>true};
        if($type==='item_slot'&&!isset($installed[$id])&&$value===true){if(!$operational[$id])throw new DomainException('Componente incompatibile.',409);$used++;$slots[]=$id;}
    }
    if($used!==$quantity)throw new DomainException('Le unità innestate devono coincidere con la riserva reale.',409);
    foreach($els as $id=>$v)if($v['type']==='lever'&&$operational[$id])foreach($v['requiresElementIds'] as $req)if(!$operational[$req])$operational[$id]=false;
    foreach($els as $id=>$v)if($v['type']==='button'&&$operational[$id])foreach($v['requiresElementIds'] as $req)if(!$operational[$req])$operational[$id]=false;
    $success=true;$start=false;foreach($els as $id=>$v){
        if($v['type']==='button'&&$operational[$id])$start=true;
        if(($v['requiredForStart']||in_array($v['type'],['knob','stability_meter','circuit_grid','item_slot'],true))&&!$operational[$id])$success=false;
    }
    return ['outcome'=>$success&&$start?'success':'failure','operational'=>$operational,'circuit'=>$circuit,'slots'=>$slots];
}
function pokelar_machine_prepare_operation(PDO $pdo,string $scope,array $e,array $a,array $body):?array{
    $config=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);
    $raw=$config['machinery']??null;
    if($a['mode']!=='simple'||!in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true)){
        if(isset($body['machineValues'])||isset($body['circuitOverrides']))throw new DomainException('Controlli non previsti.',400);return null;
    }
    if($raw===null){if(isset($body['machineValues'])||isset($body['circuitOverrides']))throw new DomainException('Macchinario non configurato.',400);return null;}
    if($e['category']!=='machine'||$a['mode']!=='simple'||!in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true))throw new DomainException('Usa i controlli del macchinario.',403);
    if(!is_array($body['machineValues']??null)||!is_array($body['circuitOverrides']??[]))throw new DomainException('Controlli mancanti.',400);
    return pokelar_machine_evaluate(pokelar_machine_config($raw),$body['machineValues'],$body['circuitOverrides']??[],$a['itemId'],$a['quantity'],pokelar_machine_installed($pdo,$scope,(int)$e['id']));
}

function pokelar_machine_installed(PDO $pdo,string $scope,int $id):array{
    if(!pokelar_table_exists($pdo,'entity_machine_installed'))return [];
    $q=$pdo->prepare('SELECT slot_id,item_id FROM entity_machine_installed WHERE campaign_id=? AND entity_id=?');$q->execute([$scope,$id]);$out=[];
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $r)$out[$r['slot_id']]=(int)$r['item_id'];return $out;
}
// Keep the existing single-stock reservation, deriving remaining units from
// the physical slots. No virtual item balance or automatic installation.
function pokelar_machine_interaction(PDO $pdo,string $scope,array $e,array $a):array{
    if($e['category']!=='machine'||$a['mode']!=='simple'||!in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true))return $a;
    $raw=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR)['machinery']??null;if(!$raw)return $a;
    $slots=array_values(array_filter($raw['elements'],fn($v)=>$v['type']==='item_slot'));
    if(!$slots)return $a;
    $ids=array_values(array_unique(array_column($slots,'itemId')));
    if(count($ids)!==1||($a['itemId']!==null&&$a['itemId']!==$ids[0]))throw new DomainException('Configurazione componenti da verificare.',409);
    $installed=pokelar_machine_installed($pdo,$scope,(int)$e['id']);$missing=0;
    foreach($slots as $slot){if(!isset($installed[$slot['id']]))$missing++;elseif($installed[$slot['id']]!==$slot['itemId'])throw new DomainException('Slot installato incompatibile.',409);}
    $a['itemId']=$missing?$ids[0]:null;$a['quantity']=$missing;return $a;
}
function pokelar_machine_preserve_slots(PDO $pdo,string $scope,int $id,array $config):void{
    $installed=pokelar_machine_installed($pdo,$scope,$id);if(!$installed)return;
    $slots=array_column($config['machinery']['elements']??[],null,'id');
    foreach($installed as $key=>$item)if(($slots[$key]['type']??null)!=='item_slot'||($slots[$key]['itemId']??null)!==$item)
        throw new DomainException('Rimuovi prima il componente installato.',409);
}
function pokelar_machine_install(PDO $pdo,array $ctx,array $r,array $e,array $item):void{
    $scope=$ctx['campaignId'];if(!pokelar_table_exists($pdo,'entity_machine_installed')||$e['category']!=='machine')throw new DomainException('Installazione non disponibile.',409);
    $result=json_decode($r['result_json']??'null',true,512,JSON_THROW_ON_ERROR);$slots=$result['slots']??[];
    if(!$slots||count($slots)!==(int)$r['reserved_quantity']||($result['outcome']??null)!=='success'||pokelar_catalog_mega_equipment($pdo,(int)$item['catalog_id'],$item['item_name'],$scope))throw new DomainException('Installazione non autorizzata.',409);
    $installed=pokelar_machine_installed($pdo,$scope,(int)$e['id']);
    $config=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);$defs=array_column($config['machinery']['elements']??[],null,'id');
    foreach($slots as $id)if(isset($installed[$id])||($defs[$id]['type']??null)!=='item_slot'||($defs[$id]['itemId']??null)!==(int)$item['catalog_id'])throw new DomainException('Slot cambiato.',409);
    // Canonical stock writer: temporarily remove ONLY this reservation
    // inside the same atomic transaction; other reservations stay protected.
    if(pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope)!==(int)$r['reserved_quantity'])throw new DomainException('Altre unità sono riservate: usa una riga libera.',409);
    $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,(int)$r['trainer_id'],true);
    if((int)(pokelar_progression_state($owner)['megaDevice']??0)===(int)$item['id'])throw new DomainException('Componente Mega non installabile.',409);
    $actor=['role'=>'master','id'=>$ctx['userId'],'email'=>''];
    $snapshot=array_intersect_key($item,array_flip(['item_id','item_name','category','description','image_url','section']));
    $pdo->exec('SAVEPOINT r04_component_install');
    try{
        $pdo->prepare("UPDATE entity_operations SET status='applied' WHERE campaign_id=? AND id=?")->execute([$scope,$r['id']]);
        $left=(int)$item['quantity']-(int)$r['reserved_quantity'];
        [$status,$payload]=pokelar_admin_roster_service($pdo,$actor,$left===0?'DELETE':'PATCH','/admin/inventory/'.$item['id'],$left===0?[]:['quantity'=>$left],$scope);
        if($status>=400)throw new DomainException($payload['error']??'Componente non trasferibile.',409);
        $q=$pdo->prepare('INSERT INTO entity_machine_installed(campaign_id,entity_id,slot_id,item_id,item_json,operation_id) VALUES(?,?,?,?,?,?)');
        foreach($slots as $id)$q->execute([$scope,$e['id'],$id,$item['catalog_id'],pokelar_entity_json($snapshot),$r['id']]);
        $pdo->prepare('UPDATE entity_instances SET revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$scope,$e['id']]);
        $pdo->exec('RELEASE SAVEPOINT r04_component_install');
    }catch(Throwable $x){$pdo->exec('ROLLBACK TO SAVEPOINT r04_component_install');$pdo->exec('RELEASE SAVEPOINT r04_component_install');throw $x;}
}
function pokelar_machine_remove(PDO $pdo,array $ctx,array $b):array{
    $scope=$ctx['campaignId'];if(!pokelar_table_exists($pdo,'entity_machine_installed')||
        array_diff(array_keys($b),['action','id','expectedRevision','slotId','recipientTrainerId'])||
        !is_string($b['slotId']??null))throw new DomainException('Rimozione non valida.',400);
    $id=pokelar_entity_id($b['id']??null);$tid=pokelar_entity_id($b['recipientTrainerId']??null);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);pokelar_entity_revision($e,$b);
    if($e['category']!=='machine'||$e['poi_id']===null)throw new DomainException('Macchinario non collocato.',409);
    $q=$pdo->prepare('SELECT * FROM entity_machine_installed WHERE campaign_id=? AND entity_id=? AND slot_id=? FOR UPDATE');
    $q->execute([$scope,$id,$b['slotId']]);$r=$q->fetch(PDO::FETCH_ASSOC);if(!$r)throw new DomainException('Componente non installato.',409);
    $owner=pokelar_cam_admin_trainer_guard($pdo,$scope,$tid,true);if($owner['trainer_type']!=='PG'||$owner['is_archived'])throw new DomainException('Destinatario non disponibile.',409);
    $q=$pdo->prepare('SELECT 1 FROM location_positions pos JOIN location_pois p ON p.location_id=pos.location_id AND p.campaign_id=pos.campaign_id WHERE pos.campaign_id=? AND pos.trainer_id=? AND p.id=?');
    $q->execute([$scope,$tid,$e['poi_id']]);if(!$q->fetchColumn())throw new DomainException('Destinatario non presente.',409);
    $q=$pdo->prepare("SELECT 1 FROM battle_encounters e JOIN battle_memberships m ON m.battle_id=e.id WHERE e.campaign_id=? AND m.trainer_id=? AND e.status IN ('active','paused') LIMIT 1");$q->execute([$scope,$tid]);if($q->fetchColumn())throw new DomainException('Destinatario in battaglia.',409);
    $item=json_decode($r['item_json'],true,512,JSON_THROW_ON_ERROR);
    if((int)$item['item_id']!==(int)$r['item_id'])throw new DomainException('Componente da verificare.',409);
    pokelar_append_inventory($pdo,$tid,$item,1,$item['section'],null,$scope);
    $pdo->prepare('DELETE FROM entity_machine_installed WHERE campaign_id=? AND entity_id=? AND slot_id=?')->execute([$scope,$id,$b['slotId']]);
    $pdo->prepare('UPDATE entity_instances SET revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$scope,$id]);
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'entity.component.remove','entity',(string)$id,['slot'=>$b['slotId'],'recipient'=>$tid]);
    return ['ok'=>true,'id'=>$id];
}

// Dedicated private media kind; never inherit public item/location permissions.
function pokelar_machine_media(PDO $pdo,array $ctx,int $id):?array{
    $q=$pdo->prepare("SELECT id,asset_type,mime_type,original_filename,storage_path FROM media_assets WHERE id=? AND campaign_id=? AND asset_type='machinery_image'");
    $q->execute([$id,$ctx['campaignId']]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r||!str_starts_with($r['storage_path'],'machinery/'))return null;
    $q=$pdo->prepare('SELECT asset_type,campaign_id FROM media_assets WHERE BINARY storage_path=?');$q->execute([$r['storage_path']]);
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $alias)if($alias['asset_type']!=='machinery_image'||$alias['campaign_id']!==$ctx['campaignId'])return null;
    $q=$pdo->prepare('SELECT 1 FROM archive_documents WHERE BINARY storage_path=? LIMIT 1');$q->execute([$r['storage_path']]);if($q->fetchColumn())return null;
    if($ctx['role']==='master')return $r;
    if(empty($ctx['trainerId'])||!pokelar_entity_operations_ready($pdo))return null;
    $runtime=new \Pokelar\Locations\Runtime($pdo,$ctx);
    $q=$pdo->prepare("SELECT * FROM entity_instances WHERE campaign_id=? AND category='machine' AND poi_id IS NOT NULL");$q->execute([$ctx['campaignId']]);
    foreach($q->fetchAll(PDO::FETCH_ASSOC) as $e){
        $c=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);
        if(($c['machinery']['backgroundImageUrl']??null)!=='/api/media/asset/'.$id)continue;
        foreach(pokelar_entity_interactions($e) as $a){
            if($a['mode']!=='simple'||!in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true)||!pokelar_entity_interaction_level($pdo,$ctx,$a))continue;
            try{$runtime->interactionPresence((int)$e['poi_id']);return $r;}catch(\Pokelar\Locations\ApiProblem|DomainException){continue;}
        }
    }
    return null;
}
function pokelar_machine_background_guard(PDO $pdo,string $scope,array $config):void{
    $url=$config['machinery']['backgroundImageUrl']??null;if($url===null)return;
    $id=filter_var(substr($url,strrpos($url,'/')+1),FILTER_VALIDATE_INT,['options'=>['min_range'=>1]]);
    if($id===false||!pokelar_machine_media($pdo,['campaignId'=>$scope,'role'=>'master'],$id))throw new DomainException('Immagine del macchinario non disponibile nella campagna.',400);
}
