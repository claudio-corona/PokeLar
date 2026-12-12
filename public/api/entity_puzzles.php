<?php
declare(strict_types=1);
// R04.5 — source Terminale-Silph 859f63e. Use the existing attempt ledger.
function pokelar_puzzle_types():array{return ['rotating_circuits','memory_sequence','cipher_decode','mastermind','data_reconstruction','frequency_sync','energy_stabilization','timing_precision','system_repair','flow_balancing','genetic_recomposition','energy_circuit'];}
function pokelar_puzzle_config(mixed $raw):array{
    if(!is_array($raw)||!array_is_list($raw)||count($raw)<1||count($raw)>8)throw new DomainException('Sequenza non valida.',400);
    $out=[];
    foreach($raw as $i=>$p){
        if(!is_array($p)||array_diff(array_keys($p),['type','difficulty','timeLimitSeconds','maxErrors','hints','accessibleMode','phrase','fragments','circuitGrid'])||
          !in_array($p['type']??null,pokelar_puzzle_types(),true)||!in_array($p['difficulty']??null,['molto_facile','facile','normale','difficile','estremo'],true))throw new DomainException('Minigioco non valido.',400);
        $p+=['timeLimitSeconds'=>0,'maxErrors'=>3,'hints'=>[],'accessibleMode'=>false];
        if(!is_int($p['timeLimitSeconds'])||$p['timeLimitSeconds']<0||$p['timeLimitSeconds']>86400||!is_int($p['maxErrors'])||$p['maxErrors']<0||$p['maxErrors']>100||
          !is_array($p['hints'])||!array_is_list($p['hints'])||count($p['hints'])>20||array_filter($p['hints'],fn($v)=>!is_string($v)||mb_strlen($v)>500)||!is_bool($p['accessibleMode']))throw new DomainException('Parametri non validi.',400);
        if(isset($p['phrase'])&&($p['type']!=='cipher_decode'||!is_string($p['phrase'])||!preg_match('/^[A-Za-z0-9 ,.!?-]{1,120}$/D',$p['phrase'])))throw new DomainException('Frase non valida.',400);
        if(isset($p['fragments'])&&($p['type']!=='data_reconstruction'||!is_array($p['fragments'])||!array_is_list($p['fragments'])||count($p['fragments'])<3||count($p['fragments'])>16||array_filter($p['fragments'],fn($v)=>!is_string($v)||trim($v)===''||mb_strlen($v)>200)))throw new DomainException('Frammenti non validi.',400);
        if(isset($p['circuitGrid'])){
            if(!in_array($p['type'],['rotating_circuits','energy_circuit'],true))throw new DomainException('Circuito non valido.',400);
            $p['circuitGrid']=pokelar_machine_grid($p['circuitGrid']);
            if(!$p['circuitGrid']||!in_array('destination',array_column($p['circuitGrid']['cells'],'type'),true)||!in_array('source',array_column($p['circuitGrid']['cells'],'type'),true))throw new DomainException('Circuito senza sorgente o destinazione.',400);
        }
        if(in_array($p['type'],['energy_stabilization','timing_precision'],true)&&$i!==count($raw)-1)throw new DomainException('La prova temporale deve essere l’ultima.',400);
        $out[]=$p;
    }return $out;
}
function pokelar_puzzle_generate(array $p,array $a,?int $previousShift=null):array{
    $d=array_search($p['difficulty'],['molto_facile','facile','normale','difficile','estremo'],true)+1;
    $pub=[];$secret=[];$type=$p['type'];$pick=fn($tokens,$n)=>array_map(fn()=> $tokens[random_int(0,count($tokens)-1)],range(1,$n));
    switch($type){
        case 'rotating_circuits':case 'energy_circuit':
            $cells=[[0,0,'source',0,null],[0,1,'conductor',0,'straight'],[0,2,'conductor',0,'corner'],[0,3,'damaged',0,null],[1,0,'conductor',180,'corner'],[1,1,'resistor',90,'straight'],[1,2,'conductor',0,'tee'],[1,3,'conductor',90,'corner'],[2,0,'empty',0,null],[2,1,'conductor',90,'straight'],[2,2,'battery',90,'straight'],[2,3,'conductor',90,'straight'],[3,0,'empty',0,null],[3,1,'conductor',0,'corner'],[3,2,'conductor',180,'tee'],[3,3,'destination',0,null]];
            $grid=[];foreach($cells as [$r,$c,$t,$rotation,$shape]){$v=['row'=>$r,'col'=>$c,'type'=>$t,'rotation'=>$rotation];if($shape)$v['shape']=$shape;if($t==='source')$v+=['energyType'=>'elettro','energyAmount'=>100,'locked'=>true];if($t==='destination')$v+=['requiredType'=>'elettro','requiredAmount'=>80,'locked'=>true];if($t==='damaged')$v['locked']=true;$grid[]=$v;}
            $pub=['gridSize'=>4,'circuitGrid'=>$p['circuitGrid']??['rows'=>4,'cols'=>4,'cells'=>$grid]];break;
        case 'memory_sequence':
            $pub=['sequenceLength'=>3+$d,'sequenceSpeedMs'=>max(350,900-$d*110),'sequenceRounds'=>$d>=4?3:2];$secret=['sequence'=>$pick(['CYAN','AMBER','EMERALD','CRIMSON'],$pub['sequenceLength'])];break;
        case 'cipher_decode':
            $phrase=strtoupper($p['phrase']??['ARCHIVIO LOCALE','CONTROLLO ACCESSI','SISTEMA OPERATIVO','MODULO ENERGETICO','SEQUENZA PROTETTA'][$d-1]);
            $alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ';
            $choices=array_values(array_diff(range(1,25),[$previousShift]));
            $shift=$choices[random_int(0,count($choices)-1)];
            $pub=['cipherEncryptedText'=>strtr($phrase,$alphabet,substr($alphabet,$shift).substr($alphabet,0,$shift))];
            $secret=['phrase'=>$phrase,'shift'=>$shift];break;
        case 'mastermind':
            $symbols=array_slice(['A','B','C','D','E','F'],0,4+min(2,intdiv($d,2)));$len=$d>=4?5:4;$pub=['mastermindLength'=>$len,'mastermindSymbols'=>$symbols];$secret=['solution'=>$pick($symbols,$len)];break;
        case 'data_reconstruction':
            $n=$d>=4?16:9;$fragments=$p['fragments']??array_map(fn($i)=>sprintf('Registro %02d · pacchetto dati',$i+1),range(0,$n-1));$order=range(0,count($fragments)-1);shuffle($order);if($order===range(0,count($fragments)-1))$order=array_reverse($order);$pub=['gridSize'=>$d>=4?4:3,'reconstructionFragments'=>array_map(fn($i)=>$fragments[$i],$order),'reconstructionShuffledOrder'=>range(0,count($order)-1)];$solution=array_flip($order);ksort($solution);$secret=['order'=>array_values($solution)];break;
        case 'frequency_sync':
            $f=35+$d*11;$amp=40+$d*9;$phase=($d*35)%180;$points=[];for($i=0;$i<64;$i++)$points[]=$amp/100*sin($i/63*M_PI*4*(.5+$f/100*2.5)+$phase*M_PI/180);$pub=['targetWavePoints'=>$points];$secret=['frequency'=>$f,'amplitude'=>$amp,'phase'=>$phase,'tolerance'=>max(3,10-$d)];break;
        case 'energy_stabilization':
            $pub=['stabilizationHoldSeconds'=>3+$d,'stabilizationParams'=>[['id'=>'temp','name'=>'Temperatura Nucleo','unit'=>'°C','min'=>0,'max'=>100,'safeMin'=>35,'safeMax'=>65,'driftRate'=>1+$d*.5],['id'=>'press','name'=>'Pressione Camera','unit'=>'kPa','min'=>0,'max'=>100,'safeMin'=>40,'safeMax'=>70,'driftRate'=>1.2+$d*.4],['id'=>'stab','name'=>'Stabilità Cellulare','unit'=>'%','min'=>0,'max'=>100,'safeMin'=>55,'safeMax'=>85,'driftRate'=>.9+$d*.5]]];break;
        case 'timing_precision':$pub=['timingSpeed'=>1+$d*.4,'timingZoneWidth'=>max(10,28-$d*3),'timingRequiredHits'=>2+intdiv($d,2)];break;
        case 'system_repair':
            if($a['itemId']===null||$a['quantity']!==2)throw new DomainException('Diagnostica: configura due unità dello stesso componente reale.',400);
            $pub=['repairDiagnostics'=>[['slotId'=>'slot-fusibile','componentName'=>'Relè Primario A1','diagnosticLog'=>'Sovratensione: sostituire il componente.','damaged'=>true],['slotId'=>'slot-scheda','componentName'=>'Controller Bus Dati','diagnosticLog'=>'Errore CRC: sostituire il componente.','damaged'=>true],['slotId'=>'slot-conduttore','componentName'=>'Ponte Termico B2','diagnosticLog'=>'Stato nominale.','damaged'=>false]]];break;
        case 'flow_balancing':$pub=['flowTotalPower'=>120,'flowCircuits'=>[['id'=>'c1','name'=>'Contenimento Criogenico','minPower'=>40,'maxPower'=>55],['id'=>'c2','name'=>'Sensori Biometrici','minPower'=>25,'maxPower'=>40],['id'=>'c3','name'=>'Rete Crittografica','minPower'=>30,'maxPower'=>45]]];break;
        case 'genetic_recomposition':
            $seq=$pick(['α-Ciano','β-Ambra','γ-Smeraldo','δ-Argento'],4+min(4,$d));$frags=array_chunk($seq,2);$frags[]=['δ-Argento','α-Ciano'];shuffle($frags);$pub=['geneticLength'=>count($seq),'geneticAvailableFragments'=>$frags,'geneticPromptPattern'=>array_map(fn($v,$i)=>$i%2===0?$v:'???',$seq,array_keys($seq))];$secret=['sequence'=>$seq];break;
        default:throw new DomainException('Minigioco non supportato.',400);
    }return ['config'=>$p,'params'=>$pub,'secret'=>$secret];
}
function pokelar_puzzle_evaluate(array $p,array $s,int $round,?int $stock,int $qty):array{
    $params=$p['params'];$secret=$p['secret'];$type=$p['config']['type'];$ok=false;$review=false;$feedback=[];
    $fields=match($type){'rotating_circuits','energy_circuit'=>['overrides'],'memory_sequence','genetic_recomposition'=>['sequence'],'cipher_decode'=>['decodedText'],'mastermind'=>['guess'],'data_reconstruction'=>['order'],'frequency_sync'=>['frequency','amplitude','phase'],'energy_stabilization'=>['values','heldSeconds'],'timing_precision'=>['hits'],'system_repair'=>['installed'],'flow_balancing'=>['allocations'],default=>[]};
    if(array_diff(array_keys($s),$fields)||array_diff($fields,array_keys($s)))throw new DomainException('Risposta non valida.',400);
    switch($type){
        case 'rotating_circuits':case 'energy_circuit':
            if(!is_array($s['overrides']))throw new DomainException('Circuito non valido.',400);$r=pokelar_machine_circuit($params['circuitGrid'],$s['overrides']);$ok=$r['success'];$feedback=$r;break;
        case 'memory_sequence':$len=min($params['sequenceLength'],max(3,(int)ceil($params['sequenceLength']*$round/$params['sequenceRounds'])));$ok=$s['sequence']===array_slice($secret['sequence'],0,$len);break;
        case 'genetic_recomposition':$ok=$s['sequence']===$secret['sequence'];break;
        case 'cipher_decode':$ok=is_string($s['decodedText'])&&strlen($s['decodedText'])<=120&&strtoupper(trim($s['decodedText']))===$secret['phrase'];break;
        case 'mastermind':
            $guess=$s['guess'];$solution=$secret['solution'];$exact=0;$partial=0;$rest=[];$other=[];
            if(!is_array($guess)||!array_is_list($guess)||count($guess)!==count($solution)||array_filter($guess,fn($v)=>!in_array($v,$params['mastermindSymbols'],true)))throw new DomainException('Combinazione non valida.',400);
            foreach($solution as $i=>$v)if($guess[$i]===$v)$exact++;else{$rest[]=$v;$other[]=$guess[$i];}foreach($other as $v){$i=array_search($v,$rest,true);if($i!==false){$partial++;unset($rest[$i]);}}$ok=$exact===count($solution);$feedback=['exact'=>$exact,'partial'=>$partial,'guess'=>$guess];break;
        case 'data_reconstruction':$ok=$s['order']===$secret['order'];break;
        case 'frequency_sync':$ok=true;foreach(['frequency','amplitude','phase'] as $k){$v=$s[$k];if(!is_int($v)||$v<0||$v>($k==='phase'?180:100)||abs($v-$secret[$k])>$secret['tolerance'])$ok=false;}break;
        case 'energy_stabilization':
            $ok=is_array($s['values'])&&count($s['values'])===count($params['stabilizationParams'])&&(is_int($s['heldSeconds'])||is_float($s['heldSeconds']))&&is_finite((float)$s['heldSeconds'])&&$s['heldSeconds']>=$params['stabilizationHoldSeconds']&&$s['heldSeconds']<=3600;
            foreach($params['stabilizationParams'] as $v){$n=is_array($s['values'])?($s['values'][$v['id']]??null):null;if((!is_int($n)&&!is_float($n))||!is_finite((float)$n)||$n<$v['safeMin']||$n>$v['safeMax'])$ok=false;}$review=$ok;break;
        case 'timing_precision':$ok=is_int($s['hits'])&&$s['hits']===$params['timingRequiredHits'];$review=$ok;break;
        case 'system_repair':$ok=$stock!==null&&$qty===2&&is_array($s['installed'])&&count($s['installed'])===2;if($ok)foreach(['slot-fusibile','slot-scheda'] as $slot)if(($s['installed'][$slot]??null)!==(string)$stock)$ok=false;break;
        case 'flow_balancing':$sum=0;$ok=is_array($s['allocations'])&&count($s['allocations'])===count($params['flowCircuits']);foreach($params['flowCircuits'] as $c){$v=is_array($s['allocations'])?($s['allocations'][$c['id']]??null):null;if(!is_int($v)||$v<$c['minPower']||$v>$c['maxPower'])$ok=false;else $sum+=$v;}$ok=$ok&&$sum<=$params['flowTotalPower'];break;
    }return ['solved'=>$ok&&!$review,'review'=>$review,'message'=>$review?'Evidenza temporale ricevuta: verifica Master.':($ok?'Prova completata.':'Verifica non riuscita.'),'feedback'=>$feedback];
}
function pokelar_puzzle_last_steps(PDO $pdo,string $scope,int $trainer,int $entity,string $type,array $puzzles,?int $documentId=null):array{
    if(!in_array('cipher_decode',array_column($puzzles,'type'),true))return [];
    $sql="SELECT config_json FROM entity_operations WHERE campaign_id=? AND trainer_id=? AND entity_id=?
        AND interaction_type=? AND JSON_EXTRACT(config_json,'$.puzzleRun') IS NOT NULL";
    $args=[$scope,$trainer,$entity,$type];
    if($documentId!==null){
        $sql.=" AND CAST(JSON_EXTRACT(config_json,'$.terminal.documentId') AS UNSIGNED)=?";
        $args[]=$documentId;
    }
    $previous=pokelar_entity_op_query($pdo,$sql.' ORDER BY id DESC LIMIT 1',$args)[0]??null;
    return $previous?json_decode($previous['config_json'],true,512,JSON_THROW_ON_ERROR)['puzzleRun']['steps']:[];
}
function pokelar_puzzle_begin(array $a,array $previous=[]):array{
    $steps=[];
    foreach($a['puzzles'] as $index=>$p){
        $old=$previous[$index]??null;
        $shift=($old['config']['type']??null)==='cipher_decode'?($old['secret']['shift']??5):null;
        $steps[]=pokelar_puzzle_generate($p,$a,$shift);
    }
    $now=time();$limit=$steps[0]['config']['timeLimitSeconds'];
    return ['steps'=>$steps,'step'=>0,'round'=>1,'issued'=>false,'errors'=>0,'generation'=>0,'version'=>0,'deadline'=>$limit?$now+$limit:null,'message'=>'','hintCount'=>0,'receipt'=>null,'directorReceipt'=>null];
}
function pokelar_puzzle_access(PDO $pdo,array $ctx,array $r,array $a):void{
    if((string)$r['requester_user_id']!==(string)$ctx['userId']||(string)$r['trainer_id']!==(string)$ctx['trainerId']||$r['context_revision']!==$ctx['revision'])throw new DomainException('Tentativo non disponibile.',404);
    $e=pokelar_entity_row($pdo,$ctx['campaignId'],'entity_instances',(int)$r['entity_id']);
    if((int)$e['revision']!==(int)$r['entity_revision']||$e['poi_id']===null||($r['interaction_type']!=='DECRYPT'&&!pokelar_entity_interaction_level($pdo,$ctx,$a)))throw new DomainException('Condizioni cambiate.',409);
    $before=json_decode($r['presence_json'],true,512,JSON_THROW_ON_ERROR);
    $presence=(new \Pokelar\Locations\Runtime($pdo,$ctx))->interactionPresence((int)$e['poi_id'],$before['subjectKind']==='pokemon'?$before['subjectId']:null);
    if($presence!==$before)throw new DomainException('Presenza cambiata.',409);
    if(isset($a['terminal'])){$p=pokelar_terminal_profile($pdo,$ctx['campaignId'],(int)$e['id']);if(!$p||(int)$p['revision']!==$a['terminal']['revision'])throw new DomainException('Terminale modificato.',409);pokelar_terminal_presence($pdo,$ctx,$e);
        if($r['interaction_type']==='DECRYPT'&&!pokelar_terminal_granted($pdo,$ctx,$e,$p))throw new DomainException('Accesso non autorizzato.',403);
    }
    if($r['inventory_id']!==null){$item=pokelar_entity_op_stock($pdo,$ctx['campaignId'],(int)$r['trainer_id'],(int)$r['inventory_id'],$a);if(pokelar_entity_op_stock_hash($item)!==$r['inventory_hash']||(int)$item['quantity']<pokelar_inventory_reserved($pdo,(int)$item['id'],0,$ctx['campaignId']))throw new DomainException('Componente cambiato.',409);}
}
function pokelar_puzzle_payload(PDO $pdo,array $r,array $a):array{
    $run=$a['puzzleRun'];$step=$run['steps'][$run['step']];$c=$step['config'];$items=[];
    if($r['inventory_id']!==null){$q=$pdo->prepare('SELECT item_name FROM trainer_inventory WHERE id=? AND trainer_id=?');$q->execute([$r['inventory_id'],$r['trainer_id']]);$name=$q->fetchColumn();if($name!==false)$items[]=['id'=>(string)$r['inventory_id'],'name'=>$name,'quantity'=>(int)$r['reserved_quantity'],'category'=>'componente','state'=>'integro','compatibilityTags'=>[],'description'=>'','imageUrl'=>'','consumable'=>false];}
    return ['operationId'=>(int)$r['id'],'step'=>$run['step'],'total'=>count($run['steps']),'version'=>$run['version'],'generation'=>$run['generation'],'round'=>$run['round'],'errors'=>$run['errors'],'deadline'=>$run['deadline'],'serverNow'=>time(),'message'=>$run['message'],'hints'=>array_slice($c['hints'],0,$run['hintCount']),'items'=>$items,'puzzle'=>['id'=>(string)$r['id'].'-'.$run['step'].'-'.$run['generation'],'title'=>$a['label'],'type'=>$c['type'],'difficulty'=>$c['difficulty'],'description'=>'','timeLimitSeconds'=>$c['timeLimitSeconds'],'maxErrors'=>$c['maxErrors'],'accessibleMode'=>$c['accessibleMode'],'failureConsequence'=>'retry','unlockDocumentIds'=>[],'params'=>$step['params']]];
}
function pokelar_puzzle_save(PDO $pdo,array &$r,array $a,?array $result=null):void{
    $r['config_json']=pokelar_entity_json($a);if($result!==null)$r['result_json']=pokelar_entity_json($result);
    if($r['interaction_type']==='DECRYPT'&&$result!==null){
        $r['status']=$result['outcome']==='success'?'applied':'rejected';
        $pdo->prepare('UPDATE entity_operations SET status=?,open_key=NULL WHERE campaign_id=? AND id=?')
            ->execute([$r['status'],$r['campaign_id'],$r['id']]);
    }
    $pdo->prepare('UPDATE entity_operations SET config_json=?,result_json=? WHERE campaign_id=? AND id=?')->execute([$r['config_json'],$r['result_json'],$r['campaign_id'],$r['id']]);
}
function pokelar_puzzle_response(PDO $pdo,array $ctx,array $r):array{
    $out=['ok'=>true,'operation'=>pokelar_entity_op_public($r)];$a=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);
    if(isset($a['puzzleRun'])&&$r['status']==='pending'&&$r['result_json']===null){pokelar_puzzle_access($pdo,$ctx,$r,$a);$out['challenge']=pokelar_puzzle_payload($pdo,$r,$a);}return $out;
}
function pokelar_puzzle_operation(PDO $pdo,array $ctx,array $b):array{
    $action=$b['action'];$id=pokelar_entity_id($b['id']??null);$master=$ctx['role']==='master';
    $r=pokelar_entity_op_query($pdo,'SELECT * FROM entity_operations WHERE campaign_id=? AND id=? FOR UPDATE',[$ctx['campaignId'],$id])[0]??null;
    if(!$r)throw new DomainException('Tentativo non disponibile.',404);
    require_once __DIR__.'/campaign_activity_repair_guard.php';
    if($r['status']==='pending')pokelar_as_repair_puzzle_guard($pdo,$ctx['campaignId'],$id);
    $a=json_decode($r['config_json'],true,512,JSON_THROW_ON_ERROR);if(!isset($a['puzzleRun']))throw new DomainException('Tentativo non disponibile.',404);
    $run=&$a['puzzleRun'];$p=$run['steps'][$run['step']];$c=$p['config'];$now=time();
    if($master){
        if($r['interaction_type']==='DECRYPT')throw new DomainException('La decifratura viene verificata dal terminale.',409);
        if($action!=='puzzle_direct'||array_diff(array_keys($b),['action','id','command','value','requestKey'])||!is_string($b['requestKey']??null)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$b['requestKey']))throw new DomainException('Comando non valido.',400);
        $command=$b['command']??null;$value=$b['value']??null;$hash=hash('sha256',pokelar_entity_json([$command,$value]));
        $receiptHash=hash('sha256',$b['requestKey']);
        $old=pokelar_entity_op_query($pdo,"SELECT details_json,actor_user_id FROM operation_logs WHERE campaign_id=? AND action='entity.puzzle.receipt' AND entity_id=?",[$ctx['campaignId'],$receiptHash]);
        if($old){$d=json_decode($old[0]['details_json'],true,512,JSON_THROW_ON_ERROR);if(count($old)!==1||$d['operationId']!==$id||$d['hash']!==$hash||(string)$old[0]['actor_user_id']!==(string)$ctx['userId'])throw new DomainException('Ricevuta già usata.',409);return ['ok'=>true,'duplicate'=>true];}
        if($r['status']!=='pending')throw new DomainException('Tentativo chiuso.',409);$result=null;
        if($command==='time'){if(!is_int($value)||abs($value)>3600||$value===0||$run['deadline']===null||$r['result_json']!==null)throw new DomainException('Timer non modificabile.',409);$run['deadline']=max($now,min($now+86400,$run['deadline']+$value));}
        elseif($command==='hint'){if($run['hintCount']>=count($c['hints']))throw new DomainException('Nessun suggerimento residuo.',409);$run['hintCount']++;}
        elseif($command==='message'){if(!is_string($value)||mb_strlen($value)>500)throw new DomainException('Messaggio non valido.',400);$run['message']=$value;}
        elseif($command==='reset'){$run['round']=1;$run['issued']=false;$run['errors']=0;$run['generation']++;$run['version']++;$run['deadline']=$c['timeLimitSeconds']?$now+$c['timeLimitSeconds']:null;$run['hintCount']=0;$run['receipt']=null;$r['result_json']=null;$run['steps'][$run['step']]=pokelar_puzzle_generate($c,$a,$p['secret']['shift']??($c['type']==='cipher_decode'?5:null));}
        elseif(in_array($command,['force_success','force_failure'],true))$result=['outcome'=>$command==='force_success'?'success':'failure','forced'=>true,'completedSteps'=>$run['step']];
        else throw new DomainException('Comando non valido.',400);
        $run['directorReceipt']=['key'=>$b['requestKey'],'hash'=>$hash];pokelar_puzzle_save($pdo,$r,$a,$result);pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$ctx['campaignId'],'entity.puzzle.receipt','entity_operation',$receiptHash,['operationId'=>$id,'hash'=>$hash,'command'=>$command]);return ['ok'=>true];
    }
    if((string)$r['requester_user_id']!==(string)$ctx['userId']||(string)$r['trainer_id']!==(string)$ctx['trainerId']||$r['context_revision']!==$ctx['revision'])throw new DomainException('Tentativo non disponibile.',404);
    if($action==='puzzle_submit'){
        if(array_diff(array_keys($b),['action','id','version','requestKey','submission'])||!is_int($b['version']??null)||!is_string($b['requestKey']??null)||!preg_match('/^[A-Za-z0-9_-]{16,80}$/D',$b['requestKey'])||!is_array($b['submission']??null)||strlen(pokelar_entity_json($b['submission']))>20000)throw new DomainException('Risposta non valida.',400);
        $hash=hash('sha256',pokelar_entity_json([$b['version'],$b['submission']]));
        if(($run['receipt']['key']??null)===$b['requestKey']){if($run['receipt']['hash']!==$hash)throw new DomainException('Ricevuta già usata.',409);$challenge=null;if($r['status']==='pending'&&$r['result_json']===null){pokelar_puzzle_access($pdo,$ctx,$r,$a);$challenge=pokelar_puzzle_payload($pdo,$r,$a);}return ['ok'=>true,'evaluation'=>$run['receipt']['evaluation'],'challenge'=>$challenge];}
    }elseif(array_diff(array_keys($b),['action','id']))throw new DomainException('Richiesta non valida.',400);
    if($r['status']!=='pending'||$r['result_json']!==null)return ['ok'=>true,'challenge'=>null,'status'=>$r['status'],'result'=>pokelar_entity_op_public($r)['result']];
    pokelar_puzzle_access($pdo,$ctx,$r,$a);
    if($run['deadline']!==null&&$run['deadline']<=$now){pokelar_puzzle_save($pdo,$r,$a,['outcome'=>'failure','reason'=>'timeout','completedSteps'=>$run['step']]);return ['ok'=>true,'challenge'=>null,'evaluation'=>['solved'=>false,'message'=>'Tempo esaurito.']];}
    if($action==='puzzle_poll')return ['ok'=>true,'challenge'=>pokelar_puzzle_payload($pdo,$r,$a)];
    if($action==='puzzle_memory'){
        if($c['type']!=='memory_sequence')throw new DomainException('Sequenza non disponibile.',409);
        $run['issued']=true;pokelar_puzzle_save($pdo,$r,$a);return ['ok'=>true,'sequence'=>array_slice($p['secret']['sequence'],0,min($p['params']['sequenceLength'],max(3,(int)ceil($p['params']['sequenceLength']*$run['round']/$p['params']['sequenceRounds']))))];
    }
    if($action!=='puzzle_submit'||$b['version']!==$run['version']||($c['type']==='memory_sequence'&&!$run['issued']))throw new DomainException('Tentativo modificato.',409);
    $ev=pokelar_puzzle_evaluate($p,$b['submission'],$run['round'],$r['inventory_id']===null?null:(int)$r['inventory_id'],(int)$r['reserved_quantity']);$result=null;$run['version']++;
    if($ev['review'])$result=['outcome'=>'review','evidence'=>$b['submission'],'completedSteps'=>$run['step'],'requiresMasterReview'=>true];
    elseif($ev['solved']){
        if($c['type']==='memory_sequence'&&$run['round']<$p['params']['sequenceRounds']){$run['round']++;$run['issued']=false;}
        elseif($run['step']+1<count($run['steps'])){$run['step']++;$run['generation']++;$run['round']=1;$run['issued']=false;$run['errors']=0;$run['hintCount']=0;$seconds=$run['steps'][$run['step']]['config']['timeLimitSeconds'];$run['deadline']=$seconds?$now+$seconds:null;}
        else $result=['outcome'=>'success','completedSteps'=>count($run['steps'])];
    }else{$run['errors']++;$run['issued']=false;if($c['maxErrors']>0&&$run['errors']>=$c['maxErrors'])$result=['outcome'=>'failure','reason'=>'errors','completedSteps'=>$run['step']];}
    $run['receipt']=['key'=>$b['requestKey'],'hash'=>$hash,'evaluation'=>$ev];pokelar_puzzle_save($pdo,$r,$a,$result);return ['ok'=>true,'evaluation'=>$ev,'challenge'=>$result===null?pokelar_puzzle_payload($pdo,$r,$a):null];
}
