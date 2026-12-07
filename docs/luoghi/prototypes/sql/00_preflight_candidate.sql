-- Query diagnostiche candidate; non eseguire da docs. Nessun dato di campagna restituito.
SELECT VERSION() AS mariadb_version, @@sql_mode AS sql_mode;
SELECT TABLE_NAME, ENGINE, TABLE_COLLATION FROM information_schema.TABLES
WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('locations','location_loot','trainers','trainer_pokemon','media_assets','archive_documents','items','app_users','campaign_config','location_maps','location_map_areas','location_pois','location_links','location_positions','location_visibility','location_action_requests','location_runtime');
SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,COLLATION_NAME FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA=DATABASE() AND (TABLE_NAME IN ('locations','location_loot','campaign_config') OR (TABLE_NAME IN ('trainers','trainer_pokemon','media_assets','archive_documents','items','app_users') AND COLUMN_NAME='id') OR TABLE_NAME LIKE 'location\\_%') ORDER BY TABLE_NAME,ORDINAL_POSITION;
SELECT TABLE_NAME,CONSTRAINT_NAME,REFERENCED_TABLE_NAME,DELETE_RULE,UPDATE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA=DATABASE() AND (TABLE_NAME='locations' OR TABLE_NAME LIKE 'location\\_%');
-- Esaminare in ambiente autorizzato anche SHOW CREATE TABLE, CHECK, indici,
-- orfani, permessi, dati legacy e file: non esportare i risultati nel repository.
