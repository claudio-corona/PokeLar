<?php
declare(strict_types=1);
require_once __DIR__.'/../public/api/entity_machinery.php';
function check_machine(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);}
$c=pokelar_machine_config(['elements'=>[['id'=>'start','type'=>'button','label'=>'Start'],['id'=>'knob','type'=>'knob','label'=>'Knob'],['id'=>'gauge','type'=>'gauge','label'=>'Gauge','linkedKnobId'=>'knob'],['id'=>'lever','type'=>'lever','label'=>'Lever','requiresElementIds'=>['gauge','grid','slot'],'requiredForStart'=>true],['id'=>'slot','type'=>'item_slot','label'=>'Slot','itemId'=>42],['id'=>'grid','type'=>'circuit_grid','label'=>'Grid']],'circuitGrid'=>['rows'=>1,'cols'=>3,'cells'=>[['row'=>0,'col'=>0,'type'=>'source','rotation'=>0],['row'=>0,'col'=>1,'type'=>'conductor','rotation'=>0],['row'=>0,'col'=>2,'type'=>'destination','rotation'=>0]]]]);
$v=['start'=>true,'knob'=>50,'lever'=>true,'slot'=>true];$o=['0,1'=>['rotation'=>90]];
check_machine(pokelar_machine_evaluate($c,$v,$o,42,1)['outcome']==='success','linked gauge, required lever, slot, circuit');
check_machine(pokelar_machine_evaluate($c,$v,[],42,1)['outcome']==='failure','disconnected circuit');
check_machine(pokelar_machine_evaluate($c,array_replace($v,['knob'=>10]),$o,42,1)['outcome']==='failure','stability outside range');
check_machine(pokelar_machine_evaluate($c,array_replace($v,['lever'=>false]),$o,42,1)['outcome']==='failure','required lever');
try{pokelar_machine_evaluate($c,$v,$o,43,1);throw new RuntimeException('Wrong item accepted');}catch(DomainException){}
try{pokelar_machine_evaluate($c,$v,['0,1'=>['rotation'=>45]],42,1);throw new RuntimeException('Invalid rotation accepted');}catch(DomainException){}
// A dead-end accumulator can feed the junction once, not amplify indefinitely.
$boostGrid=['rows'=>2,'cols'=>3,'cells'=>[
    ['row'=>0,'col'=>0,'type'=>'source','rotation'=>0,'energyAmount'=>20],
    ['row'=>0,'col'=>1,'type'=>'conductor','shape'=>'tee','rotation'=>90],
    ['row'=>0,'col'=>2,'type'=>'destination','rotation'=>0,'requiredAmount'=>45],
    ['row'=>1,'col'=>1,'type'=>'accumulator','shape'=>'corner','rotation'=>0],
]];
check_machine(pokelar_machine_circuit($boostGrid,[])['success'],'20 + 25 reaches 45');
$boostGrid['cells'][2]['requiredAmount']=46;
check_machine(!pokelar_machine_circuit($boostGrid,[])['success'],'same accumulator cannot reach 46');
$boostGrid['cells'][2]['requiredAmount']=40;
check_machine(!pokelar_machine_circuit($boostGrid,['1,1'=>['rotation'=>90]])['success'],'disconnected accumulator leaves 20');
$boostGrid['cells'][2]['requiredAmount']=20;
check_machine(pokelar_machine_circuit($boostGrid,['1,1'=>['rotation'=>90]])['success'],'unboosted 20 reaches 20');
$boostGrid['cells'][3]['type']='battery';$boostGrid['cells'][2]['requiredAmount']=46;
check_machine(!pokelar_machine_circuit($boostGrid,[])['success'],'battery cannot amplify its own output');
$linked=$c;$linked['elements'][0]['requiresElementIds']=['lever','gauge'];
$linked['elements'][3]['requiredForStart']=false;
$linked=pokelar_machine_config($linked);
check_machine(pokelar_machine_evaluate($linked,$v,$o,42,1)['outcome']==='success','button linked to lever and gauge');
check_machine(pokelar_machine_evaluate($linked,array_replace($v,['lever'=>false]),$o,42,1)['outcome']==='failure','button rejects missing optional linked lever');
echo "PASS R04.4 machine control and circuit evaluator\n";
