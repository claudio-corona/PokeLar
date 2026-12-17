<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli'||!isset($db))exit;
foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')") as $campaign){
    $scope=$campaign['id'];
    foreach(pokelar_fetch_module_definitions($db,true,$scope) as $def){
        unset($def['config']['scanFolder']);
        row('module_defs',[$scope,$def['moduleId'],json_encode($def,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE)]);
    }
    $q=$db->prepare("SELECT r.id,r.campaign_id,r.module_id,r.trainer_scope_id,r.successes,r.success_label,
        r.title,r.description,r.telemetry,r.notes,r.is_secret,r.is_active,r.updated_at
        FROM master_module_responses r JOIN module_definitions d ON d.module_id=r.module_id
        WHERE r.campaign_id=? AND ((r.trainer_id IS NULL AND r.trainer_scope_id=0)
         OR (r.trainer_scope_id=r.trainer_id AND EXISTS(SELECT 1 FROM trainers t
         WHERE t.id=r.trainer_id AND t.campaign_id=r.campaign_id AND t.is_archived=0)))");
    $q->execute([$scope]);
    foreach($q as $r)row('responses',$r);
}
