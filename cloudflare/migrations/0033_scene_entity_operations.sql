CREATE TABLE scene_entity_operations (
 id INTEGER PRIMARY KEY,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 entity_id INTEGER NOT NULL,
 trainer_id INTEGER NOT NULL,
 requester TEXT NOT NULL,
 context_revision TEXT NOT NULL,
 request_key TEXT NOT NULL,
 interaction_type TEXT NOT NULL,
 entity_revision INTEGER NOT NULL,
 location INTEGER NOT NULL,
 position_revision INTEGER NOT NULL,
 config_json TEXT NOT NULL CHECK(json_valid(config_json)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','applied','rejected','cancelled')),
 decision_key TEXT,
 result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
 UNIQUE(campaign,trainer_id,request_key)
);
CREATE UNIQUE INDEX scene_entity_one_pending
 ON scene_entity_operations(campaign,trainer_id,entity_id,interaction_type) WHERE status='pending';
