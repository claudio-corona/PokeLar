ALTER TABLE scene_entity_operations ADD COLUMN inventory_id INTEGER;
ALTER TABLE scene_entity_operations ADD COLUMN inventory_item INTEGER;

CREATE TRIGGER reserve_terminal_item AFTER INSERT ON scene_entity_operations
WHEN NEW.inventory_id IS NOT NULL AND NEW.status='pending'
BEGIN
 INSERT INTO reservations(campaign,trainer,inventory,quantity)
 VALUES(NEW.campaign,NEW.trainer_id,NEW.inventory_id,1)
 ON CONFLICT(campaign,trainer,inventory) DO UPDATE SET quantity=quantity+1;
 UPDATE bags SET token=lower(hex(randomblob(16))) WHERE campaign=NEW.campaign AND trainer=NEW.trainer_id;
END;

CREATE TRIGGER release_terminal_item AFTER UPDATE OF status ON scene_entity_operations
WHEN OLD.inventory_id IS NOT NULL AND OLD.status='pending' AND NEW.status<>'pending'
BEGIN
 DELETE FROM reservations WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id AND inventory=OLD.inventory_id AND quantity=1;
 UPDATE reservations SET quantity=quantity-1 WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id AND inventory=OLD.inventory_id;
 UPDATE bags SET token=lower(hex(randomblob(16))) WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id;
END;
