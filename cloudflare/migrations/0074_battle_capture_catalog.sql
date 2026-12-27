-- Authoritative capture contracts from the campaign's item catalogue.
CREATE TABLE battle_capture_catalog (
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  item INTEGER NOT NULL,
  profile TEXT NOT NULL CHECK(json_valid(profile) AND json_extract(profile,'$.trigger')='capture'),
  PRIMARY KEY(campaign,item)
);
