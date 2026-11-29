ALTER TABLE trainers ADD COLUMN IF NOT EXISTS progression_json LONGTEXT NULL;
ALTER TABLE trainer_pokemon ADD COLUMN IF NOT EXISTS progression_json LONGTEXT NULL;
ALTER TABLE trainer_pokemon_moves ADD COLUMN IF NOT EXISTS learning_source VARCHAR(48) NULL;

CREATE TABLE IF NOT EXISTS pokemon_training_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  pokemon_id BIGINT UNSIGNED NOT NULL,
  request_id VARCHAR(64) NOT NULL,
  actor_email VARCHAR(191) NOT NULL,
  action VARCHAR(40) NOT NULL,
  points_delta BIGINT NOT NULL,
  points_after INT UNSIGNED NOT NULL,
  details_json LONGTEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pokemon_training_request (pokemon_id, request_id),
  CONSTRAINT fk_training_history_pokemon FOREIGN KEY (pokemon_id) REFERENCES trainer_pokemon(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
