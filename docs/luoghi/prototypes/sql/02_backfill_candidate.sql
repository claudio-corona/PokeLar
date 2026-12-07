-- CANDIDATO: non eseguire dal branch docs. Dopo 01, preflight, backup, manutenzione.
-- Nessun download, nessuna posizione inventata, nessuna modifica a loot/inventario.
-- Le immagini legacy non verificate restano nascoste nel nuovo modello.
-- La route legacy rimane un potenziale bypass finché non viene migrata e protetta.
START TRANSACTION;
INSERT INTO location_maps (location_id,name,legacy_image_url,legacy_origin_location_id,default_visible,initial_visibility,sort_order)
SELECT l.id,'Mappa principale',l.map_image_url,l.id,0,'hidden',0
FROM locations l
WHERE l.map_image_url IS NOT NULL AND TRIM(l.map_image_url)<>''
AND NOT EXISTS (SELECT 1 FROM location_maps m WHERE m.legacy_origin_location_id=l.id);
INSERT INTO location_runtime (campaign_id,default_movement_mode,revision)
SELECT c.id,'locked',0 FROM campaign_config c WHERE c.id='master'
AND NOT EXISTS (SELECT 1 FROM location_runtime r WHERE r.campaign_id=c.id);
COMMIT;
-- Non cambiare originali o URL già importati. Eseguire senza scrittori concorrenti.
-- Prima del cutover: verificare immagini, chiudere bypass legacy, adattare CRUD/loot,
-- definire migrazione fk_loc_loot_loc CASCADE -> RESTRICT e default nuove bozze.
