-- R04.2, explicit offline migration after R03 and R04.1.
CREATE TABLE IF NOT EXISTS entity_models (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 category ENUM('terminal','machine','door','container','other','distribution') NOT NULL,
 config_json LONGTEXT NOT NULL,
 initial_state_json LONGTEXT NOT NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 UNIQUE KEY uq_entity_model_scope (campaign_id,id),
 CONSTRAINT fk_entity_model_campaign FOREIGN KEY (campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT ck_entity_model_json CHECK (JSON_VALID(config_json) AND JSON_VALID(initial_state_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS entity_instances (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 model_id BIGINT UNSIGNED NOT NULL,
 poi_id BIGINT UNSIGNED NULL,
 category ENUM('terminal','machine','door','container','other','distribution') NOT NULL,
 config_json LONGTEXT NOT NULL,
 initial_state_json LONGTEXT NOT NULL,
 state_json LONGTEXT NOT NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 UNIQUE KEY uq_entity_instance_scope (campaign_id,id),
 UNIQUE KEY uq_entity_primary_poi (campaign_id,poi_id),
 CONSTRAINT fk_entity_instance_campaign FOREIGN KEY (campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT fk_entity_instance_model FOREIGN KEY (campaign_id,model_id) REFERENCES entity_models(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT fk_entity_instance_poi FOREIGN KEY (campaign_id,poi_id) REFERENCES location_pois(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_entity_instance_json CHECK (JSON_VALID(config_json) AND JSON_VALID(initial_state_json) AND JSON_VALID(state_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
