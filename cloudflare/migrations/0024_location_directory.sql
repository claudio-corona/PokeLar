CREATE TABLE location_directory (
 campaign TEXT NOT NULL, location INTEGER NOT NULL, sort_order INTEGER NOT NULL,
 master_view TEXT NOT NULL CHECK(json_valid(master_view)),
 player_view TEXT CHECK(player_view IS NULL OR json_valid(player_view)),
 PRIMARY KEY(campaign,location), FOREIGN KEY(campaign) REFERENCES campaigns(id)
);
CREATE INDEX location_directory_order ON location_directory(campaign,sort_order,location DESC);
