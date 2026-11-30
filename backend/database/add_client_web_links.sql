-- Licensee website + social media links, edited in the Addresses section
-- (admin licensee page + licensee Mon compte). Utils: ClientAddresses.php.
--   clients.website      VARCHAR(255)  full URL (https://...)
--   clients.social_links TEXT          JSON object {facebook, instagram, linkedin, tiktok, youtube, x}
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTERs (MySQL 8.4-safe).

SET @dbname = DATABASE();

SET @sql = (SELECT IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'website') > 0,
    'SELECT 1', 'ALTER TABLE clients ADD COLUMN website VARCHAR(255) NULL'));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF((SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'social_links') > 0,
    'SELECT 1', 'ALTER TABLE clients ADD COLUMN social_links TEXT NULL'));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
