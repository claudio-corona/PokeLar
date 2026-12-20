CREATE TRIGGER remove_scene_entity_dependencies BEFORE DELETE ON scene_entity_instances
BEGIN
 UPDATE scene_move_receipts SET status='cancelled'
 WHERE campaign=OLD.campaign AND status='pending' AND link_id IN (
   SELECT j.value->>'$.id' FROM scene_master_state s,json_each(s.data,'$.links') j
   WHERE s.campaign=OLD.campaign AND j.value->>'$.controller_poi_id'=OLD.record->>'$.poi_id'
 );
 UPDATE scene_entity_operations SET status='cancelled'
 WHERE campaign=OLD.campaign AND entity_id=OLD.entity AND status='pending';
 DELETE FROM scene_terminal_reveals WHERE campaign=OLD.campaign AND entity=OLD.entity;
 DELETE FROM scene_terminal_profiles WHERE campaign=OLD.campaign AND entity=OLD.entity;
END;

CREATE TRIGGER project_scene_entity_delete AFTER DELETE ON scene_entity_instances
BEGIN
 UPDATE scene_master_state SET data=json_set(data,
   '$.revision',coalesce(data->>'$.revision',0)+1,
   '$.entities',json((SELECT json_group_array(json(value)) FROM json_each(data,'$.entities')
     WHERE CAST(value->>'$.id' AS INTEGER)<>OLD.entity)),
   '$.links',json((SELECT json_group_array(json(CASE
     WHEN value->>'$.controller_poi_id'=OLD.record->>'$.poi_id'
     THEN json_set(value,'$.controller_poi_id',NULL,'$.access_state','blocked')
     ELSE value END)) FROM json_each(data,'$.links'))))
 WHERE campaign=OLD.campaign;
END;
