-- Dopo lo schema corrente di PokéLar. Nessun aggiornamento dei valori del catalogo.
ALTER TABLE items ADD COLUMN IF NOT EXISTS use_profile_json LONGTEXT NULL;
CREATE TABLE IF NOT EXISTS item_use_receipts (
  trainer_id BIGINT UNSIGNED NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii NOT NULL,
  inventory_id BIGINT UNSIGNED NOT NULL,
  pokemon_id BIGINT UNSIGNED NULL,
  units INT UNSIGNED NOT NULL DEFAULT 1,
  manual_wounds BOOLEAN NOT NULL DEFAULT FALSE,
  result_json LONGTEXT NOT NULL,
  PRIMARY KEY (trainer_id, request_id),
  FOREIGN KEY (trainer_id) REFERENCES trainers(id) ON DELETE CASCADE
) ENGINE=InnoDB;
