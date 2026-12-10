-- R03 D15: legacy startup adds this column, but CAM preview does not run startup DDL.
-- Explicit, repeatable migration; preserves existing ball references and all rows.
ALTER TABLE trainer_pokemon ADD COLUMN IF NOT EXISTS pokeball_item_id BIGINT UNSIGNED NULL;
