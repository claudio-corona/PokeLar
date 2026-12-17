CREATE TABLE worker_item_use_receipts (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, request TEXT NOT NULL,
 actor TEXT NOT NULL REFERENCES accounts(id), fingerprint TEXT NOT NULL,
 result TEXT NOT NULL CHECK(json_valid(result)),
 PRIMARY KEY(campaign,trainer,request),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
