CREATE TABLE legacy_excluded_effects (
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  id INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK(reason IN ('trainer_missing','pokemon_missing','owner_missing')),
  record TEXT NOT NULL CHECK(json_valid(record)),
  PRIMARY KEY(campaign,id)
);
