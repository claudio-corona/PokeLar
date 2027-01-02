-- Le campagne nuove non hanno un import legacy: quando il catalogo globale è
-- presente, i modelli di specie vengono seminati in pokemon_templates, le nature
-- vengono sincronizzate in pokemon_natures e i marker d'import completati, così
-- creazione, squadre, catture e allenamenti funzionano senza procedure esterne.
-- Il seed resta inerte sui database senza catalogo (controlli automatici).
INSERT OR IGNORE INTO imports(name)
SELECT m.name FROM (
  SELECT 'adminPokemon' name UNION ALL SELECT 'wildProfiles' UNION ALL
  SELECT 'trainingLocks' UNION ALL SELECT 'pokemonCreation'
) m
WHERE (SELECT count(*) FROM dex_species) > 0;

INSERT OR IGNORE INTO pokemon_natures(name)
SELECT json_extract(record,'$.name')
FROM catalog_metadata
WHERE kind='natures';

INSERT OR IGNORE INTO pokemon_templates(species,template)
SELECT json_extract(profile,'$.id'), json_object(
  'species',json_extract(profile,'$.name'),
  'name',json_extract(profile,'$.name'),
  'formName',json_extract(profile,'$.formName'),
  'dexNumber',json_extract(profile,'$.dexNumber'),
  'types',(SELECT group_concat(j.value,' / ') FROM json_each(json_extract(profile,'$.types')) j),
  'weightKg',json_extract(profile,'$.weightKg'),
  'heightM',json_extract(profile,'$.heightM'),
  'gen',json_extract(profile,'$.gen'),
  'spriteUrl',json_extract(profile,'$.spriteUrl'),
  'stats',coalesce(json_extract(profile,'$.baseStats'),json_object()),
  'attrLimits',json_object(),
  'socialStats',json_object(),
  'abilities',json_array()
)
FROM dex_species
WHERE json_type(json_extract(profile,'$.id'))='integer'
  AND json_type(json_extract(profile,'$.baseStats'))='object';