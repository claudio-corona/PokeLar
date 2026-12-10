-- Apply once to the existing PokéLar database before deploying this revision.
-- Existing links remain unrestricted unless the Master configures a level.
ALTER TABLE location_links ADD COLUMN IF NOT EXISTS min_access_level TINYINT UNSIGNED NOT NULL DEFAULT 0 CHECK (min_access_level BETWEEN 0 AND 3);
