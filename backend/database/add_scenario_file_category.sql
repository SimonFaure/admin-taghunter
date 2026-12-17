-- D-063 Ressources: each scenario file belongs to a category, shown as a
-- heading on the scenario page. Fixed list in code (ScenarioFileCategory.php):
--   NULL / 'game'      Fichiers de jeu (every existing file)
--   'communication'    Kit de communication
--   'social'           Réseaux sociaux
-- Set on the PRIMARY file; language editions follow it (like `apps`).
-- Memory: project_licensee_resources_d063.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTER.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'scenario_files' AND COLUMN_NAME = 'category') > 0,
    'SELECT 1',
    'ALTER TABLE scenario_files ADD COLUMN category VARCHAR(20) NULL DEFAULT NULL AFTER apps'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
