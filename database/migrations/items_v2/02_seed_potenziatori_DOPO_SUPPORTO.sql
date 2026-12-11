-- Pokelar: potenziatori_v2, 18 profili. MariaDB 10.11 / HeidiSQL.
-- Backup prima della scrittura. Nessun DDL persistente, nessuna modifica a inventari o effetti attivi.
-- Modifica esclusivamente items.effect_definitions_json se NULL. Profili diversi preservati.
-- Eseguire il file intero. Anteprima = 0, scrittura = 1.
SET NAMES utf8mb4;
SET @applica := 0;
-- NON ESEGUIRE in scrittura prima del supporto applicativo e della sua verifica.
-- Doppio consenso: @motore_compatibile=1 SOLO dopo conferma del codice.
SET @motore_compatibile := 0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_potenziatori_v2;
CREATE TEMPORARY TABLE tmp_pokelar_potenziatori_v2 (
  item_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  slug VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  effetto_dump LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  profilo LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (JSON_VALID(profilo))
) ENGINE=InnoDB;
INSERT INTO tmp_pokelar_potenziatori_v2(item_id,slug,effetto_dump,profilo) VALUES
  (153, 'sciarpaseta', 'Aggiunge 1 dado di danno alle mosse di tipo Normale.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"normal","amount":1}]}'),
  (154, 'carbonella', 'Aggiunge 1 dado di danno alle mosse di tipo Fuoco.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"fire","amount":1}]}'),
  (155, 'acquamagica', 'Aggiunge 1 dado di danno alle mosse di tipo Acqua.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"water","amount":1}]}'),
  (156, 'miracolseme', 'Aggiunge 1 dado di danno alle mosse di tipo Erba.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"grass","amount":1}]}'),
  (157, 'calamita', 'Aggiunge 1 dado di danno alle mosse di tipo Elettro.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"electric","amount":1}]}'),
  (158, 'gelomai', 'Aggiunge 1 dado di danno alle mosse di tipo Ghiaccio.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"ice","amount":1}]}'),
  (159, 'cinturanera', 'Aggiunge 1 dado di danno alle mosse di tipo Lotta.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"fighting","amount":1}]}'),
  (160, 'velenospina', 'Aggiunge 1 dado di danno alle mosse di tipo Veleno.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"poison","amount":1}]}'),
  (161, 'sabbiasoffice', 'Aggiunge 1 dado di danno alle mosse di tipo Terra.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"ground","amount":1}]}'),
  (162, 'beccoaffilato', 'Aggiunge 1 dado di danno alle mosse di tipo Volante.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"flying","amount":1}]}'),
  (163, 'cucchiaiotorto', 'Aggiunge 1 dado di danno alle mosse di tipo Psico.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"psychic","amount":1}]}'),
  (164, 'polverargento', 'Aggiunge 1 dado di danno alle mosse di tipo Coleottero.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"bug","amount":1}]}'),
  (165, 'pietradura', 'Aggiunge 1 dado di danno alle mosse di tipo Roccia.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"rock","amount":1}]}'),
  (166, 'spettrotarga', 'Aggiunge 1 dado di danno alle mosse di tipo Spettro.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"ghost","amount":1}]}'),
  (167, 'dentedidrago', 'Aggiunge 1 dado di danno alle mosse di tipo Drago.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"dragon","amount":1}]}'),
  (168, 'occhialineri', 'Aggiunge 1 dado di danno alle mosse di tipo Buio.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"dark","amount":1}]}'),
  (169, 'metalcoperta', 'Aggiunge 1 dado di danno alle mosse di tipo Acciaio.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"steel","amount":1}]}'),
  (170, 'ali-fatate', 'Aggiunge 1 dado di danno alle mosse di tipo Folletto.', '{"version":1,"trigger":"held","effects":[{"kind":"damageDice","moveType":"fairy","amount":1}]}');
START TRANSACTION;
SELECT i.id FROM items i JOIN tmp_pokelar_potenziatori_v2 t ON i.id=t.item_id ORDER BY i.id FOR UPDATE;
SELECT COUNT(*) INTO @incongruenze FROM tmp_pokelar_potenziatori_v2 t LEFT JOIN items i ON i.id=t.item_id
WHERE i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY))
 OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY));
SET @scrivi := IF(@applica=1 AND @incongruenze=0 AND @motore_compatibile=1,1,0);
SELECT DATABASE() AS db_corrente,@applica AS applica,@incongruenze AS incoerenze_bloccanti,@scrivi AS scrittura_abilitata;
SELECT t.item_id,t.slug,i.name,i.effect,i.effect_definitions_json AS profilo_attuale,t.profilo AS profilo_proposto,
 CASE WHEN i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) THEN 'INCONGRUENZA - blocca seed'
 WHEN i.effect_definitions_json IS NULL THEN 'Da inserire'
 WHEN JSON_VALID(i.effect_definitions_json)<>1 THEN 'Profilo non valido - preservato'
 WHEN JSON_EQUALS(i.effect_definitions_json,t.profilo)=1 THEN 'Gia presente'
 ELSE 'Profilo differente - preservato' END AS esito
FROM tmp_pokelar_potenziatori_v2 t LEFT JOIN items i ON i.id=t.item_id ORDER BY t.item_id;
UPDATE items i JOIN tmp_pokelar_potenziatori_v2 t ON i.id=t.item_id AND CAST(i.slug AS BINARY)=CAST(t.slug AS BINARY)
SET i.effect_definitions_json=t.profilo
WHERE @scrivi=1 AND CAST(i.effect AS BINARY)=CAST(t.effetto_dump AS BINARY) AND i.effect_definitions_json IS NULL;
SELECT ROW_COUNT() AS profili_aggiornati;
COMMIT;
SELECT COUNT(*) AS profili_attesi_presenti FROM tmp_pokelar_potenziatori_v2 t JOIN items i ON i.id=t.item_id
WHERE CAST(i.slug AS BINARY)=CAST(t.slug AS BINARY)
AND CASE WHEN JSON_VALID(i.effect_definitions_json)=1 THEN JSON_EQUALS(i.effect_definitions_json,t.profilo) ELSE 0 END=1;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_potenziatori_v2;
