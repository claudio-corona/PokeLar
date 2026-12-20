<?php
declare(strict_types=1);
// Trusted offline adapter. Preserve source identifiers used by archive references.
if(PHP_SAPI!=='cli'||!isset($db))exit;
require_once $api.'campaign_camera.php';

foreach($db->query("SELECT id FROM campaign_config WHERE status IN ('active','archived')")->fetchAll() as $campaign){
    $scope=$campaign['id'];
    if(!$noFiles&&pokelar_col_exists($db,'locations','camera_image_url')){
        $locations=$db->prepare('SELECT id,camera_image_url FROM locations WHERE campaign_id=? AND is_published=1 AND is_secret=0');
        $locations->execute([$scope]);
        foreach($locations->fetchAll() as $location){
            $assetId=pokelar_location_reference_id($location['camera_image_url']);
            if($assetId===null)continue;
            $asset=pokelar_camera_asset($db,$scope,$assetId);
            if(!$asset)continue;
            $file=pokelar_camera_bytes($cfg,$asset);
            row('camera_location_assets',[$scope,$location['id'],$assetId,blob($file['bytes']),$file['mime'],
                $file['filename'],strlen($file['bytes'])]);
        }
    }

    if(!$noFiles&&pokelar_table_exists($db,'archive_camera_captures')){
        $captures=$db->prepare('SELECT c.*,d.storage_path,d.owner_trainer_id,d.category,d.content_type,d.file_size_bytes
            FROM archive_camera_captures c JOIN archive_documents d ON d.campaign_id=c.campaign_id AND d.id=c.document_id
            JOIN trainers t ON t.campaign_id=c.campaign_id AND t.id=c.trainer_id
            WHERE c.campaign_id=? AND t.is_archived=0 ORDER BY c.document_id');
        $captures->execute([$scope]);
        foreach($captures->fetchAll(PDO::FETCH_ASSOC) as $capture){
            if(empty($exportedArchiveDocuments[$scope][(string)$capture['document_id']]))continue;
            $doc=$capture;
            $doc['id']=$capture['document_id'];
            $reference=pokelar_camera_archive_reference($db,$doc,$scope);
            if(!$reference)throw new RuntimeException('Ricevuta CAMERA da riconciliare prima dell’esportazione.');
            $file=pokelar_camera_bytes($cfg,$reference['asset']);
            $contentHash=hash('sha256',$file['bytes']);
            if(!hash_equals($reference['contentHash'],$contentHash))
                throw new RuntimeException('Contenuto CAMERA diverso dalla ricevuta originale.');
            $key=blob($file['bytes']);
            row('archive_camera_captures',[$scope,$capture['document_id'],$capture['trainer_id'],$capture['asset_id'],
                $capture['location_id'],$capture['request_key'],hash('sha256',$key),$contentHash,$capture['created_at']]);
        }
    }

    // Only campaign-scoped source tables are suitable for migration.
    foreach([
        'synergy_settings'=>["campaign_id,synergy_id,COALESCE(description,''),is_enabled,updated_at",'campaign_id=?'],
        'synergy_operations'=>['o.id,o.campaign_id,o.trainer_id,o.synergy_id,o.request_key,o.open_key,o.status,o.target,o.intention,o.input_json,o.trial_json,o.roll_json,o.result_json,o.decision,o.archive_document_id,o.acknowledged_at,o.published_at,o.created_at',
            'o.campaign_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign_id=o.campaign_id AND t.id=o.trainer_id AND t.is_archived=0)'],
        'synergy_request_replays'=>['o.campaign_id,o.trainer_id,r.request_key,r.operation_id',
            'o.campaign_id=? AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign_id=o.campaign_id AND t.id=o.trainer_id AND t.is_archived=0)'],
        'synergy_responses'=>['id,campaign_id,synergy_id,trainer_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active,updated_at',
            'campaign_id=? AND (trainer_id IS NULL OR EXISTS(SELECT 1 FROM trainers t WHERE t.campaign_id=synergy_responses.campaign_id AND t.id=synergy_responses.trainer_id AND t.is_archived=0))'],
    ] as $table=>[$columns,$where]){
        if(!pokelar_table_exists($db,$table))continue;
        if(!pokelar_col_exists($db,$table==='synergy_request_replays'?'synergy_operations':$table,'campaign_id'))
            throw new RuntimeException('Sinergie prive di ambito campagna: riconciliare prima dell’esportazione.');
        $from=$table==='synergy_request_replays'
            ?'synergy_request_replays r JOIN synergy_operations o ON o.id=r.operation_id'
            :($table==='synergy_operations'?'synergy_operations o':$table);
        // Older settings/response schemas lack timestamps. They have no authority
        // or revision semantics, so a stable export timestamp is sufficient.
        if(in_array($table,['synergy_settings','synergy_responses'],true)&&!pokelar_col_exists($db,$table,'updated_at'))
            $columns=str_replace('updated_at',"'1970-01-01 00:00:00'",$columns);
        $query=$db->prepare("SELECT $columns FROM $from WHERE $where");
        $query->execute([$scope]);
        foreach($query->fetchAll(PDO::FETCH_NUM) as $entry)row($table,$entry);
    }
}
