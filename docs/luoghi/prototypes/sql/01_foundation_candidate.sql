-- CANDIDATO DOCUMENTALE, NON ESEGUIRE DAL BRANCH docs.
-- MariaDB / baseline 3d1639b. Richiede preflight schema, backup e review D01/D08/D09.
-- CREATE IF NOT EXISTS non riconcilia una tabella già esistente con schema diverso.
-- Non attiva route, non cambia i dati di gioco, non introduce FK Entità.
ALTER TABLE locations
  ADD COLUMN IF NOT EXISTS parent_id BIGINT UNSIGNED NULL,
  ADD COLUMN IF NOT EXISTS public_name VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS category VARCHAR(80) NULL,
  ADD COLUMN IF NOT EXISTS master_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS cover_asset_id BIGINT UNSIGNED NULL,
  ADD INDEX IF NOT EXISTS idx_loc_parent_order (parent_id,sort_order,id);
-- FK su tabelle legacy: installazione condizionale per nome; preflight deve verificare
-- anche definizione effettiva, signedness e orfani, non solo il nome del vincolo.
SET @loc_ddl = IF(EXISTS(SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='locations' AND CONSTRAINT_NAME='fk_loc_parent'),
 'SELECT 1','ALTER TABLE locations ADD CONSTRAINT fk_loc_parent FOREIGN KEY (parent_id) REFERENCES locations(id) ON DELETE RESTRICT');
PREPARE loc_stmt FROM @loc_ddl; EXECUTE loc_stmt; DEALLOCATE PREPARE loc_stmt;
SET @loc_ddl = IF(EXISTS(SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='locations' AND CONSTRAINT_NAME='fk_loc_cover'),
 'SELECT 1','ALTER TABLE locations ADD CONSTRAINT fk_loc_cover FOREIGN KEY (cover_asset_id) REFERENCES media_assets(id) ON DELETE RESTRICT');
PREPARE loc_stmt FROM @loc_ddl; EXECUTE loc_stmt; DEALLOCATE PREPARE loc_stmt;

