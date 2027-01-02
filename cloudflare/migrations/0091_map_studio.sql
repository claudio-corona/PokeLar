CREATE TABLE studio_maps (
 campaign TEXT NOT NULL, location INTEGER NOT NULL,
 revision INTEGER NOT NULL, map_revision INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0,
 document TEXT NOT NULL CHECK(json_valid(document)),
 actors TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(actors)),
 PRIMARY KEY(campaign,location),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location) ON DELETE CASCADE
);
CREATE TABLE studio_libraries (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id),
 object_key TEXT NOT NULL, revision INTEGER NOT NULL
);
