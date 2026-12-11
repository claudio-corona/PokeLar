-- Correzione facoltativa e circoscritta al problema Giratina segnalato.
-- Eseguire dopo lo schema del tempo. Prima verificare la prima SELECT.
-- Sono riconosciuti solo il profilo assente o il vecchio singolo effetto Recupera HP 1,
-- privi di ritardi/durate o altri parametri. Ogni altro profilo viene conservato.
SELECT id,slug,name,effect,use_profile_json FROM items WHERE slug='giratina';
START TRANSACTION;
UPDATE items SET use_profile_json='{"target":"either","effects":[{"type":"campaignTrait","stat":"str","amount":1,"delayHours":0,"durationHours":24}]}'
WHERE slug='giratina' AND effect LIKE '%Forza%' AND effect LIKE '%giorno%'
AND (
 use_profile_json IS NULL
 OR (
 JSON_LENGTH(use_profile_json)=2
 AND JSON_UNQUOTE(JSON_EXTRACT(use_profile_json,'$.target')) IN ('trainer','pokemon','either')
 AND JSON_LENGTH(JSON_EXTRACT(use_profile_json,'$.effects'))=1
 AND JSON_LENGTH(JSON_EXTRACT(use_profile_json,'$.effects[0]'))=2
 AND JSON_UNQUOTE(JSON_EXTRACT(use_profile_json,'$.effects[0].type'))='healing'
 AND JSON_EXTRACT(use_profile_json,'$.effects[0].amount')=1
 ));
SELECT ROW_COUNT() AS giratina_corretta;
COMMIT;
SELECT id,name,use_profile_json FROM items WHERE slug='giratina';
