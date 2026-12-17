CREATE TABLE campaign_clock (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), hour INTEGER, revision INTEGER NOT NULL,
 rate INTEGER CHECK(rate BETWEEN 1 AND 100), effects TEXT NOT NULL CHECK(json_valid(effects))
);
CREATE TABLE batteries (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, charge INTEGER CHECK(charge BETWEEN 0 AND 100),
 PRIMARY KEY(campaign,trainer), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE TABLE battery_receipts (
 campaign TEXT REFERENCES campaigns(id), receipt TEXT NOT NULL, actor TEXT REFERENCES accounts(id),
 fingerprint TEXT NOT NULL, adjustments TEXT NOT NULL CHECK(json_valid(adjustments)),
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(campaign,receipt)
);
CREATE TRIGGER battery_power AFTER UPDATE OF charge ON batteries BEGIN
 UPDATE trainers SET powered=coalesce(NEW.charge>0,0) WHERE campaign=NEW.campaign AND id=NEW.trainer;
END;
CREATE TRIGGER battery_adjust AFTER INSERT ON battery_receipts BEGIN
 UPDATE batteries SET charge=j.value->>'$.after' FROM json_each(NEW.adjustments) AS j
 WHERE campaign=NEW.campaign AND trainer=j.value->>'$.id';
END;
