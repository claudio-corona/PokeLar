CREATE TABLE scene_broadcasts (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id),
 location INTEGER,
 map INTEGER,
 revision INTEGER NOT NULL DEFAULT 0,
 presentation INTEGER NOT NULL DEFAULT 0,
 CHECK((location IS NULL)=(map IS NULL)),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location),
 FOREIGN KEY(campaign,map) REFERENCES scene_maps(campaign,map)
);
