<?php

require_once __DIR__ . '/ScenarioFileApps.php';

/**
 * D-063: category of a scenario file (scenario_files.category), shown as a
 * heading on the scenario page. Fixed list; NULL = 'game' (every file that
 * existed before). Set on the PRIMARY file, language editions follow it.
 * Memory: project_licensee_resources_d063.
 */
class ScenarioFileCategory {
    const GAME = 'game';
    const CATEGORIES = ['game', 'communication', 'social'];
    /** The categories listed in the Ressources page "Par scénario" block. */
    const RESOURCE_CATEGORIES = ['communication', 'social'];

    public static function normalize($raw): string {
        return in_array($raw, self::CATEGORIES, true) ? $raw : self::GAME;
    }

    /** Admin input -> stored value (NULL for the default). Throws when unknown. */
    public static function encode($raw) {
        if ($raw === null || $raw === '' || $raw === self::GAME) return null;
        if (!in_array($raw, self::CATEGORIES, true)) throw new InvalidArgumentException('Unknown category');
        return $raw;
    }

    /** Does the scenario_files.category column exist yet (migration ran)? */
    public static function migrated(PDO $pdo): bool {
        static $cache = null;
        if ($cache !== null) return $cache;
        try {
            $pdo->query('SELECT category FROM scenario_files LIMIT 0');
            $cache = true;
        } catch (Throwable $e) {
            $cache = false;
        }
        return $cache;
    }

    /**
     * Category of each row, variants following their primary. Rows need id,
     * parent_file_id and category.
     */
    public static function resolve(array $files): array {
        $primary = [];
        foreach ($files as $f) {
            if ($f['parent_file_id'] === null) $primary[(int)$f['id']] = $f['category'] ?? null;
        }
        foreach ($files as &$f) {
            $raw = $f['parent_file_id'] !== null && array_key_exists((int)$f['parent_file_id'], $primary)
                ? $primary[(int)$f['parent_file_id']]
                : ($f['category'] ?? null);
            $f['category'] = self::normalize($raw);
        }
        unset($f);
        return $files;
    }

    /**
     * Visible documents (variants collapsed) per category for the scenarios
     * given, as [scenario_id => [category => count]]. `$heldBy` maps each
     * scenario id to its held apps (ScenarioFileApps semantics).
     */
    public static function countsByScenario(PDO $pdo, array $heldBy): array {
        if (!$heldBy || !self::migrated($pdo)) return [];
        $ids = array_map('intval', array_keys($heldBy));
        $in = implode(',', array_fill(0, count($ids), '?'));
        $stmt = $pdo->prepare("SELECT id, scenario_id, parent_file_id, apps, category FROM scenario_files WHERE scenario_id IN ($in)");
        $stmt->execute($ids);
        $byScenario = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) $byScenario[(int)$r['scenario_id']][] = $r;
        $out = [];
        foreach ($byScenario as $sid => $rows) {
            $visible = self::resolve(ScenarioFileApps::filter($rows, $heldBy[$sid]));
            $docs = [];
            foreach ($visible as $f) {
                $docs[$f['parent_file_id'] !== null ? (int)$f['parent_file_id'] : (int)$f['id']] = $f['category'];
            }
            foreach ($docs as $cat) $out[$sid][$cat] = ($out[$sid][$cat] ?? 0) + 1;
        }
        return $out;
    }
}
