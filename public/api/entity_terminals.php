<?php
declare(strict_types=1);
// R04.4: contextual access to the existing ARCHIVE; no document/media copies.
require_once __DIR__.'/campaign_archive.php';
function pokelar_terminal_catalog():array{
    return ['themes'=>['corporate','scientific','industrial','security','medical','damaged','experimental','ancient'],
        'accessModes'=>['free','password','pin','symbols','security_question','colors','external_clue','master_approval','virtual_item'],
        'revealModes'=>['permanent','timed_hide','glitch_video','blinking_code','progressive_corrupt','simulated_delete','power_loss']];
}
function pokelar_terminals_ready(PDO $pdo):bool{
    return pokelar_entity_operations_ready($pdo)&&pokelar_table_exists($pdo,'entity_terminal_profiles')&&pokelar_table_exists($pdo,'entity_terminal_reveals');
}
function pokelar_terminals_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R04 explicit offline approval required');
    pokelar_entity_operations_install($pdo,true);$applied=[];
    $sql=file_get_contents(__DIR__.'/../../database/migrations/entities/03_terminals.sql');
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (entity_terminal_profiles|entity_terminal_reveals|entity_machine_installed|archive_camera_captures) \(/D',$stmt,$m))throw new LogicException('Unexpected terminal DDL');
        if(!pokelar_table_exists($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    return $applied;
}
function pokelar_terminal_profile(PDO $pdo,string $scope,int $id):?array{
    if(!pokelar_terminals_ready($pdo))return null;
    $q=$pdo->prepare('SELECT * FROM entity_terminal_profiles WHERE campaign_id=? AND entity_id=? FOR UPDATE');
    $q->execute([$scope,$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r)return null;$r['config']=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);return $r;
}
function pokelar_terminal_config(PDO $pdo,string $scope,array $input):array{
    $catalog=pokelar_terminal_catalog();
    if(array_diff(array_keys($input),['theme','mode','prompt','palette','itemId','documents']))throw new DomainException('Profilo terminale non valido.',400);
    $theme=$input['theme']??'corporate';$mode=$input['mode']??'free';$prompt=$input['prompt']??'';$palette=$input['palette']??[];$item=$input['itemId']??null;$docs=$input['documents']??[];
    if(!in_array($theme,$catalog['themes'],true)||!in_array($mode,$catalog['accessModes'],true)||!is_string($prompt)||mb_strlen($prompt)>1000||
        !is_array($palette)||!array_is_list($palette)||count($palette)>30||array_filter($palette,fn($v)=>!is_string($v)||mb_strlen($v)>30||trim($v)==='')||
        count(array_unique($palette))!==count($palette)||!is_array($docs)||!array_is_list($docs)||count($docs)>100||
        ($mode==='virtual_item'?(!is_int($item)||$item<1||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$item)):$item!==null))
        throw new DomainException('Profilo terminale non valido.',400);
    $out=[];$seen=[];
    foreach($docs as $d){
        if(!is_array($d)||array_diff(array_keys($d),['id','titleVisible','readable','acquirable','reveal','seconds','replay','puzzles']))throw new DomainException('Documento non valido.',400);
        $id=pokelar_entity_id($d['id']??null);$visible=$d['titleVisible']??false;$read=$d['readable']??false;$copy=$d['acquirable']??false;
        $reveal=$d['reveal']??'permanent';$seconds=$d['seconds']??0;$replay=$d['replay']??false;
        if(isset($seen[$id])||!is_bool($visible)||!is_bool($read)||!is_bool($copy)||!is_bool($replay)||($read&&!$visible)||($copy&&!$read)||
            !in_array($reveal,$catalog['revealModes'],true)||!is_int($seconds)||($reveal==='permanent'?$seconds!==0:$seconds<1||$seconds>86400))
            throw new DomainException('Permessi o durata documento non validi.',400);
        $doc=pokelar_archive_guard_document($pdo,$id,$scope);
        if($doc['owner_trainer_id']!==null)throw new DomainException('Usa un documento condivisibile del Master, non una copia personale.',409);
        $puzzles=$d['puzzles']??[];
        if($puzzles!==[]){
            if(!$read)throw new DomainException('Rendi consultabile il documento prima di configurare la decifratura.',400);
            $puzzles=pokelar_puzzle_config($puzzles);
            if(array_intersect(array_column($puzzles,'type'),['energy_stabilization','timing_precision','system_repair']))
                throw new DomainException('Questo minigioco richiede la regia o componenti riservati.',400);
        }
        $seen[$id]=true;$out[]=['id'=>$id,'titleVisible'=>$visible,'readable'=>$read,'acquirable'=>$copy,'reveal'=>$reveal,'seconds'=>$seconds,'replay'=>$replay,'puzzles'=>$puzzles];
    }
    return ['theme'=>$theme,'mode'=>$mode,'prompt'=>$prompt,'palette'=>$palette,'itemId'=>$item,'documents'=>$out];
}
function pokelar_terminal_master(PDO $pdo,array $ctx,int $id,array $b=[],bool $write=false):array{
    if(($ctx['role']??null)!=='master'||!$pdo->inTransaction()||($write&&empty($ctx['write'])))throw new DomainException('Master richiesto.',403);
    if(!pokelar_terminals_ready($pdo))return ['ok'=>true,'ready'=>false];
    $scope=$ctx['campaignId'];$e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='terminal')throw new DomainException('Terminale non disponibile.',404);
    $old=pokelar_terminal_profile($pdo,$scope,$id);
    if(!$write){
        $docs=pokelar_entity_op_query($pdo,'SELECT id,title,folder_label AS folder FROM archive_documents WHERE campaign_id=? AND owner_trainer_id IS NULL ORDER BY title,id',[$scope]);
        return ['ok'=>true,'ready'=>true,'revision'=>$old===null?null:(int)$old['revision'],'config'=>$old['config']??null,'hasSecret'=>!empty($old['secret_hash']),'documents'=>$docs,'catalog'=>pokelar_terminal_catalog()];
    }
    if(array_diff(array_keys($b),['expectedRevision','config','answer'])||!array_key_exists('expectedRevision',$b)||
        $b['expectedRevision']!==($old===null?null:(int)$old['revision'])||!is_array($b['config']??null))throw new DomainException('Profilo modificato o non valido.',409);
    $c=pokelar_terminal_config($pdo,$scope,$b['config']);$secretModes=['password','pin','symbols','security_question','colors','external_clue'];
    $hash=null;
    if(in_array($c['mode'],$secretModes,true)){
        $answer=$b['answer']??null;
        if($answer===null||$answer===''){
            if(!$old||$old['config']['mode']!==$c['mode']||empty($old['secret_hash']))throw new DomainException('Imposta una risposta.',400);
            $hash=$old['secret_hash'];
        }else{
            if(!is_string($answer)||strlen($answer)>72||trim($answer)===''||($c['mode']==='pin'&&!preg_match('/^[0-9]{1,16}$/D',$answer)))throw new DomainException('Risposta non valida.',400);
            $hash=password_hash(trim($answer),PASSWORD_DEFAULT);
        }
    }
    if($old)$pdo->prepare('UPDATE entity_terminal_profiles SET config_json=?,secret_hash=?,revision=revision+1 WHERE campaign_id=? AND entity_id=?')->execute([pokelar_entity_json($c),$hash,$scope,$id]);
    else $pdo->prepare('INSERT INTO entity_terminal_profiles(campaign_id,entity_id,config_json,secret_hash) VALUES(?,?,?,?)')->execute([$scope,$id,pokelar_entity_json($c),$hash]);
    $pdo->prepare('UPDATE entity_instances SET revision=revision+1 WHERE campaign_id=? AND id=?')->execute([$scope,$id]);
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'terminal.configure','entity',(string)$id,[]);
    return ['ok'=>true];
}
function pokelar_terminal_presence(PDO $pdo,array $ctx,array $e):void{
    if(($ctx['role']??null)!=='trainer'||$e['category']!=='terminal'||$e['poi_id']===null||
        !pokelar_device_powered($pdo,(int)$ctx['trainerId'],$ctx['campaignId']))throw new DomainException('Terminale non disponibile.',403);
    $state=pokelar_entity_state('terminal',json_decode($e['state_json'],true,512,JSON_THROW_ON_ERROR));
    if($state['power']!=='on'||$state['integrity']==='destroyed')throw new DomainException('Terminale non operativo.',403);
    (new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id']);
}
function pokelar_terminal_granted(PDO $pdo,array $ctx,array $e,array $profile):bool{
    $rows=pokelar_entity_op_query($pdo,"SELECT config_json,decision_json FROM entity_operations WHERE campaign_id=? AND entity_id=? AND trainer_id=? AND requester_user_id=? AND context_revision=? AND status='applied' AND interaction_type IN ('ACCESS','NERO','PORYGON') ORDER BY id DESC",[$ctx['campaignId'],$e['id'],$ctx['trainerId'],$ctx['userId'],$ctx['revision']]);
    foreach($rows as $r){
        $c=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);$d=json_decode($r['decision_json'],true,512,JSON_THROW_ON_ERROR);
        if(($c['terminal']['purpose']??null)==='unlock'&&($c['terminal']['revision']??null)===(int)$profile['revision']&&($d[3]??null)==='success'&&pokelar_entity_interaction_level($pdo,$ctx,$c))return true;
    }return false;
}
function pokelar_terminal_doc_policy(array $profile,int $id):array{
    $d=array_column($profile['config']['documents'],null,'id')[$id]??null;
    if(!$d||!$d['titleVisible']||!$d['readable'])throw new DomainException('Documento non disponibile.',404);return $d;
}
function pokelar_terminal_decrypted(PDO $pdo,array $ctx,array $e,array $profile,array $policy):bool{
    if(empty($policy['puzzles']))return true;
    $q=$pdo->prepare("SELECT 1 FROM entity_operations WHERE campaign_id=? AND entity_id=? AND trainer_id=?
        AND requester_user_id=? AND context_revision=? AND interaction_type='DECRYPT' AND status='applied'
        AND CAST(JSON_EXTRACT(config_json,'$.terminal.revision') AS UNSIGNED)=?
        AND CAST(JSON_EXTRACT(config_json,'$.terminal.documentId') AS UNSIGNED)=? LIMIT 1");
    $q->execute([$ctx['campaignId'],$e['id'],$ctx['trainerId'],$ctx['userId'],$ctx['revision'],(int)$profile['revision'],(int)$policy['id']]);
    return (bool)$q->fetchColumn();
}

function pokelar_terminal_start_decrypt(PDO $pdo,array $ctx,array $e,array $profile,int $documentId):array{
    if(!pokelar_terminal_granted($pdo,$ctx,$e,$profile))throw new DomainException('Accesso non autorizzato.',403);
    $policy=pokelar_terminal_doc_policy($profile,$documentId);
    $doc=pokelar_archive_guard_document($pdo,$documentId,$ctx['campaignId']);
    if($doc['owner_trainer_id']!==null)throw new DomainException('Documento non disponibile.',404);
    if(pokelar_terminal_decrypted($pdo,$ctx,$e,$profile,$policy))return ['ok'=>true,'challenge'=>null];

    $presence=(new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id']);
    $scope=$ctx['campaignId'];
    $openKey=hash('sha256',pokelar_entity_json(['decrypt',$ctx['userId'],$ctx['trainerId'],$ctx['revision'],$e['id'],$e['revision'],$profile['revision'],$documentId,$presence]));
    $existing=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND open_key=? FOR UPDATE',[$scope,$openKey])[0]??null;
    if($existing)return pokelar_puzzle_response($pdo,$ctx,$existing);

    $config=['type'=>'DECRYPT','label'=>'Decifra · '.$doc['title'],'mode'=>'minigame','puzzles'=>$policy['puzzles'],
        'terminal'=>['purpose'=>'decrypt','revision'=>(int)$profile['revision'],'documentId'=>$documentId]];
    $config['puzzleRun']=pokelar_puzzle_begin($config,pokelar_puzzle_last_steps($pdo,$scope,(int)$ctx['trainerId'],(int)$e['id'],'DECRYPT',$policy['puzzles'],$documentId));
    $requestKey=bin2hex(random_bytes(16));
    $pdo->prepare("INSERT INTO entity_operations(campaign_id,entity_id,trainer_id,requester_user_id,context_revision,
        request_key,payload_hash,interaction_type,entity_revision,presence_json,config_json,reserved_quantity,open_key)
        VALUES(?,?,?,?,?,?,?,'DECRYPT',?,?,?,0,?)")
        ->execute([$scope,$e['id'],$ctx['trainerId'],$ctx['userId'],$ctx['revision'],$requestKey,$openKey,$e['revision'],
            pokelar_entity_json($presence),pokelar_entity_json($config),$openKey]);
    $saved=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND id=?',[$scope,$pdo->lastInsertId()])[0];
    return pokelar_puzzle_response($pdo,$ctx,$saved);
}

function pokelar_terminal_doc(PDO $pdo,array $ctx,array $e,array $profile,int $id,bool $open=false,bool $replay=false):array{
    pokelar_terminal_presence($pdo,$ctx,$e);
    if(!pokelar_terminal_granted($pdo,$ctx,$e,$profile))throw new DomainException('Accesso non autorizzato.',403);
    $d=pokelar_terminal_doc_policy($profile,$id);
    if(!pokelar_terminal_decrypted($pdo,$ctx,$e,$profile,$d))throw new DomainException('Decifra prima il documento.',403);
    $args=[$ctx['campaignId'],$e['id'],$profile['revision'],$ctx['userId'],$ctx['trainerId'],$id];
    $row=pokelar_entity_op_query($pdo,'SELECT * FROM entity_terminal_reveals WHERE campaign_id=? AND entity_id=? AND profile_revision=? AND user_id=? AND trainer_id=? AND document_id=? FOR UPDATE',$args)[0]??null;
    $now=time();$expires=$row['expires_at']??null;
    if(!$row&&$open){
        $expires=$d['reveal']==='permanent'?null:$now+$d['seconds'];
        $pdo->prepare('INSERT INTO entity_terminal_reveals(campaign_id,entity_id,profile_revision,user_id,trainer_id,document_id,opened_at,expires_at) VALUES(?,?,?,?,?,?,?,?)')->execute([...$args,$now,$expires]);
    }elseif($row&&$expires!==null&&(int)$expires<=$now){
        if(!$open||!$replay||!$d['replay'])throw new DomainException('Rivelazione scaduta.',409);
        $expires=$now+$d['seconds'];
        $pdo->prepare('UPDATE entity_terminal_reveals SET opened_at=?,expires_at=? WHERE campaign_id=? AND entity_id=? AND profile_revision=? AND user_id=? AND trainer_id=? AND document_id=?')->execute([$now,$expires,...$args]);
    }elseif(!$row)throw new DomainException('Apri prima il documento.',409);
    $doc=pokelar_archive_guard_document($pdo,$id,$ctx['campaignId']);
    if($doc['owner_trainer_id']!==null)throw new DomainException('Documento non disponibile.',404);
    return ['doc'=>$doc,'policy'=>$d,'expiresAt'=>$expires===null?null:(int)$expires,'serverNow'=>$now];
}
function pokelar_terminal_player(PDO $pdo,array $ctx,int $id,array $body=[],bool $write=false):array{
    if(!pokelar_terminals_ready($pdo))throw new DomainException('Terminale non inizializzato.',409);
    $scope=$ctx['campaignId'];$e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);$profile=pokelar_terminal_profile($pdo,$scope,$id);
    if(!$profile)throw new DomainException('Terminale non configurato.',404);
    pokelar_terminal_presence($pdo,$ctx,$e);$c=$profile['config'];
    if($write&&($body['action']??null)==='decrypt'){
        if(array_diff(array_keys($body),['action','documentId']))throw new DomainException('Richiesta non valida.',400);
        return pokelar_terminal_start_decrypt($pdo,$ctx,$e,$profile,pokelar_entity_id($body['documentId']??null));
    }
    if($write&&($body['action']??null)==='copy'){
        if(array_diff(array_keys($body),['action','documentId']))throw new DomainException('Richiesta non valida.',400);
        $did=pokelar_entity_id($body['documentId']??null);
        // Recheck the live grant, presence, profile policy and reveal deadline.
        $r=pokelar_terminal_doc($pdo,$ctx,$e,$profile,$did,true);
        if(!$r['policy']['acquirable'])throw new DomainException('Acquisizione non autorizzata.',403);
        $pdo->prepare('INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(?,?,0) ON DUPLICATE KEY UPDATE document_id=VALUES(document_id)')->execute([$did,$ctx['trainerId']]);
        return ['ok'=>true,'acquired'=>true,'documentId'=>$did];
    }
    if($write){
        if(array_diff(array_keys($body),['documentId','replay'])||!is_bool($body['replay']??false))throw new DomainException('Richiesta non valida.',400);
        $did=pokelar_entity_id($body['documentId']??null);$r=pokelar_terminal_doc($pdo,$ctx,$e,$profile,$did,true,$body['replay']??false);
        $doc=$r['doc'];
        return ['ok'=>true,'id'=>$did,'title'=>$doc['title'],'text'=>$doc['content_text'],'contentType'=>$doc['content_type'],'reveal'=>$r['policy']['reveal'],'expiresAt'=>$r['expiresAt'],'serverNow'=>$r['serverNow'],
            'filePath'=>!empty($doc['storage_path'])&&pokelar_archive_storage_allowed($pdo,$doc['storage_path'],$scope)?'/api/media/terminal/'.$id.'/'.$did:null];
    }
    $granted=pokelar_terminal_granted($pdo,$ctx,$e,$profile);$docs=[];$items=[];
    $assigned=pokelar_entity_op_query($pdo,'SELECT document_id FROM archive_document_assignments WHERE trainer_id=?',[$ctx['trainerId']]);$assigned=array_map('intval',array_column($assigned,'document_id'));
    if($granted)foreach($c['documents'] as $d){
        if(!$d['titleVisible'])continue;
        try{$doc=pokelar_archive_guard_document($pdo,$d['id'],$scope);}catch(DomainException){continue;}
        if($doc['owner_trainer_id']!==null)continue;
        $docs[]=['id'=>$d['id'],'title'=>$doc['title'],'readable'=>$d['readable'],'acquirable'=>$d['acquirable'],'replay'=>$d['replay'],'folder'=>$doc['folder_label']??null,'encrypted'=>!pokelar_terminal_decrypted($pdo,$ctx,$e,$profile,$d),'acquired'=>in_array($d['id'],$assigned,true)];
    }
    if(!$granted&&$c['mode']==='virtual_item'){
        $rows=pokelar_entity_op_query($pdo,'SELECT id,item_name,quantity FROM trainer_inventory WHERE trainer_id=? AND item_id=?',[(int)$ctx['trainerId'],$c['itemId']]);
        foreach($rows as $r)if((int)$r['quantity']>pokelar_inventory_reserved($pdo,(int)$r['id'],0,$scope))$items[]=['id'=>(int)$r['id'],'name'=>$r['item_name']];
    }
    $actions=array_values(array_filter(pokelar_entity_visible_actions($pdo,$ctx,$e),fn($a)=>in_array($a['type'],['ACCESS','NERO','PORYGON'],true)));
    $baseAction=array_column(pokelar_entity_interactions($e),null,'type')['ACCESS']??null;
    return ['ok'=>true,'requiredAccessLevel'=>$baseAction===null?null:(int)$baseAction['level'],'name'=>json_decode($e['config_json'],true,512,JSON_THROW_ON_ERROR)['name'],'actions'=>$actions,'theme'=>$c['theme'],'mode'=>$c['mode'],'prompt'=>$c['prompt'],'palette'=>$c['palette'],'granted'=>$granted,'documents'=>$docs,'items'=>$items];
}
// Start/resolve hooks use the sole R04.3 ledger. No secret answer is stored
// in the attempt; only the evaluated result and profile revision.
function pokelar_terminal_prepare_operation(PDO $pdo,array $ctx,array $e,array $a,array $body,?int $stock):array{
    $p=pokelar_terminal_profile($pdo,$ctx['campaignId'],(int)$e['id']);
    if(!$p){if(isset($body['terminalPurpose']))throw new DomainException('Terminale non configurato.',409);return [$a,null];}
    if($e['category']!=='terminal')throw new DomainException('Terminale non disponibile.',403);
    pokelar_terminal_presence($pdo,$ctx,$e);
    $purpose=$body['terminalPurpose']??null;
    if(!in_array($a['type'],['ACCESS','NERO','PORYGON'],true)&&$purpose===null)return [$a,null];
    if(!in_array($purpose,['unlock','copy'],true)||!in_array($a['type'],['ACCESS','NERO','PORYGON'],true)||!in_array($a['mode'],['simple','test','minigame'],true))throw new DomainException('Usa la schermata del terminale.',403);
    $c=$p['config'];$terminal=['purpose'=>$purpose,'revision'=>(int)$p['revision']];
    if($purpose==='copy'){
        $id=pokelar_entity_id($body['documentId']??null);$d=pokelar_terminal_doc($pdo,$ctx,$e,$p,$id);
        if(!$d['policy']['acquirable']||$stock!==null||isset($body['answer']))throw new DomainException('Acquisizione non autorizzata.',403);
        $terminal['documentId']=$id;$a['mode']='simple';unset($a['puzzles']);$a['itemId']=null;$a['quantity']=0;$a['terminal']=$terminal;
        return [$a,null];
    }
    if(isset($body['documentId']))throw new DomainException('Richiesta non valida.',400);
    if(in_array($a['type'],['NERO','PORYGON'],true)){
        if(isset($body['answer']))throw new DomainException('Credenziale non richiesta.',400);
        $a['terminal']=$terminal;return [$a,null];
    }
    if($a['mode']==='test')throw new DomainException('ACCESS richiede credenziali o minigioco configurato.',409);
    $answer=$body['answer']??null;$success=false;
    if(in_array($c['mode'],['free','master_approval'],true))$success=$answer===null;
    elseif($c['mode']==='virtual_item'){
        $a['itemId']=$c['itemId'];$a['quantity']=1;$success=$stock!==null&&$answer===null;
    }else{
        if(!is_string($answer)||strlen($answer)>72)throw new DomainException('Credenziale non valida.',400);
        $success=password_verify(trim($answer),(string)$p['secret_hash']);
    }
    if($c['mode']!=='virtual_item'&&$stock!==null)throw new DomainException('Componente non richiesto.',400);
    if($c['mode']!=='virtual_item'){$a['itemId']=null;$a['quantity']=0;}
    $a['terminal']=$terminal;
    return [$a,['outcome'=>$success?'success':'failure','credentialAccepted'=>$success]];
}
function pokelar_terminal_approve_operation(PDO $pdo,array $ctx,array $e,array $a,string $outcome):?int{
    if(!isset($a['terminal']))return null;
    $p=pokelar_terminal_profile($pdo,$ctx['campaignId'],(int)$e['id']);
    if(!$p||(int)$p['revision']!==$a['terminal']['revision'])throw new DomainException('Terminale modificato.',409);
    pokelar_terminal_presence($pdo,$ctx,$e);
    if($outcome!=='success')return null;
    if($a['terminal']['purpose']==='copy'){
        $id=$a['terminal']['documentId'];$r=pokelar_terminal_doc($pdo,$ctx,$e,$p,$id);
        if(!$r['policy']['acquirable'])throw new DomainException('Acquisizione non autorizzata.',403);
        return $id;
    }return null;
}
