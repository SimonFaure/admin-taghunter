-- Commandes: link a purchase or rental to one or several scenarios (PVC cards,
-- booklets, cone socks, magnetic game plates...). The admin ticks it per product;
-- the licensee then has to say which scenario(s) when adding it to a request.
-- Memory: project_studio_commandes_equipment_orders.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTERs. Existing products stay "off".

SET @dbname = DATABASE();

-- order_products.scenario_choice: 1 = the sale and rental pages ask for the scenario(s).
SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'scenario_choice') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN scenario_choice TINYINT(1) NOT NULL DEFAULT 0 AFTER apps'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- order_request_lines.scenarios: snapshot at send time. JSON array, id and type null for a typed-in title.
SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_request_lines' AND COLUMN_NAME = 'scenarios') > 0,
    'SELECT 1',
    'ALTER TABLE order_request_lines ADD COLUMN scenarios JSON NULL AFTER name_i18n'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
