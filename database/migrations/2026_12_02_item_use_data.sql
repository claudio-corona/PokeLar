-- Aggiornamento dati per il sistema di utilizzo. Eseguire dopo 02_item_effects_upgrade.sql.
-- Le riclassificazioni delle categorie e della consumabilità già applicate restano autorevoli.
START TRANSACTION;
UPDATE mensa_items m
JOIN items i ON i.slug=m.slug
SET m.item_id=i.id
WHERE m.item_id IS NULL;

UPDATE items SET default_max_uses=NULL, healing_units=NULL
WHERE slug IN ('pozione-max','ricarica-totale');
-- Le vecchie copie di questi due medicinali sono monouso. Le quantità restano invariate.
UPDATE trainer_inventory ti JOIN items i ON ti.item_id=i.id
SET ti.max_uses=NULL, ti.used_count=0, ti.units_json=NULL
WHERE i.slug IN ('pozione-max','ricarica-totale');

-- Solo effetti immediati verificati nella descrizione. I bonus di un giorno restano manuali.
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"healing","amount":1}]}'
WHERE slug IN ('baccarancia','cioccolato') AND use_profile_json IS NULL
AND effect IN ('Cura 1 punto di danno.','Ripristina fino a 1 PS.');
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"healing","amount":3}]}'
WHERE slug='baccacedro' AND use_profile_json IS NULL AND effect='Cura 3 punti di danno.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"will","amount":1}]}'
WHERE slug='baccamela' AND use_profile_json IS NULL
AND effect='Ripristina 1 punto Volontà (Will) o vigore speso in combattimento (monouso).';

UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"paralysis"}]}'
WHERE slug='baccaliegia' AND use_profile_json IS NULL AND effect='Cura la paralisi.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"sleep"}]}'
WHERE slug='baccacastagna' AND use_profile_json IS NULL AND effect='Sveglia il Pokémon addormentato.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"poison"}]}'
WHERE slug='baccapesca' AND use_profile_json IS NULL AND effect='Cura l’avvelenamento.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"freeze"}]}'
WHERE slug='baccafrangia' AND use_profile_json IS NULL AND effect='Cura il congelamento.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"confusion"}]}'
WHERE slug='baccakaki' AND use_profile_json IS NULL AND effect='Cura la confusione.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"burn"},{"type":"cure","condition":"majorBurn"}]}'
WHERE slug='baccapera' AND use_profile_json IS NULL AND effect='Cura le scottature di 1º e 2º grado.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"burn"},{"type":"cure","condition":"majorBurn"},{"type":"cure","condition":"severeBurn"}]}'
WHERE slug='cono-gelato' AND use_profile_json IS NULL AND effect='Cura le scottature di qualsiasi grado.';
UPDATE items SET use_profile_json='{"target":"pokemon","effects":[{"type":"cure","condition":"sleep"},{"type":"cure","condition":"freeze"},{"type":"cure","condition":"poison"},{"type":"cure","condition":"toxic"},{"type":"cure","condition":"paralysis"}]}'
WHERE slug='prodotti-da-forno' AND use_profile_json IS NULL AND effect='Cura sonno, congelamento, avvelenamento e paralisi.';
COMMIT;

SELECT COUNT(*) AS mensa_senza_collegamento FROM mensa_items WHERE item_id IS NULL;
SELECT slug,name,use_profile_json FROM items WHERE use_profile_json IS NOT NULL;
