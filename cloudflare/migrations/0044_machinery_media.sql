CREATE TABLE scene_machinery_media (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 asset INTEGER NOT NULL,
 object_key TEXT NOT NULL,
 mime TEXT NOT NULL CHECK(mime IN ('image/png','image/jpeg','image/webp','image/gif')),
 PRIMARY KEY(campaign,asset)
);
