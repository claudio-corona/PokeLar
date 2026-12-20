CREATE TABLE activity_material_candidates (
 slug TEXT PRIMARY KEY NOT NULL,
 item INTEGER UNIQUE REFERENCES scene_loot_catalog(item),
 status TEXT NOT NULL CHECK(status IN ('proposed_match_review','collision','metadata_mismatch')),
 CHECK((item IS NOT NULL)=(status='proposed_match_review'))
);
