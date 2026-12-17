CREATE TABLE module_defs (
 campaign TEXT REFERENCES campaigns(id), code TEXT NOT NULL, definition TEXT NOT NULL CHECK(json_valid(definition)),
 PRIMARY KEY(campaign,code)
);
CREATE TABLE responses (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign TEXT NOT NULL, module_id TEXT NOT NULL,
 trainer_scope_id INTEGER NOT NULL, successes INTEGER NOT NULL CHECK(successes BETWEEN 0 AND 10),
 success_label TEXT NOT NULL,title TEXT NOT NULL,description TEXT,telemetry TEXT,notes TEXT,
 is_secret INTEGER NOT NULL,is_active INTEGER NOT NULL,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(campaign,module_id) REFERENCES module_defs(campaign,code),
 UNIQUE(campaign,module_id,trainer_scope_id,successes)
);
