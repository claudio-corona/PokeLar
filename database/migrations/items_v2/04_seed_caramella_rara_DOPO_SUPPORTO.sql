-- Pokelar: caramella_rara_v2, 1 profilo. MariaDB 10.11 / HeidiSQL.
-- Backup prima della scrittura. Nessun DDL persistente, nessuna modifica a inventari o effetti attivi.
-- Modifica esclusivamente items.use_profile_json se NULL. Profili diversi preservati.
-- Eseguire il file intero. Anteprima = 0, scrittura = 1.
SET NAMES utf8mb4;
SET @applica := 0;
-- NON ESEGUIRE in scrittura prima del supporto applicativo e della sua verifica.
-- Doppio consenso: @motore_compatibile=1 SOLO dopo conferma del codice.
SET @motore_compatibile := 0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_caramella_rara_v2;
CREATE TEMPORARY TABLE tmp_pokelar_caramella_rara_v2 (
  item_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  slug VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
  effetto_dump LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
  profilo LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (JSON_VALID(profilo))
) ENGINE=InnoDB;
INSERT INTO tmp_pokelar_caramella_rara_v2(item_id,slug,effetto_dump,profilo) VALUES
(72,'caramella-rara','Aumenta di 1 un attributo o un tratto a scelta.','{"target":"pokemon","rule":"rareCandy","choose":"one_attribute_or_trait","amount":1,"duration":"permanent","replacePrevious":true,"allowBeyondLimit":true,"stackWithVitamins":true,"progressionCost":0}');
START TRANSACTION;
SELECT i.id FROM items i JOIN tmp_pokelar_caramella_rara_v2 t ON i.id=t.item_id ORDER BY i.id FOR UPDATE;
SELECT COUNT(*) INTO @incongruenze FROM tmp_pokelar_caramella_rara_v2 t LEFT JOIN items i ON i.id=t.item_id
WHERE i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY))
 OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY));
SET @scrivi := IF(@applica=1 AND @incongruenze=0 AND @motore_compatibile=1,1,0);
SELECT DATABASE() AS db_corrente,@applica AS applica,@incongruenze AS incoerenze_bloccanti,@scrivi AS scrittura_abilitata;
SELECT t.item_id,t.slug,i.name,i.effect,i.use_profile_json AS profilo_attuale,t.profilo AS profilo_proposto,
 CASE WHEN i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) THEN 'INCONGRUENZA - blocca seed'
 WHEN i.use_profile_json IS NULL THEN 'Da inserire'
 WHEN JSON_VALID(i.use_profile_json)<>1 THEN 'Profilo non valido - preservato'
 WHEN JSON_EQUALS(i.use_profile_json,t.profilo)=1 THEN 'Gia presente'
 ELSE 'Profilo differente - preservato' END AS esito
FROM tmp_pokelar_caramella_rara_v2 t LEFT JOIN items i ON i.id=t.item_id ORDER BY t.item_id;
UPDATE items i JOIN tmp_pokelar_caramella_rara_v2 t ON i.id=t.item_id AND CAST(i.slug AS BINARY)=CAST(t.slug AS BINARY)
SET i.use_profile_json=t.profilo
WHERE @scrivi=1 AND CAST(i.effect AS BINARY)=CAST(t.effetto_dump AS BINARY) AND i.use_profile_json IS NULL;
SELECT ROW_COUNT() AS profili_aggiornati;
COMMIT;
SELECT COUNT(*) AS profili_attesi_presenti FROM tmp_pokelar_caramella_rara_v2 t JOIN items i ON i.id=t.item_id
WHERE CAST(i.slug AS BINARY)=CAST(t.slug AS BINARY)
AND CASE WHEN JSON_VALID(i.use_profile_json)=1 THEN JSON_EQUALS(i.use_profile_json,t.profilo) ELSE 0 END=1;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_caramella_rara_v2;
