-- SILPH Regia Audio. Additive, safe to reapply.
CREATE TABLE IF NOT EXISTS campaign_audio (
 campaign_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 0,
 config LONGTEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS campaign_audio_parts (
 campaign_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 track CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 part SMALLINT UNSIGNED NOT NULL,
 payload MEDIUMBLOB NOT NULL,
 mime VARCHAR(32) NOT NULL,
 uploaded TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign_id,track,part)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS campaign_audio_clocks (
 campaign_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 trainer_id BIGINT UNSIGNED NOT NULL,
 clocks TEXT NOT NULL,
 PRIMARY KEY(campaign_id,trainer_id)
) ENGINE=InnoDB;
