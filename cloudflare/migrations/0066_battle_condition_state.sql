CREATE TABLE battle_condition_state (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 pokemon INTEGER NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1),
 record TEXT NOT NULL CHECK(json_valid(record) AND json_type(record)='object'),
 PRIMARY KEY(campaign,pokemon)
);
