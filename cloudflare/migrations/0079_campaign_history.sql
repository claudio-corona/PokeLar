CREATE TABLE legacy_operations (
 campaign TEXT NOT NULL REFERENCES campaigns(id), id INTEGER NOT NULL,
 actor_user_id TEXT, actor_email TEXT, actor_role TEXT, action TEXT NOT NULL,
 entity_type TEXT NOT NULL, entity_id TEXT, details_json TEXT, created_at TEXT NOT NULL,
 PRIMARY KEY(campaign,id)
);
CREATE TABLE legacy_closed_effects (
 campaign TEXT NOT NULL REFERENCES campaigns(id), id INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record) AND json_extract(record,'$.state') NOT IN ('active','pending')),
 PRIMARY KEY(campaign,id)
);
CREATE TABLE legacy_distribution_sources (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 source TEXT NOT NULL CHECK(source IN ('warehouse','mensa')),
 history_count INTEGER NOT NULL, PRIMARY KEY(campaign,source)
);
CREATE TABLE legacy_distribution_rows (
 campaign TEXT NOT NULL, source TEXT NOT NULL, id INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record)),
 PRIMARY KEY(campaign,source,id),
 FOREIGN KEY(campaign,source) REFERENCES legacy_distribution_sources(campaign,source)
);
CREATE TABLE legacy_campaign_summary (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), archived_trainers INTEGER NOT NULL,
 data_mode TEXT, updated_at TEXT
);
