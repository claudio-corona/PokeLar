CREATE TABLE IF NOT EXISTS as_repair_config (
 campaign_id VARCHAR(32) NOT NULL,
 entity_id BIGINT UNSIGNED NOT NULL,
 cost_ut INT UNSIGNED NOT NULL,
 enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY(campaign_id,entity_id),
 CONSTRAINT fk_as_repair_entity FOREIGN KEY(campaign_id,entity_id) REFERENCES entity_instances(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_as_repair_config CHECK(cost_ut BETWEEN 1 AND 2147483647 AND enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS as_repair_links (
 campaign_id VARCHAR(32) NOT NULL,
 operation_id BIGINT UNSIGNED NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 entity_operation_id BIGINT UNSIGNED NOT NULL,
 PRIMARY KEY(campaign_id,operation_id),
 UNIQUE KEY uq_as_repair_attempt(entity_operation_id),
 CONSTRAINT fk_as_repair_ledger FOREIGN KEY(campaign_id,operation_id,canonical_day) REFERENCES as_operations(campaign_id,id,canonical_day) ON DELETE RESTRICT,
 CONSTRAINT fk_as_repair_attempt FOREIGN KEY(entity_operation_id) REFERENCES entity_operations(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
