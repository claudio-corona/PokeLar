-- Campo già presente nelle installazioni con le vecchie migrazioni strumenti.
-- Aggiunta idempotente per installazioni che ne sono prive. Nessun aggiornamento dati.
ALTER TABLE items ADD COLUMN IF NOT EXISTS effect_definitions_json LONGTEXT NULL;
