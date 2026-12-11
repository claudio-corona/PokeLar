ALTER TABLE pokemon_species
  ADD COLUMN IF NOT EXISTS category_it VARCHAR(160) NULL,
  ADD COLUMN IF NOT EXISTS pokedex_description_it TEXT NULL,
  ADD COLUMN IF NOT EXISTS pokedex_description_source VARCHAR(180) NULL,
  ADD COLUMN IF NOT EXISTS cry_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS pokeapi_pokemon_id INT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS pokemon_natures (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name_it VARCHAR(80) NOT NULL,
  name_en VARCHAR(80) NOT NULL,
  temperament TEXT NOT NULL,
  description TEXT NOT NULL,
  UNIQUE KEY uq_nature_en (name_en)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO pokemon_natures (name_it, name_en, temperament, description) VALUES
  ('Decisa', 'Adamant', 'Forte, determinata e aggressiva', 'Predilige l''attacco fisico diretto; sicura di sé e ostinata nelle prove di forza.'),
  ('Allegra', 'Jolly', 'Vivace, iperattiva e gioiosa', 'Costantemente in movimento; scatti rapidi, ottimi riflessi e grande curiosità.'),
  ('Sicura', 'Bold', 'Calma, fiera e imperterrita', 'Incassa i colpi senza arretrare; postura solida e grande sopportazione del dolore.'),
  ('Modesta', 'Modest', 'Riflessiva, riservata e concentrata', 'Canalizza l''energia interiore con naturalezza, evitando zuffe corpo a corpo inutili.'),
  ('Calma', 'Calm', 'Serena, saggia e controllata', 'Difficile da innervosire o intimidire; legge bene l''ambiente e le intenzioni altrui.'),
  ('Audace', 'Brave', 'Impavida, nobile e protettiva', 'Si lancia in prima linea per difendere compagni e territorio senza esitazione.'),
  ('Scaltra', 'Impish', 'Burla, dispettosa e coriacea', 'Ama spiazzare l''avversario e sfiancarlo con trucchi e tenacia fisica.'),
  ('Timida', 'Timid', 'Cauta, schiva ed evasiva', 'Sempre sul chi vive; preferisce tenersi a distanza di sicurezza e scattare al minimo pericolo.'),
  ('Quieta', 'Quiet', 'Silenziosa, intensa e mistica', 'Poco incline ai versi rumorosi, accumula potere speciale in silenzio.'),
  ('Cauta', 'Careful', 'Prudente, guardinga e meticolosa', 'Valuta ogni passo e odore prima di esporsi; eccellente capacità di allerta.'),
  ('Lesta', 'Hasty', 'Impaziente, istintiva e fulminea', 'Agisce prima ancora che l''avversario formuli un pensiero, ma rischia di scoprirsi.'),
  ('Ingenua', 'Naive', 'Spontanea, fiduciosa ed energica', 'Esplora tutto con entusiasmo infantile; agile nei salti e molto giocosa.'),
  ('Birbona', 'Naughty', 'Ribelle, sfacciata e tenace', 'Non teme i rimproveri; adora mettersi alla prova con colpi fisici a sorpresa.'),
  ('Schiva', 'Lonely', 'Solitaria, indipendente e austera', 'Fida solo delle proprie forze; si isola dal branco e reagisce con vigore.'),
  ('Placida', 'Relaxed', 'Tranquilla, paciosa e resistente', 'Ritmo cardiaco lento e costante; sopporta la stanchezza e i colpi fisici pesanti.'),
  ('Fiacca', 'Lax', 'Pigra, sonnolenta e resistente', 'Si muove poco per risparmiare energie; muscoli compatti e grande grasso corporeo.'),
  ('Mite', 'Mild', 'Docile, sensibile ed espressiva', 'Reagisce con delicatezza ma possiede un''emanazione elementale molto pura.'),
  ('Ardita', 'Rash', 'Focosa, impulsiva e spettacolare', 'Scatena colpi speciali vistosi senza calcolare la difesa personale.'),
  ('Vivace', 'Sassy', 'Orgogliosa, provocatoria e sveglia', 'Fissa l''avversario con aria di superiorità; sa leggere le debolezze psicologiche.'),
  ('Gentile', 'Gentle', 'Premurosa, affettuosa ed empatica', 'Sensibile alle emozioni dell''allenatore e dei compagni di squadra.'),
  ('Ardita', 'Hardy', 'Robusta, determinata e tenace', 'Equilibrata sotto ogni aspetto; affronta ogni avversità con spirito incrollabile.'),
  ('Docile', 'Docile', 'Tranquilla, disciplinata e fiduciosa', 'Apprende con facilità e risponde immediatamente ai comandi dell''allenatore.'),
  ('Seria', 'Serious', 'Metodica, austera e concentrata', 'Sguardo impassibile; affronta ogni scontro come un dovere da compiere.'),
  ('Ritrosa', 'Bashful', 'Timida, riservata ed educata', 'Tende a nascondersi dietro alle zampe o alla vegetazione quando osservata.'),
  ('Bizzarra', 'Quirky', 'Imprevedibile, eccentrica e stravagante', 'Comportamenti insoliti e strategie inaspettate che disorientano chi la osserva.')
ON DUPLICATE KEY UPDATE id = id;
