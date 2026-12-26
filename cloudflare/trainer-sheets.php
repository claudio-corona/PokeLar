<?php
// Offline projections. Keep the two visibility levels separate, including personal media.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
$encodeSheet=static fn(array $sheet):string=>json_encode($sheet,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE);
$stripDynamic=static function(array $sheet):array{
    unset($sheet['members'],$sheet['borsaItems'],$sheet['inventorySnapshotToken'],$sheet['pokelarConfig'],$sheet['pokedexUpdates']);
    return $sheet;
};
$linked=$db->prepare("SELECT u.id,u.email,u.display_name,m.campaign_role AS role,m.status,u.last_login_at
    FROM campaign_memberships m JOIN app_users u ON u.id=m.user_id
    WHERE m.trainer_id=? AND m.campaign_id=? ORDER BY u.email");
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=(string)$campaign['id'];
    $ctx=['role'=>'master','campaignId'=>$scope];
    [, $index]=pokelar_admin_roster_service($db,$ctx,'GET','/admin/trainers',[],$scope);
    foreach($index['trainers'] as $summary){
        $id=(int)$summary['id'];
        $masterSheet=pokelar_fetch_trainer_bundle($db,$id,true,true,$scope)??throw new RuntimeException('Scheda Master mancante.');
        $linked->execute([$id,$scope]);
        $masterSheet['linkedUsers']=$linked->fetchAll();
        $playerSheet=null;
        if(!$summary['is_archived']){
            $masterSheet=$stripDynamic($masterSheet);
            $playerSheet=$encodeSheet($stripDynamic(pokelar_fetch_trainer_bundle($db,$id,false,true,$scope)));
        }
        row('trainer_sheets',[$scope,$id,$encodeSheet($summary),$encodeSheet($masterSheet),$playerSheet]);
    }
}
if(!touch($dir.'/trainer-sheets'))throw new RuntimeException('Esportazione allenatori incompleta.');
