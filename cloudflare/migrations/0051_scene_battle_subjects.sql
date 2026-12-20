CREATE TABLE scene_battle_subjects (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 battle INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('trainer','pokemon')),
 subject INTEGER NOT NULL,
 PRIMARY KEY(campaign,battle,kind,subject)
);
CREATE INDEX scene_battle_subjects_lookup ON scene_battle_subjects(campaign,kind,subject);
