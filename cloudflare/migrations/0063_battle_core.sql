CREATE TABLE battle_encounters (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 name TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('draft','active','paused','ended')),
 revision INTEGER NOT NULL DEFAULT 1,
 last_nonce TEXT,
 state_json TEXT NOT NULL CHECK(json_valid(state_json)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX battle_encounters_campaign ON battle_encounters(campaign,status,id DESC);

CREATE TABLE battle_memberships (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 battle INTEGER NOT NULL,
 trainer INTEGER NOT NULL,
 PRIMARY KEY(campaign,battle,trainer),
 FOREIGN KEY(battle) REFERENCES battle_encounters(id) ON DELETE CASCADE,
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE INDEX battle_memberships_trainer ON battle_memberships(campaign,trainer,battle);

CREATE TABLE battle_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 battle INTEGER NOT NULL,
 round_number INTEGER NOT NULL,
 data_json TEXT NOT NULL CHECK(json_valid(data_json)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(battle) REFERENCES battle_encounters(id) ON DELETE CASCADE
);
CREATE INDEX battle_events_battle ON battle_events(campaign,battle,id);

CREATE TABLE battle_request_receipts (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 battle INTEGER NOT NULL,
 request_id TEXT NOT NULL,
 actor_account TEXT NOT NULL,
 revision INTEGER NOT NULL,
 response_json TEXT NOT NULL CHECK(json_valid(response_json)),
 fingerprint TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign,battle,request_id),
 FOREIGN KEY(battle) REFERENCES battle_encounters(id) ON DELETE CASCADE
);

CREATE TABLE battle_shadow_wounds (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 pokemon_id INTEGER NOT NULL,
 amount INTEGER NOT NULL CHECK(amount >= 0),
 expires_at_hour INTEGER,
 source TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX battle_shadow_wounds_lookup ON battle_shadow_wounds(campaign,pokemon_id,expires_at_hour);
