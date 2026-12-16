CREATE TABLE profiles (
 campaign TEXT NOT NULL, pokemon INTEGER NOT NULL, rank_index INTEGER, porygon INTEGER NOT NULL,
 profile TEXT NOT NULL CHECK(json_valid(profile)), master_notes TEXT,
 PRIMARY KEY(campaign,pokemon), FOREIGN KEY(campaign,pokemon) REFERENCES holders(campaign,pokemon)
);
CREATE TABLE team_settings (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, rank_index INTEGER, device INTEGER,
 PRIMARY KEY(campaign,trainer), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE INDEX holders_owner ON holders(campaign,trainer);
