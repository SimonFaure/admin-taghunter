-- Commandes (D-033): products sold as a full set OR by the piece. E.g. the PVC
-- cards (set of 12) and the magnetic game plates (set of 24): the licensee
-- orders the complete set, or single pieces giving the visual numbers he needs
-- (1..set_size). Memory: project_studio_commandes_equipment_orders.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTER. Existing products stay "normal".

SET @dbname = DATABASE();

-- order_products.set_size: pieces in a full set; NULL = not sold that way.
SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_products' AND COLUMN_NAME = 'set_size') > 0,
    'SELECT 1',
    'ALTER TABLE order_products ADD COLUMN set_size SMALLINT NULL AFTER scenario_types'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- order_request_lines.pieces: what was chosen, snapshot.
--   {"mode":"set","size":12}            full set(s); quantity = sets x size
--   {"mode":"pieces","visuals":[3,7]}   by the piece; quantity = copies x visuals
-- NULL for every other product.
SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'order_request_lines' AND COLUMN_NAME = 'pieces') > 0,
    'SELECT 1',
    'ALTER TABLE order_request_lines ADD COLUMN pieces JSON NULL AFTER scenarios'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
