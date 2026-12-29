-- Keep membership rows referenced by media grants. A new revision invalidates old contexts.
ALTER TABLE members ADD COLUMN revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1));
ALTER TABLE accounts ADD COLUMN inactive_status TEXT NOT NULL DEFAULT 'disabled'
 CHECK(inactive_status IN ('disabled','revoked','pending'));
CREATE VIEW active_members AS SELECT campaign,account,role,trainer,revision FROM members WHERE revoked=0;
CREATE TABLE platform_audit (
 id INTEGER PRIMARY KEY, actor TEXT NOT NULL, action TEXT NOT NULL,
 entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, target TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE campaign_creation_receipts (
 actor TEXT NOT NULL, request_hash TEXT NOT NULL, fingerprint TEXT NOT NULL,
 campaign TEXT NOT NULL UNIQUE REFERENCES campaigns(id), PRIMARY KEY(actor,request_hash)
);
