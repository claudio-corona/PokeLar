CREATE TABLE scene_maps (
 campaign TEXT NOT NULL, map INTEGER NOT NULL, location INTEGER NOT NULL, asset INTEGER,
 data TEXT NOT NULL CHECK(json_valid(data)),
 PRIMARY KEY(campaign,map), FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location)
);
CREATE INDEX scene_maps_assets ON scene_maps(campaign,asset);
CREATE TABLE scene_map_assets (
 campaign TEXT NOT NULL, asset INTEGER NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL,
 PRIMARY KEY(campaign,asset), FOREIGN KEY(campaign) REFERENCES campaigns(id)
);
CREATE TABLE scene_master_state (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), data TEXT NOT NULL CHECK(json_valid(data))
);
