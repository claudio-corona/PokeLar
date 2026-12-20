CREATE TABLE foraging_invites (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL,
 principal INTEGER NOT NULL,
 principal_account TEXT NOT NULL REFERENCES accounts(id),
 principal_context TEXT NOT NULL,
 helper INTEGER NOT NULL,
 helper_account TEXT REFERENCES accounts(id),
 helper_context TEXT,
 helper_budget_revision INTEGER,
 day INTEGER NOT NULL,
 cost INTEGER NOT NULL CHECK(cost BETWEEN 1 AND 4),
 request_key TEXT NOT NULL,
 command TEXT NOT NULL CHECK(json_valid(command)),
 token TEXT NOT NULL,
 summary TEXT NOT NULL CHECK(json_valid(summary)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','cancelled','used')),
 receipt_id TEXT UNIQUE REFERENCES foraging_receipts(id),
 UNIQUE(campaign,principal_account,request_key),
 FOREIGN KEY(campaign,principal) REFERENCES trainers(campaign,id),
 FOREIGN KEY(campaign,helper) REFERENCES trainers(campaign,id),
 CHECK(principal<>helper)
);
CREATE INDEX foraging_invites_principal ON foraging_invites(campaign,principal,id DESC);
CREATE INDEX foraging_invites_helper ON foraging_invites(campaign,helper,id DESC);
