-- Station visuals per language (D-049): the manual "same visuals for every
-- language" setting.
--
-- scenarios.station_visuals_shared -- 1 = an admin set "Visuels balises : les
-- mêmes pour toutes les langues" by hand: the scenario is played with ONE set of
-- printed station visuals whatever the languages its "Visuels balises"
-- document exists in. 0 = automatic (one set per language exactly when that
-- document has 2+ language versions, backend/utils/StationVisuals.php).
-- A column, NOT part of `data`: the data hash must not move. Playground reads
-- it through the sync manifest (`station_visuals`), fetched on every sync.
--
-- Deploy order: RUN THIS CLOUD MIGRATION BEFORE THE PHP DEPLOY -
-- StationVisuals.php (playground.php sync), scenario_overview.php and
-- scenario_files.php SELECT the new column.
--
-- Safe to run multiple times. No backfill: 0 keeps the automatic rule, so the
-- deploy changes nothing for any licensee.
--
-- NOTE for the migrate.php runner: it strips `--` comments then splits on `;`,
-- so no statement below may contain a `;` or a `--` inside a quoted string.

SET @dbname = DATABASE();

SET @has_scenarios = (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLES
  WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'scenarios');

SET @sql = (SELECT IF(
    @has_scenarios = 0
    OR (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'scenarios' AND COLUMN_NAME = 'station_visuals_shared') > 0,
    'SELECT 1',
    'ALTER TABLE scenarios ADD COLUMN station_visuals_shared TINYINT(1) NOT NULL DEFAULT 0'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
