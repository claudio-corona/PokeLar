CREATE TABLE scene_portrait_overrides (
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 asset INTEGER,
 object_key TEXT,
 mime TEXT CHECK(mime IN ('image/png','image/jpeg','image/webp','image/gif')),
 PRIMARY KEY(campaign,trainer),
 UNIQUE(campaign,asset),
 CHECK((asset IS NULL)=(object_key IS NULL) AND (asset IS NULL)=(mime IS NULL)),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
