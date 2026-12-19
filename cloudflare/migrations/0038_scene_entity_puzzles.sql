ALTER TABLE scene_entity_operations ADD COLUMN puzzle_json TEXT CHECK(puzzle_json IS NULL OR json_valid(puzzle_json));
