CREATE TABLE IF NOT EXISTS as_session_steps (
 campaign_id VARCHAR(32) NOT NULL,
 operation_id BIGINT UNSIGNED NOT NULL,
 canonical_day INT UNSIGNED NOT NULL,
 step_no INT UNSIGNED NOT NULL,
 actor_user_id BIGINT UNSIGNED NOT NULL,
 request_key VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 payload_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 status ENUM('started','succeeded','failed') NOT NULL,
 result_json LONGTEXT NOT NULL,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign_id,operation_id,step_no),
 UNIQUE KEY uq_as_step_request(campaign_id,operation_id,actor_user_id,request_key),
 CONSTRAINT fk_as_step_operation FOREIGN KEY(campaign_id,operation_id,canonical_day) REFERENCES as_operations(campaign_id,id,canonical_day) ON DELETE RESTRICT,
 CONSTRAINT ck_as_step_result CHECK(JSON_VALID(result_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
