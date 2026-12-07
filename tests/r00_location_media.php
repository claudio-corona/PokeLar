<?php
declare(strict_types=1);
// Pure checks of the actual legacy media ACL; no PDO/SQL or HTTP tests.
require __DIR__.'/../public/api/media_routes.php';
$count=0;
function check(bool $ok,string $label): void {global $count;if(!$ok)throw new RuntimeException($label);++$count;echo "PASS $label\n";}
$pub=['is_published'=>1,'is_secret'=>0];$secret=['is_published'=>1,'is_secret'=>1];$unpub=['is_published'=>0,'is_secret'=>0];
foreach([
 ['master',[],true,'master orphan preview'],['master',[$secret],true,'master secret preview'],['trainer',[$pub],true,'published location'],['trainer',[['is_published'=>'1','is_secret'=>'0']],true,'PDO numeric strings'],['trainer',[$pub,$pub],true,'shared only published'],['trainer',[$secret],false,'secret location'],['trainer',[$unpub],false,'unpublished location'],['trainer',[$pub,$secret],false,'mixed public secret denied'],['trainer',[$pub,$unpub],false,'mixed public unpublished denied'],['trainer',[],false,'orphan denied'],['trainer',[[]],false,'missing flags denied'],['anonymous',[$pub],false,'unauthenticated role denied'],['player',[$pub],false,'unknown role denied']
] as [$role,$refs,$expected,$label])check(pokelar_location_media_allowed($role,$refs)===$expected,$label);
echo "OK $count checks (real PHP helpers, no SQL/HTTP)\n";
