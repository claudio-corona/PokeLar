-- Solo rollback esplicito, dopo il ripristino del codice precedente.
-- Elimina configurazioni e ricevute. Salvare prima questi dati se devono essere conservati.
-- Gli utilizzi già avvenuti restano registrati sulla scheda e nell’inventario.
DROP TABLE IF EXISTS item_use_receipts;
ALTER TABLE items DROP COLUMN IF EXISTS use_profile_json;
