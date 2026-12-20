ALTER TABLE scene_entity_operations ADD COLUMN reserved_quantity INTEGER NOT NULL DEFAULT 1
 CHECK(reserved_quantity BETWEEN 1 AND 100);

DROP TRIGGER reserve_terminal_item;
DROP TRIGGER release_terminal_item;

CREATE TRIGGER reserve_entity_components AFTER INSERT ON scene_entity_operations
WHEN NEW.inventory_id IS NOT NULL AND NEW.status='pending'
BEGIN
 INSERT INTO reservations(campaign,trainer,inventory,quantity)
 VALUES(NEW.campaign,NEW.trainer_id,NEW.inventory_id,NEW.reserved_quantity)
 ON CONFLICT(campaign,trainer,inventory) DO UPDATE SET quantity=quantity+excluded.quantity;
 UPDATE bags SET token=lower(hex(randomblob(16))) WHERE campaign=NEW.campaign AND trainer=NEW.trainer_id;
END;

CREATE TRIGGER release_entity_components AFTER UPDATE OF status ON scene_entity_operations
WHEN OLD.inventory_id IS NOT NULL AND OLD.status='pending' AND NEW.status<>'pending'
BEGIN
 DELETE FROM reservations WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id AND inventory=OLD.inventory_id AND quantity=OLD.reserved_quantity;
 UPDATE reservations SET quantity=quantity-OLD.reserved_quantity
  WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id AND inventory=OLD.inventory_id AND quantity>OLD.reserved_quantity;
 UPDATE bags SET token=lower(hex(randomblob(16))) WHERE campaign=OLD.campaign AND trainer=OLD.trainer_id;
END;