CREATE TABLE IF NOT EXISTS location_maps (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 location_id BIGINT UNSIGNED NOT NULL,
 name VARCHAR(160) NOT NULL,
 asset_id BIGINT UNSIGNED NULL,
 legacy_image_url TEXT NULL,
 width_px INT UNSIGNED NULL, height_px INT UNSIGNED NULL,
 default_visible TINYINT(1) NOT NULL DEFAULT 0,
 initial_visibility ENUM('full','partial','hidden') NOT NULL DEFAULT 'hidden',
 sort_order INT NOT NULL DEFAULT 0,
 legacy_origin_location_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_lmap_legacy (legacy_origin_location_id),
 KEY idx_lmap_loc (location_id,sort_order,id),
 CONSTRAINT fk_lmap_loc FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lmap_asset FOREIGN KEY (asset_id) REFERENCES media_assets(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lmap_legacy FOREIGN KEY (legacy_origin_location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT ck_lmap_dimensions CHECK ((width_px IS NULL AND height_px IS NULL) OR
 (width_px IS NOT NULL AND height_px IS NOT NULL AND width_px>0 AND height_px>0)),
 CONSTRAINT ck_lmap_legacy CHECK (legacy_origin_location_id IS NULL OR legacy_origin_location_id=location_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_map_areas (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 map_id BIGINT UNSIGNED NOT NULL, location_id BIGINT UNSIGNED NOT NULL,
 polygon_json LONGTEXT NOT NULL,
 default_visible TINYINT(1) NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 KEY idx_larea_map (map_id,location_id), KEY idx_larea_loc (location_id,map_id),
 CONSTRAINT fk_larea_map FOREIGN KEY (map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT fk_larea_loc FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT ck_larea_json CHECK (JSON_VALID(polygon_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_pois (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 location_id BIGINT UNSIGNED NOT NULL, map_id BIGINT UNSIGNED NULL,
 x DECIMAL(9,8) NULL, y DECIMAL(9,8) NULL,
 name VARCHAR(160) NOT NULL, poi_type VARCHAR(80) NULL, icon_key VARCHAR(80) NULL,
 description TEXT NULL, master_notes TEXT NULL, state_label VARCHAR(120) NULL,
 default_visible TINYINT(1) NOT NULL DEFAULT 0,
 archive_document_id BIGINT UNSIGNED NULL, item_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 KEY idx_lpoi_loc (location_id,map_id),
 CONSTRAINT fk_lpoi_loc FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpoi_map FOREIGN KEY (map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpoi_doc FOREIGN KEY (archive_document_id) REFERENCES archive_documents(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpoi_item FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE RESTRICT,
 CONSTRAINT ck_lpoi_xy CHECK ((x IS NULL AND y IS NULL) OR (map_id IS NOT NULL AND x IS NOT NULL AND y IS NOT NULL AND x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_links (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 name VARCHAR(160) NOT NULL, link_type VARCHAR(80) NULL,
 from_location_id BIGINT UNSIGNED NOT NULL, to_location_id BIGINT UNSIGNED NOT NULL,
 from_map_id BIGINT UNSIGNED NULL, to_map_id BIGINT UNSIGNED NULL,
 from_x DECIMAL(9,8) NULL, from_y DECIMAL(9,8) NULL,
 to_x DECIMAL(9,8) NULL, to_y DECIMAL(9,8) NULL,
 is_bidirectional TINYINT(1) NOT NULL DEFAULT 1,
 access_state ENUM('available','blocked') NOT NULL DEFAULT 'blocked',
 requirements_note TEXT NULL, default_visible TINYINT(1) NOT NULL DEFAULT 0,
 requires_master_approval TINYINT(1) NOT NULL DEFAULT 1,
 controller_poi_id BIGINT UNSIGNED NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 KEY idx_llink_from (from_location_id,from_map_id), KEY idx_llink_to (to_location_id,to_map_id),
 CONSTRAINT fk_llink_from FOREIGN KEY (from_location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_llink_to FOREIGN KEY (to_location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_llink_fmap FOREIGN KEY (from_map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT fk_llink_tmap FOREIGN KEY (to_map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT fk_llink_ctrl FOREIGN KEY (controller_poi_id) REFERENCES location_pois(id) ON DELETE RESTRICT,
 CONSTRAINT ck_llink_fxy CHECK ((from_x IS NULL AND from_y IS NULL) OR (from_map_id IS NOT NULL AND from_x IS NOT NULL AND from_y IS NOT NULL AND from_x BETWEEN 0 AND 1 AND from_y BETWEEN 0 AND 1)),
 CONSTRAINT ck_llink_txy CHECK ((to_x IS NULL AND to_y IS NULL) OR (to_map_id IS NOT NULL AND to_x IS NOT NULL AND to_y IS NOT NULL AND to_x BETWEEN 0 AND 1 AND to_y BETWEEN 0 AND 1)),
 CONSTRAINT ck_llink_distinct CHECK (NOT (from_location_id=to_location_id AND (from_map_id <=> to_map_id) AND (from_x <=> to_x) AND (from_y <=> to_y)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE location_loot ADD COLUMN IF NOT EXISTS poi_id BIGINT UNSIGNED NULL,
 ADD INDEX IF NOT EXISTS idx_lloot_poi (poi_id,is_collected),
 ADD INDEX IF NOT EXISTS idx_lloot_loc_collected (location_id,is_collected);
SET @loc_ddl = IF(EXISTS(SELECT 1 FROM information_schema.REFERENTIAL_CONSTRAINTS
 WHERE CONSTRAINT_SCHEMA=DATABASE() AND TABLE_NAME='location_loot' AND CONSTRAINT_NAME='fk_lloot_poi'),
 'SELECT 1','ALTER TABLE location_loot ADD CONSTRAINT fk_lloot_poi FOREIGN KEY (poi_id) REFERENCES location_pois(id) ON DELETE RESTRICT');
PREPARE loc_stmt FROM @loc_ddl; EXECUTE loc_stmt; DEALLOCATE PREPARE loc_stmt;
-- fk_loc_loot_loc (legacy CASCADE) e default is_published: modifica rimandata al cutover
-- coordinato. Non cambiare semantica delle route attuali in una fase documentale.

CREATE TABLE IF NOT EXISTS location_positions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 public_key CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 trainer_id BIGINT UNSIGNED NULL, pokemon_id BIGINT UNSIGNED NULL,
 location_id BIGINT UNSIGNED NULL, map_id BIGINT UNSIGNED NULL,
 x DECIMAL(9,8) NULL, y DECIMAL(9,8) NULL,
 pokemon_mode ENUM('ball','follow','stay') NULL,
 default_visibility ENUM('hidden','unknown','identified') NOT NULL DEFAULT 'hidden',
 anonymous_kind ENUM('person','pokemon','presence') NOT NULL DEFAULT 'presence',
 movement_mode_override ENUM('free','request','locked') NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_lpos_key (public_key), UNIQUE KEY uq_lpos_trainer (trainer_id), UNIQUE KEY uq_lpos_pokemon (pokemon_id),
 KEY idx_lpos_loc (location_id,map_id),
 CONSTRAINT fk_lpos_trainer FOREIGN KEY (trainer_id) REFERENCES trainers(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpos_pokemon FOREIGN KEY (pokemon_id) REFERENCES trainer_pokemon(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpos_loc FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lpos_map FOREIGN KEY (map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT ck_lpos_subject CHECK ((trainer_id IS NOT NULL AND pokemon_id IS NULL AND pokemon_mode IS NULL) OR (trainer_id IS NULL AND pokemon_id IS NOT NULL AND movement_mode_override IS NULL)),
 CONSTRAINT ck_lpos_map CHECK (location_id IS NOT NULL OR map_id IS NULL),
 CONSTRAINT ck_lpos_xy CHECK ((x IS NULL AND y IS NULL) OR (map_id IS NOT NULL AND x IS NOT NULL AND y IS NOT NULL AND x BETWEEN 0 AND 1 AND y BETWEEN 0 AND 1)),
 CONSTRAINT ck_lpos_ball CHECK (pokemon_mode IS NULL OR pokemon_mode<>'ball' OR location_id IS NULL),
 CONSTRAINT ck_lpos_follow CHECK (pokemon_mode IS NULL OR pokemon_mode<>'follow' OR location_id IS NOT NULL),
 CONSTRAINT ck_lpos_unconfigured CHECK (pokemon_id IS NULL OR pokemon_mode IS NOT NULL OR location_id IS NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_visibility (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 viewer_trainer_id BIGINT UNSIGNED NOT NULL,
 location_id BIGINT UNSIGNED NULL, map_id BIGINT UNSIGNED NULL, area_id BIGINT UNSIGNED NULL,
 poi_id BIGINT UNSIGNED NULL, link_id BIGINT UNSIGNED NULL, position_id BIGINT UNSIGNED NULL,
 visibility ENUM('hidden','unknown','identified') NULL,
 identity_known TINYINT(1) NOT NULL DEFAULT 0,
 identity_masked TINYINT(1) NOT NULL DEFAULT 0,
 anonymous_kind_override ENUM('person','pokemon','presence') NULL,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_lvis_loc (viewer_trainer_id,location_id), UNIQUE KEY uq_lvis_map (viewer_trainer_id,map_id),
 UNIQUE KEY uq_lvis_area (viewer_trainer_id,area_id), UNIQUE KEY uq_lvis_poi (viewer_trainer_id,poi_id),
 UNIQUE KEY uq_lvis_link (viewer_trainer_id,link_id), UNIQUE KEY uq_lvis_pos (viewer_trainer_id,position_id),
 CONSTRAINT fk_lvis_viewer FOREIGN KEY (viewer_trainer_id) REFERENCES trainers(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_loc FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_map FOREIGN KEY (map_id) REFERENCES location_maps(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_area FOREIGN KEY (area_id) REFERENCES location_map_areas(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_poi FOREIGN KEY (poi_id) REFERENCES location_pois(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_link FOREIGN KEY (link_id) REFERENCES location_links(id) ON DELETE CASCADE,
 CONSTRAINT fk_lvis_pos FOREIGN KEY (position_id) REFERENCES location_positions(id) ON DELETE CASCADE,
 CONSTRAINT ck_lvis_target CHECK ((location_id IS NOT NULL)+(map_id IS NOT NULL)+(area_id IS NOT NULL)+(poi_id IS NOT NULL)+(link_id IS NOT NULL)+(position_id IS NOT NULL)=1),
 CONSTRAINT ck_lvis_identity CHECK (position_id IS NOT NULL OR (identity_known=0 AND identity_masked=0 AND anonymous_kind_override IS NULL AND (visibility IS NULL OR visibility<>'unknown')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_runtime (
 campaign_id VARCHAR(32) NOT NULL PRIMARY KEY,
 default_movement_mode ENUM('free','request','locked') NOT NULL DEFAULT 'locked',
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 CONSTRAINT fk_lruntime_campaign FOREIGN KEY (campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS location_action_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 request_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 -- Aggiunta tecnica candidata: fingerprint del payload normalizzato, non del target risolto.
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 requester_trainer_id BIGINT UNSIGNED NOT NULL, subject_position_id BIGINT UNSIGNED NOT NULL,
 action_type ENUM('move','transfer','pokemon_command','collect_loot') NOT NULL,
 command ENUM('release','recall','follow','stay','goto') NULL,
 target_location_id BIGINT UNSIGNED NULL, target_map_id BIGINT UNSIGNED NULL,
 target_x DECIMAL(9,8) NULL, target_y DECIMAL(9,8) NULL,
 link_id BIGINT UNSIGNED NULL, loot_id BIGINT UNSIGNED NULL,
 expected_position_revision BIGINT UNSIGNED NOT NULL,
 status ENUM('pending','applied','rejected','cancelled') NOT NULL DEFAULT 'pending',
 resolved_by_user_id BIGINT UNSIGNED NULL, decision_note TEXT NULL,
 created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6), resolved_at DATETIME(6) NULL,
 UNIQUE KEY uq_lreq_key (requester_trainer_id,request_key),
 KEY idx_lreq_pending (status,created_at,id), KEY idx_lreq_subject (subject_position_id,status),
 CONSTRAINT fk_lreq_trainer FOREIGN KEY (requester_trainer_id) REFERENCES trainers(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_subject FOREIGN KEY (subject_position_id) REFERENCES location_positions(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_loc FOREIGN KEY (target_location_id) REFERENCES locations(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_map FOREIGN KEY (target_map_id) REFERENCES location_maps(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_link FOREIGN KEY (link_id) REFERENCES location_links(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_loot FOREIGN KEY (loot_id) REFERENCES location_loot(id) ON DELETE RESTRICT,
 CONSTRAINT fk_lreq_user FOREIGN KEY (resolved_by_user_id) REFERENCES app_users(id) ON DELETE SET NULL,
 CONSTRAINT ck_lreq_command CHECK ((action_type='pokemon_command' AND command IS NOT NULL) OR (action_type<>'pokemon_command' AND command IS NULL)),
 CONSTRAINT ck_lreq_link CHECK ((action_type='transfer' AND link_id IS NOT NULL) OR (action_type<>'transfer' AND link_id IS NULL)),
 CONSTRAINT ck_lreq_loot CHECK ((action_type='collect_loot' AND loot_id IS NOT NULL) OR (action_type<>'collect_loot' AND loot_id IS NULL)),
 CONSTRAINT ck_lreq_xy CHECK ((target_x IS NULL AND target_y IS NULL) OR (target_map_id IS NOT NULL AND target_x IS NOT NULL AND target_y IS NOT NULL AND target_x BETWEEN 0 AND 1 AND target_y BETWEEN 0 AND 1)),
 CONSTRAINT ck_lreq_status CHECK ((status='pending' AND resolved_at IS NULL AND resolved_by_user_id IS NULL) OR (status<>'pending' AND resolved_at IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
