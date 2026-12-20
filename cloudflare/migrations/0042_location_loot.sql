CREATE TABLE scene_loot_catalog (
 item INTEGER PRIMARY KEY,
 name TEXT NOT NULL,
 category TEXT
);

CREATE TABLE scene_loot (
 id INTEGER NOT NULL,
 campaign TEXT NOT NULL,
 location_id INTEGER NOT NULL,
 poi_id INTEGER,
 item_id INTEGER,
 item_name TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 2147483647),
 notes TEXT,
 is_collected INTEGER NOT NULL DEFAULT 0 CHECK(is_collected IN (0,1)),
 collected_by_trainer_id INTEGER,
 PRIMARY KEY(campaign,id),
 FOREIGN KEY(campaign,location_id) REFERENCES location_directory(campaign,location)
);
CREATE INDEX scene_loot_location ON scene_loot(campaign,location_id,poi_id);

CREATE TRIGGER project_scene_loot_insert AFTER INSERT ON scene_loot
BEGIN
 UPDATE scene_master_state SET data=json_set(data,'$.revision',coalesce(data->>'$.revision',0)+1)
 WHERE campaign=NEW.campaign;
END;
CREATE TRIGGER project_scene_loot_update AFTER UPDATE ON scene_loot
BEGIN
 UPDATE scene_master_state SET data=json_set(data,'$.revision',coalesce(data->>'$.revision',0)+1)
 WHERE campaign=NEW.campaign;
END;
CREATE TRIGGER project_scene_loot_delete AFTER DELETE ON scene_loot
BEGIN
 UPDATE scene_master_state SET data=json_set(data,'$.revision',coalesce(data->>'$.revision',0)+1)
 WHERE campaign=OLD.campaign;
END;
