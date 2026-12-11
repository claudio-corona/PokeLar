-- Pokelar - Gestione tempo campagna v1
-- MariaDB 10.11 / HeidiSQL. Eseguire nel database Pokelar dopo backup.
-- SOLO schema: nessun avanzamento del tempo, nessuna modifica dei profili,
-- nessun effetto applicato. DDL con commit implicito.
-- Se esiste gia una migrazione Codex per queste tabelle, confrontarla prima.

ALTER TABLE `campaign_config`
  ADD COLUMN IF NOT EXISTS `campaign_hour` BIGINT UNSIGNED NULL DEFAULT NULL
    COMMENT 'Ore di gioco da giorno 0; NULL = non inizializzato',
  ADD COLUMN IF NOT EXISTS `campaign_time_revision` BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS `campaign_item_effects` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `trainer_id` BIGINT UNSIGNED NOT NULL COMMENT 'Allenatore che ha consumato lo strumento; anche destinatario se pokemon_id NULL',
  `request_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  `effect_index` INT UNSIGNED NOT NULL COMMENT 'Indice a partire da zero nel profilo consumato',
  `pokemon_id` BIGINT UNSIGNED NULL COMMENT 'Destinatario Pokemon; segue il suo ID anche dopo trasferimento',
  `item_id` BIGINT UNSIGNED NULL COMMENT 'ID catalogo, se disponibile',
  `item_name` VARCHAR(255) NOT NULL COMMENT 'Nome al momento del consumo',
  `effect_json` LONGTEXT NOT NULL COMMENT 'Snapshot immutabile del singolo effetto',
  `used_hour` BIGINT UNSIGNED NOT NULL,
  `activate_hour` BIGINT UNSIGNED NOT NULL,
  `expire_hour` BIGINT UNSIGNED NULL COMMENT 'NULL per effetti istantanei o permanenti senza scadenza',
  `state` ENUM('pending','active','resolved','expired','skipped','cancelled') NOT NULL DEFAULT 'pending',
  `processed_hour` BIGINT UNSIGNED NULL COMMENT 'Ora logica di attivazione o risoluzione',
  `ended_hour` BIGINT UNSIGNED NULL COMMENT 'Ora logica di scadenza o annullamento',
  `result_json` LONGTEXT NULL COMMENT 'Esito applicazione, mancata applicazione o annullamento',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_campaign_item_use_effect` (`trainer_id`,`request_id`,`effect_index`),
  KEY `ix_campaign_item_activation` (`state`,`activate_hour`,`id`),
  KEY `ix_campaign_item_expiration` (`state`,`expire_hour`,`id`),
  KEY `ix_campaign_item_pokemon` (`pokemon_id`,`state`,`expire_hour`),
  KEY `ix_campaign_item_trainer` (`trainer_id`,`pokemon_id`,`state`,`expire_hour`),
  CONSTRAINT `chk_campaign_item_effect_json` CHECK (JSON_VALID(`effect_json`)),
  CONSTRAINT `chk_campaign_item_result_json` CHECK (`result_json` IS NULL OR JSON_VALID(`result_json`)),
  CONSTRAINT `chk_campaign_item_activation` CHECK (`activate_hour` >= `used_hour`),
  CONSTRAINT `chk_campaign_item_expiration` CHECK (`expire_hour` IS NULL OR `expire_hour` > `activate_hour`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- I riferimenti storici agli ID non sono FK intenzionalmente: uno strumento puo
-- essere eliminato dopo il consumo. L'API verifica destinatario e proprieta,
-- e registra skipped se il destinatario non esiste piu.
-- Nessun trigger, job schedulato o utilizzo del tempo reale.

-- Verifica struttura effettiva (IF NOT EXISTS non riconcilia schemi diversi).
SHOW COLUMNS FROM `campaign_config` LIKE 'campaign_hour';
SHOW COLUMNS FROM `campaign_config` LIKE 'campaign_time_revision';
SHOW CREATE TABLE `campaign_item_effects`;
SELECT `id`, `campaign_name`, `campaign_hour`, `campaign_time_revision`,
       FLOOR(`campaign_hour` / 24) AS `giorno`,
       CASE MOD(`campaign_hour`, 24)
         WHEN 0 THEN 'Mattina' WHEN 8 THEN 'Pomeriggio' WHEN 16 THEN 'Sera'
         ELSE NULL END AS `fase`
FROM `campaign_config` WHERE `id` = 'master';
SELECT COUNT(*) AS `effetti_registrati` FROM `campaign_item_effects`;

-- Integrazione Fame richiesta: 100 = completamente sazio.
ALTER TABLE trainers ADD COLUMN IF NOT EXISTS hunger_percent TINYINT UNSIGNED NOT NULL DEFAULT 100;
