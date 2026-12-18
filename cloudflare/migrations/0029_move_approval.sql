ALTER TABLE scene_move_receipts ADD COLUMN status TEXT NOT NULL DEFAULT 'applied'
 CHECK(status IN ('pending','applied','rejected','cancelled'));
ALTER TABLE scene_move_receipts ADD COLUMN context_revision TEXT;
ALTER TABLE scene_move_receipts ADD COLUMN target_location INTEGER;
ALTER TABLE scene_move_receipts ADD COLUMN target_map INTEGER;
ALTER TABLE scene_move_receipts ADD COLUMN target_x REAL;
ALTER TABLE scene_move_receipts ADD COLUMN target_y REAL;
ALTER TABLE scene_move_receipts ADD COLUMN position_revision INTEGER;
CREATE INDEX scene_move_requests ON scene_move_receipts(campaign,status,id);
