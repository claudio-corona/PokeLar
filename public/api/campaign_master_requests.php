<?php
declare(strict_types=1);
if (PHP_SAPI !== 'cli' && realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) { http_response_code(404); exit; }
require_once __DIR__.'/entity_operations.php';
require_once __DIR__.'/campaign_activity_training_api.php';
require_once __DIR__.'/campaign_activity_repair_api.php';
require_once __DIR__.'/campaign_cf_reviews.php';

// Read-only aggregation. The original engines remain responsible for every decision.
function pokelar_master_requests(PDO $pdo,array $ctx):array{
    if(($ctx['role']??null)!=='master'||!$pdo->inTransaction())throw new DomainException('Master richiesto.',403);
    $scope=$ctx['campaignId'];$rows=[];$unavailable=[];$repairIds=[];
    $query=static function(string $sql)use($pdo,$scope):array{$q=$pdo->prepare($sql);$q->execute([$scope]);return $q->fetchAll(PDO::FETCH_ASSOC);};
    $push=static function(string $source,string $id,string $category,string $state,string $actor,string $title,string $detail,string $status,array $extra=[])use(&$rows):void{
        $rows[]=['key'=>$source.':'.$id,'source'=>$source,'id'=>$id,'category'=>$category,'state'=>$state,'actor'=>$actor,'title'=>$title,'detail'=>$detail,'status'=>$status]+$extra;
    };
    // A missing feature must not hide a different queue or look like an empty queue.
    $read=static function(string $name,callable $fn)use(&$unavailable):void{
        try{$fn();}catch(DomainException|\Pokelar\Locations\ApiProblem|PDOException $e){$unavailable[]=$name;}
    };
    $read('Luoghi',function()use($pdo,$query,$push){
        if(!pokelar_table_exists($pdo,'location_action_requests'))return;
        $sql="SELECT r.id,r.action_type,r.command,r.status,t.name AS trainer_name,l.name AS location_name,ll.item_name,ll.quantity
            FROM location_action_requests r LEFT JOIN trainers t ON t.campaign_id=r.campaign_id AND t.id=r.requester_trainer_id
            LEFT JOIN locations l ON l.campaign_id=r.campaign_id AND l.id=r.target_location_id
            LEFT JOIN location_loot ll ON ll.id=r.loot_id AND ll.location_id=l.id
            WHERE r.campaign_id=?";
        foreach(array_merge($query($sql." AND r.status='pending' ORDER BY r.id"),$query($sql." AND r.status<>'pending' ORDER BY r.id DESC LIMIT 100")) as $r){
            $title=['move'=>'Movimento','transfer'=>'Accesso','pokemon_command'=>'Ordine Pokémon','collect_loot'=>'Raccolta oggetto'][$r['action_type']]??$r['action_type'];
            $detail=trim(implode(' · ',array_filter([$r['location_name'], $r['item_name']===null?null:$r['item_name'].' × '.$r['quantity'],$r['command']],static fn($x)=>$x!==null&&$x!=='')));
            $push('location',(string)$r['id'],'Luoghi',$r['status']==='pending'?'pending':'closed',(string)($r['trainer_name']??'PG'),$title,$detail,$r['status']);
        }
    });
    $read('Entità',function()use($pdo,$ctx,$query,$push,&$repairIds){
        $data=pokelar_entity_operation($pdo,$ctx);
        if(empty($data['ready']))return;
        $names=array_column($query("SELECT id,JSON_UNQUOTE(JSON_EXTRACT(config_json,'$.name')) AS name FROM entity_instances WHERE campaign_id=?"),'name','id');
        foreach($data['operations'] as $r){
            $repair=$r['asRepair']??null;
            $config=json_decode($r['config_json']??'{}',true);
            if($repair)$repairIds[(string)$repair['id']]=true;
            // A suspended repair is reconciled in its UT engine, not resolved twice.
            if($repair&&$repair['suspended']&&$r['status']==='pending')continue;
            $running=$r['status']==='pending'&&empty($r['result_json'])&&!empty($config['puzzleRun']);
            $push('entity',(string)$r['id'],$repair?'Riparazioni':'Entità',$r['status']!=='pending'?'closed':($running?'running':'pending'),(string)($r['trainer_name']??'PG'),strtoupper($r['interaction_type']), (string)($names[$r['entity_id']]??'Entità #'.$r['entity_id']),$r['status']);
        }
    });
    $read('Crafting / Foraging',function()use($pdo,$ctx,$push){
        $data=pokelar_cf_review_catalog($pdo,$ctx);
        foreach($data['reviews']??[] as $r){
            $summary=$r['summary'];$label=(string)($summary['label']??$r['kind']);
            $category=$r['kind']==='foraging'?'Foraging':'Crafting e cucina';
            $detail=implode(' · ',array_filter([$r['pokemonName']??null,isset($summary['costUT'])?$summary['costUT'].' UT':null,isset($summary['pool'])?$summary['pool'].' D6':null,'Giorno '.$r['day']]));
            $push('cf',(string)$r['id'],$category,$r['status']==='pending'?'pending':'closed',$r['trainerName'],$label,$detail,$r['status'],['revision'=>$r['revision']]);
        }
    });
    $read('Allenamento',function()use($pdo,$ctx,$push){
        $data=pokelar_as_training_catalog($pdo,$ctx,true);
        if(empty($data['ready'])){
            foreach($data['requests']??[] as $r)$push('legacy-training',(string)$r['pokemonId'],'Allenamento','pending',$r['name'],'Allenamento Pokémon',$r['activity'],'requested');
            $requested=array_column($data['requests']??[],'pokemonId');
            foreach($data['sessions']??[] as $r)if(!in_array($r['pokemonId'],$requested,true))$push('legacy-training',(string)$r['pokemonId'],'Allenamento',in_array($r['phase'],['pokemon','trainer'],true)?'running':'closed','Pokémon #'.$r['pokemonId'],'Allenamento Pokémon','',$r['phase']);
            return;
        }
        foreach($data['entries'] as $r){
            $session=$r['session'];$status=$session['status']??$r['status'];
            $state=$r['status']==='requested'||!empty($session['suspended'])?'pending':($status==='started'?'running':'closed');
            $push('training',(string)$r['id'],'Allenamento',$state,$r['trainerName'],$r['pokemonName'].' · Allenamento',$r['description'],$status,['revision'=>$r['revision']]);
        }
    });
    $read('Riparazioni',function()use($pdo,$ctx,$push,&$repairIds){
        $data=pokelar_as_repair_catalog($pdo,$ctx,true);
        foreach($data['sessions']??[] as $r){
            // Entity attempts are the canonical active review unless suspended.
            if($r['status']==='started'&&!$r['suspended']&&isset($repairIds[(string)$r['id']]))continue;
            if($r['status']!=='started'&&isset($repairIds[(string)$r['id']]))continue;
            $state=$r['status']!=='started'?'closed':($r['suspended']||$r['evaluated']?'pending':'running');
            $source=$r['status']==='started'&&!$r['suspended']?'entity':'repair';
            $id=$source==='entity'?(string)$r['attemptId']:(string)$r['id'];
            $push($source,$id,'Riparazioni',$state,$r['trainerName'],$r['name'],$r['costUT'].' UT'.($r['suspended']?' · Da riconciliare':''),$r['status']);
        }
    });
    return ['ok'=>true,'rows'=>array_values(array_column($rows,null,'key')),'unavailable'=>$unavailable];
}
