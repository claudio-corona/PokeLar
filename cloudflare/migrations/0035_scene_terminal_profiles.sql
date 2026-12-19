CREATE TABLE scene_terminal_profiles (
 campaign TEXT NOT NULL, entity INTEGER NOT NULL, revision INTEGER NOT NULL,
 config TEXT NOT NULL CHECK(json_valid(config)), secret_verifier TEXT,
 PRIMARY KEY(campaign,entity),
 FOREIGN KEY(campaign,entity) REFERENCES scene_entity_instances(campaign,entity)
);
