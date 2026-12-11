-- PROPOSTA: non eseguire prima del supporto applicativo e backup.
ALTER TABLE moves ADD COLUMN IF NOT EXISTS mechanics_json LONGTEXT NULL CHECK (mechanics_json IS NULL OR JSON_VALID(mechanics_json));
