CREATE TABLE IF NOT EXISTS as_session_control (
 campaign_id VARCHAR(32) NOT NULL,
 operation_id BIGINT UNSIGNED NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 execution_day INT UNSIGNED NOT NULL,
 window_revision BIGINT UNSIGNED NOT NULL,
 budget_revision BIGINT UNSIGNED NOT NULL,
 requires_device TINYINT UNSIGNED NOT NULL,
 interruption ENUM('device_zero','access_revoked','domain_impossible') NULL,
 PRIMARY KEY(campaign_id,operation_id),
 CONSTRAINT fk_as_control_operation FOREIGN KEY(campaign_id,operation_id,canonical_day) REFERENCES as_operations(campaign_id,id,canonical_day) ON DELETE RESTRICT,
 CONSTRAINT ck_as_control_device CHECK(requires_device IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
