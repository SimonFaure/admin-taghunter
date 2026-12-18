-- D-063 Ressources: a general resource can be tied to game types and/or to
-- scenarios (Tag Hunter only), e.g. the "Double plaque de jeu" files of a few
-- scenarios, or a sheet for every Mystery. It stays in its section in
-- "Mes ressources" and is also listed on the page of every matching scenario:
-- a scenario of one of game_types, or one of resource_scenarios.
--   resources.game_types: comma list of game_types.code (mystery,tagquest,...),
--     NULL = none.
--   resource_scenarios: the scenarios it is tied to (removed with the scenario
--     or the resource).
-- A tied resource is Tag Hunter only (products = 'playground'): the API enforces it.
-- Memory: project_licensee_resources_d063.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: guarded ALTER + CREATE TABLE IF NOT EXISTS.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'resources' AND COLUMN_NAME = 'game_types') > 0,
    'SELECT 1',
    'ALTER TABLE resources ADD COLUMN game_types VARCHAR(100) NULL DEFAULT NULL AFTER products'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS resource_scenarios (
    resource_id INT NOT NULL,
    scenario_id INT NOT NULL,
    PRIMARY KEY (resource_id, scenario_id),
    KEY idx_resource_scenarios_scenario (scenario_id),
    CONSTRAINT fk_resource_scenarios_resource FOREIGN KEY (resource_id) REFERENCES resources(id) ON DELETE CASCADE,
    CONSTRAINT fk_resource_scenarios_scenario FOREIGN KEY (scenario_id) REFERENCES scenarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
