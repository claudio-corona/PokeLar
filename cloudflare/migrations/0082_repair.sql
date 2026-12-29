-- Secondary Activity Repair (AS) tables adapted from database/migrations/activities/08_repair.sql
-- for D1: TEXT campaign/operation ids matching 0075_training.sql, and scene_entity_* FKs
-- matching 0032_scene_entity_archive.sql and 0033_scene_entity_operations.sql.

CREATE TABLE as_repair_config (
  campaign TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  cost_ut INTEGER NOT NULL CHECK(cost_ut BETWEEN 1 AND 2147483647),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
  PRIMARY KEY(campaign,entity_id),
  FOREIGN KEY(campaign,entity_id) REFERENCES scene_entity_instances(campaign,entity) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX scene_entity_operations_campaign_id ON scene_entity_operations(campaign,id);

CREATE TABLE as_repair_links (
  campaign TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  entity_operation_id INTEGER NOT NULL,
  PRIMARY KEY(campaign,operation_id),
  UNIQUE(entity_operation_id),
  FOREIGN KEY(campaign,operation_id,canonical_day) REFERENCES as_operations(campaign,id,canonical_day) ON DELETE RESTRICT,
  FOREIGN KEY(campaign,entity_operation_id) REFERENCES scene_entity_operations(campaign,id) ON DELETE RESTRICT
);
