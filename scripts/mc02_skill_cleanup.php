<?php
declare(strict_types=1);
// Maintenance only: never included by HTTP routes or automatic migrations.
// Requires a private maintenance window and a verified restorable backup.
if (PHP_SAPI!=='cli') exit(2);
require_once __DIR__.'/../public/api/bootstrap.php';
require_once __DIR__.'/../public/api/progression.php';

function pokelar_mc02_plan(PDO $pdo,string $scope,bool $lock=false): array
{
    if ($scope==='') throw new DomainException('Campagna obbligatoria.');
    if ($lock&&!$pdo->inTransaction()) throw new LogicException('Transazione obbligatoria.');
    $suffix=$lock?' FOR UPDATE':'';
    $q=$pdo->prepare('SELECT id FROM campaign_config WHERE id=?'.$suffix);
    $q->execute([$scope]);
    if (!$q->fetchColumn()) throw new DomainException('Campagna non disponibile.');
    // Refuse to modify any live or prepared encounter, including unclosed
    // ended scenes. No snapshots are rewritten by the migration.
    $q=$pdo->prepare('SELECT status,state_json FROM battle_encounters WHERE campaign_id=?'.$suffix);
    $q->execute([$scope]);
    foreach ($q->fetchAll(PDO::FETCH_ASSOC) as $encounter) {
        $state=json_decode($encounter['state_json'],true,512,JSON_THROW_ON_ERROR);
        if ($encounter['status']!=='ended'||($state['sceneEnded']??true)===false)
            throw new DomainException('Chiudi tutti gli incontri e le scene prima della bonifica.');
    }
    $q=$pdo->prepare('SELECT p.id,p.trainer_id,p.skills_json,p.progression_json,p.training_points,p.rank_label,
        t.campaign_id AS owner_campaign FROM trainer_pokemon p LEFT JOIN trainers t ON t.id=p.trainer_id
        WHERE p.campaign_id=? ORDER BY p.id'.$suffix);
    $q->execute([$scope]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    $changes=[];$warnings=[];$refund=0;$hash=hash_init('sha256');hash_update($hash,$scope);
    foreach ($rows as $row) {
        $id=(int)$row['id'];
        hash_update($hash,json_encode($row,JSON_THROW_ON_ERROR));
        if ($row['trainer_id']!==null&&$row['owner_campaign']!==$scope) {
            $warnings[$id]=['Proprietario fuori campagna: verifica manuale.'];continue;
        }
        try {$plan=pokelar_pokemon_skill_cleanup_row($row);}
        catch (DomainException $e) {$warnings[$id]=[$e->getMessage()];continue;}
        if ($plan['warnings']) {$warnings[$id]=$plan['warnings'];continue;}
        if (!$plan['removed']) continue;
        if ($plan['refund']>PHP_INT_MAX-$refund) throw new DomainException('Totale rimborso fuori limite.');
        $refund+=$plan['refund'];
        $changes[$id]=$plan;
    }
    return ['scope'=>$scope,'digest'=>hash_final($hash),'checked'=>count($rows),'changes'=>$changes,'warnings'=>$warnings,'refund'=>$refund];
}

function pokelar_mc02_apply(PDO $pdo,string $scope,string $expectedDigest):array
{
    if ($pdo->inTransaction()) throw new LogicException('La bonifica deve possedere la transazione.');
    $pdo->beginTransaction();
    try {
        $plan=pokelar_mc02_plan($pdo,$scope,true);
        if (!hash_equals($plan['digest'],$expectedDigest)||$plan['warnings'])
            throw new DomainException('Audit cambiato o anomalie presenti: nessuna scrittura.');
        $q=$pdo->prepare('UPDATE trainer_pokemon SET skills_json=?,progression_json=? WHERE id=? AND campaign_id=?');
        foreach ($plan['changes'] as $id=>$row) {
            $q->execute([json_encode((object)$row['skills'],JSON_THROW_ON_ERROR),json_encode((object)$row['state'],JSON_THROW_ON_ERROR),$id,$scope]);
            if ($q->rowCount()!==1) throw new DomainException('Riga cambiata durante la bonifica.');
        }
        $pdo->commit();
        return ['updated'=>count($plan['changes']),'refund'=>$plan['refund']];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        throw $e;
    }
}

if (realpath($_SERVER['SCRIPT_FILENAME']??'')!==__FILE__) return;
$options=getopt('', ['campaign:','apply','digest:','backup-verified','config:']);
try {
    $scope=$options['campaign']??null;
    $dsn=getenv('POKELAR_MC02_DSN');
    $user=getenv('POKELAR_MC02_USER')?:'';$password=getenv('POKELAR_MC02_PASSWORD')?:'';
    if(isset($options['config'])){
        $path=$options['config'];
        if(!is_string($path)||!is_file($path)||!is_readable($path))throw new DomainException('Configurazione non leggibile.');
        $cfg=require $path;
        if(!is_array($cfg)||empty($cfg['DB_NAME'])||empty($cfg['DB_USER']))throw new DomainException('Configurazione database incompleta.');
        $dsn=sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4',$cfg['DB_HOST']??'127.0.0.1',(int)($cfg['DB_PORT']??3306),$cfg['DB_NAME']);
        $user=$cfg['DB_USER'];$password=$cfg['DB_PASS']??'';
    }
    if (!is_string($scope)||$scope===''||!is_string($dsn)||!str_starts_with($dsn,'mysql:'))
        throw new DomainException('Indica --campaign e --config oppure POKELAR_MC02_DSN.');
    $pdo=new PDO($dsn,$user,$password,
        [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
    if (isset($options['apply'])) {
        if (!isset($options['backup-verified'])||!is_string($options['digest']??null))
            throw new DomainException('Apply richiede audit approvato, --digest e --backup-verified.');
        $result=pokelar_mc02_apply($pdo,$scope,$options['digest']);
    } else {
        $plan=pokelar_mc02_plan($pdo,$scope);
        $result=['campaign'=>$scope,'checked'=>$plan['checked'],'affected'=>count($plan['changes']),
            'refund'=>$plan['refund'],'warnings'=>$plan['warnings'],'digest'=>$plan['digest']];
    }
    echo json_encode($result,JSON_THROW_ON_ERROR|JSON_PRETTY_PRINT|JSON_UNESCAPED_UNICODE).PHP_EOL;
    exit(empty($result['warnings'])?0:1);
} catch (DomainException $e) {fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);}
catch (Throwable $e) {fwrite(STDERR,"Bonifica non completata: verifica configurazione/schema in privato.\n");exit(1);}
