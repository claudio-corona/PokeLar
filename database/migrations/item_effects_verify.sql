SHOW COLUMNS FROM items LIKE 'use_profile_json';
SHOW CREATE TABLE item_use_receipts;
SELECT id, name FROM items WHERE use_profile_json IS NOT NULL AND JSON_VALID(use_profile_json) = 0;
