CREATE TABLE crafting_receipts (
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
CREATE TABLE crafting_history_index (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 receipt_id TEXT NOT NULL UNIQUE REFERENCES crafting_receipts(id),
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 trainer INTEGER NOT NULL,
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE INDEX crafting_history_campaign ON crafting_history_index(campaign,id DESC);
CREATE TRIGGER crafting_index_receipt AFTER INSERT ON crafting_receipts BEGIN
 INSERT INTO crafting_history_index(receipt_id,campaign,trainer) VALUES(NEW.id,NEW.campaign,NEW.trainer);
END;
