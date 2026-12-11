CREATE TABLE IF NOT EXISTS as_windows (
 campaign_id VARCHAR(32) NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 enabled_global TINYINT(1) NOT NULL DEFAULT 0,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 PRIMARY KEY(campaign_id,canonical_day),
 CONSTRAINT fk_as_window_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT ck_as_window_enabled CHECK(enabled_global IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS as_trainer_days (
 campaign_id VARCHAR(32) NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 enabled_individual TINYINT(1) NOT NULL DEFAULT 0,
 budget_ut INT UNSIGNED NOT NULL DEFAULT 8,
 spent_ut INT UNSIGNED NOT NULL DEFAULT 0,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 PRIMARY KEY(campaign_id,trainer_id,canonical_day),
 CONSTRAINT fk_as_day_trainer FOREIGN KEY(campaign_id,trainer_id) REFERENCES trainers(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT ck_as_day_enabled CHECK(enabled_individual IN (0,1)),
 CONSTRAINT ck_as_day_budget CHECK(spent_ut<=budget_ut AND budget_ut<=2147483647)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
