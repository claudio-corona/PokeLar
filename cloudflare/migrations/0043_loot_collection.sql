ALTER TABLE scene_move_receipts ADD COLUMN loot_id INTEGER;
ALTER TABLE scene_loot_catalog ADD COLUMN inventory TEXT CHECK(inventory IS NULL OR json_valid(inventory));
CREATE UNIQUE INDEX scene_pending_loot ON scene_move_receipts(campaign,trainer,loot_id)
 WHERE status='pending' AND loot_id IS NOT NULL;
CREATE INDEX scene_loot_receipts ON scene_move_receipts(campaign,loot_id);

CREATE TRIGGER cancel_edited_loot_requests AFTER UPDATE ON scene_loot
BEGIN
 UPDATE scene_move_receipts SET status='cancelled'
 WHERE campaign=NEW.campaign AND loot_id=NEW.id AND status='pending';
END;
