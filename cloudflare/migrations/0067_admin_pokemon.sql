-- Master-only source cards include wild Pokémon and archived owners outside the live roster.
CREATE TABLE admin_pokemon (
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  pokemon INTEGER NOT NULL,
  card TEXT NOT NULL CHECK(json_valid(card) AND json_type(card)='object' AND json_extract(card,'$.dbId') IS pokemon),
  PRIMARY KEY(campaign,pokemon)
);
