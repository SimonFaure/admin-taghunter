-- Commandes: products offered on a scenario the licensee has NOT bought yet
-- (GO / Spot-only licensees, /my/catalog/:uniqid), e.g. "Kit complet GO" and
-- "Kit complet Spot". Ticked per product in the admin product editor; the page
-- still filters by the product's apps against the apps the scenario is
-- adaptable to (and enabled on the account), and by the product's game types.
-- A product with this flag always asks for the scenario (scenario_choice = 1).
-- Memory: project_studio_commandes_equipment_orders.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTER. Existing products stay off.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'unowned_page') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN unowned_page TINYINT(1) NOT NULL DEFAULT 0 AFTER scenario_page'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
