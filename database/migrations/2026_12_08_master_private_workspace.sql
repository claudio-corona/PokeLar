-- R02.4: private Master workspace (never included in player projections).
CREATE TABLE IF NOT EXISTS master_private_workspace (
  campaign_id VARCHAR(32) NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  notes MEDIUMTEXT NULL,
  notes_revision INT UNSIGNED NOT NULL DEFAULT 0,
  rolls_json MEDIUMTEXT NULL,
  PRIMARY KEY (campaign_id,user_id),
  CONSTRAINT fk_master_workspace_campaign FOREIGN KEY (campaign_id) REFERENCES campaign_config(id) ON DELETE CASCADE,
  CONSTRAINT fk_master_workspace_user FOREIGN KEY (user_id) REFERENCES app_users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
