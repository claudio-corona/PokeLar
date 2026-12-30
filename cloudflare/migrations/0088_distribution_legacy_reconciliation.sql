-- 3.06: reconciliation of legacy distribution origins (PHP ck_distribution_origin parity).
-- Legacy columns are written together by the associate handler only; the all-or-nothing
-- rule and stock_qty IS NULL for legacy rows are enforced in code (not addable via ALTER).
ALTER TABLE scene_distribution_stock ADD COLUMN legacy_id INTEGER;
ALTER TABLE scene_distribution_stock ADD COLUMN legacy_snapshot_json TEXT CHECK(legacy_snapshot_json IS NULL OR json_valid(legacy_snapshot_json));
ALTER TABLE scene_distribution_stock ADD COLUMN legacy_fingerprint TEXT;
CREATE UNIQUE INDEX scene_distribution_stock_origin ON scene_distribution_stock(campaign,legacy_source,legacy_id);
CREATE UNIQUE INDEX scene_distribution_station_legacy ON scene_distribution_stations(campaign,legacy_source);