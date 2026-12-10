<?php
declare(strict_types=1);
foreach(['Geometry','MapRedaction','ProtectedMapMedia'] as $f)require __DIR__.'/../public/api/locations_engine/'.$f.'.php';
use Pokelar\Locations\{MapMediaSource,ProtectedMapMedia};
$n=0;function eq(mixed $a,mixed $b,string $label):void{global $n;if($a!==$b)throw new RuntimeException($label);$n++;}
final class FakeSource implements MapMediaSource{
    public int $reads=0;public bool $allow=true;public bool $invalid=false;
    public function authorizedPlan(int $viewerTrainerId,int $mapId):?array{return $this->allow&&$viewerTrainerId===1&&$mapId===31?['width'=>10,'height'=>10,'coverage'=>$this->invalid?'invalid':'partial','areas'=>[]]:null;}
    public function originalBytes(array $plan):string{$this->reads++;return 'SYNTHETIC_ORIGINAL_NOT_A_REAL_IMAGE';}
}
// Fake PNG signature + IEND only. Tests dispatch, not actual image encoding.
$fake="\x89PNG\r\n\x1a\nDEMO\x00\x00\x00\x00IEND\xaeB`\x82";
$s=new FakeSource();$r=new ProtectedMapMedia($s,fn()=> $fake);
$p='/locations/maps/31/image';$actor=['role'=>'trainer','status'=>'active','trainer_id'=>1];
eq($r->dispatch('GET',$p,null)['http'],401,'anonymous');eq($r->dispatch('GET',$p,array_replace($actor,['status'=>'revoked']))['http'],403,'revoked');eq($r->dispatch('GET',$p,array_replace($actor,['trainer_id'=>2]))['http'],404,'unauthorized');eq($s->reads,0,'no original read without authorization');eq($r->dispatch('GET','/media/asset/31',$actor),null,'no legacy route');eq($r->dispatch('GET',$p,array_replace($actor,['role'=>'master']))['http'],403,'preview separate');
$out=$r->dispatch('GET',$p,$actor);eq($out['http'],200,'allowed');eq($out['body'],$fake,'rendered not original');eq($out['headers']['Cache-Control'],'private, no-store','private');eq($out['headers']['Vary'],'Authorization','vary');eq($out['headers']['Content-Type'],'image/png','type');
$s->invalid=true;eq($r->dispatch('GET',$p,$actor)['http'],503,'bad plan');eq($s->reads,1,'bad plan no read');$s->invalid=false;
$bad=new ProtectedMapMedia($s,fn()=> 'not-png');$out=$bad->dispatch('GET',$p,$actor);eq($out['http'],503,'renderer failure');eq(str_contains($out['body'],'SYNTHETIC_ORIGINAL'),false,'no fallback');
$s->allow=false;eq($r->dispatch('GET',$p,$actor)['http'],404,'revocation checked anew');eq($s->reads,2,'no new read');
echo "Media dispatch (fake renderer): $n assertions passed\n";
