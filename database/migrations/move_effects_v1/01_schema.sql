-- Pokelar / effetti aggiuntivi mosse v1 (MariaDB 10.11)
-- DDL: eseguire in TEST dopo backup; ALTER TABLE fa commit implicito.
-- Preserva properties_json e ogni campo esistente.
ALTER TABLE moves ADD COLUMN IF NOT EXISTS effects_json LONGTEXT NULL
  CHECK (effects_json IS NULL OR JSON_VALID(effects_json));
SHOW COLUMNS FROM moves LIKE 'effects_json';
