CREATE TABLE foraging_receipts (
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 account TEXT NOT NULL REFERENCES accounts(id),
 request_key TEXT NOT NULL,
 id TEXT NOT NULL UNIQUE,
 fingerprint TEXT NOT NULL,
 receipt TEXT NOT NULL CHECK(json_valid(receipt)),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign,account,request_key),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
