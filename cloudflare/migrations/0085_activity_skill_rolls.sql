CREATE TABLE activity_skill_rolls (
  id TEXT PRIMARY KEY,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  trainer INTEGER NOT NULL,
  account TEXT NOT NULL REFERENCES accounts(id),
  request_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  response TEXT NOT NULL CHECK(json_valid(response)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign,account,request_id),
  FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
