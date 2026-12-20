CREATE TABLE camera_location_assets (
 campaign TEXT NOT NULL,
 location INTEGER NOT NULL,
 asset INTEGER NOT NULL,
 object_key TEXT NOT NULL,
 mime TEXT NOT NULL CHECK(mime IN ('image/png','image/jpeg','image/webp','image/gif')),
 filename TEXT NOT NULL,
 size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 5242880),
 PRIMARY KEY(campaign,location),
 UNIQUE(campaign,asset),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location)
);
CREATE INDEX camera_location_assets_key ON camera_location_assets(object_key);

CREATE TABLE archive_camera_captures (
 campaign TEXT NOT NULL,
 document_id INTEGER NOT NULL,
 trainer_id INTEGER NOT NULL,
 asset_id INTEGER NOT NULL,
 location_id INTEGER NOT NULL,
 request_key TEXT NOT NULL,
 storage_hash TEXT NOT NULL,
 content_hash TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign,document_id),
 UNIQUE(campaign,trainer_id,request_key),
 FOREIGN KEY(campaign,trainer_id) REFERENCES trainers(campaign,id),
 FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
);
CREATE INDEX archive_camera_captures_trainer ON archive_camera_captures(campaign,trainer_id,document_id);

CREATE TABLE synergy_settings (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 synergy_id TEXT NOT NULL,
 description TEXT NOT NULL,
 is_enabled INTEGER NOT NULL CHECK(is_enabled IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign,synergy_id)
);

CREATE TABLE synergy_operations (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 trainer_id INTEGER NOT NULL,
 synergy_id TEXT NOT NULL,
 request_key TEXT NOT NULL,
 open_key TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','authorized','rolled','published','rejected','cancelled')),
 target TEXT NOT NULL,
 intention TEXT NOT NULL,
 input_json TEXT CHECK(input_json IS NULL OR json_valid(input_json)),
 trial_json TEXT CHECK(trial_json IS NULL OR json_valid(trial_json)),
 roll_json TEXT CHECK(roll_json IS NULL OR json_valid(roll_json)),
 result_json TEXT CHECK(result_json IS NULL OR json_valid(result_json)),
 decision TEXT,
 archive_document_id INTEGER,
 acknowledged_at TEXT,
 published_at TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(campaign,trainer_id,request_key),
 UNIQUE(campaign,trainer_id,synergy_id,open_key),
 FOREIGN KEY(campaign,trainer_id) REFERENCES trainers(campaign,id)
);
CREATE INDEX synergy_operations_history ON synergy_operations(campaign,trainer_id,status,id DESC);
CREATE INDEX synergy_operations_campaign ON synergy_operations(campaign,status,id DESC);

CREATE TABLE synergy_request_replays (
 campaign TEXT NOT NULL,
 trainer_id INTEGER NOT NULL,
 request_key TEXT NOT NULL,
 operation_id INTEGER NOT NULL,
 PRIMARY KEY(campaign,trainer_id,request_key),
 FOREIGN KEY(campaign,trainer_id) REFERENCES trainers(campaign,id),
 FOREIGN KEY(operation_id) REFERENCES synergy_operations(id) ON DELETE CASCADE
);

CREATE TABLE synergy_responses (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 synergy_id TEXT NOT NULL,
 trainer_id INTEGER,
 trainer_scope_id INTEGER NOT NULL,
 successes INTEGER NOT NULL CHECK(successes BETWEEN 0 AND 50),
 success_label TEXT NOT NULL,
 title TEXT NOT NULL,
 description TEXT,
 telemetry TEXT,
 notes TEXT,
 is_secret INTEGER NOT NULL CHECK(is_secret IN (0,1)),
 is_active INTEGER NOT NULL CHECK(is_active IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(campaign,synergy_id,trainer_scope_id,successes)
);
CREATE INDEX synergy_responses_lookup ON synergy_responses(campaign,synergy_id,trainer_scope_id,successes);
