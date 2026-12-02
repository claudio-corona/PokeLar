-- Sola lettura. Eseguire prima della tranche B; nessuna inferenza dello stadio.
SELECT id,dex_number,name,catalog_form_key,form_name,is_custom
FROM pokemon_species
WHERE CAST(TRIM(LEADING '#' FROM dex_number) AS UNSIGNED) IN (25,83,104,105,113)
ORDER BY dex_number,catalog_form_key;
SELECT COUNT(*) AS specie_totali,
 SUM(CASE WHEN JSON_VALID(evolution_json)=1 THEN
   CASE WHEN JSON_TYPE(JSON_EXTRACT(evolution_json,'$.stage'))='INTEGER'
    AND JSON_EXTRACT(evolution_json,'$.stage') IN (1,2,3) THEN 1 ELSE 0 END ELSE 0 END) AS stadi_espliciti_validi
FROM pokemon_species WHERE is_custom=0;
-- Portatori di Evolcondensa: lo stadio NULL/non numerico lascia il bonus inattivo.
SELECT tp.id AS pokemon_id,tp.name,s.id AS species_id,s.name AS specie,s.catalog_form_key,
 CASE WHEN JSON_VALID(s.evolution_json)=1 THEN JSON_EXTRACT(s.evolution_json,'$.stage') ELSE NULL END AS stadio_esplicito
FROM trainer_pokemon tp LEFT JOIN pokemon_species s ON s.id=tp.species_id
WHERE tp.held_item_id=106;
