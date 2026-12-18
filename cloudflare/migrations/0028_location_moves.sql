CREATE TABLE scene_move_receipts (
 id INTEGER PRIMARY KEY,
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 account TEXT NOT NULL,
 request_key TEXT NOT NULL,
 fingerprint TEXT NOT NULL,
 UNIQUE(campaign,trainer,account,request_key),
 FOREIGN KEY(campaign,trainer) REFERENCES scene_positions(campaign,trainer)
);
