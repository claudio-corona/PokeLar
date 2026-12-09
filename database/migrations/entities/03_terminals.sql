CREATE TABLE IF NOT EXISTS entity_terminal_profiles (
 campaign_id VARCHAR(32) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 config_json LONGTEXT NOT NULL,
 secret_hash VARCHAR(255) NULL,
 PRIMARY KEY(campaign_id,entity_id),
 CONSTRAINT fk_entity_terminal_profile FOREIGN KEY(campaign_id,entity_id) REFERENCES entity_instances(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_entity_terminal_config CHECK(JSON_VALID(config_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS entity_terminal_reveals (
 campaign_id VARCHAR(32) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL,
 profile_revision BIGINT UNSIGNED NOT NULL,
 user_id BIGINT UNSIGNED NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 document_id BIGINT UNSIGNED NOT NULL,
 opened_at BIGINT UNSIGNED NOT NULL,
 expires_at BIGINT UNSIGNED NULL,
 PRIMARY KEY(campaign_id,entity_id,profile_revision,user_id,trainer_id,document_id),
 CONSTRAINT fk_entity_terminal_reveal FOREIGN KEY(campaign_id,entity_id) REFERENCES entity_terminal_profiles(campaign_id,entity_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS entity_machine_installed (
 campaign_id VARCHAR(32) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL,
 slot_id VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 item_id BIGINT UNSIGNED NOT NULL,
 item_json LONGTEXT NOT NULL,
 operation_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(campaign_id,entity_id,slot_id),
 CONSTRAINT fk_entity_machine_instance FOREIGN KEY(campaign_id,entity_id) REFERENCES entity_instances(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT fk_entity_machine_item FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE RESTRICT,
 CONSTRAINT fk_entity_machine_operation FOREIGN KEY(operation_id) REFERENCES entity_operations(id) ON DELETE RESTRICT,
 CONSTRAINT ck_entity_machine_item CHECK(JSON_VALID(item_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- CAMERA provenance, not another photo archive: existing archive document
-- is the ACL root, reference immutable uploaded media rather than copy bytes.
CREATE TABLE IF NOT EXISTS archive_camera_captures (
 document_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 asset_id BIGINT UNSIGNED NOT NULL,
 location_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 storage_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 content_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 UNIQUE KEY uq_camera_request(campaign_id,trainer_id,request_key),
 CONSTRAINT fk_camera_document FOREIGN KEY(document_id) REFERENCES archive_documents(id) ON DELETE CASCADE,
 CONSTRAINT fk_camera_asset FOREIGN KEY(asset_id) REFERENCES media_assets(id) ON DELETE RESTRICT,
 CONSTRAINT fk_camera_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
