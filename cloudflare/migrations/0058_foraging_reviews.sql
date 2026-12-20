CREATE TABLE foraging_reviews (
 id TEXT PRIMARY KEY NOT NULL,
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 account TEXT NOT NULL REFERENCES accounts(id),
 context_revision TEXT NOT NULL,
 request_key TEXT NOT NULL,
 day INTEGER NOT NULL,
 command TEXT NOT NULL CHECK(json_valid(command)),
 token TEXT NOT NULL,
 summary TEXT NOT NULL CHECK(json_valid(summary)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined','used')),
 revision INTEGER NOT NULL DEFAULT 1,
 note TEXT,
 receipt_id TEXT UNIQUE REFERENCES foraging_receipts(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
 UNIQUE(campaign,account,request_key)
);
CREATE INDEX foraging_reviews_campaign ON foraging_reviews(campaign,status,created_at);
CREATE INDEX foraging_reviews_account ON foraging_reviews(campaign,account,trainer,created_at);
