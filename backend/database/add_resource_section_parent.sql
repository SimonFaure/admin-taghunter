-- D-063 Ressources: sub-sections. A section can sit inside another one
-- (parent_id), at any depth, like Dropbox folders. NULL = top-level section.
-- sort_order orders the sections that share a parent.
-- A parent with sub-sections cannot be deleted (RESTRICT, and the API says so first).
-- Memory: project_licensee_resources_d063.
--
-- PRODUCTION DEPLOY: run BEFORE the PHP that reads it (npm run deploy does).
-- Idempotent: INFORMATION_SCHEMA-guarded ALTERs.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'resource_sections' AND COLUMN_NAME = 'parent_id') > 0,
    'SELECT 1',
    'ALTER TABLE resource_sections ADD COLUMN parent_id INT NULL DEFAULT NULL AFTER id, ADD KEY idx_resource_sections_parent (parent_id)'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'resource_sections' AND CONSTRAINT_NAME = 'fk_resource_sections_parent') > 0,
    'SELECT 1',
    'ALTER TABLE resource_sections ADD CONSTRAINT fk_resource_sections_parent FOREIGN KEY (parent_id) REFERENCES resource_sections(id) ON DELETE RESTRICT'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
