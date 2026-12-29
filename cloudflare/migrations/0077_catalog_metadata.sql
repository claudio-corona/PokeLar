CREATE TABLE catalog_metadata (
 kind TEXT NOT NULL CHECK(kind IN ('species','natures','move-properties','items')),
 id INTEGER NOT NULL, record TEXT NOT NULL CHECK(json_valid(record)),
 PRIMARY KEY(kind,id)
);
CREATE TRIGGER catalog_species_update AFTER UPDATE OF record ON catalog_metadata
WHEN NEW.kind='species'
BEGIN
 UPDATE dex_species SET profile=json_set(profile,
   '$.categoryIt',NEW.record->>'$.category_it',
   '$.pokedexDescriptionIt',NEW.record->>'$.pokedex_description_it',
   '$.pokedexDescriptionSource',NEW.record->>'$.pokedex_description_source')
 WHERE species=NEW.id;
END;
CREATE UNIQUE INDEX catalog_item_slug ON catalog_metadata(json_extract(record,'$.id') COLLATE NOCASE) WHERE kind='items';
