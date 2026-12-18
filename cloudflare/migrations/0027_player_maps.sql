CREATE TABLE scene_player_maps (
 campaign TEXT NOT NULL, map INTEGER NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL CHECK(mime='image/png'),
 PRIMARY KEY(campaign,map), FOREIGN KEY(campaign,map) REFERENCES scene_maps(campaign,map)
);
