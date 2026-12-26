-- Trainer-safe initial profile for Pokémon which had no owner at export.
CREATE TABLE wild_profiles (
  campaign TEXT NOT NULL, pokemon INTEGER NOT NULL,
  rank_index INTEGER, porygon INTEGER NOT NULL CHECK(porygon IN (0,1)),
  profile TEXT NOT NULL CHECK(json_valid(profile) AND json_extract(profile,'$.dbId') IS pokemon
    AND json_type(profile,'$.masterNotes') IS NULL AND json_type(profile,'$.battleProfile') IS NULL),
  blocked TEXT,
  PRIMARY KEY(campaign,pokemon),
  FOREIGN KEY(campaign,pokemon) REFERENCES admin_pokemon(campaign,pokemon)
);
