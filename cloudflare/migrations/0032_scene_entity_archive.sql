CREATE TABLE scene_entity_models (
 campaign TEXT NOT NULL REFERENCES scene_master_state(campaign), entity INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record)), PRIMARY KEY(campaign,entity)
);
CREATE TABLE scene_entity_instances (
 campaign TEXT NOT NULL REFERENCES scene_master_state(campaign), entity INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record)), PRIMARY KEY(campaign,entity)
);

CREATE TRIGGER project_scene_entity_insert AFTER INSERT ON scene_entity_instances
BEGIN
 UPDATE scene_master_state SET data=json_set(data,
   '$.revision',coalesce(data->>'$.revision',0)+1,
   '$.entities',json((
     SELECT json_group_array(json(summary)) FROM (
       SELECT value summary FROM json_each(data,'$.entities')
         WHERE CAST(value->>'$.id' AS INTEGER)<>NEW.entity
       UNION ALL
       SELECT json_object('id',NEW.entity,'poi_id',NEW.record->>'$.poi_id','category',NEW.record->>'$.category',
         'revision',NEW.record->>'$.revision','state',NEW.record->'$.state')
         WHERE NEW.record->>'$.poi_id' IS NOT NULL
     )
   )))
 WHERE campaign=NEW.campaign;
END;

CREATE TRIGGER project_scene_entity_update AFTER UPDATE ON scene_entity_instances
BEGIN
 UPDATE scene_master_state SET data=json_set(data,
   '$.revision',coalesce(data->>'$.revision',0)+1,
   '$.entities',json((
     SELECT json_group_array(json(summary)) FROM (
       SELECT value summary FROM json_each(data,'$.entities')
         WHERE CAST(value->>'$.id' AS INTEGER)<>NEW.entity
       UNION ALL
       SELECT json_object('id',NEW.entity,'poi_id',NEW.record->>'$.poi_id','category',NEW.record->>'$.category',
         'revision',NEW.record->>'$.revision','state',NEW.record->'$.state')
         WHERE NEW.record->>'$.poi_id' IS NOT NULL
     )
   )))
 WHERE campaign=NEW.campaign;
END;
