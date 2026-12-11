<?php
declare(strict_types=1);
require __DIR__.'/../public/api/locations_engine/Geometry.php';require __DIR__.'/../public/api/locations_engine/MapRedaction.php';
use Pokelar\Locations\{MapRedaction,MapPngRenderer};
$n=0;function eq(mixed $a,mixed $b,string $label):void{global $n;if($a!==$b)throw new RuntimeException($label.' '.json_encode([$a,$b]));$n++;}
function throws(callable $f,string $label):void{global $n;try{$f();}catch(InvalidArgumentException $e){$n++;return;}throw new RuntimeException($label);}
function rect(float $l,float $t,float $r,float $b,bool $visible):array{return ['visible'=>$visible,'polygon'=>[['x'=>$l,'y'=>$t],['x'=>$r,'y'=>$t],['x'=>$r,'y'=>$b],['x'=>$l,'y'=>$b]]];}
$visible=rect(.1,.1,.9,.9,true);$hidden=rect(.4,.2,.6,.8,false);
$mask=new MapRedaction(10,10,'partial',[$visible,$hidden]);
eq($mask->allowedRow(0),[],'outside');eq($mask->allowedRow(1),[],'visible edge');eq($mask->allowedRow(4),[[2,2],[7,7]],'hidden overlap including boundaries');eq($mask->allowedRow(8),[],'bottom edge');
$full=new MapRedaction(10,10,'full',[$hidden]);eq($full->allowedRow(0),[[0,9]],'full background');eq($full->allowedRow(4),[[0,2],[7,9]],'full still hides');
$none=new MapRedaction(10,10,'hidden',[$visible]);eq($none->allowedRow(4),[],'hidden no reveal');eq((new MapRedaction(10,10,'partial',[]))->allowedRow(4),[],'empty partial');
$small=rect(.499,.2,.501,.8,false);eq((new MapRedaction(10,10,'full',[$small]))->allowedRow(5),[[0,3],[6,9]],'subpixel secret');
$triangle=['visible'=>false,'polygon'=>[['x'=>.1,'y'=>.1],['x'=>.9,'y'=>.9],['x'=>.9,'y'=>.1]]];
$m=new MapRedaction(10,10,'full',[$triangle]);eq($m->allowedRow(4),[[0,2]],'slanted hidden edge');
$adj=new MapRedaction(10,10,'partial',[rect(0,0,.5,1,true),rect(.5,0,1,1,true)]);eq($adj->allowedRow(5),[[1,3],[6,8]],'adjacent conservative');
throws(fn()=>new MapRedaction(0,10,'full',[]),'bad dimensions');throws(fn()=>new MapRedaction(8192,8192,'full',[]),'pixel budget');throws(fn()=>new MapRedaction(10,10,'invalid',[]),'bad mode');throws(fn()=>new MapRedaction(10,10,'full',[['visible'=>1,'polygon'=>$visible['polygon']]]),'typed acl');throws(fn()=>new MapRedaction(10,10,'full',[['visible'=>false,'polygon'=>[]]]),'invalid hidden shape');throws(fn()=>$full->allowedRow(10),'row bounds');
// Synthetic unique pixel values: nothing from a blocked pixel enters allowed copy spans.
$allowed=[];for($y=0;$y<10;$y++)foreach($mask->allowedRow($y) as [$l,$r])for($x=$l;$x<=$r;$x++)$allowed[]=$y*10+$x;
eq(in_array(45,$allowed,true),false,'secret pixel');eq(in_array(42,$allowed,true),true,'public pixel');eq(in_array(47,$allowed,true),true,'public pixel other side');
// Rectangular hidden intervals at subpixel boundaries, verify every touched cell.
for($i=1;$i<=9;$i++){$left=$i/20;$right=$left+.08;$r=new MapRedaction(20,20,'full',[rect($left,.1,$right,.9,false)]);$row=$r->allowedRow(10);$ok=true;foreach($row as [$a,$b])for($x=$a;$x<=$b;$x++)if(($x+1)/20 >= $left-1e-9 && $x/20 <=$right+1e-9)$ok=false;eq($ok,true,'hidden rectangle coverage '.$i);}
echo "Redaction mask: $n assertions passed\n";
if(!extension_loaded('gd'))throw new RuntimeException('GD required: real pixel test must not be skipped.');
$src=imagecreatetruecolor(10,10);imagefill($src,0,0,imagecolorallocate($src,240,0,20));ob_start();imagepng($src);$bytes=ob_get_clean();
$png=MapPngRenderer::render($bytes,10,10,'partial',[$visible,$hidden]);$img=imagecreatefromstring($png);
eq(imagesx($img),10,'width');eq(imagesy($img),10,'height');eq(imagecolorat($img,5,4)&0xffffff,0x101820,'hidden pixel bytes');eq(imagecolorat($img,2,4)&0xffffff,0xf00014,'visible pixel bytes');eq(imagecolorat($img,0,0)&0xffffff,0x101820,'background bytes');
echo 'GD pixel test: 5 assertions passed'.PHP_EOL;
