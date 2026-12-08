-- Commandes: products offered on the licensee's scenario details page
-- (/my/scenarios/:uniqid, section "Matériel pour ce scénario"). Ticked per
-- product in the admin product editor. The page still filters by the apps the
-- scenario is playable in for that licensee (Playground / GO / Spot) and by the
-- product's game types. Memory: project_studio_commandes_equipment_orders.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTER. Existing products stay off.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'scenario_page') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN scenario_page TINYINT(1) NOT NULL DEFAULT 0 AFTER set_size'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
