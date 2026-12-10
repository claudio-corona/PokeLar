<?php
declare(strict_types=1);
require_once __DIR__.'/../public/api/entity_machinery.php';
require_once __DIR__.'/../public/api/entity_puzzles.php';
function pcheck(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
foreach(pokelar_puzzle_types() as $type)foreach(['molto_facile','facile','normale','difficile','estremo'] as $difficulty){
    $p=pokelar_puzzle_generate(pokelar_puzzle_config([['type'=>$type,'difficulty'=>$difficulty]])[0],['itemId'=>42,'quantity'=>2]);$params=$p['params'];$s=$p['secret'];
    $answer=match($type){
        'rotating_circuits','energy_circuit'=>['overrides'=>['0,1'=>['rotation'=>90],'0,2'=>['rotation'=>180],'1,2'=>['rotation'=>0],'1,3'=>['rotation'=>180],'2,3'=>['rotation'=>0]]],
        'memory_sequence'=>['sequence'=>array_slice($s['sequence'],0,min($params['sequenceLength'],max(3,(int)ceil($params['sequenceLength']/$params['sequenceRounds']))))],
        'cipher_decode'=>['decodedText'=>$s['phrase']],'mastermind'=>['guess'=>$s['solution']],'data_reconstruction'=>['order'=>$s['order']],
        'frequency_sync'=>array_intersect_key($s,array_flip(['frequency','amplitude','phase'])),
        'energy_stabilization'=>['values'=>['temp'=>50,'press'=>50,'stab'=>65],'heldSeconds'=>$params['stabilizationHoldSeconds']],
        'timing_precision'=>['hits'=>$params['timingRequiredHits']],'system_repair'=>['installed'=>['slot-fusibile'=>'5','slot-scheda'=>'5']],
        'flow_balancing'=>['allocations'=>['c1'=>40,'c2'=>30,'c3'=>30]],'genetic_recomposition'=>['sequence'=>$s['sequence']]};
    $r=pokelar_puzzle_evaluate($p,$answer,1,5,2);
    pcheck(in_array($type,['energy_stabilization','timing_precision'],true)?$r['review']&&!$r['solved']:$r['solved'],$type.' '.$difficulty.' solvability');
    if($type==='mastermind'){try{pokelar_puzzle_evaluate($p,['guess'=>array_fill(0,count($s['solution']),'INVALID')],1,5,2);throw new RuntimeException('Invalid guess accepted');}catch(DomainException){}}
}
echo "PASS R04.5 twelve approved types, five difficulties and temporal review\n";
