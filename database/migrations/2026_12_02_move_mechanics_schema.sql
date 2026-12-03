-- Apply manually through HeidiSQL only after the matching PHP release is deployed.
-- This migration is additive and never touches effects_json.
ALTER TABLE moves
    ADD COLUMN IF NOT EXISTS mechanics_json LONGTEXT NULL
    CHECK (mechanics_json IS NULL OR JSON_VALID(mechanics_json));
