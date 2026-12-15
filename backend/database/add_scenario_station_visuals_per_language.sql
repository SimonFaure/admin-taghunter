-- Station visuals per language (D-049), set by hand only.
--
-- scenarios.station_visuals_per_language -- 1 = an admin unticked "Visuels
-- balises : les mêmes pour toutes les langues": the scenario is played with one
-- set of printed station visuals per language (the languages they exist in come
-- from the "Visuels balises" document's language versions). 0 (default) = the
-- same visuals for every language. Nothing is detected automatically any more.
-- A column, NOT part of `data`: the data hash must not move. Playground reads
-- it through the sync manifest (`station_visuals`), fetched on every sync.
--
-- Replaces scenarios.station_visuals_shared (add_scenario_station_visuals_shared.sql,
-- the 2026-12-15 override of the old automatic rule), which is no longer read
-- and left in place.
--
-- Deploy order: RUN THIS CLOUD MIGRATION BEFORE THE PHP DEPLOY -
-- StationVisuals.php (playground.php sync), scenario_overview.php and
-- scenario_files.php SELECT the new column.
--
-- Safe to run multiple times. No backfill: every scenario starts as "the same
-- for every language".
--
-- NOTE for the migrate.php runner: it strips `--` comments then splits on `;`,
-- so no statement below may contain a `;` or a `--` inside a quoted string.

SET @dbname = DATABASE();

SET @has_scenarios = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'scenarios');

SET @sql = (SELECT IF(
    @has_scenarios = 0
    OR (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'scenarios' AND COLUMN_NAME = 'station_visuals_per_language') > 0,
    'SELECT 1',
    'ALTER TABLE scenarios ADD COLUMN station_visuals_per_language TINYINT(1) NOT NULL DEFAULT 0'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
