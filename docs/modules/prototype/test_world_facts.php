<?php
declare(strict_types=1);
require __DIR__.'/world_facts.php';
$count = 0;
function check(bool $ok, string $label): void {
    global $count;
    if (!$ok) throw new RuntimeException('FAIL '.$label);
    ++$count;
    echo "PASS $label\n";
}
$fact = fn($key,$value,$tier,$modules=['SCAN'],$authorized=true,$observable=true,$direct=false) => ['key'=>$key,'value'=>$value,'minTier'=>$tier,'modules'=>$modules,'authorized'=>$authorized,'observable'=>$observable,'directApproved'=>$direct];
$facts = [$fact('category','Campione',1),$fact('composition','Materiale A',2,['SCAN'],true,true,true),$fact('detail','Caratteristica B',3),$fact('conclusion','Confronto C',4),$fact('secret','Nota riservata',1,['SCAN'],false),$fact('unobservable','Interno sigillato',1,['SCAN'],true,false),$fact('repair','Guasto',1,['REPAIR']),$fact('zero',0,1),$fact('missing',null,1),$fact('masterNotes','Mai in output',1)];
$keys = ['category','composition','detail','conclusion','secret','unobservable','repair','zero','missing'];
$p = fn($s,$d,$e=['SCAN','REPAIR']) => pokelar_world_project_fields($facts,$keys,['SCAN'],$e,$s,$d);
check($p(0,1)===[],'failure reveals nothing');
check($p(2,3)===[],'below difficulty');
check($p(3,1,['REPAIR'])===[],'missing hardware');
check($p(1,1)===['category'=>'Campione','zero'=>0],'tier 1 preserves zero');
check($p(2,1)===['category'=>'Campione','composition'=>'Materiale A','zero'=>0],'tier 2');
check($p(3,1)===['category'=>'Campione','composition'=>'Materiale A','detail'=>'Caratteristica B','zero'=>0],'tier 3');
check($p(6,1)===['category'=>'Campione','composition'=>'Materiale A','detail'=>'Caratteristica B','conclusion'=>'Confronto C','zero'=>0],'4+ no hidden fields or unused module');
check($p(null,null)===['composition'=>'Materiale A'],'direct approval only');
check($p(null,1)===[],'partial roll parameters rejected');
try {pokelar_world_project_fields([$facts[0],$facts[0]],$keys,['SCAN'],['SCAN'],4,1);check(false,'duplicates');}catch(DomainException){check(true,'ambiguous field rejected');}
echo "OK $count checks\n";
