-- Optional additive migration. Existing module responses and dice history are untouched.
CREATE TABLE IF NOT EXISTS synergy_settings (
  synergy_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  description TEXT NULL,
  is_enabled TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS synergy_responses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  synergy_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  trainer_id BIGINT UNSIGNED NULL,
  trainer_scope_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
  successes TINYINT UNSIGNED NOT NULL,
  success_label VARCHAR(120) NOT NULL,
  title VARCHAR(300) NOT NULL,
  description TEXT NULL,
  telemetry VARCHAR(500) NULL,
  notes VARCHAR(500) NULL,
  is_secret TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  UNIQUE KEY uq_synergy_response (synergy_id, trainer_scope_id, successes)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS synergy_operations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  trainer_id BIGINT UNSIGNED NOT NULL,
  synergy_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  request_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  open_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  status ENUM('pending','authorized','rolled','published','rejected','cancelled') NOT NULL,
  target VARCHAR(255) NOT NULL,
  intention TEXT NOT NULL,
  input_json LONGTEXT NULL,
  trial_json LONGTEXT NULL,
  roll_json LONGTEXT NULL,
  result_json LONGTEXT NULL,
  decision TEXT NULL,
  published_at DATETIME(6) NULL,
  acknowledged_at DATETIME NULL,
  archive_document_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_synergy_request (trainer_id, request_key),
  UNIQUE KEY uq_synergy_open (trainer_id, synergy_id, open_key),
  KEY idx_synergy_trainer_history (trainer_id, id),
  KEY idx_synergy_published (trainer_id, synergy_id, published_at),
  KEY idx_synergy_status (status, id),
  CONSTRAINT fk_synergy_operation_trainer FOREIGN KEY (trainer_id) REFERENCES trainers(id) ON DELETE CASCADE,
  CONSTRAINT fk_synergy_archive FOREIGN KEY (archive_document_id) REFERENCES archive_documents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS synergy_request_replays (
  trainer_id BIGINT UNSIGNED NOT NULL,
  request_key VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  operation_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (trainer_id, request_key),
  CONSTRAINT fk_synergy_replay_operation FOREIGN KEY (operation_id) REFERENCES synergy_operations(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
