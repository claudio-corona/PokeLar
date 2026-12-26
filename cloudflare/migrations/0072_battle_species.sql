-- Only explicit source facts can qualify a holder for a species or stage bonus.
CREATE TABLE battle_species (
  species INTEGER PRIMARY KEY REFERENCES species(id),
  custom INTEGER NOT NULL CHECK(custom IN (0,1)),
  stage INTEGER CHECK(stage IN (1,2,3))
);
