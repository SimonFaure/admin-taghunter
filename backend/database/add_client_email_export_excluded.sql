-- Per-client "Exclure de l'export des e-mails" flag (admin > licensee page >
-- Informations du licencié). Licensees with it set are left out of the admin
-- Licenciés > "Exporter les e-mails" list by default.
--
-- PRODUCTION DEPLOY: run BEFORE deploying the PHP that writes this column.
-- Idempotent + guarded (information_schema check, MySQL 8.4-safe - no MariaDB
-- "ADD COLUMN IF NOT EXISTS"), so it is safe on a fresh DB and safe to re-run.

SET @s := (SELECT IF(COUNT(*)=0,
  'ALTER TABLE clients ADD COLUMN email_export_excluded TINYINT(1) NOT NULL DEFAULT 0',
  'DO 0') FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='clients' AND COLUMN_NAME='email_export_excluded');
PREPARE s FROM @s; EXECUTE s; DEALLOCATE PREPARE s;
