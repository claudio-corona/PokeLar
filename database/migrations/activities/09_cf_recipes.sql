CREATE TABLE IF NOT EXISTS cf_recipe_edits (
 campaign_id VARCHAR(32) NOT NULL,
 recipe_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 recipe_json LONGTEXT NOT NULL,
 revision BIGINT UNSIGNED NOT NULL DEFAULT 1,
 PRIMARY KEY(campaign_id,recipe_id),
 CONSTRAINT fk_cf_recipe_edit_campaign FOREIGN KEY(campaign_id) REFERENCES campaign_config(id) ON DELETE RESTRICT,
 CONSTRAINT ck_cf_recipe_edit_json CHECK(JSON_VALID(recipe_json))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
