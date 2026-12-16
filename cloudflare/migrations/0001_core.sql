CREATE TABLE accounts (
 id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, google_sub TEXT UNIQUE NOT NULL,
 display_name TEXT NOT NULL, platform_role TEXT NOT NULL CHECK(platform_role IN ('standard','admin')),
 revision TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE campaigns (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','archived')),
 revision TEXT NOT NULL
);
CREATE TABLE members (
 campaign TEXT REFERENCES campaigns(id), account TEXT REFERENCES accounts(id),
 role TEXT NOT NULL, trainer TEXT, revision TEXT NOT NULL,
 PRIMARY KEY(campaign,account),
 CHECK((role='master' AND trainer IS NULL) OR (role='trainer' AND trainer IS NOT NULL))
);
CREATE INDEX account_members ON members(account);
CREATE TABLE sessions (
 digest TEXT PRIMARY KEY, account TEXT REFERENCES accounts(id), revision TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX session_expiry ON sessions(expires);
CREATE TABLE resources (
 campaign TEXT NOT NULL, account TEXT NOT NULL, context TEXT NOT NULL,
 route TEXT NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL,
 PRIMARY KEY(campaign,account,context,route),
 FOREIGN KEY(campaign,account) REFERENCES members(campaign,account)
);
CREATE TABLE notes (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign TEXT NOT NULL REFERENCES campaigns(id),
 trainer TEXT NOT NULL, body TEXT NOT NULL, version TEXT NOT NULL, UNIQUE(campaign,trainer)
);
CREATE TABLE sync_tickets (
 digest TEXT PRIMARY KEY, session TEXT NOT NULL REFERENCES sessions(digest) ON DELETE CASCADE,
 campaign TEXT NOT NULL, context TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX ticket_expiry ON sync_tickets(expires);
CREATE TABLE trainers (
 campaign TEXT REFERENCES campaigns(id), id INTEGER, name TEXT NOT NULL, trainerType TEXT NOT NULL,
 trnrCode TEXT, rank TEXT, powered INTEGER NOT NULL, PRIMARY KEY(campaign,id)
);
CREATE TABLE messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign TEXT REFERENCES campaigns(id),
 channel TEXT NOT NULL, sender_trainer_id INTEGER, recipient_trainer_id INTEGER, recipient_is_base INTEGER NOT NULL,
 sender_name TEXT NOT NULL,message TEXT NOT NULL,recipient_has_read INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX inbox ON messages(campaign,recipient_trainer_id,recipient_has_read,id);
CREATE INDEX outbox ON messages(campaign,sender_trainer_id,id);
CREATE INDEX radio ON messages(campaign,id);
CREATE TABLE audit (
 id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, account TEXT NOT NULL, action TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE audio_files (
 campaign TEXT REFERENCES campaigns(id), track TEXT NOT NULL, object_key TEXT NOT NULL,
 mime TEXT NOT NULL, PRIMARY KEY(campaign,track)
);
