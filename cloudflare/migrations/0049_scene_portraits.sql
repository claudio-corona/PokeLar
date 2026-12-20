CREATE TABLE scene_portraits (
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 object_key TEXT NOT NULL,
 mime TEXT NOT NULL CHECK(mime IN ('image/png','image/jpeg','image/webp','image/gif')),
 PRIMARY KEY(campaign,trainer),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
