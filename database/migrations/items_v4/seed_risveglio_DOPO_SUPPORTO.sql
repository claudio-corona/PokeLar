-- Pokelar v4 / risveglio: 4 profili proposti. MariaDB 10.11 / HeidiSQL.
-- NON importare prima che Codex abbia implementato E verificato questo esatto contratto.
-- Eseguire il file intero, con backup. Anteprima predefinita. Nessuna DDL persistente.
-- Solo use_profile_json NULL: non sovrascrive profili diversi né tocca inventari.
SET NAMES utf8mb4;
SET @applica := 0;
SET @motore_compatibile := 0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_v4_risveglio;
CREATE TEMPORARY TABLE tmp_pokelar_v4_risveglio (
 item_id BIGINT UNSIGNED PRIMARY KEY, slug VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
 effetto_dump LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 profilo LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (JSON_VALID(profilo))
) ENGINE=InnoDB;
INSERT INTO tmp_pokelar_v4_risveglio(item_id,slug,effetto_dump,profilo) VALUES
  (32, CONVERT(0x7265766974616c697a7a616e7465 USING utf8mb4), CONVERT(0x496c20506f6bc3a96d6f6e2072697072656e646520636f6e6f7363656e7a61206520726563757065726120312050532e USING utf8mb4), CONVERT(0x7b22746172676574223a22656974686572222c2265666665637473223a5b7b2274797065223a22726576697665222c226d6f6465223a226f6e654870222c226f757473696465426174746c654f6e6c79223a66616c73657d5d7d USING utf8mb4)),
  (33, CONVERT(0x7265766974616c697a7a616e74652d6d6178 USING utf8mb4), CONVERT(0x496c20506f6bc3a96d6f6e2072697072656e646520636f6e6f7363656e7a61206520726563757065726120747574746920692050532e USING utf8mb4), CONVERT(0x7b22746172676574223a22656974686572222c2265666665637473223a5b7b2274797065223a22726576697665222c226d6f6465223a2266756c6c4870222c226f757473696465426174746c654f6e6c79223a66616c73657d5d7d USING utf8mb4)),
  (34, CONVERT(0x766974616c65726261 USING utf8mb4), CONVERT(0x496c20506f6bc3a96d6f6e2072697072656e646520636f6e6f7363656e7a61206520726563757065726120747574746920692050532e USING utf8mb4), CONVERT(0x7b22746172676574223a22656974686572222c2265666665637473223a5b7b2274797065223a22726576697665222c226d6f6465223a2266756c6c4870222c226f757473696465426174746c654f6e6c79223a66616c73657d5d7d USING utf8mb4)),
  (44, CONVERT(0x6d69656c652d6d6178 USING utf8mb4), CONVERT(0x496c20506f6bc3a96d6f6e2072697072656e646520636f6e6f7363656e7a61206520726563757065726120747574746920692050532e USING utf8mb4), CONVERT(0x7b22746172676574223a22706f6b656d6f6e222c2265666665637473223a5b7b2274797065223a22726576697665222c226d6f6465223a2266756c6c4870222c226f757473696465426174746c654f6e6c79223a747275657d5d7d USING utf8mb4));
START TRANSACTION;
SELECT i.id FROM items i JOIN tmp_pokelar_v4_risveglio t ON i.id=t.item_id ORDER BY i.id FOR UPDATE;
SELECT COUNT(*) INTO @incongruenze FROM tmp_pokelar_v4_risveglio t LEFT JOIN items i ON i.id=t.item_id
WHERE i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY));
SET @scrivi := IF(@applica=1 AND @motore_compatibile=1 AND @incongruenze=0,1,0);
SELECT DATABASE() AS db_corrente,@applica AS applica,@motore_compatibile AS motore_compatibile,@incongruenze AS incoerenze_bloccanti,@scrivi AS scrittura_abilitata;
SELECT t.item_id,t.slug,i.name,i.effect,i.use_profile_json AS profilo_attuale,t.profilo AS profilo_proposto,
 CASE WHEN i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) THEN 'INCONGRUENZA - blocca seed'
 WHEN i.use_profile_json IS NULL THEN 'Da inserire'
 WHEN JSON_VALID(i.use_profile_json)<>1 THEN 'Profilo non valido - preservato'
 WHEN JSON_EQUALS(i.use_profile_json,t.profilo)=1 THEN 'Gia presente'
 ELSE 'Profilo differente - preservato' END AS esito
FROM tmp_pokelar_v4_risveglio t LEFT JOIN items i ON i.id=t.item_id ORDER BY t.item_id;
UPDATE items i JOIN tmp_pokelar_v4_risveglio t ON i.id=t.item_id AND (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY))
SET i.use_profile_json=t.profilo
WHERE @scrivi=1 AND (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) AND i.use_profile_json IS NULL;
SELECT ROW_COUNT() AS profili_aggiornati;
COMMIT;
SELECT COUNT(*) AS profili_attesi_presenti FROM tmp_pokelar_v4_risveglio t JOIN items i ON i.id=t.item_id
WHERE (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) AND (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) AND CASE WHEN JSON_VALID(i.use_profile_json)=1 THEN JSON_EQUALS(i.use_profile_json,t.profilo) ELSE 0 END=1;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_v4_risveglio;
