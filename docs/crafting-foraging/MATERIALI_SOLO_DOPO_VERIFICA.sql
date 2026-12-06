-- BOZZA DOCUMENTALE. NON ESEGUIRE in questo ramo o in produzione.
-- Prima: approvazione della regia, preflight schema/slug/nome, verifica AUTO_INCREMENT e
-- compatibilità profili, collisioni da riconciliare esplicitamente, test ripetizione su DB isolato.
-- 12 definizioni generiche (10 materiali + 2 ingredienti) e 3 nuclei speciali; nessun dato di gioco.
-- Nessuna modifica di oggetti esistenti o di inventari. Prezzi futuri; non consumabili direttamente.
SET NAMES utf8mb4;
START TRANSACTION;

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'legno', 'Legno', 'Materiali organici', 'Rami, assi e legname recuperato per utensili e strutture.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'legno' OR `name` = 'Legno');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'fibre-vegetali', 'Fibre vegetali', 'Materiali organici', 'Fibre, liane e radici intrecciabili per corde e legacci.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'fibre-vegetali' OR `name` = 'Fibre vegetali');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'resina', 'Resina', 'Materiali organici', 'Sostanza adesiva naturale per collanti e impermeabilizzazione.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'resina' OR `name` = 'Resina');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'pietra', 'Pietra', 'Materiali minerali', 'Rocce e frammenti minerali comuni lavorabili.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'pietra' OR `name` = 'Pietra');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'metallo', 'Metallo', 'Materiali minerali', 'Lamiere, rottami e metalli lavorabili.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'metallo' OR `name` = 'Metallo');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'tessuto', 'Tessuto', 'Materiali industriali', 'Stoffa, pellame e altri materiali tessili.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'tessuto' OR `name` = 'Tessuto');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'materiale-sintetico', 'Materiale sintetico', 'Materiali industriali', 'Plastica, gomma e materiali isolanti.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'materiale-sintetico' OR `name` = 'Materiale sintetico');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'componenti-meccanici', 'Componenti meccanici', 'Materiali industriali', 'Viti, molle, ingranaggi e minuteria utilizzabili per assemblaggi e riparazioni.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'componenti-meccanici' OR `name` = 'Componenti meccanici');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'componenti-elettronici', 'Componenti elettronici', 'Materiali industriali', 'Cavi, circuiti, sensori e componenti elettronici recuperabili.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'componenti-elettronici' OR `name` = 'Componenti elettronici');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'reagenti-chimici', 'Reagenti chimici', 'Materiali industriali', 'Sostanze generiche per preparazioni mediche e scientifiche.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'reagenti-chimici' OR `name` = 'Reagenti chimici');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'ingrediente-alimentare', 'Ingrediente alimentare', 'Ingredienti', 'Porzione di ingredienti comuni destinati alla preparazione di pasti e cibo Pokémon.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'ingrediente-alimentare' OR `name` = 'Ingrediente alimentare');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'ingrediente-gourmet', 'Ingrediente gourmet', 'Ingredienti', 'Porzione di ingredienti selezionati per preparazioni alimentari di qualità superiore.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'ingrediente-gourmet' OR `name` = 'Ingrediente gourmet');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'nucleo-di-cattura-standard', 'Nucleo di cattura standard', 'Materiali speciali', 'Componente speciale per assemblaggio di sfere del modello compatibile. Non fabbricabile ordinariamente.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'nucleo-di-cattura-standard' OR `name` = 'Nucleo di cattura standard');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'nucleo-di-cattura-avanzato', 'Nucleo di cattura avanzato', 'Materiali speciali', 'Componente speciale per assemblaggio di sfere del modello compatibile. Non fabbricabile ordinariamente.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'nucleo-di-cattura-avanzato' OR `name` = 'Nucleo di cattura avanzato');

INSERT INTO `items` (`slug`, `name`, `category`, `description`, `effect`, `cost`, `image_url`, `is_healing_item`, `default_max_uses`, `is_consumable`, `is_stackable`, `healing_units`, `special_properties`, `effect_definitions_json`, `effect_type`, `usage_requirements_json`, `is_custom`, `updated_at`, `use_profile_json`)
SELECT 'nucleo-di-cattura-superiore', 'Nucleo di cattura superiore', 'Materiali speciali', 'Componente speciale per assemblaggio di sfere del modello compatibile. Non fabbricabile ordinariamente.', 'Materiale da crafting. Nessun effetto diretto.', '', NULL, 0, NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, 1, CURRENT_TIMESTAMP, NULL
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM `items` WHERE `slug` = 'nucleo-di-cattura-superiore' OR `name` = 'Nucleo di cattura superiore');

COMMIT;

-- Verifica diagnostica post-seed (solo DB isolato o dopo approvazione esplicita):
SELECT `id`, `slug`, `name`, `category`, `is_stackable`, `is_consumable`, `is_custom`
FROM `items` WHERE `slug` IN ('legno', 'fibre-vegetali', 'resina', 'pietra', 'metallo', 'tessuto', 'materiale-sintetico', 'componenti-meccanici', 'componenti-elettronici', 'reagenti-chimici', 'ingrediente-alimentare', 'ingrediente-gourmet', 'nucleo-di-cattura-standard', 'nucleo-di-cattura-avanzato', 'nucleo-di-cattura-superiore') ORDER BY `slug`;
