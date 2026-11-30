-- playground_live_boards: live rankings a Playground mother publishes to Studio
-- ("Diffuser sur Studio" in the Playground ranking options, 2026-11-20).
-- Plan: .claude/plans/playground-studio-live-rankings.md
--
-- One row per published launched game, keyed by (client_id, summary_uuid) -
-- summary_uuid is the Playground's stable cross-device game id. The mother
-- pushes ALREADY-RANKED rows (payload JSON), at most every few seconds and only
-- when they changed, plus a slow keep-alive that refreshes pushed_at. version
-- moves only when payload changes, so a licensee poll carrying v=<version>
-- gets a tiny "unchanged" answer. Ended boards are kept 24 hours, then purged
-- by playground_rankings.php (list action).
--
-- Deploy: run BEFORE uploading backend/api/playground_rankings.php.
-- MySQL 8.4-safe. Idempotent.

CREATE TABLE IF NOT EXISTS playground_live_boards (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_id INT NOT NULL,
    device_id INT NULL,
    summary_uuid CHAR(36) NOT NULL,
    game_name VARCHAR(255) NULL,
    game_type VARCHAR(40) NOT NULL,
    scenario_uniqid VARCHAR(64) NULL,
    is_test TINYINT(1) NOT NULL DEFAULT 0,
    options_json TEXT NULL,
    payload MEDIUMTEXT NULL,
    payload_hash CHAR(40) NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'live',
    version INT UNSIGNED NOT NULL DEFAULT 0,
    published_at DATETIME NOT NULL,
    pushed_at DATETIME NOT NULL,
    ended_at DATETIME NULL,
    UNIQUE KEY uq_plb_client_uuid (client_id, summary_uuid),
    KEY idx_plb_client_status (client_id, status, pushed_at),
    CONSTRAINT fk_plb_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    CONSTRAINT fk_plb_device FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
