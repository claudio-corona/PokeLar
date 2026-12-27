-- Master-only defaults for new sheets. Keep them out of the public Dex catalogue.
CREATE TABLE pokemon_templates (
  species INTEGER PRIMARY KEY REFERENCES species(id),
  template TEXT NOT NULL CHECK(json_valid(template) AND json_type(template)='object')
);
CREATE TABLE pokemon_natures (
  name TEXT PRIMARY KEY NOT NULL CHECK(length(trim(name))>0)
);
CREATE TABLE pokeball_catalog (
  item INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  image_url TEXT
);
