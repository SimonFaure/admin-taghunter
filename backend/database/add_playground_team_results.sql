-- playground_team_results: every team's result of every ended Playground game,
-- behind the period rankings of Studio > Playground > Classements en direct
-- (today / this week / month / year / all / custom, like GO and Spot).
--
-- Fed by the Playground telemetry outbox (`game_results` event, telemetry.php),
-- so games played offline arrive later with their real date. Test and simulator
-- games are never sent. Each event replaces all the rows of its game.
--
-- Child of game_summaries (the per-game statistics row), so the admin "reset
-- statistics" action and a client deletion remove the results too, and a game
-- that was reset cannot come back through a late results event.
--   game_summaries.results_at       when the stored results were computed on the
--                                   Playground (UTC). An older event is ignored.
--                                   NULL = no results received.
--   game_summaries.results_victory  'speed' (Quest speed mode, time shown first) or 'score'
--   playground_team_results.played_at  the team's finish time, UTC
--
-- Deploy: run BEFORE uploading backend/api/telemetry.php and
-- backend/api/playground_rankings.php. MySQL 8.4-safe. Idempotent.

SET @s := (SELECT IF(COUNT(*)=0,
  'ALTER TABLE game_summaries ADD COLUMN results_at DATETIME(3) NULL',
  'DO 0') FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_summaries' AND COLUMN_NAME='results_at');
PREPARE s FROM @s; EXECUTE s; DEALLOCATE PREPARE s;

SET @s := (SELECT IF(COUNT(*)=0,
  'ALTER TABLE game_summaries ADD COLUMN results_victory VARCHAR(8) NULL',
  'DO 0') FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_summaries' AND COLUMN_NAME='results_victory');
PREPARE s FROM @s; EXECUTE s; DEALLOCATE PREPARE s;

SET @s := (SELECT IF(COUNT(*)=0,
  'ALTER TABLE game_summaries ADD KEY idx_gs_client_scenario (client_id, scenario_uniqid)',
  'DO 0') FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='game_summaries' AND INDEX_NAME='idx_gs_client_scenario');
PREPARE s FROM @s; EXECUTE s; DEALLOCATE PREPARE s;

CREATE TABLE IF NOT EXISTS playground_team_results (
    game_summary_id INT NOT NULL,
    pos SMALLINT UNSIGNED NOT NULL,
    team_name VARCHAR(255) NOT NULL,
    score INT NOT NULL DEFAULT 0,
    duration_s INT UNSIGNED NULL,
    finished TINYINT(1) NOT NULL DEFAULT 0,
    played_at DATETIME NOT NULL,
    PRIMARY KEY (game_summary_id, pos),
    KEY idx_ptr_game_played (game_summary_id, played_at),
    CONSTRAINT fk_ptr_game FOREIGN KEY (game_summary_id) REFERENCES game_summaries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
