CREATE TABLE item_progression (
 campaign TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('trainer','pokemon')), subject INTEGER NOT NULL,
 profile TEXT NOT NULL CHECK(json_valid(profile)),
 PRIMARY KEY(campaign,kind,subject), FOREIGN KEY(campaign) REFERENCES campaigns(id)
);

DROP TRIGGER campaign_clock_advance;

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
     '$.pokemon',(SELECT json_group_array(json_set(j.value,'$.values.hungerPercent',
       max(0,min(100,j.value->>'$.values.hungerPercent')-33*(SELECT count(*) FROM boundaries b
         WHERE b.hour<=NEW.hour AND NOT EXISTS(SELECT 1 FROM protection p
           WHERE p.pokemon=j.value->>'$.values.dbId' AND p.starts<b.hour AND p.ends>=b.hour)))))
       FROM json_each(state,'$.pokemon') j))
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

CREATE VIEW progression_vitals AS
WITH subjects AS (
 SELECT r.campaign,r.trainer,'trainer' kind,r.trainer subject,r.state->'$.trainer' stats FROM roster r
 UNION ALL
 SELECT r.campaign,r.trainer,'pokemon',entry.value->>'$.values.dbId',entry.value->'$.values'
 FROM roster r,json_each(r.state,'$.pokemon') entry
), bases AS (
 SELECT s.*,p.profile original,coalesce(s.stats->'$.progression',p.profile) progression,k.effects,k.hour,
   coalesce(json_extract(rule.settings,'$.defenseMode'),'tabletop') mode
 FROM subjects s JOIN item_progression p USING(campaign,kind,subject)
 JOIN campaign_clock k ON k.campaign=s.campaign LEFT JOIN rules rule ON rule.campaign=s.campaign
), adjustments AS (
 SELECT b.campaign,b.trainer,b.kind,b.subject,b.original,b.progression,b.mode,stat.value stat,
   sum(CASE WHEN b.kind='pokemon' AND json_extract(e.value->>'$.effect_json','$.respectAttributeLimit')
     THEN coalesce(json_extract(e.value->>'$.effect_json','$.amount'),0) ELSE 0 END) capped,
   sum(CASE WHEN b.kind='trainer' OR NOT coalesce(json_extract(e.value->>'$.effect_json','$.respectAttributeLimit'),0)
     THEN coalesce(json_extract(e.value->>'$.effect_json','$.amount'),0) ELSE 0 END) unlimited
 FROM bases b CROSS JOIN json_each('["vit","ins","baseHp","willMax"]') stat
 LEFT JOIN json_each(b.effects) e ON e.value->>'$.state'='active'
   AND json_extract(e.value->>'$.effect_json','$.type') IN ('campaignTrait','rareCandy')
   AND json_extract(e.value->>'$.effect_json','$.stat')=stat.value
   AND (b.hour IS NULL OR e.value->>'$.expire_hour' IS NULL OR CAST(e.value->>'$.expire_hour' AS INTEGER)>b.hour)
   AND ((b.kind='trainer' AND e.value->>'$.pokemon_id' IS NULL AND CAST(e.value->>'$.trainer_id' AS INTEGER)=b.trainer)
     OR (b.kind='pokemon' AND CAST(e.value->>'$.pokemon_id' AS INTEGER)=b.subject))
 GROUP BY b.campaign,b.kind,b.subject,stat.value
), totals AS (
 SELECT a.campaign,trainer,kind,subject,original,a.mode,stat,
   CASE WHEN stat IN ('vit','ins') THEN
     max(1,json_extract(progression,'$.attributes.'||stat)+unlimited+
       min(capped,max(0,coalesce(json_extract(progression,'$.limits.'||stat)-json_extract(progression,'$.attributes.'||stat),0))))
        -json_extract(original,'$.attributes.'||stat)
     ELSE unlimited+min(capped,max(0,coalesce(CASE WHEN stat='baseHp' THEN v.hp_limit
       ELSE v.will_limit-json_extract(original,'$.vitals.'||a.mode||'.will') END,0))) END delta
 FROM adjustments a LEFT JOIN vital_traits v ON v.campaign=a.campaign AND v.pokemon=a.subject AND a.kind='pokemon' AND v.mode=a.mode
)
SELECT campaign,trainer,kind,subject,
 max(1,json_extract(original,'$.vitals.'||mode||'.hp')+
   coalesce(sum(CASE WHEN stat=json_extract(original,'$.vitals.'||mode||'.hpAttribute') OR stat='baseHp' THEN delta END),0)) hp_max,
 max(0,json_extract(original,'$.vitals.'||mode||'.will')+
   coalesce(sum(CASE WHEN stat IN ('ins','willMax') THEN delta END),0)) will_max
