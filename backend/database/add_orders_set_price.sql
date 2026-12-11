-- Commandes: price of a FULL SET, apart from the price of one piece (products
-- with set_size, D-033). A set is not always N x the piece price.
-- Memory: project_studio_commandes_equipment_orders.
--
-- NULL = the set costs set_size x the piece price (as before).
-- A full-set request line sent after this change has quantity = number of sets
-- and unit_price_cents = the set price; its pieces snapshot says so with
-- "unit":"set" ({"mode":"set","size":12,"unit":"set"}). Older set lines (no
-- "unit") keep quantity = pieces x piece price.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTERs.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'sale_set_price_cents') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN sale_set_price_cents INT NULL AFTER set_size'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'rent_set_price_cents_per_day') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN rent_set_price_cents_per_day INT NULL AFTER sale_set_price_cents'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_product_variants' AND COLUMN_NAME = 'sale_set_price_cents') > 0,
    'SELECT 1',
    'ALTER TABLE order_product_variants ADD COLUMN sale_set_price_cents INT NULL AFTER rent_price_cents_per_day'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_product_variants' AND COLUMN_NAME = 'rent_set_price_cents_per_day') > 0,
    'SELECT 1',
    'ALTER TABLE order_product_variants ADD COLUMN rent_set_price_cents_per_day INT NULL AFTER sale_set_price_cents'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
