CREATE TABLE scene_screensaver_overrides (
  campaign TEXT NOT NULL,
  trainer INTEGER NOT NULL,
  asset INTEGER,
  object_key TEXT,
  mime TEXT CHECK(mime IN ('image/png','image/jpeg','image/webp','image/gif')),
  preset TEXT CHECK(asset IS NULL AND preset IN ('/Silph.PNG','/Silph-Bianco.PNG') OR preset IS NULL),
  PRIMARY KEY(campaign,trainer),
  UNIQUE(campaign,asset),
  CHECK((asset IS NULL)=(object_key IS NULL) AND (asset IS NULL)=(mime IS NULL)),
  FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
