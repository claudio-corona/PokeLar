CREATE TABLE IF NOT EXISTS as_training_cutover (
 campaign_id VARCHAR(32) NOT NULL PRIMARY KEY,
 applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_as_train_cutover_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS as_training_batches (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 actor_user_id BIGINT UNSIGNED NOT NULL,
 context_revision VARCHAR(80) NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 request_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 description VARCHAR(1000) NOT NULL,
 UNIQUE KEY uq_as_train_batch_request(campaign_id,actor_user_id,request_key),
 UNIQUE KEY uq_as_train_batch_scope(campaign_id,id,canonical_day),
 CONSTRAINT fk_as_train_batch_trainer FOREIGN KEY(campaign_id,trainer_id) REFERENCES trainers(campaign_id,id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS as_training_entries (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 campaign_id VARCHAR(32) NOT NULL,
 batch_id BIGINT UNSIGNED NOT NULL,
 pokemon_id BIGINT UNSIGNED NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 status ENUM('requested','approved','declined','started') NOT NULL DEFAULT 'requested',
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 approval_json LONGTEXT NULL,
 charged_day INT UNSIGNED NULL,
 operation_id BIGINT UNSIGNED NULL,
 UNIQUE KEY uq_as_train_batch_pokemon(campaign_id,batch_id,pokemon_id),
 UNIQUE KEY uq_as_train_pokemon_day(campaign_id,pokemon_id,charged_day),
 UNIQUE KEY uq_as_train_operation(campaign_id,operation_id),
 CONSTRAINT fk_as_train_entry_batch FOREIGN KEY(campaign_id,batch_id,canonical_day) REFERENCES as_training_batches(campaign_id,id,canonical_day) ON DELETE RESTRICT,
 CONSTRAINT fk_as_train_entry_pokemon FOREIGN KEY(campaign_id,pokemon_id) REFERENCES trainer_pokemon(campaign_id,id) ON DELETE RESTRICT,
 CONSTRAINT fk_as_train_entry_operation FOREIGN KEY(campaign_id,operation_id,canonical_day) REFERENCES as_operations(campaign_id,id,canonical_day) ON DELETE RESTRICT,
 CONSTRAINT ck_as_train_entry_link CHECK((status='started' AND operation_id IS NOT NULL AND charged_day IS NOT NULL AND charged_day=canonical_day) OR (status<>'started' AND operation_id IS NULL AND charged_day IS NULL)),
 CONSTRAINT ck_as_train_entry_approval CHECK((status IN ('approved','started') AND approval_json IS NOT NULL AND JSON_VALID(approval_json)) OR (status IN ('requested','declined') AND approval_json IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
