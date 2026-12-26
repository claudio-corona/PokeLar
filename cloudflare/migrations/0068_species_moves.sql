-- Keep learnset order and rank per form. Move text stays in the shared battle catalogue.
CREATE TABLE species_moves (
  species INTEGER PRIMARY KEY REFERENCES species(id),
  entries TEXT NOT NULL CHECK(json_valid(entries) AND json_type(entries)='array')
);
