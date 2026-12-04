-- GO / Spot player access control (anti-replay), PER SCENARIO and PER APP.
-- Design: project_go_spot_access_codes (validated with Coralie in a call on
-- 2026-11-23). Replaces the abandoned "limit per device" idea.
--
-- client_scenarios.access_mode - one grant row = one (client, scenario, app), so
-- GO and Spot choose independently, like `durations` and `player_languages`:
--   NULL / 'free'    the QR starts the game (trails included in the entry ticket)
--   'daily'          one code a day, derived from access_secret + the date
--   'individual'     a sheet of one-game codes (go_access_codes), one per sale
-- client_scenarios.access_secret - random key the daily code is derived from.
--   Set the first time 'daily' is chosen; "change the code" replaces it.
--
-- go_access_codes - the individual codes. One code = one phone, one game:
--   used_at/device_id are stamped by go.php `load` in a single conditional
--   UPDATE, so two phones can never both redeem the same code.
--
-- go_trusted_devices - the licensee's own phones, exempt from codes. Studio
--   creates a row with a one-time enrol token (shown as a QR); the phone that
--   scans it receives a secret, only its SHA-256 is stored.
--
-- Safe to run multiple times: gated on INFORMATION_SCHEMA (MySQL 8.4 rejects
-- MariaDB-only ADD COLUMN IF NOT EXISTS - see project_studio_migration_runner_bugs).
-- Run BEFORE deploying go.php / client_scenarios.php.

SET @dbname = DATABASE();

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'client_scenarios' AND COLUMN_NAME = 'access_mode') > 0,
    'SELECT 1',
    'ALTER TABLE client_scenarios ADD COLUMN access_mode VARCHAR(16) NULL'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql = (SELECT IF(
    (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = @dbname AND TABLE_NAME = 'client_scenarios' AND COLUMN_NAME = 'access_secret') > 0,
    'SELECT 1',
    'ALTER TABLE client_scenarios ADD COLUMN access_secret VARCHAR(64) NULL'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS go_access_codes (
    id INT NOT NULL AUTO_INCREMENT,
    grant_id INT NOT NULL,
    code VARCHAR(16) NOT NULL,
    -- Free text the licensee types when generating a batch ("Salon 12/12").
    batch_label VARCHAR(80) NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    used_at TIMESTAMP NULL,
    -- Random id the player app keeps in localStorage; the same phone may
    -- reload/resume with its code, another phone is refused.
    device_id VARCHAR(64) NULL,
    voided_at TIMESTAMP NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_go_access_codes_grant_code (grant_id, code),
    KEY idx_go_access_codes_grant_used (grant_id, used_at),
    CONSTRAINT fk_go_access_codes_grant FOREIGN KEY (grant_id) REFERENCES client_scenarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS go_trusted_devices (
    id INT NOT NULL AUTO_INCREMENT,
    client_id INT NOT NULL,
    app VARCHAR(8) NOT NULL DEFAULT 'go',
    label VARCHAR(80) NULL,
    -- One-time enrol token (SHA-256), valid until enroll_expires_at.
    enroll_hash CHAR(64) NULL,
    enroll_expires_at TIMESTAMP NULL,
    -- The phone's secret (SHA-256), set when the QR is scanned.
    secret_hash CHAR(64) NULL,
    enrolled_at TIMESTAMP NULL,
    last_seen_at TIMESTAMP NULL,
    revoked_at TIMESTAMP NULL,
    created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_go_trusted_devices_secret (secret_hash),
    UNIQUE KEY uq_go_trusted_devices_enroll (enroll_hash),
    KEY idx_go_trusted_devices_client (client_id, app),
    CONSTRAINT fk_go_trusted_devices_client FOREIGN KEY (client_id) REFERENCES clients (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
