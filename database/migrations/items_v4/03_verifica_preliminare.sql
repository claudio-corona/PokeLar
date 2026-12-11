-- Solo lettura; verificare lo schema/seed in produzione senza modificarlo.
SHOW COLUMNS FROM items WHERE Field IN ('use_profile_json','effect_definitions_json','is_consumable','default_max_uses');
SHOW COLUMNS FROM trainers LIKE 'hunger_percent';
SELECT category,COUNT(*) AS strumenti,COUNT(use_profile_json) AS profili_uso,COUNT(effect_definitions_json) AS profili_passivi FROM items GROUP BY category ORDER BY category;
SELECT id,slug,name,category,is_consumable,default_max_uses,use_profile_json,effect_definitions_json FROM items WHERE id IN (32,33,34,35,36,37,38,39,41,42,44,45,55,56,65,66,67,68,69,70,71,72,97,110,116,123,133,135,137,138,191,192,200,212) ORDER BY id;
-- Non aggiornare max_uses senza verificare le dosi già registrate.
SELECT id,item_id,item_name,quantity,max_uses,used_count,units_json FROM trainer_inventory WHERE item_id=192 OR item_name='Spray al Peperoncino';
