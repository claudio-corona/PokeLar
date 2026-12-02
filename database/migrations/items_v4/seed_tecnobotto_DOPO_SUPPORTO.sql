-- Pokelar v4 / tecnobotto: 4 profili proposti. MariaDB 10.11 / HeidiSQL.
-- NON importare prima che Codex abbia implementato E verificato questo esatto contratto.
-- Eseguire il file intero, con backup. Anteprima predefinita. Nessuna DDL persistente.
-- Solo effect_definitions_json NULL: non sovrascrive profili diversi né tocca inventari.
SET NAMES utf8mb4;
SET @applica := 0;
SET @motore_compatibile := 0;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_v4_tecnobotto;
CREATE TEMPORARY TABLE tmp_pokelar_v4_tecnobotto (
 item_id BIGINT UNSIGNED PRIMARY KEY, slug VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL UNIQUE,
 effetto_dump LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 profilo LONGTEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL CHECK (JSON_VALID(profilo))
) ENGINE=InnoDB;
INSERT INTO tmp_pokelar_v4_tecnobotto(item_id,slug,effetto_dump,profilo) VALUES
  (320, CONVERT(0x766f6c746d6f64756c6f USING utf8mb4), CONVERT(0x4c61206d6f737361205465636e6f626f74746f20646976656e7461206469207469706f20456c657474726f2e USING utf8mb4), CONVERT(0x7b2276657273696f6e223a312c2274726967676572223a2268656c64222c2265666665637473223a5b7b226b696e64223a226368616e67654d6f766554797065222c226d6f7665536c7567223a22746563686e6f2d626c617374222c226d6f766554797065223a22656c656374726963222c2273706563696573446578223a5b3634395d7d5d7d USING utf8mb4)),
  (321, CONVERT(0x7069726f6d6f64756c6f USING utf8mb4), CONVERT(0x4c61206d6f737361205465636e6f626f74746f20646976656e7461206469207469706f2046756f636f2e USING utf8mb4), CONVERT(0x7b2276657273696f6e223a312c2274726967676572223a2268656c64222c2265666665637473223a5b7b226b696e64223a226368616e67654d6f766554797065222c226d6f7665536c7567223a22746563686e6f2d626c617374222c226d6f766554797065223a2266697265222c2273706563696573446578223a5b3634395d7d5d7d USING utf8mb4)),
  (322, CONVERT(0x67656c6f6d6f64756c6f USING utf8mb4), CONVERT(0x4c61206d6f737361205465636e6f626f74746f20646976656e7461206469207469706f20476869616363696f2e USING utf8mb4), CONVERT(0x7b2276657273696f6e223a312c2274726967676572223a2268656c64222c2265666665637473223a5b7b226b696e64223a226368616e67654d6f766554797065222c226d6f7665536c7567223a22746563686e6f2d626c617374222c226d6f766554797065223a22696365222c2273706563696573446578223a5b3634395d7d5d7d USING utf8mb4)),
  (323, CONVERT(0x6964726f6d6f64756c6f USING utf8mb4), CONVERT(0x4c61206d6f737361205465636e6f626f74746f20646976656e7461206469207469706f2041637175612e USING utf8mb4), CONVERT(0x7b2276657273696f6e223a312c2274726967676572223a2268656c64222c2265666665637473223a5b7b226b696e64223a226368616e67654d6f766554797065222c226d6f7665536c7567223a22746563686e6f2d626c617374222c226d6f766554797065223a227761746572222c2273706563696573446578223a5b3634395d7d5d7d USING utf8mb4));
START TRANSACTION;
SELECT i.id FROM items i JOIN tmp_pokelar_v4_tecnobotto t ON i.id=t.item_id ORDER BY i.id FOR UPDATE;
SELECT COUNT(*) INTO @incongruenze FROM tmp_pokelar_v4_tecnobotto t LEFT JOIN items i ON i.id=t.item_id
WHERE i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY));
SET @scrivi := IF(@applica=1 AND @motore_compatibile=1 AND @incongruenze=0,1,0);
SELECT DATABASE() AS db_corrente,@applica AS applica,@motore_compatibile AS motore_compatibile,@incongruenze AS incoerenze_bloccanti,@scrivi AS scrittura_abilitata;
SELECT t.item_id,t.slug,i.name,i.effect,i.effect_definitions_json AS profilo_attuale,t.profilo AS profilo_proposto,
 CASE WHEN i.id IS NULL OR NOT (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) OR NOT (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) THEN 'INCONGRUENZA - blocca seed'
 WHEN i.effect_definitions_json IS NULL THEN 'Da inserire'
 WHEN JSON_VALID(i.effect_definitions_json)<>1 THEN 'Profilo non valido - preservato'
 WHEN JSON_EQUALS(i.effect_definitions_json,t.profilo)=1 THEN 'Gia presente'
 ELSE 'Profilo differente - preservato' END AS esito
FROM tmp_pokelar_v4_tecnobotto t LEFT JOIN items i ON i.id=t.item_id ORDER BY t.item_id;
UPDATE items i JOIN tmp_pokelar_v4_tecnobotto t ON i.id=t.item_id AND (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY))
SET i.effect_definitions_json=t.profilo
WHERE @scrivi=1 AND (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) AND i.effect_definitions_json IS NULL;
SELECT ROW_COUNT() AS profili_aggiornati;
COMMIT;
SELECT COUNT(*) AS profili_attesi_presenti FROM tmp_pokelar_v4_tecnobotto t JOIN items i ON i.id=t.item_id
WHERE (CAST(i.slug AS BINARY) <=> CAST(t.slug AS BINARY)) AND (CAST(i.effect AS BINARY) <=> CAST(t.effetto_dump AS BINARY)) AND CASE WHEN JSON_VALID(i.effect_definitions_json)=1 THEN JSON_EQUALS(i.effect_definitions_json,t.profilo) ELSE 0 END=1;
DROP TEMPORARY TABLE IF EXISTS tmp_pokelar_v4_tecnobotto;
