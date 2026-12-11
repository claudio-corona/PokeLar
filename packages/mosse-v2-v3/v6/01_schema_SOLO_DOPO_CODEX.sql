CREATE TABLE IF NOT EXISTS battle_shadow_wounds (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    pokemon_id BIGINT UNSIGNED NOT NULL,
    amount TINYINT UNSIGNED NOT NULL,
    expires_at_hour INT UNSIGNED NOT NULL,
    INDEX battle_shadow_wounds_active (pokemon_id, expires_at_hour)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS battle_stabilizations (
    subject_kind ENUM('trainer','pokemon') NOT NULL,
    subject_id BIGINT UNSIGNED NOT NULL,
    used_hour INT UNSIGNED NOT NULL,
    stabilized_kind ENUM('trainer','pokemon') NULL,
    stabilized_id BIGINT UNSIGNED NULL,
    PRIMARY KEY (subject_kind, subject_id, used_hour),
    INDEX battle_stabilizations_target (stabilized_kind, stabilized_id, used_hour)
) ENGINE=InnoDB;
