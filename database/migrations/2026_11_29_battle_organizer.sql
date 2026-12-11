ALTER TABLE trainer_pokemon ADD COLUMN IF NOT EXISTS battle_profile_json LONGTEXT NULL AFTER modifiers_json;

CREATE TABLE IF NOT EXISTS battle_encounters (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  status ENUM('draft','active','paused','ended') NOT NULL DEFAULT 'draft',
  revision INT UNSIGNED NOT NULL DEFAULT 0,
  state_json LONGTEXT NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS battle_memberships (
  battle_id BIGINT UNSIGNED NOT NULL,
  trainer_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (battle_id, trainer_id),
  KEY idx_battle_trainer (trainer_id, battle_id),
  FOREIGN KEY (battle_id) REFERENCES battle_encounters(id) ON DELETE CASCADE,
  FOREIGN KEY (trainer_id) REFERENCES trainers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS battle_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  battle_id BIGINT UNSIGNED NOT NULL,
  round_number INT UNSIGNED NOT NULL,
  request_id VARCHAR(64) NOT NULL,
  actor_user_id BIGINT UNSIGNED NOT NULL,
  data_json LONGTEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_battle_request (battle_id, actor_user_id, request_id),
  KEY idx_battle_events (battle_id, id),
  FOREIGN KEY (battle_id) REFERENCES battle_encounters(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
