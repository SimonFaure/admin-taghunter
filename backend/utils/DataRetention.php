<?php
/**
 * D-059: personal-data retention, as stated in the privacy policy
 * (public/legal/confidentialite.html).
 *
 *   api_logs   (IP address, browser, request details)  12 months
 *   go_scores  (GO / Spot team name and results)        3 years after the team's last update
 *   playground_team_results (Playground team name + result)  3 years after the game
 *
 * login_attempts (IP) is already trimmed by RateLimiter. go_loads holds no
 * personal data (licensee, scenario, app).
 *
 * No cron on the host: Logger::log() calls maybePurge() on about 1 request in
 * 200, and the purge runs at most once a day (platform_settings
 * `retention_purged_on`). Deletes go in batches so a big backlog never holds a
 * long lock; anything left is picked up the next day. Every failure is
 * swallowed: retention must never break a request.
 */

require_once __DIR__ . '/../database/Database.php';

final class DataRetention {
    const LOG_MONTHS = 12;
    const SCORE_YEARS = 3;
    const BATCH = 5000;
    const MAX_BATCHES = 20;
    const CHANCE = 200;

    // ON HOLD (2026-12-18): switched on together with the privacy policy that
    // announces these durations (public/legal/confidentialite.html).
    const ENABLED = false;

    private static $ran = false;

    public static function maybePurge(): void {
        if (!self::ENABLED || self::$ran) return;
        self::$ran = true;
        try {
            if (mt_rand(1, self::CHANCE) !== 1) return;
            self::purgeIfDue(Database::getInstance());
        } catch (Throwable $e) {
            error_log('DataRetention: ' . $e->getMessage());
        }
    }

    /** Purge unless it already ran today. Returns the rows deleted per table, or null when skipped. */
    public static function purgeIfDue($db): ?array {
        $today = gmdate('Y-m-d');
        $row = $db->fetch("SELECT value FROM platform_settings WHERE name = 'retention_purged_on'");
        if ($row && $row['value'] === $today) return null;
        // Claim the day first, so concurrent requests do not purge twice.
        $db->execute(
            "INSERT INTO platform_settings (name, value) VALUES ('retention_purged_on', ?)
             ON DUPLICATE KEY UPDATE value = VALUES(value)",
            [$today]
        );
        return self::purge($db);
    }

    public static function purge($db): array {
        $jobs = [
            'api_logs' => 'DELETE FROM api_logs WHERE created_at < (NOW() - INTERVAL ' . self::LOG_MONTHS . ' MONTH)',
            'go_scores' => 'DELETE FROM go_scores WHERE updated_at < (NOW() - INTERVAL ' . self::SCORE_YEARS . ' YEAR)',
            // Playground team names + results behind the period rankings. The
            // per-game statistics row (game_summaries) holds no name and stays.
            'playground_team_results' => 'DELETE FROM playground_team_results WHERE played_at < (UTC_TIMESTAMP() - INTERVAL ' . self::SCORE_YEARS . ' YEAR)',
        ];
        $done = [];
        foreach ($jobs as $table => $sql) {
            try {
                $done[$table] = self::deleteBatches($db, $sql . ' LIMIT ' . self::BATCH);
            } catch (Throwable $e) {
                // e.g. a table not migrated yet: the others still run.
                error_log("DataRetention $table: " . $e->getMessage());
                $done[$table] = null;
            }
        }
        return $done;
    }

    private static function deleteBatches($db, string $sql): int {
        $total = 0;
        for ($i = 0; $i < self::MAX_BATCHES; $i++) {
            $n = (int)$db->getConnection()->exec($sql);
            $total += $n;
            if ($n < self::BATCH) break;
        }
        return $total;
    }
}
