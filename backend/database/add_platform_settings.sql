-- Platform-wide settings edited in Admin > Dev > Paramètres, as name/value rows.
--   support_email  D-060 "Contact et support" block (licensee home + Aide)
--   support_phone  same block; empty = the phone line is not shown
--   retention_purged_on  D-059: day of the last automatic data purge
--                        (utils/DataRetention.php), written by the server
--
-- Run BEFORE deploying the PHP that reads it. Idempotent.

CREATE TABLE IF NOT EXISTS platform_settings (
    name VARCHAR(64) NOT NULL PRIMARY KEY,
    value TEXT NULL,
    updated_by INT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO platform_settings (name, value) VALUES ('support_email', 'support@taghunter.fr');
INSERT IGNORE INTO platform_settings (name, value) VALUES ('support_phone', '');
