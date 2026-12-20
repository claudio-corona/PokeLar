CREATE TABLE foraging_history_index (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 receipt_id TEXT NOT NULL UNIQUE REFERENCES foraging_receipts(id),
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 trainer INTEGER NOT NULL,
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE INDEX foraging_history_campaign ON foraging_history_index(campaign,id DESC);
CREATE INDEX foraging_history_trainer ON foraging_history_index(campaign,trainer,id DESC);

INSERT INTO foraging_history_index(receipt_id,campaign,trainer)
SELECT id,campaign,trainer FROM foraging_receipts ORDER BY created_at,id;

CREATE TRIGGER foraging_index_receipt AFTER INSERT ON foraging_receipts BEGIN
 INSERT INTO foraging_history_index(receipt_id,campaign,trainer) VALUES(NEW.id,NEW.campaign,NEW.trainer);
END;

CREATE TABLE legacy_activity_history (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 id INTEGER NOT NULL CHECK(id>0 AND id<9000000000000000),
 trainer INTEGER NOT NULL,
 day INTEGER NOT NULL CHECK(day>=0),
 kind TEXT NOT NULL CHECK(kind IN ('crafting','foraging','repair','pokemon_training')),
 status TEXT NOT NULL CHECK(status IN ('succeeded','failed')),
 execution_day INTEGER NOT NULL CHECK(execution_day>=0),
 interruption TEXT,
 wp_spent INTEGER NOT NULL CHECK(wp_spent>=0),
 wp_recovered INTEGER NOT NULL CHECK(wp_recovered>=0),
 recovery_day INTEGER,
 PRIMARY KEY(campaign,id)
);
CREATE TABLE legacy_activity_participants (
 campaign TEXT NOT NULL,
 operation INTEGER NOT NULL,
 trainer INTEGER NOT NULL,
 name TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('principal','helper')),
 debit INTEGER NOT NULL CHECK(debit>0),
 PRIMARY KEY(campaign,operation,trainer),
 FOREIGN KEY(campaign,operation) REFERENCES legacy_activity_history(campaign,id)
);
CREATE INDEX legacy_activity_trainer ON legacy_activity_participants(campaign,trainer,operation DESC);
