<?php
declare(strict_types=1);
require_once __DIR__.'/activity_will.php';
require_once __DIR__.'/campaign_entities.php';
require_once __DIR__.'/master_private_workspace.php';
require_once __DIR__.'/entity_terminals.php';
require_once __DIR__.'/entity_machinery.php';
require_once __DIR__.'/entity_puzzles.php';
require_once __DIR__.'/entity_module_adapter.php';
require_once __DIR__.'/campaign_activity_repair_guard.php';
function pokelar_entity_operations_ready(PDO $pdo):bool{
    return pokelar_entities_ready($pdo)&&pokelar_device_ready($pdo)&&pokelar_table_exists($pdo,'entity_operations');
}
function pokelar_entity_operations_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R04 explicit offline approval required');
    pokelar_entities_install($pdo,true);
    $applied=[];
    if(!pokelar_table_exists($pdo,'entity_operations')){
        $sql=file_get_contents(__DIR__.'/../../database/migrations/entities/02_operations.sql');
        if($sql===false)throw new RuntimeException('Missing operation schema');
        $pdo->exec($sql);$applied[]='entity_operations';
    }
    pokelar_cam_assert_col($pdo,'entity_operations','campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    pokelar_cam_assert_col($pdo,'entity_operations','entity_id','bigint unsigned',false);
    pokelar_cam_schema_fk($pdo,'entity_operations','fk_entity_op_instance',['campaign_id','entity_id'],'entity_instances',['campaign_id','id'],$applied);
    pokelar_cam_schema_index($pdo,'entity_operations','uq_entity_operation_request',['campaign_id','trainer_id','request_key'],true,$applied);
    pokelar_cam_schema_index($pdo,'entity_operations','uq_entity_operation_open',['campaign_id','open_key'],true,$applied);
    return $applied;
}
function pokelar_entity_interaction_config(mixed $raw):array{
    if(!is_array($raw)||!array_is_list($raw)||count($raw)>6)throw new DomainException('Interazioni non valide.',400);
    $out=[];$seen=[];
    foreach($raw as $a){
        if(!is_array($a)||array_diff(array_keys($a),['type','label','mode','limit','level','pool','difficulty','itemId','quantity','subject','puzzles','skill','attribute']))throw new DomainException('Interazione non valida.',400);
        $type=$a['type']??null;$mode=$a['mode']??null;$label=$a['label']??null;$limit=$a['limit']??null;$level=$a['level']??1;
        $pool=$a['pool']??null;$difficulty=$a['difficulty']??null;$item=$a['itemId']??null;$qty=$a['quantity']??($item===null?0:1);$subject=$a['subject']??'trainer';
        if(!in_array($type,['ACCESS','REPAIR','SCAN','TRACE','NERO','PORYGON'],true)||isset($seen[$type])||!in_array($mode,['simple','test','minigame'],true)||
            !is_string($label)||trim($label)===''||mb_strlen($label)>160||
            ($limit!==null&&(!is_int($limit)||$limit<1||$limit>1000))||!is_int($level)||$level<1||$level>3||($type==='PORYGON'&&$level!==1)||
            ($mode==='test'&&(($type!=='PORYGON'||$pool!==null)&&(!is_int($pool)||$pool<1||$pool>50)||!is_int($difficulty)||$difficulty<1||$difficulty>50))||
            ($mode!=='test'&&($pool!==null||$difficulty!==null))||
            ($item!==null&&(!is_int($item)||$item<1||!is_int($qty)||$qty<1||$qty>100))||
            ($item===null&&$qty!==0)||!in_array($subject,['trainer','physical'],true)||($subject==='physical'&&$type!=='ACCESS'))
            throw new DomainException('Parametri interazione non validi.',400);
        $puzzles=$mode==='minigame'&&isset($a['puzzles'])?pokelar_puzzle_config($a['puzzles']):[];
        if($mode!=='minigame'&&!empty($a['puzzles']))throw new DomainException('Minigiochi non previsti.',400);
        $attribute=null;
        if($type==='PORYGON'){
            // Old PORYGON test configs used a fixed pool. Read them with the
            // default Intuito + Allerta, never using the old fixed number.
            $pool=null;
            $skill=$mode==='test'?($a['skill']??'alert'):null;
            $attribute=$mode==='test'?($a['attribute']??'ins'):null;
            if($skill!==null&&!in_array($skill,pokelar_progression_skill_keys(true),true))throw new DomainException('Skill Pokémon non valida.',400);
            if($attribute!==null&&(!is_string($attribute)||!array_key_exists($attribute,pokelar_entity_pokemon_attributes())))throw new DomainException('Attributo Pokémon non valido.',400);
        }else{
            if(isset($a['attribute']))throw new DomainException('Attributo non previsto.',400);
            $skill=$type==='ACCESS'?null:($a['skill']??($type==='REPAIR'?'crafts':'alert'));
            if($skill!==null&&!in_array($skill,pokelar_progression_skill_keys(false),true))throw new DomainException('Skill allenatore non valida.',400);
        }
        $seen[$type]=true;$out[]=['type'=>$type,'label'=>trim($label),'mode'=>$mode,'limit'=>$limit,'level'=>$level,'pool'=>$pool,'difficulty'=>$difficulty,'itemId'=>$item,'quantity'=>$qty,'subject'=>$subject,...($skill!==null?['skill'=>$skill]:[]),...($attribute!==null?['attribute'=>$attribute]:[]),...($puzzles?['puzzles'=>$puzzles]:[])];
    }return $out;
}
function pokelar_entity_interaction_category(string $category,string $type):bool{
    return match($type){'ACCESS','TRACE','PORYGON'=>true,'REPAIR'=>$category==='machine','SCAN'=>$category==='other','NERO'=>in_array($category,['door','terminal'],true),default=>false};
}
function pokelar_entity_interactions(array $e):array{
    $c=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);
    return array_values(array_filter(pokelar_entity_interaction_config($c['interactions']??[]),fn($a)=>pokelar_entity_interaction_category($e['category'],$a['type'])));
}
function pokelar_entity_interaction_level(PDO $pdo,array $ctx,array $a):bool{
    $tid=(int)$ctx['trainerId'];$scope=$ctx['campaignId'];
    if(!pokelar_device_powered($pdo,$tid,$scope))return false;
    $level=pokelar_entity_module_level($pdo,$tid,$scope,$a['type']);
    return $level >= $a['level']&&($a['type']!=='PORYGON'||!isset($a['rollPokemonId'])||
        in_array($a['rollPokemonId'],pokelar_entity_hosted_porygon_ids($pdo,$tid,$scope),true));
}
function pokelar_entity_visible_actions(PDO $pdo,array $ctx,array $e):array{
    if(!pokelar_entity_operations_ready($pdo))return [];
    $out=[];$scope=$ctx['campaignId'];$tid=(int)$ctx['trainerId'];
    foreach(pokelar_entity_interactions($e) as $a){
        if(($a['mode']==='minigame'&&empty($a['puzzles']))||!pokelar_entity_interaction_level($pdo,$ctx,$a))continue;
        try{$a=pokelar_machine_interaction($pdo,$scope,$e,$a);}catch(DomainException){continue;}
        $public=array_intersect_key($a,array_flip(['type','label','mode','subject','quantity']));
        if($a['mode']==='test'){
            if($a['type']==='PORYGON'){
                $options=pokelar_entity_porygon_rolls($pdo,$a,$tid,$scope);
                if(!$options)continue;
                $public+=['pool'=>$options[0]['pool'],'formula'=>$options[0]['formula'],'pokemonOptions'=>$options];
            }else{
                $public+=pokelar_entity_test_roll($pdo,$a,$tid,$scope,$sheet);
                if($public['pool']<1)continue;
            }
        }
        if($e['category']==='terminal')$public['subject']='trainer';
        if($a['itemId']!==null){
            $public['components']=[];
            $rows=pokelar_entity_op_query($pdo,'SELECT id,item_name,quantity FROM trainer_inventory WHERE trainer_id=? AND item_id=? ORDER BY id',[$tid,$a['itemId']]);
            foreach($rows as $r){
                if(!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$a['itemId']))continue;
                $free=(int)$r['quantity']-pokelar_inventory_reserved($pdo,(int)$r['id'],0,$scope);
                if($free>=$a['quantity'])$public['components'][]=['id'=>(int)$r['id'],'name'=>$r['item_name'],'free'=>$free];
            }
        }
        if($e['category']==='machine'&&in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true)&&$a['mode']==='simple'){
            $c=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);if(isset($c['machinery']))$public['machinery']=pokelar_machine_config($c['machinery'])+['installed'=>pokelar_machine_installed($pdo,$scope,(int)$e['id'])];
        }
        $out[]=$public;
    }return $out;
}
// Availability hints for already-visible machines in Luoghi. Keep these
// separate from executable actions: never project controls or puzzle specs
// when the existing module/presence authorization has not granted them.
function pokelar_entity_machine_availability(PDO $pdo,array $ctx,array $e,array $actions):array{
    if($e['category']!=='machine')return [];
    $config=json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR);
    $state=pokelar_entity_state('machine',json_decode($e['state_json'],true,512,JSON_THROW_ON_ERROR));
    $configured=pokelar_entity_interactions($e);
    $panelActions=array_values(array_filter($configured,fn($a)=>$a['mode']==='simple'&&in_array($a['type'],['ACCESS','REPAIR','PORYGON'],true)));
    $reason=function(array $a)use($pdo,$ctx):string{
        if(!pokelar_entity_operations_ready($pdo))return 'Interazioni non disponibili.';
        if(!pokelar_device_powered($pdo,(int)$ctx['trainerId'],$ctx['campaignId']))return 'PokéLar non alimentato.';
        if(!pokelar_entity_interaction_level($pdo,$ctx,$a))return match($a['type']){'ACCESS'=>'Richiede ACCESS LV '.$a['level'].'.','PORYGON'=>'Richiede Porygon nel PokéLar.',default=>'Richiede modulo '.$a['type'].' LV '.$a['level'].'.'};
        if($a['mode']==='minigame'&&empty($a['puzzles']))return 'Interazione non configurata completamente.';
        return 'Interazione non disponibile. Rivolgiti al Master.';
    };
    $out=[];
    if(!array_filter($actions,fn($a)=>isset($a['machinery']))){
        if(empty($config['machinery']['elements']))$out['panelReason']='Pannello di controllo non configurato.';
        elseif(!$panelActions)$out['panelReason']='Nessuna interazione semplice associata ai controlli del macchinario.';
        else $out['panelReason']=implode(' ',array_unique(array_map($reason,$panelActions)));
    }
    if($state['integrity']!=='intact'&&!array_filter($actions,fn($a)=>$a['type']==='REPAIR')){
        $repair=array_column($configured,null,'type')['REPAIR']??null;
        $out['repairReason']=$repair?$reason($repair):'Riparazione non configurata.';
    }
    return $out;
}
function pokelar_entity_op_query(PDO $pdo,string $sql,array $args):array{
    $q=$pdo->prepare($sql);$q->execute($args);return $q->fetchAll(PDO::FETCH_ASSOC);
}
function pokelar_entity_op_actor(PDO $pdo,string $scope,int $tid,string $uid):array{
    $rows=pokelar_entity_op_query($pdo,"SELECT u.auth_revision,m.revision,c.lifecycle_revision FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id JOIN campaign_config c ON c.id=m.campaign_id JOIN trainers t ON t.id=m.trainer_id AND t.campaign_id=m.campaign_id WHERE m.campaign_id=? AND m.user_id=? AND m.trainer_id=? AND m.campaign_role='trainer' AND m.status='active' AND u.status='active' AND c.status='active' AND t.trainer_type='PG' AND t.is_archived=0",[$scope,$uid,$tid]);
    if(count($rows)!==1)throw new DomainException('Operazione non disponibile.',403);
    $r=$rows[0];return ['campaignId'=>$scope,'role'=>'trainer','trainerId'=>(string)$tid,'userId'=>$uid,'revision'=>$r['auth_revision'].':'.$r['revision'].':'.$r['lifecycle_revision'],'write'=>true];
}
function pokelar_entity_op_stock(PDO $pdo,string $scope,int $tid,int $stock,array $a):array{
    pokelar_lock_trainer_inventory($pdo,$tid,$scope);
    pokelar_cam_inventory_guard($pdo,$tid,$stock,$scope);
    $item=pokelar_locked_use_item($pdo,$tid,$stock,$scope);
    // Initial component adapter accepts only ordinary units. Dosed/serialized
    // and permanent installation are handled in the terminal/machine phase.
    if(!$item||(int)$item['catalog_id']!==$a['itemId']||$item['max_uses']!==null||
        (int)$item['catalog_uses']>0||(int)$item['used_count']!==0||pokelar_json_decode_array($item['units_json']))
        throw new DomainException('Componente non disponibile.',409);
    return $item;
}
function pokelar_entity_op_stock_hash(array $item):string{
    return hash('sha256',pokelar_entity_json(array_intersect_key($item,array_flip(['id','trainer_id','item_id','quantity','max_uses','used_count','units_json','is_consumable','catalog_uses']))));
}
function pokelar_entity_op_public(array $r):array{
    return ['id'=>(int)$r['id'],'entityId'=>(int)$r['entity_id'],'type'=>$r['interaction_type'],'status'=>$r['status'],
        'result'=>$r['result_json']===null?null:json_decode($r['result_json'],true,512,JSON_THROW_ON_ERROR)];
}
function pokelar_entity_operation(PDO $pdo,array $ctx,array $b=[],bool $write=false,?string $asRepair=null):array{
    if(!$pdo->inTransaction()||($write&&empty($ctx['write'])))throw new DomainException('Contesto non valido.',403);
    $master=$ctx['role']==='master';$scope=$ctx['campaignId'];$tid=(int)($ctx['trainerId']??0);
    if(!pokelar_entity_operations_ready($pdo)){if($write)throw new DomainException('Interazioni non inizializzate.',409);return ['ok'=>true,'ready'=>false,'operations'=>[]];}
    if(!$write){
        if($master){
            $sql="SELECT o.*,t.name AS trainer_name FROM entity_operations o LEFT JOIN trainers t ON t.id=o.trainer_id AND t.campaign_id=o.campaign_id WHERE o.campaign_id=? AND o.interaction_type<>'DECRYPT'";
            $rows=array_merge(pokelar_entity_op_query($pdo,$sql." AND o.status='pending' ORDER BY o.id DESC",[$scope]),pokelar_entity_op_query($pdo,$sql." AND o.status<>'pending' ORDER BY o.id DESC LIMIT 200",[$scope]));
        }
        else $rows=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND requester_user_id=? ORDER BY id DESC LIMIT 100',[$scope,$tid,$ctx['userId']]);
        if($master)foreach($rows as &$row){
            $link=pokelar_as_repair_link($pdo,$scope,(int)$row['id']);
            if($link){
                require_once __DIR__.'/campaign_activity_sessions.php';
                $step=pokelar_as_session_step_row($pdo,$scope,(string)$link['operation_id']);
                $control=pokelar_as_control_row($pdo,$scope,(string)$link['operation_id']);
                $row['asRepair']=['id'=>(string)$link['operation_id'],'revision'=>$step?(int)$step['step_no']:null,
                    'suspended'=>$link['status']!=='started'||!$step||!$control||pokelar_as_control_blocked($pdo,$scope,(int)$link['trainer_id'],$control)];
            }
        }
        unset($row);
        return ['ok'=>true,'ready'=>true,'operations'=>$master?$rows:array_map('pokelar_entity_op_public',$rows)];
    }
    if(in_array($b['action']??null,['puzzle_poll','puzzle_memory','puzzle_submit','puzzle_direct'],true))return pokelar_puzzle_operation($pdo,$ctx,$b);
    if(!$master){
        if(array_diff(array_keys($b),['action','entityId','type','requestKey','pokemonId','inventoryId','terminalPurpose','answer','documentId','machineValues','circuitOverrides','roll'])||($b['action']??null)!=='start')throw new DomainException('Richiesta non valida.',400);
        $id=pokelar_entity_id($b['entityId']??null);$type=$b['type']??null;$key=$b['requestKey']??null;
        $pokemon=isset($b['pokemonId'])?pokelar_entity_id($b['pokemonId']):null;$stock=isset($b['inventoryId'])?pokelar_entity_id($b['inventoryId']):null;
        if(!is_string($type)||!is_string($key)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$key))throw new DomainException('Richiesta non valida.',400);
        $actor=pokelar_entity_op_actor($pdo,$scope,$tid,(string)$ctx['userId']);
        if($actor['revision']!==$ctx['revision'])throw new DomainException('Contesto modificato.',409);
        $fingerprint=[$id,$type,$pokemon,$stock,$b['terminalPurpose']??null,$b['answer']??null,$b['documentId']??null,$b['machineValues']??null,$b['circuitOverrides']??null];
        if(isset($b['roll']))$fingerprint[]=$b['roll'];
        $hash=hash('sha256',pokelar_entity_json($fingerprint));
        // Accept exact receipts from both previous fingerprint formats.
        $compatibleHashes=[$hash];if(!isset($b['roll']))$compatibleHashes[]=hash('sha256',pokelar_entity_json([...$fingerprint,null]));
        $old=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND request_key=? FOR UPDATE',[$scope,$tid,$key])[0]??null;
        if($old){if(!in_array($old['payload_hash'],$compatibleHashes,true)||(string)$old['requester_user_id']!==(string)$ctx['userId']||$old['context_revision']!==$actor['revision'])throw new DomainException('Richiesta già utilizzata.',409);return pokelar_puzzle_response($pdo,$actor,$old);}
        if($type==='REPAIR')pokelar_as_repair_start_guard($pdo,$scope,$tid,$asRepair);
        $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
        if($e['poi_id']===null)throw new DomainException('Entità non disponibile.',404);
        $a=array_column(pokelar_entity_interactions($e),null,'type')[$type]??null;
        if(!$a||($a['mode']==='minigame'&&empty($a['puzzles']))||!pokelar_entity_interaction_level($pdo,$actor,$a)||($pokemon!==null&&($a['subject']!=='physical'||$e['category']==='terminal')))throw new DomainException('Interazione non disponibile.',403);
        $runtime=new \Pokelar\Locations\Runtime($pdo,$actor);
        $presence=$runtime->interactionPresence((int)$e['poi_id'],$pokemon);
        $a=pokelar_machine_interaction($pdo,$scope,$e,$a);
        [$a,$terminalResult]=pokelar_terminal_prepare_operation($pdo,$actor,$e,$a,$b,$stock);
        if(isset($b['terminalPurpose'])&&!isset($a['terminal']))throw new DomainException('Richiesta non valida.',400);
        if(($a['terminal']['purpose']??null)==='copy')$type='COPY';
        $open=hash('sha256',pokelar_entity_json([$tid,$id,$type]));
        $pending=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND open_key=? FOR UPDATE',[$scope,$open])[0]??null;
        if($pending){
            $oldConfig=json_decode($pending['config_json'],true,512,JSON_THROW_ON_ERROR);
            // Reopen only the same authorized puzzle attempt, never a second
            // roll, stock reservation or attempt counter.
            if(isset($oldConfig['puzzleRun'])&&in_array($pending['payload_hash'],$compatibleHashes,true)&&
                (string)$pending['requester_user_id']===(string)$ctx['userId']&&$pending['context_revision']===$actor['revision'])
                return pokelar_puzzle_response($pdo,$actor,$pending);
            throw new DomainException('Tentativo già aperto.',409);
        }
        $count=(int)pokelar_entity_op_query($pdo,'SELECT COUNT(*) AS n FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND entity_id=? AND interaction_type=?',[$scope,$tid,$id,$type])[0]['n'];
        $grantKey=hash('sha256',pokelar_entity_json([$tid,$id,$type]));
        $extra=(int)pokelar_entity_op_query($pdo,"SELECT COUNT(*) AS n FROM operation_logs WHERE campaign_id=? AND action='entity.extra_attempt' AND entity_id=?",[$scope,$grantKey])[0]['n'];
        if($a['limit']!==null&&$count>=$a['limit']+$extra)throw new DomainException('Tentativi esauriti; chiedi al Master.',409);
        $stockHash=null;
        if($a['itemId']!==null){
            if($stock===null)throw new DomainException('Seleziona il componente richiesto.',400);
            $item=pokelar_entity_op_stock($pdo,$scope,$tid,$stock,$a);
            pokelar_inventory_require_free($pdo,$item,$a['quantity'],$scope);$stockHash=pokelar_entity_op_stock_hash($item);
        }elseif($stock!==null)throw new DomainException('Componente non richiesto.',400);
        $result=$terminalResult??($a['mode']==='minigame'?null:pokelar_machine_prepare_operation($pdo,$scope,$e,$a,$b));
        if($a['mode']==='minigame'&&($result===null||($result['credentialAccepted']??false))){$a['puzzleRun']=pokelar_puzzle_begin($a,pokelar_puzzle_last_steps($pdo,$scope,$tid,$id,$type,$a['puzzles']));$result=null;}
        if(isset($b['roll'])&&$a['mode']!=='test')throw new DomainException('Prova non prevista.',400);
        if($a['mode']==='test'){
            // Recompute from the live authorized sheet, not a client-supplied pool.
            $raw=$b['roll']??null;$push=is_array($raw)?($raw['pushFate']??false):false;
            if(!is_bool($push))throw new DomainException('Pushing Fate non valido.',400);
            $rollPokemon=$pokemon;$details=[];
            if($a['type']==='PORYGON'){
                $selected=is_array($raw)?($raw['pokemonId']??null):null;
                if($selected!==null&&(!is_int($selected)||$selected<1))throw new DomainException('Pokémon non valido.',400);
                $options=pokelar_entity_porygon_rolls($pdo,$a,$tid,$scope);
                $details=$selected===null?($options[0]??null):(array_column($options,null,'pokemonId')[$selected]??null);
                if(!$details)throw new DomainException('Porygon non disponibile per questa prova.',403);
                $rollPokemon=$a['rollPokemonId']=$details['pokemonId'];
                $a['pool']=$details['pool'];
                if(is_array($raw))unset($raw['pokemonId']);
            }else $a['pool']=pokelar_entity_test_roll($pdo,$a,$tid,$scope)['pool'];
            $input=pokelar_master_roll_input(['requestId'=>$key,'label'=>$a['label'],'mode'=>'test','base'=>$a['pool'],'modifier'=>0,'difficulty'=>$a['difficulty']]);
            if(is_array($raw))unset($raw['pushFate']);
            $rolled=pokelar_entity_module_roll($input,$raw);
            $will=pokelar_activity_push_fate($pdo,['key'=>'activity','trainerId'=>$tid,'sourceId'=>$rollPokemon??$tid,'pokemonId'=>$rollPokemon],$push,$a['pool'],$scope);
            $result=pokelar_activity_fate_roll($rolled,$will)+$details;
            if($will)$result['outcome']=$result['successes']>=$a['difficulty']?'success':($a['difficulty']-$result['successes']>=3?'critical_failure':'failure');
        }
        $pdo->prepare('INSERT INTO entity_operations(campaign_id,entity_id,trainer_id,requester_user_id,context_revision,request_key,payload_hash,interaction_type,entity_revision,presence_json,config_json,inventory_id,inventory_hash,reserved_quantity,result_json,open_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')->execute([$scope,$id,$tid,$ctx['userId'],$actor['revision'],$key,$hash,$type,$e['revision'],pokelar_entity_json($presence),pokelar_entity_json($a),$stock,$stockHash,$a['quantity'],$result===null?null:pokelar_entity_json($result),$open]);
        $op=(int)$pdo->lastInsertId();
        return pokelar_puzzle_response($pdo,$actor,pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND id=?',[$scope,$op])[0]);
    }
    if(($b['action']??null)==='extra_attempt'){
        if(array_diff(array_keys($b),['action','id','requestKey'])||!is_string($b['requestKey']??null)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$b['requestKey']))throw new DomainException('Richiesta non valida.',400);
        $opId=pokelar_entity_id($b['id']??null);
        $op=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND id=?',[$scope,$opId])[0]??null;
        if(!$op||$op['interaction_type']==='distribution')throw new DomainException('Tentativo non disponibile.',404);
        $grant=hash('sha256',pokelar_entity_json([(int)$op['trainer_id'],(int)$op['entity_id'],$op['interaction_type']]));
        $receipt=hash('sha256',$b['requestKey']);
        $old=pokelar_entity_op_query($pdo,"SELECT entity_id,details_json FROM operation_logs WHERE campaign_id=? AND action='entity.extra_receipt' AND entity_id=?",[$scope,$receipt]);
        if($old){if(count($old)!==1||json_decode($old[0]['details_json'],true)['grant']!==$grant)throw new DomainException('Richiesta già utilizzata.',409);return ['ok'=>true,'duplicate'=>true];}
        pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'entity.extra_attempt','entity_operation',$grant,['operationId'=>$opId]);
        pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'entity.extra_receipt','entity_operation',$receipt,['grant'=>$grant]);
        return ['ok'=>true];
    }
    if(array_diff(array_keys($b),['action','id','decision','effects','consume','outcome','install'])||($b['action']??null)!=='resolve'||!in_array($b['decision']??null,['approve','reject','cancel'],true))throw new DomainException('Decisione non valida.',400);
    $id=pokelar_entity_id($b['id']??null);$r=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND id=? FOR UPDATE',[$scope,$id])[0]??null;
    if(!$r)throw new DomainException('Operazione non disponibile.',404);
    $asLink=pokelar_as_repair_link($pdo,$scope,$id);
    if($asLink&&$asRepair!==(string)$asLink['operation_id'])throw new DomainException('Concludi la riparazione dalle Attività Secondarie.',409);
    if($asRepair!==null&&!$asLink)throw new LogicException('Missing repair link');
    if($r['interaction_type']==='DECRYPT')throw new DomainException('La decifratura viene verificata dal terminale.',409);
    if($r['interaction_type']==='distribution'){
        if(!empty($b['effects'])||!empty($b['consume'])||!empty($b['install']))throw new DomainException('Distribuzione: approva o rifiuta l’intera richiesta.',400);
        require_once __DIR__.'/distribution_store.php';return pokelar_distribution_service($pdo,$ctx,['action'=>'resolve','id'=>$id,'decision'=>$b['decision']]);
    }
    $effects=$b['effects']??[];$consume=$b['consume']??false;$install=$b['install']??false;$outcome=$b['outcome']??'success';
    if(!is_array($effects)||!array_is_list($effects)||count($effects)>30||!is_bool($consume)||!is_bool($install)||($install&&($consume||$outcome!=='success'||$b['decision']!=='approve'))||!in_array($outcome,['success','failure'],true)||($b['decision']!=='approve'&&($effects||$consume)))throw new DomainException('Conseguenze non valide.',400);
    $decision=[$b['decision'],$effects,$consume,$outcome];if($install)$decision[]='install';$hash=hash('sha256',pokelar_entity_json($decision));
    if($r['status']!=='pending'){
        if($r['decision_hash']!==$hash)throw new DomainException('Tentativo già chiuso.',409);
        return ['ok'=>true,'operation'=>pokelar_entity_op_public($r)];
    }
    if($b['decision']==='approve'){
        $actor=pokelar_entity_op_actor($pdo,$scope,(int)$r['trainer_id'],(string)$r['requester_user_id']);
        if($actor['revision']!==$r['context_revision'])throw new DomainException('Autorizzazione cambiata: annulla il tentativo.',409);
        $e=pokelar_entity_row($pdo,$scope,'entity_instances',(int)$r['entity_id']);
        $a=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);
        if(isset($a['puzzleRun'])&&$r['result_json']===null)throw new DomainException('Minigioco non concluso: usa la regia per forzare l’esito.',409);
        if((int)$e['revision']!==(int)$r['entity_revision']||$e['poi_id']===null||!pokelar_entity_interaction_level($pdo,$actor,$a))throw new DomainException('Condizioni cambiate: rivaluta il tentativo.',409);
        $before=json_decode($r['presence_json'],true,512,JSON_THROW_ON_ERROR);
        $runtime=new \Pokelar\Locations\Runtime($pdo,$actor);
        $presence=$runtime->interactionPresence((int)$e['poi_id'],$before['subjectKind']==='pokemon'?$before['subjectId']:null);
        if($presence!==$before)throw new DomainException('Presenza cambiata: rivaluta il tentativo.',409);
        $item=null;
        if($r['inventory_id']!==null){
            $item=pokelar_entity_op_stock($pdo,$scope,(int)$r['trainer_id'],(int)$r['inventory_id'],$a);
            if(pokelar_entity_op_stock_hash($item)!==$r['inventory_hash']||(int)$item['quantity']<pokelar_inventory_reserved($pdo,(int)$item['id'],0,$scope))throw new DomainException('Componente cambiato: rivaluta il tentativo.',409);
            if($consume&&(!(bool)$item['is_consumable']||pokelar_catalog_mega_equipment($pdo,(int)$item['catalog_id'],$item['item_name'],$scope)))throw new DomainException('Componente non consumabile.',409);
        }elseif($consume||$install)throw new DomainException('Nessun componente riservato.',400);
        $copyDocument=pokelar_terminal_approve_operation($pdo,$actor,$e,$a,$outcome);
        // Validate every target and revision BEFORE any canonical write.
        $updates=[];
        foreach($effects as $effect){
            if(!is_array($effect)||array_diff(array_keys($effect),['entityId','expectedRevision','state'])||!is_array($effect['state']??null)||!$effect['state'])throw new DomainException('Effetto non valido.',400);
            $target=pokelar_entity_id($effect['entityId']??null);if(isset($updates[$target]))throw new DomainException('Effetto duplicato.',400);
            $row=pokelar_entity_row($pdo,$scope,'entity_instances',$target);pokelar_entity_revision($row,$effect);
            $next=pokelar_entity_state($row['category'],array_replace(json_decode($row['state_json'],true,512,JSON_THROW_ON_ERROR),$effect['state']));
            $updates[$target]=$next;
        }
        if($install)pokelar_machine_install($pdo,$ctx,$r,$e,$item);
        ksort($updates,SORT_NUMERIC);
        foreach($updates as $target=>$next)$pdo->prepare('UPDATE entity_instances SET state_json=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([pokelar_entity_json($next),$scope,$target]);
        if($consume){for($n=0;$n<(int)$r['reserved_quantity'];$n++)pokelar_consume_item($pdo,$item,$scope);}
        if($copyDocument!==null)$pdo->prepare('INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(?,?,0) ON DUPLICATE KEY UPDATE document_id=VALUES(document_id)')->execute([$copyDocument,$r['trainer_id']]);
        $result=$r['result_json']===null?null:json_decode($r['result_json'],true,512,JSON_THROW_ON_ERROR);
        $response=pokelar_entity_module_response($pdo,$scope,(int)$r['trainer_id'],$a['type'],$result,$outcome);
        if($response!==null){$result=($result??[])+['response'=>$response];$r['result_json']=pokelar_entity_json($result);$pdo->prepare('UPDATE entity_operations SET result_json=? WHERE campaign_id=? AND id=?')->execute([$r['result_json'],$scope,$id]);}
        $status='applied';
    }else $status=$b['decision']==='reject'?'rejected':'cancelled';
    $pdo->prepare('UPDATE entity_operations SET status=?,open_key=NULL,decision_hash=?,decision_json=? WHERE campaign_id=? AND id=?')->execute([$status,$hash,pokelar_entity_json($decision),$scope,$id]);
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'entity.resolve','entity_operation',(string)$id,['status'=>$status,'decision'=>$b['decision'],'outcome'=>$outcome,'targets'=>array_column($effects,'entityId'),'consume'=>$consume,'install'=>$install]);
    $r['status']=$status;return ['ok'=>true,'operation'=>pokelar_entity_op_public($r)];
}

