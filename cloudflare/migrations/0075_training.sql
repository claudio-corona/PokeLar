-- Activity session engine and Pokémon training, adapted from the PHP/MariaDB
-- activities migrations for D1: TEXT ids, JSON in TEXT columns, CHECK in place
-- of ENUM. Budget rows live in activity_budgets (0053); the PHP budget FK has
-- no Cloudflare equivalent, debits guard on revision instead.

CREATE TABLE as_operations (
  id TEXT PRIMARY KEY,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  trainer INTEGER NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  actor TEXT NOT NULL REFERENCES accounts(id),
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('crafting','foraging','repair','pokemon_training')),
  status TEXT NOT NULL CHECK(status IN ('started','succeeded','failed')),
  cost_ut INTEGER NOT NULL CHECK(cost_ut BETWEEN 1 AND 2147483647),
  result_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
  UNIQUE(campaign,actor,request_key),
  UNIQUE(campaign,id,canonical_day),
  CHECK((status='started' AND result_json IS NULL) OR
        (status IN ('succeeded','failed') AND result_json IS NOT NULL AND json_valid(result_json)))
);

CREATE TABLE as_participants (
  campaign TEXT NOT NULL,
  operation TEXT NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  trainer INTEGER NOT NULL,
  participation_role TEXT NOT NULL CHECK(participation_role IN ('principal','helper')),
  debit_ut INTEGER NOT NULL CHECK(debit_ut BETWEEN 1 AND 2147483647),
  open_trainer INTEGER,
  PRIMARY KEY(campaign,operation,trainer),
  FOREIGN KEY(campaign,operation,canonical_day) REFERENCES as_operations(campaign,id,canonical_day),
  UNIQUE(campaign,operation,participation_role),
  UNIQUE(campaign,open_trainer),
  CHECK(open_trainer IS NULL OR open_trainer=trainer)
);

CREATE TABLE as_session_steps (
  campaign TEXT NOT NULL,
  operation TEXT NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  step_no INTEGER NOT NULL CHECK(step_no>=0),
  actor TEXT NOT NULL REFERENCES accounts(id),
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('started','succeeded','failed')),
  result_json TEXT NOT NULL CHECK(json_valid(result_json)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(campaign,operation,step_no),
  FOREIGN KEY(campaign,operation,canonical_day) REFERENCES as_operations(campaign,id,canonical_day),
  UNIQUE(campaign,operation,actor,request_key)
);

CREATE TABLE as_session_control (
  campaign TEXT NOT NULL,
  operation TEXT NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  execution_day INTEGER NOT NULL CHECK(execution_day>=0),
  window_revision INTEGER NOT NULL,
  budget_revision INTEGER NOT NULL,
  requires_device INTEGER NOT NULL CHECK(requires_device IN (0,1)),
  interruption TEXT CHECK(interruption IS NULL OR interruption IN ('device_zero','access_revoked','domain_impossible')),
  PRIMARY KEY(campaign,operation),
  FOREIGN KEY(campaign,operation,canonical_day) REFERENCES as_operations(campaign,id,canonical_day)
);

CREATE TABLE as_training_batches (
  id TEXT PRIMARY KEY,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  trainer INTEGER NOT NULL,
  actor TEXT NOT NULL REFERENCES accounts(id),
  context_revision TEXT NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  description TEXT NOT NULL CHECK(length(description)<=1000),
  FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
  UNIQUE(campaign,actor,request_key),
  UNIQUE(campaign,id,canonical_day)
);

CREATE TABLE as_training_entries (
  id TEXT PRIMARY KEY,
  campaign TEXT NOT NULL,
  batch TEXT NOT NULL,
  pokemon INTEGER NOT NULL,
  canonical_day INTEGER NOT NULL CHECK(canonical_day>=0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','approved','declined','started')),
  revision INTEGER NOT NULL DEFAULT 0,
  approval_json TEXT,
  charged_day INTEGER,
  operation TEXT,
  PRIMARY KEY(campaign,id),
  UNIQUE(campaign,batch,pokemon),
  UNIQUE(campaign,pokemon,charged_day),
  UNIQUE(campaign,operation),
  FOREIGN KEY(campaign,batch,canonical_day) REFERENCES as_training_batches(campaign,id,canonical_day),
  FOREIGN KEY(campaign,pokemon) REFERENCES admin_pokemon(campaign,pokemon),
  FOREIGN KEY(campaign,operation,canonical_day) REFERENCES as_operations(campaign,id,canonical_day),
  CHECK((status='started' AND operation IS NOT NULL AND charged_day IS NOT NULL AND charged_day=canonical_day) OR
        (status<>'started' AND operation IS NULL AND charged_day IS NULL)),
  CHECK((status IN ('approved','started') AND approval_json IS NOT NULL AND json_valid(approval_json)) OR
        (status IN ('requested','declined') AND approval_json IS NULL))
);

CREATE TABLE pokemon_training_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  pokemon INTEGER NOT NULL,
  request_id TEXT NOT NULL,
  actor TEXT,
  action TEXT NOT NULL,
  points_delta INTEGER NOT NULL,
  points_after INTEGER NOT NULL CHECK(points_after BETWEEN 0 AND 4294967295),
  details TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(campaign,pokemon) REFERENCES admin_pokemon(campaign,pokemon),
  UNIQUE(campaign,pokemon,request_id)
);

-- Training history follows the Pokémon card through the cleanup cascade
-- (PHP parity: ON DELETE CASCADE on the trainer_pokemon reference).
DROP TRIGGER admin_pokemon_cleanup;
CREATE TRIGGER admin_pokemon_cleanup BEFORE DELETE ON admin_pokemon
BEGIN
  DELETE FROM wild_profiles WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM profiles WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM holders WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM dex_members WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM dex_targets WHERE campaign=OLD.campaign AND CAST(target->>'$.pokemonId' AS INTEGER)=OLD.pokemon;
  DELETE FROM scene_move_receipts WHERE campaign=OLD.campaign AND pokemon_id=OLD.pokemon AND status='pending';
  DELETE FROM locked_wounds WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM battle_shadow_wounds WHERE campaign=OLD.campaign AND pokemon_id=OLD.pokemon;
  DELETE FROM battle_condition_state WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM item_progression WHERE campaign=OLD.campaign AND kind='pokemon' AND subject=OLD.pokemon;
  DELETE FROM defensive_traits WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM vital_traits WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM pokemon_happiness_baseline WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM pokemon_training_history WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  UPDATE campaign_clock SET revision=revision+1,effects=(
    SELECT json_group_array(json(value)) FROM json_each(effects)
    WHERE CAST(value->>'$.pokemon_id' AS INTEGER) IS NOT OLD.pokemon
  ) WHERE campaign=OLD.campaign AND EXISTS (
    SELECT 1 FROM json_each(effects) WHERE CAST(value->>'$.pokemon_id' AS INTEGER)=OLD.pokemon
  );
END;