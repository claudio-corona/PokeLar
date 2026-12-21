CREATE TABLE battle_move_catalog (
 id INTEGER PRIMARY KEY,
 record TEXT NOT NULL CHECK(json_valid(record) AND json_type(record,'$.id')='integer' AND json_extract(record,'$.id')=id)
);
CREATE TABLE battle_ability_catalog (
 id INTEGER PRIMARY KEY,
 record TEXT NOT NULL CHECK(json_valid(record) AND json_type(record,'$.id')='integer' AND json_extract(record,'$.id')=id)
);
