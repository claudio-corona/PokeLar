ALTER TABLE scene_entity_operations ADD COLUMN roll_fingerprint TEXT;
CREATE TABLE scene_trainer_roll_profiles (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL,
 profile TEXT NOT NULL CHECK(json_valid(profile)),
 PRIMARY KEY(campaign,trainer), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
