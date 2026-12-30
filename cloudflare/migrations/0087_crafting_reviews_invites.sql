CREATE TABLE crafting_reviews (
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
  receipt_id TEXT UNIQUE REFERENCES crafting_receipts(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
  UNIQUE(campaign,account,request_key)
);
CREATE INDEX crafting_reviews_campaign ON crafting_reviews(campaign,status,created_at);
CREATE INDEX crafting_reviews_account ON crafting_reviews(campaign,account,trainer,created_at);

CREATE TABLE crafting_invites (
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
  cost INTEGER NOT NULL CHECK(cost BETWEEN 1 AND 2147483647),
  request_key TEXT NOT NULL,
  command TEXT NOT NULL CHECK(json_valid(command)),
  token TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(json_valid(summary)),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined','cancelled','used')),
  receipt_id TEXT UNIQUE REFERENCES crafting_receipts(id),
  UNIQUE(campaign,principal_account,request_key),
  FOREIGN KEY(campaign,principal) REFERENCES trainers(campaign,id),
  FOREIGN KEY(campaign,helper) REFERENCES trainers(campaign,id),
  CHECK(principal<>helper)
);
CREATE INDEX crafting_invites_principal ON crafting_invites(campaign,principal,id DESC);
CREATE INDEX crafting_invites_helper ON crafting_invites(campaign,helper,id DESC);
