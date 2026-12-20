CREATE TABLE crafting_recipe_edits (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 recipe TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>0),
 data TEXT NOT NULL CHECK(json_valid(data)),
 PRIMARY KEY(campaign,recipe)
);
CREATE TABLE crafting_stations (
 campaign TEXT NOT NULL,
 entity INTEGER NOT NULL,
 specialization TEXT NOT NULL,
 level INTEGER NOT NULL CHECK(level BETWEEN 1 AND 3),
 capabilities TEXT NOT NULL CHECK(json_valid(capabilities)),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 revision INTEGER NOT NULL CHECK(revision>0),
 PRIMARY KEY(campaign,entity),
 FOREIGN KEY(campaign,entity) REFERENCES scene_entity_instances(campaign,entity) ON DELETE CASCADE
);
CREATE TABLE crafting_item_refs (
 item INTEGER PRIMARY KEY REFERENCES scene_loot_catalog(item),
 slug TEXT NOT NULL,
 description TEXT NOT NULL,
 image_url TEXT
);
CREATE INDEX crafting_item_refs_slug ON crafting_item_refs(slug);