// Mirror trainerSkillEntries, using live campaign attributes and never the cached base_attr_val.
function pokelar_entity_skill_roll(array $trainer,array $rows,string $key):array
{
    $attributes=[
        'str'=>['strength','Forza'],'dex'=>['dexterity','Destrezza'],'vit'=>['vitality','Vitalità'],
        'spe'=>['special','Speciale'],'ins'=>['insight','Intuito'],'acc'=>['accuracy','Precisione'],
        'tou'=>['tough','Grinta'],'coo'=>['cool','Classe'],'bea'=>['beauty','Bellezza'],
        'cut'=>['cute','Grazia'],'cle'=>['clever','Acume'],
    ];
    $stored=null;
    foreach($rows as $row){
        if($row['skill_key']===$key){$stored=$row;break;}
        if(!$stored && (pokelar_skill_key($row['skill_key'])===$key || pokelar_skill_key($row['skill_name'])===$key))$stored=$row;
    }
    $options=[];
    foreach(preg_split('~\s*(?:/|\bo\b|\bor\b)\s*~i',$stored['base_attr_name']??'') as $hint){
        if(trim($hint)==='')continue;
        foreach($attributes as $code=>[$field,$label]){
            if(in_array(pokelar_slug($hint),[$code,$field,pokelar_slug($label)],true))$options[]=$code;
        }
    }
    if($key==='etiquette')$options=['cut'];
    if(!$options)$options=match($key){
        'brawl','weapon'=>['str'],'evasion','throw','stealth'=>['dex'],
        'athletic'=>['str','dex'],'intimidate'=>['str','tou'],'perform'=>['bea'],default=>['ins'],
    };
    $base=$options[0];
    foreach($options as $option){
        if($trainer[$attributes[$option][0]]>$trainer[$attributes[$base][0]])$base=$option;
    }
    [$field,$name]=$attributes[$base];
    $value=(int)$trainer[$field];
    $skill=(int)($stored['value']??0);
    $bonus=pokelar_derived([],[],$trainer['rank_label'],4,'tabletop')['skillBonus'];
    $pool=$value+$skill+$bonus;
    $formula=$name.' '.$value.' + '.POKELAR_SKILLS[$key][0].' '.$skill.($bonus?' + grado '.$bonus:'').' = '.$pool.'d6';
    return ['pool'=>$pool,'formula'=>$formula,'skill'=>$key];
}

