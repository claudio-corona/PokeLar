CREATE TABLE trainer_hunger_baseline (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, hunger INTEGER,
 PRIMARY KEY(campaign,trainer), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);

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
     WHERE value->>'$.state'='active' AND json_extract(value->>'$.effect_json','$.type')='satiety'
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
END;
