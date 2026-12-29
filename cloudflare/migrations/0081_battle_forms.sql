CREATE TABLE battle_form_keys (
  species INTEGER PRIMARY KEY REFERENCES species(id),
  form_key TEXT
);
