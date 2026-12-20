CREATE TABLE battle_stabilizations (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 subject_kind TEXT NOT NULL CHECK(subject_kind IN ('trainer','pokemon')),
 subject_id INTEGER NOT NULL,
 used_hour INTEGER NOT NULL,
 stabilized_kind TEXT CHECK(stabilized_kind IS NULL OR stabilized_kind IN ('trainer','pokemon')),
 stabilized_id INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(campaign,subject_kind,subject_id,used_hour)
);
