-- CANDIDATE READ ONLY. Do NOT execute from docs branch.
-- Run after 00_preflight_candidate.sql confirms tables and columns, on authorized isolated copy.
-- No identifiers, personal data or raw price/notes values in output.
SELECT 'warehouse' AS source, COUNT(*) AS rows_total,
 COALESCE(SUM(w.item_id IS NULL OR i.id IS NULL),0) AS unresolved_catalog,
 COALESCE(SUM(w.stock_qty < 0),0) AS negative_stock,
 COALESCE(SUM(w.max_limit_per_trainer IS NOT NULL),0) AS obsolete_limits,
 COALESCE(SUM(w.price IS NOT NULL AND TRIM(w.price) <> ''),0) AS price_review
FROM warehouse_items w LEFT JOIN items i ON i.id=w.item_id
UNION ALL
SELECT 'mensa', COUNT(*),
 COALESCE(SUM(m.item_id IS NULL OR i.id IS NULL),0),
 COALESCE(SUM(m.stock_qty < 0),0),
 COALESCE(SUM(m.daily_limit IS NOT NULL),0),
 COALESCE(SUM(m.price IS NOT NULL AND TRIM(m.price) <> ''),0)
FROM mensa_items m LEFT JOIN items i ON i.id=m.item_id;
-- Candidate unique (station,item) requires explicit handling of duplicate legacy links.
SELECT 'warehouse' AS source, COUNT(*) AS duplicate_catalog_groups FROM
 (SELECT item_id FROM warehouse_items WHERE item_id IS NOT NULL GROUP BY item_id HAVING COUNT(*) > 1) d
UNION ALL
SELECT 'mensa', COUNT(*) FROM
 (SELECT item_id FROM mensa_items WHERE item_id IS NOT NULL GROUP BY item_id HAVING COUNT(*) > 1) d;
-- Ledger/schema readiness only: do not infer day from SQL date or convert historical timestamps.
SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE
FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()
 AND TABLE_NAME IN ('warehouse_movements','mensa_transactions','trainer_inventory','campaign_config','item_use_receipts','location_positions','location_pois','app_users')
ORDER BY TABLE_NAME,ORDINAL_POSITION;
