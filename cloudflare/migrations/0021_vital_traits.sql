CREATE TABLE vital_traits (
 campaign TEXT NOT NULL, pokemon INTEGER NOT NULL, mode TEXT NOT NULL,
 hp INTEGER NOT NULL CHECK(hp>0), will INTEGER NOT NULL CHECK(will>=0),
 hp_base INTEGER, hp_limit INTEGER, will_limit INTEGER,
 PRIMARY KEY(campaign,pokemon,mode), FOREIGN KEY(campaign) REFERENCES campaigns(id)
);

CREATE VIEW pokemon_vital_limits AS
WITH base AS (
 SELECT v.*,k.hour,k.effects FROM vital_traits v
 JOIN campaign_clock k ON k.campaign=v.campaign
 JOIN rules r ON r.campaign=v.campaign AND v.mode=json_extract(r.settings,'$.defenseMode')
), bonuses AS (
 SELECT b.campaign,b.pokemon,b.hp,b.will,b.hp_limit,b.will_limit,
   coalesce(sum(CASE WHEN e.value->>'$.state'='active' AND json_extract(e.value->>'$.effect_json','$.stat')='baseHp'
     AND NOT coalesce(json_extract(e.value->>'$.effect_json','$.respectAttributeLimit'),0)
     THEN json_extract(e.value->>'$.effect_json','$.amount') END),0) hp_bonus,
   coalesce(sum(CASE WHEN e.value->>'$.state'='active' AND json_extract(e.value->>'$.effect_json','$.stat')='baseHp'
     AND coalesce(json_extract(e.value->>'$.effect_json','$.respectAttributeLimit'),0)
     THEN json_extract(e.value->>'$.effect_json','$.amount') END),0) hp_capped,
   coalesce(sum(CASE WHEN e.value->>'$.state'='active' AND json_extract(e.value->>'$.effect_json','$.stat')='willMax'
     AND NOT coalesce(json_extract(e.value->>'$.effect_json','$.respectAttributeLimit'),0)
     THEN json_extract(e.value->>'$.effect_json','$.amount') END),0) will_bonus,
   coalesce(sum(CASE WHEN e.value->>'$.state'='active' AND json_extract(e.value->>'$.effect_json','$.stat')='willMax'
     AND coalesce(json_extract(e.value->>'$.effect_json','$.respectAttributeLimit'),0)
     THEN json_extract(e.value->>'$.effect_json','$.amount') END),0) will_capped
 FROM base b LEFT JOIN json_each(b.effects) e
  ON CAST(e.value->>'$.pokemon_id' AS INTEGER)=b.pokemon
  AND json_extract(e.value->>'$.effect_json','$.type') IN ('campaignTrait','rareCandy')
  AND (b.hour IS NULL OR e.value->>'$.expire_hour' IS NULL OR CAST(e.value->>'$.expire_hour' AS INTEGER)>b.hour)
 GROUP BY b.campaign,b.pokemon
)
SELECT campaign,pokemon,
 max(1,hp+hp_bonus+CASE WHEN hp_limit IS NULL THEN 0 ELSE min(hp_capped,max(0,hp_limit)) END) hp_max,
 max(0,will+will_bonus+CASE WHEN will_limit IS NULL THEN 0 ELSE min(will_capped,max(0,will_limit-will)) END) will_max
FROM bonuses;

CREATE TRIGGER refresh_vital_traits AFTER UPDATE OF effects ON campaign_clock
WHEN (SELECT json_group_array(value) FROM json_each(OLD.effects)
    WHERE json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax'))
  IS NOT (SELECT json_group_array(value) FROM json_each(NEW.effects)
    WHERE json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax'))
BEGIN
 UPDATE roster SET revision=revision+1,state=json_set(state,'$.pokemon',json((
   SELECT json_group_array(json(CASE WHEN l.pokemon IS NULL THEN entry.value ELSE
     json_set(entry.value,
       '$.values.hpMax',l.hp_max,'$.values.willMax',l.will_max,
       '$.values.hpCurrent',min(entry.value->>'$.values.hpCurrent',l.hp_max),
       '$.values.willCurrent',min(entry.value->>'$.values.willCurrent',l.will_max),
       '$.values.hpPercent',round(100.0*min(entry.value->>'$.values.hpCurrent',l.hp_max)/l.hp_max))
   END)) FROM json_each(roster.state,'$.pokemon') entry
   LEFT JOIN pokemon_vital_limits l ON l.campaign=roster.campaign AND l.pokemon=entry.value->>'$.values.dbId'
))) WHERE campaign=NEW.campaign AND EXISTS (
   SELECT 1 FROM json_each(roster.state,'$.pokemon') p
   JOIN pokemon_vital_limits l ON l.campaign=roster.campaign AND l.pokemon=p.value->>'$.values.dbId'
   WHERE l.hp_max IS NOT p.value->>'$.values.hpMax' OR l.will_max IS NOT p.value->>'$.values.willMax'
 );
END;

DROP TRIGGER campaign_clock_advance;

CREATE TRIGGER campaign_clock_advance AFTER UPDATE OF hour ON campaign_clock
WHEN OLD.hour IS NOT NULL AND NEW.hour>OLD.hour BEGIN
 UPDATE batteries SET charge=max(0,charge-((NEW.hour-OLD.hour)/8)*NEW.rate)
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
     '$.pokemon',(SELECT json_group_array(json_set(j.value,'$.values.hungerPercent',
       max(0,min(100,j.value->>'$.values.hungerPercent')-33*(SELECT count(*) FROM boundaries b
         WHERE b.hour<=NEW.hour AND NOT EXISTS(SELECT 1 FROM protection p
           WHERE p.pokemon=j.value->>'$.values.dbId' AND p.starts<b.hour AND p.ends>=b.hour)))))
       FROM json_each(state,'$.pokemon') j))
   FROM trainer_hunger
 ) WHERE campaign=NEW.campaign;

 UPDATE campaign_clock SET effects=(
   SELECT json_group_array(json(CASE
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
           AND json_extract(value->>'$.effect_json','$.amount')>0)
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
