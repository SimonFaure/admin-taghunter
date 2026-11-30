-- Commandes: limit the scenarios a product asks for to some game types (e.g. the
-- Mystery booklets only offer Mystery scenarios). Only used with scenario_choice = 1.
-- Memory: project_studio_commandes_equipment_orders.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does),
-- and after add_orders_scenario_choice.sql.
-- Idempotent: INFORMATION_SCHEMA-guarded ALTER. Existing products stay "all types".

SET @dbname = DATABASE();

-- order_products.scenario_types: JSON array of game_types.code. NULL or [] = every type.
SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'scenario_types') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN scenario_types JSON NULL AFTER scenario_choice'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
