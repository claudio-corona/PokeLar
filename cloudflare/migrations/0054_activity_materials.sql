CREATE TABLE activity_materials (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 slug TEXT NOT NULL,
 item INTEGER NOT NULL REFERENCES scene_loot_catalog(item),
 PRIMARY KEY(campaign,slug),
 UNIQUE(campaign,item)
);
