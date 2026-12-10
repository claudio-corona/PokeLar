<?php
declare(strict_types=1);
require __DIR__.'/../public/api/schema_readiness.php';
$n=0;
function ck(bool $b,string $label): void {global $n;if(!$b)throw new RuntimeException($label);$n++;}
$c=['x'=>['tables'=>['a'=>['id','owner'],'b'=>['id']],'unique'=>['a'=>[['owner','id']]]]];
$cols=[['table_name'=>'a','column_name'=>'id','engine'=>'InnoDB'],['table_name'=>'a','column_name'=>'owner','engine'=>'InnoDB'],['table_name'=>'b','column_name'=>'id','engine'=>'InnoDB']];
$keys=[['table_name'=>'a','index_name'=>'u','column_name'=>'id','seq_in_index'=>2,'sub_part'=>null],['table_name'=>'a','index_name'=>'u','column_name'=>'owner','seq_in_index'=>1,'sub_part'=>null]];
$ready=fn($co,$ke)=>pokelar_evaluate_feature_schema($c,$co,$ke)['x'];
ck($ready($cols,$keys),'exact unique index independent of row order');
ck(!$ready(array_slice($cols,0,2),$keys),'missing table');
ck(!$ready([$cols[0],$cols[2]],$keys),'missing column');
$wrong=$cols;$wrong[0]['engine']='MyISAM';$wrong[1]['engine']='MyISAM';ck(!$ready($wrong,$keys),'nontransactional table');
ck(!$ready($cols,[]),'missing unique constraint');
$wrong=$keys;$wrong[0]['seq_in_index']=1;$wrong[1]['seq_in_index']=2;ck(!$ready($cols,$wrong),'wrong index order');
$wrong=$keys;$wrong[1]['sub_part']=5;ck(!$ready($cols,$wrong),'prefix unique rejected');
$wrong=$keys;$wrong[]=['table_name'=>'a','index_name'=>'u','column_name'=>'extra','seq_in_index'=>3,'sub_part'=>null];ck(!$ready($cols,$wrong),'superset unique rejected');
ck(count(pokelar_feature_schema_contracts())===8,'eight feature contracts');
echo "OK $n schema metadata checks (pure)\n";