function pokelar_entity_pokemon_attributes():array{
    return ['str'=>'Forza','dex'=>'Destrezza','vit'=>'Vitalità','spe'=>'Speciale','ins'=>'Intuito',
        'tough'=>'Grinta','cool'=>'Classe','beauty'=>'Bellezza','cute'=>'Grazia','clever'=>'Acume'];
}
function pokelar_entity_porygon_rolls(PDO $pdo,array $a,int $trainer,string $scope):array{
    $attribute=$a['attribute']??'ins';$skill=$a['skill']??'alert';
    $out=[];
    foreach(pokelar_entity_hosted_porygon_ids($pdo,$trainer,$scope) as $id){
        $row=pokelar_entity_op_query($pdo,'SELECT * FROM trainer_pokemon WHERE id=? AND trainer_id=? AND campaign_id=? AND is_reserve=0',[$id,$trainer,$scope])[0]??null;
        if(!$row)continue;
        $species=pokelar_progression_species($pdo,isset($row['species_id'])?(int)$row['species_id']:null);
        $projected=pokelar_campaign_project($pdo,$row,true);
        $traits=pokelar_pokemon_traits($projected,$species);
        $stats=$traits['attributes']+$traits['social'];
        if(!isset($stats[$attribute]))continue;
        $rank=pokelar_rank_index($row['rank_label']);
        $pool=pokelar_training_pool($traits,$rank,$attribute,$skill,true);
        if($pool<1||$pool>50)continue;
        $bonus=$rank!==null&&$rank>=6?2:0;
        $formula=pokelar_entity_pokemon_attributes()[$attribute].' '.$stats[$attribute].' + '.POKELAR_SKILLS[$skill][0].' '.($traits['skills'][$skill]??0).($bonus?' + grado '.$bonus:'').' = '.$pool.'d6';
        $out[]=['pokemonId'=>$id,'pokemonName'=>($row['nickname']?:$row['name']),'attribute'=>$attribute,'skill'=>$skill,'pool'=>$pool,'formula'=>$formula];
    }
    return $out;
}
function pokelar_entity_test_roll(PDO $pdo,array $a,int $trainer,string $scope,?array &$sheet=null):array
{
    if($a['type']==='ACCESS')return ['pool'=>$a['pool']];
    if($a['type']==='PORYGON'){
        $options=pokelar_entity_porygon_rolls($pdo,$a,$trainer,$scope);
        if(!$options)throw new DomainException('Porygon non disponibile per questa prova.',403);
        return $options[0];
    }
    if($sheet===null){
        $row=pokelar_entity_op_query($pdo,'SELECT * FROM trainers WHERE id=? AND campaign_id=?',[$trainer,$scope])[0]??null;
        if(!$row)throw new DomainException('Allenatore non disponibile.',403);
        $sheet=[pokelar_campaign_project($pdo,$row,false),pokelar_entity_op_query($pdo,
            'SELECT skill_key,skill_name,base_attr_name,value FROM trainer_skills WHERE trainer_id=? ORDER BY id',[$trainer])];
    }
    return pokelar_entity_skill_roll($sheet[0],$sheet[1],$a['skill']??($a['type']==='REPAIR'?'crafts':'alert'));
}
