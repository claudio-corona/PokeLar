-- CANDIDATE / READ ONLY. Do not execute from documentation branch.
-- Run only during authorized R00/R04 preflight; do not publish output.
SELECT TABLE_NAME, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('warehouse_items','mensa_items','warehouse_movements','mensa_transactions','items','trainers','trainer_inventory','locations','location_positions','location_pois','app_users');
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('warehouse_items','mensa_items','warehouse_movements','mensa_transactions')
ORDER BY TABLE_NAME, ORDINAL_POSITION;
SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, SEQ_IN_INDEX, COLUMN_NAME
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('warehouse_items','mensa_items','warehouse_movements','mensa_transactions')
ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX;
SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME IN ('warehouse_items','mensa_items','warehouse_movements','mensa_transactions')
  AND REFERENCED_TABLE_NAME IS NOT NULL;
-- Aggregate diagnostics only; no row content, names, notes or credentials.
SELECT COUNT(*) AS warehouse_rows,
       COALESCE(SUM(stock_qty < 0),0) AS negative_stock,
       COALESCE(SUM(item_id IS NULL),0) AS unlinked_catalog,
       COALESCE(SUM(max_limit_per_trainer < 0),0) AS negative_limit
FROM warehouse_items;
SELECT COUNT(*) AS mensa_rows,
       COALESCE(SUM(stock_qty IS NULL),0) AS nullable_stock,
       COALESCE(SUM(stock_qty < 0),0) AS negative_stock,
       COALESCE(SUM(item_id IS NULL),0) AS unlinked_catalog,
       COALESCE(SUM(daily_limit < 0),0) AS negative_limit
FROM mensa_items;
SELECT COUNT(*) AS warehouse_movements_rows FROM warehouse_movements;
SELECT COUNT(*) AS mensa_transactions_rows FROM mensa_transactions;
-- Next: privately reconcile ambiguous names, legacy price strings, daily-limit day basis,
-- net warehouse withdrawals/deposits, unique slug scope, and physical station assignments.
-- No DDL is proposed until INT-04/05, D04/D07/D09 and actual schema are validated.
