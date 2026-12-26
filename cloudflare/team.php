<?php
// Snapshot the trainer-visible projection and keep private notes in a separate column.
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
function exportPorygon(array $member):int{
    $dex=ltrim(preg_replace('/[^0-9]/','',(string)$member['dexNumber']),'0');
    $species=preg_replace('/[^a-z0-9]/','',strtolower((string)$member['species']));
    return (int)(in_array($dex,['137','233','474'],true)||(!$dex&&in_array($species,['porygon','porygon2','porygonz'],true)));
}
$findOwner=$db->prepare('SELECT progression_json FROM trainers WHERE campaign_id=? AND id=?');
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    foreach(pokelar_cam_http_peers($db,['campaignId'=>$scope]) as $t){
        $id=(int)$t['id'];
        $findOwner->execute([$scope,$id]);
        $device=pokelar_progression_state($findOwner->fetch())['megaDevice']??null;
        row('team_settings',[$scope,$id,pokelar_rank_index($t['rank']),$device]);
        $sheet=pokelar_fetch_trainer_bundle($db,$id,true,true,$scope);
        foreach($sheet['members'] as $member){
            $private=$member['masterNotes'];
            unset($member['masterNotes'],$member['disobedience']);
            if($member['megaSummary']){
                unset($member['megaSummary']['deviceName'],$member['megaSummary']['invalidDevice']);
            }
            row('profiles',[$scope,$member['dbId'],pokelar_rank_index($member['rank']),exportPorygon($member),
                json_encode($member,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$private]);
        }
    }
}
