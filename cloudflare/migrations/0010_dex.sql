CREATE TABLE dex_species (
 species INTEGER PRIMARY KEY REFERENCES species(id), profile TEXT NOT NULL CHECK(json_valid(profile))
);
CREATE TABLE dex_members (
 campaign TEXT REFERENCES campaigns(id), pokemon INTEGER NOT NULL, profile TEXT NOT NULL CHECK(json_valid(profile)),
 PRIMARY KEY(campaign,pokemon)
);
CREATE TABLE dex_targets (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), target TEXT NOT NULL CHECK(json_valid(target))
);
