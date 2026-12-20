CREATE TABLE scene_map_uploads (
 campaign TEXT NOT NULL,
 asset INTEGER NOT NULL,
 width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 8192),
 height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 8192),
 PRIMARY KEY(campaign,asset),
 FOREIGN KEY(campaign,asset) REFERENCES scene_map_assets(campaign,asset)
);
