<?php
declare(strict_types=1);
if (PHP_SAPI!=='cli'||!preg_match('~^/tmp/pokelar-items-[\w-]+/maria\.sock$~D',$argv[1]??'')) exit(2);
require_once __DIR__.'/../scripts/mc02_skill_cleanup.php';
$pdo=new PDO('mysql:unix_socket='.$argv[1].';dbname=pokelar_item_test;charset=utf8mb4','root','',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
function check(bool $ok,string $label):void {if(!$ok)throw new RuntimeException($label);}
function refuses(callable $fn):void {try{$fn();}catch(DomainException){return;}throw new RuntimeException('Expected refusal');}
check((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()===1,'MariaDB socket only');
$pdo->exec("ALTER TABLE trainers ADD COLUMN IF NOT EXISTS campaign_id VARCHAR(64) DEFAULT 'master';
    ALTER TABLE trainer_pokemon ADD COLUMN IF NOT EXISTS campaign_id VARCHAR(64) DEFAULT 'master';
    ALTER TABLE battle_encounters ADD COLUMN IF NOT EXISTS campaign_id VARCHAR(64) DEFAULT 'master'");
$pdo->exec("INSERT IGNORE INTO campaign_config(id) VALUES ('master')");
$pdo->exec("INSERT INTO trainers(id,trnr_code,name,trainer_type,campaign_id) VALUES(1,'MC02','Fixture','PG','master'),(2,'OTHER','Other','PG','other')");
$insert=$pdo->prepare("INSERT INTO trainer_pokemon(id,trainer_id,name,rank_label,training_points,campaign_id,skills_json,progression_json) VALUES(?,?,?,'Standard',12,?,?,?)");
$insert->execute([11,1,'Alpha','master','{\"Empatia\":2,\"empathy\":2,\"medicine\":1,\"brawl\":3}','{\"pending\":{\"skills\":4},\"allocated\":{\"skills\":{\"empathy\":2,\"medicine\":1,\"brawl\":3}}}']);
$insert->execute([22,1,'Beta','master','{\"medicine\":1,\"Medicina\":2}',null]);
$insert->execute([33,2,'Other','other','{\"medicine\":2}',null]);
$snapshot=static fn()=> $pdo->query('SELECT id,skills_json,progression_json,training_points,rank_label FROM trainer_pokemon ORDER BY id')->fetchAll();
$initial=$snapshot();
$plan=pokelar_mc02_plan($pdo,'master');
check($plan['checked']===2&&isset($plan['warnings'][22])&&$plan['refund']===3&&$snapshot()===$initial,'Dry run and other campaign excluded');
refuses(fn()=>pokelar_mc02_apply($pdo,'master',$plan['digest']));
check($snapshot()===$initial,'Ambiguous row rolls back whole campaign');
$pdo->exec("UPDATE trainer_pokemon SET skills_json='{\"medicine\":1}' WHERE id=22");
$before=$snapshot();$plan=pokelar_mc02_plan($pdo,'master');
refuses(fn()=>pokelar_mc02_apply($pdo,'master',str_repeat('0',64)));
check($snapshot()===$before,'Stale digest rejected');
$pdo->exec("INSERT INTO battle_encounters(id,name,status,state_json,campaign_id) VALUES (9,'Fixture','draft','{}','master')");
refuses(fn()=>pokelar_mc02_apply($pdo,'master',$plan['digest']));
$pdo->exec("DELETE FROM battle_encounters WHERE id=9");
$result=pokelar_mc02_apply($pdo,'master',$plan['digest']);
check($result===['updated'=>2,'refund'=>4],'Transactional refund');
$after=$snapshot();$p=json_decode($after[0]['progression_json'],true,512,JSON_THROW_ON_ERROR);
check(json_decode($after[0]['skills_json'],true)===['brawl'=>3]&&$p['pending']['skills']===7,'Points preserved');
check($after[0]['training_points']===$before[0]['training_points']&&$after[0]['rank_label']===$before[0]['rank_label']&&$after[2]===$before[2],'Rank, TP and other scope untouched');
$again=pokelar_mc02_plan($pdo,'master');
check(!$again['changes']&&pokelar_mc02_apply($pdo,'master',$again['digest'])===['updated'=>0,'refund'=>0],'No double refund');
check($snapshot()===$after,'Second apply no writes');
echo "PASS MC02 isolated database dry run, anomalies, stale plan, encounter gate, atomic refund and idempotence\n";
