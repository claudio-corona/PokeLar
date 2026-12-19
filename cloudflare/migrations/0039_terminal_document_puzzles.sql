DROP INDEX scene_entity_one_pending;
CREATE UNIQUE INDEX scene_entity_one_pending
 ON scene_entity_operations(campaign,trainer_id,entity_id,interaction_type)
 WHERE status='pending' AND interaction_type<>'DECRYPT';
CREATE UNIQUE INDEX scene_document_one_pending
 ON scene_entity_operations(campaign,entity_id,trainer_id,requester,context_revision,entity_revision,location,position_revision,
   json_extract(config_json,'$.terminalRevision'),json_extract(config_json,'$.documentId'))
 WHERE status='pending' AND interaction_type='DECRYPT';
