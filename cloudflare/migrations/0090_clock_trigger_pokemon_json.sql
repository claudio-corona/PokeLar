-- Correzione del trigger campaign_clock_advance: l'array pokemon era incorporato
-- come testo (json_group_array senza json(...)), quindi ogni avanzamento dell'ora
-- salvava $.pokemon come stringa JSON corrompendo lo stato del roster. Stesso
-- difetto già corretto nelle scritture dell'app (battery.ts, pokemon-editor.ts).
DROP TRIGGER IF EXISTS campaign_clock_advance;

CREATE TRIGGER campaign_clock_advance AFTER UPDATE OF hour ON campaign_clock
WHEN OLD.hour IS NOT NULL AND NEW.hour>OLD.hour BEGIN
 UPDATE batteries SET charge=max(0,charge-((NEW.hour/8)-(OLD.hour/8))*NEW.rate)
 WHERE campaign=NEW.campaign AND charge>0;

 UPDATE roster SET revision=revision+1,state=(
   WITH RECURSIVE boundaries(hour) AS (
     SELECT (OLD.hour/8+1)*8 UNION ALL SELECT hour+8 FROM boundaries WHERE hour+8<=NEW.hour
   ), protection AS (
     SELECT CAST(value->>'$.trainer_id' AS INTEGER) trainer,CAST(value->>'$.pokemon_id' AS INTEGER) pokemon,
       CAST(value->>'$.activate_hour' AS INTEGER) starts,CAST(value->>'$.expire_hour' AS INTEGER) ends
     FROM json_each(OLD.effects)
     WHERE value->>'$.state' IN ('active','pending') AND json_extract(value->>'$.effect_json','$.type')='satiety'
   ), trainer_hunger AS (
     SELECT CASE WHEN json_type(state,'$.trainer.hungerPercent') IS NOT NULL THEN state->>'$.trainer.hungerPercent'
       ELSE (SELECT hunger FROM trainer_hunger_baseline b WHERE b.campaign=roster.campaign AND b.trainer=roster.trainer) END amount
   )
   SELECT json_set(state,
     '$.trainer.hungerPercent',max(0,min(100,amount)-33*(SELECT count(*) FROM boundaries b
       WHERE b.hour<=NEW.hour AND NOT EXISTS(SELECT 1 FROM protection p
         WHERE p.trainer=roster.trainer AND p.pokemon IS NULL AND p.starts<b.hour AND p.ends>=b.hour))),
     '$.pokemon',json((SELECT json_group_array(json_set(j.value,'$.values.hungerPercent',
       max(0,min(100,j.value->>'$.values.hungerPercent')-33*(SELECT count(*) FROM boundaries b
         WHERE b.hour<=NEW.hour AND NOT EXISTS(SELECT 1 FROM protection p
           WHERE p.pokemon=j.value->>'$.values.dbId' AND p.starts<b.hour AND p.ends>=b.hour)))))
       FROM json_each(state,'$.pokemon') j)))
   FROM trainer_hunger
 ) WHERE campaign=NEW.campaign;

 UPDATE campaign_clock SET effects=(
   SELECT json_group_array(json(CASE
     WHEN value->>'$.state' IN ('active','pending')
       AND CAST(value->>'$.expire_hour' AS INTEGER)<=NEW.hour
       AND json_extract(value->>'$.effect_json','$.type')='campaignTrait'
       AND json_extract(value->>'$.effect_json','$.stat') IN ('tough','cool','beauty','cute','clever','str','dex','spe','vit','ins')
       THEN json_set(value,'$.state','expired','$.ended_hour',CAST(value->>'$.expire_hour' AS INTEGER))
     WHEN value->>'$.state'='pending' AND CAST(value->>'$.activate_hour' AS INTEGER)<=NEW.hour
       AND json_extract(value->>'$.effect_json','$.type')='campaignTrait'
       AND json_extract(value->>'$.effect_json','$.stat') IN ('tough','cool','beauty','cute','clever','str','dex','spe','vit','ins')
       THEN json_set(value,'$.state',CASE WHEN EXISTS(
         SELECT 1 FROM item_progression p WHERE p.campaign=NEW.campaign
         AND p.kind=CASE WHEN value->>'$.pokemon_id' IS NULL THEN 'trainer' ELSE 'pokemon' END
         AND p.subject=CAST(coalesce(value->>'$.pokemon_id',value->>'$.trainer_id') AS INTEGER)
         AND (p.kind='trainer' OR EXISTS(SELECT 1 FROM holders h
           WHERE h.campaign=p.campaign AND h.pokemon=p.subject))
       ) THEN 'active' ELSE 'skipped' END,'$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER))
     WHEN value->>'$.state'='pending' AND CAST(value->>'$.activate_hour' AS INTEGER)<=NEW.hour
       AND json_extract(value->>'$.effect_json','$.type')='campaignTrait'
       AND json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax')
       AND json_extract(value->>'$.effect_json','$.amount')<>0
     THEN CASE
       WHEN EXISTS(SELECT 1 FROM vital_traits d JOIN holders h USING(campaign,pokemon)
         JOIN rules r ON r.campaign=d.campaign
         WHERE d.campaign=NEW.campaign AND d.pokemon=CAST(value->>'$.pokemon_id' AS INTEGER)
         AND d.mode=json_extract(r.settings,'$.defenseMode')
         AND (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'baseHp' THEN d.hp_base ELSE d.will END) IS NOT NULL
         AND (NOT coalesce(json_extract(value->>'$.effect_json','$.respectAttributeLimit'),0)
           OR (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'baseHp' THEN d.hp_base ELSE d.will END)
                + json_extract(value->>'$.effect_json','$.amount')
              <= (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'baseHp' THEN d.hp_limit ELSE d.will_limit END)))
       THEN CASE WHEN CAST(value->>'$.expire_hour' AS INTEGER)<=NEW.hour
         THEN json_set(value,'$.state','expired','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER),
           '$.ended_hour',CAST(value->>'$.expire_hour' AS INTEGER))
         ELSE json_set(value,'$.state','active','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER)) END
       ELSE json_set(value,'$.state','skipped','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER),
          '$.result_json','["Destinatario o limite non disponibile"]')
     END
     WHEN value->>'$.state'='pending' AND CAST(value->>'$.activate_hour' AS INTEGER)<=NEW.hour
       AND json_extract(value->>'$.effect_json','$.type')='campaignTrait'
       AND json_extract(value->>'$.effect_json','$.stat') IN ('defense','specialDefense')
     THEN CASE
       WHEN EXISTS(SELECT 1 FROM defensive_traits d JOIN holders h USING(campaign,pokemon)
         JOIN rules r ON r.campaign=d.campaign
         WHERE d.campaign=NEW.campaign AND d.pokemon=CAST(value->>'$.pokemon_id' AS INTEGER)
         AND d.mode=CASE WHEN json_extract(r.settings,'$.defenseMode')='tabletop' THEN 'tabletop' ELSE 'separate' END
         AND (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'defense' THEN d.defense ELSE d.special_defense END) IS NOT NULL
         AND (NOT coalesce(json_extract(value->>'$.effect_json','$.respectAttributeLimit'),0)
           OR (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'defense' THEN d.defense ELSE d.special_defense END)
                + json_extract(value->>'$.effect_json','$.amount')
              <= (CASE json_extract(value->>'$.effect_json','$.stat') WHEN 'defense' THEN d.defense_limit ELSE d.special_defense_limit END)))
       THEN CASE WHEN CAST(value->>'$.expire_hour' AS INTEGER)<=NEW.hour
         THEN json_set(value,'$.state','expired','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER),
           '$.ended_hour',CAST(value->>'$.expire_hour' AS INTEGER))
         ELSE json_set(value,'$.state','active','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER)) END
       ELSE json_set(value,'$.state','skipped','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER),
          '$.result_json','["Destinatario o limite non disponibile"]')
     END
     WHEN value->>'$.state'='active' AND CAST(value->>'$.expire_hour' AS INTEGER)<=NEW.hour
       AND json_extract(value->>'$.effect_json','$.type')='campaignTrait'
       AND (json_extract(value->>'$.effect_json','$.stat') IN ('defense','specialDefense')
         OR json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax')
           AND json_extract(value->>'$.effect_json','$.amount')<>0)
       THEN json_set(value,'$.state','expired','$.ended_hour',CAST(value->>'$.expire_hour' AS INTEGER))
     WHEN (value->>'$.state'='active' AND json_extract(value->>'$.effect_json','$.type') IN ('satiety','healingBlock','campaignFlag')
       OR value->>'$.state'='pending' AND json_extract(value->>'$.effect_json','$.type')='satiety')
       AND CAST(value->>'$.expire_hour' AS INTEGER)<=NEW.hour
       THEN json_set(value,'$.state','expired','$.ended_hour',CAST(value->>'$.expire_hour' AS INTEGER))
     WHEN value->>'$.state'='pending' AND json_extract(value->>'$.effect_json','$.type') IN ('satiety','restHealing') AND CAST(value->>'$.activate_hour' AS INTEGER)<=NEW.hour
       THEN json_set(value,'$.state','active','$.processed_hour',CAST(value->>'$.activate_hour' AS INTEGER))
     ELSE value END))
   FROM json_each(NEW.effects)
 ) WHERE campaign=NEW.campaign;
END;