FROM totals GROUP BY campaign,kind,subject;

DROP TRIGGER refresh_vital_traits;

CREATE VIEW effective_roster_vitals AS
SELECT campaign,trainer,kind,subject,hp_max,will_max FROM progression_vitals
UNION ALL
SELECT l.campaign,h.trainer,'pokemon',l.pokemon,l.hp_max,l.will_max
FROM pokemon_vital_limits l JOIN holders h ON h.campaign=l.campaign AND h.pokemon=l.pokemon
WHERE NOT EXISTS(SELECT 1 FROM item_progression p WHERE p.campaign=l.campaign AND p.kind='pokemon' AND p.subject=l.pokemon);

CREATE TRIGGER roster_progression_vitals AFTER UPDATE OF state ON roster
WHEN EXISTS(
  SELECT 1 FROM effective_roster_vitals v
  WHERE v.campaign=NEW.campaign AND v.trainer=NEW.trainer AND (
    v.kind='trainer' AND (v.hp_max<>NEW.state->>'$.trainer.hpMax' OR v.will_max<>NEW.state->>'$.trainer.willMax')
    OR v.kind='pokemon' AND EXISTS(SELECT 1 FROM json_each(NEW.state,'$.pokemon') p
      WHERE p.value->>'$.values.dbId'=v.subject
      AND (v.hp_max<>p.value->>'$.values.hpMax' OR v.will_max<>p.value->>'$.values.willMax'))
  )
)
BEGIN
 UPDATE roster SET state=json_set(
   coalesce((SELECT json_set(NEW.state,
     '$.trainer.hpMax',v.hp_max,'$.trainer.willMax',v.will_max,
     '$.trainer.hpCurrent',min(NEW.state->>'$.trainer.hpCurrent',v.hp_max),
     '$.trainer.willCurrent',min(NEW.state->>'$.trainer.willCurrent',v.will_max))
     FROM effective_roster_vitals v WHERE v.campaign=NEW.campaign AND v.trainer=NEW.trainer AND v.kind='trainer'
       AND v.hp_max IS NOT NULL AND v.will_max IS NOT NULL),NEW.state),
   '$.pokemon',json((SELECT json_group_array(json(CASE WHEN v.hp_max IS NULL OR v.will_max IS NULL THEN p.value ELSE
     json_set(p.value,
       '$.values.hpMax',v.hp_max,'$.values.willMax',v.will_max,
       '$.values.hpCurrent',min(p.value->>'$.values.hpCurrent',v.hp_max),
       '$.values.willCurrent',min(p.value->>'$.values.willCurrent',v.will_max),
       '$.values.hpPercent',round(100.0*min(p.value->>'$.values.hpCurrent',v.hp_max)/v.hp_max))
     END)) FROM json_each(NEW.state,'$.pokemon') p LEFT JOIN effective_roster_vitals v
       ON v.campaign=NEW.campaign AND v.trainer=NEW.trainer AND v.kind='pokemon' AND v.subject=p.value->>'$.values.dbId')))
 WHERE campaign=NEW.campaign AND trainer=NEW.trainer;
END;

CREATE TRIGGER clock_progression_vitals AFTER UPDATE OF effects ON campaign_clock
WHEN (SELECT json_group_array(value) FROM json_each(OLD.effects)
    WHERE json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax','vit','ins'))
  IS NOT (SELECT json_group_array(value) FROM json_each(NEW.effects)
    WHERE json_extract(value->>'$.effect_json','$.stat') IN ('baseHp','willMax','vit','ins'))
BEGIN
 UPDATE roster SET revision=revision+1,state=state WHERE campaign=NEW.campaign;
END;
