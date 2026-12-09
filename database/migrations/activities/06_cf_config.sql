CREATE TABLE IF NOT EXISTS cf_material_bindings (
 campaign_id VARCHAR(32) NOT NULL,
 slug VARCHAR(128) NOT NULL,
 item_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(campaign_id,slug),
 UNIQUE KEY uq_cf_binding_item(campaign_id,item_id),
 CONSTRAINT fk_cf_binding_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT fk_cf_binding_item FOREIGN KEY(item_id) REFERENCES items(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS cf_stations (
 campaign_id VARCHAR(32) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL,
 specialization VARCHAR(32) NOT NULL,
 station_level TINYINT UNSIGNED NOT NULL,
 capabilities_json LONGTEXT NOT NULL,
 enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY(campaign_id,entity_id),
 CONSTRAINT fk_cf_station_entity FOREIGN KEY(campaign_id,entity_id) REFERENCES entity_instances(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_cf_station_level CHECK(station_level BETWEEN 1 AND 3 AND enabled IN (0,1)),
 CONSTRAINT ck_cf_station_capabilities CHECK(JSON_VALID(capabilities_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS cf_location_resources (
 campaign_id VARCHAR(32) NOT NULL,
 location_id BIGINT UNSIGNED NOT NULL,
 biome VARCHAR(32) NOT NULL,
 capacity_ut INT UNSIGNED NULL,
 remaining_ut INT UNSIGNED NULL,
 activities_json LONGTEXT NOT NULL,
 enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY(campaign_id,location_id),
 CONSTRAINT fk_cf_resource_location FOREIGN KEY(campaign_id,location_id) REFERENCES locations(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_cf_resource_capacity CHECK((capacity_ut IS NULL AND remaining_ut IS NULL) OR (capacity_ut IN (4,8,16,32) AND remaining_ut IS NOT NULL AND remaining_ut<=capacity_ut)),
 CONSTRAINT ck_cf_resource_config CHECK(enabled IN (0,1) AND JSON_VALID(activities_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS cf_invite_proposals (
 campaign_id VARCHAR(32) NOT NULL,
 invite_id BIGINT UNSIGNED NOT NULL,
 command_json LONGTEXT NOT NULL,
 summary_json LONGTEXT NOT NULL,
 PRIMARY KEY(campaign_id,invite_id),
 UNIQUE KEY uq_cf_proposal_invite(invite_id),
 CONSTRAINT fk_cf_proposal_invite FOREIGN KEY(invite_id) REFERENCES as_collaboration_invites(id) ON DELETE RESTRICT,
 CONSTRAINT fk_cf_proposal_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT ck_cf_proposal_json CHECK(JSON_VALID(command_json) AND JSON_VALID(summary_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS cf_reviews (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 actor_user_id BIGINT UNSIGNED NOT NULL,
 context_revision VARCHAR(80) NOT NULL,
 kind ENUM('crafting','foraging') NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 request_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 command_json LONGTEXT NOT NULL,
 snapshot CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 summary_json LONGTEXT NOT NULL,
 status ENUM('pending','approved','declined') NOT NULL DEFAULT 'pending',
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 decision_note VARCHAR(1000) NULL,
 UNIQUE KEY uq_cf_review_request(campaign_id,actor_user_id,request_key),
 CONSTRAINT fk_cf_review_trainer FOREIGN KEY(campaign_id,trainer_id) REFERENCES trainers(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_cf_review_json CHECK(JSON_VALID(command_json) AND JSON_VALID(summary_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
