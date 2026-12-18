CREATE TABLE scene_positions (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, location INTEGER,
 revision INTEGER NOT NULL, movement_override TEXT,
 PRIMARY KEY(campaign,trainer), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location)
);
CREATE TABLE scene_location_acl (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, location INTEGER NOT NULL,
 allowed INTEGER NOT NULL CHECK(allowed IN (0,1)),
 PRIMARY KEY(campaign,trainer,location),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location)
);
