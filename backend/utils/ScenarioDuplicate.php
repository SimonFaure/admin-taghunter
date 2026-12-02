<?php
/**
 * Admin "Duplicate scenario": a full, independent copy of one scenario.
 *
 * What a scenario is made of, and what the copy gets:
 *   - the `scenarios` row: every column, except the identity / ownership /
 *     bookkeeping ones set below (new uniqid, new title, owner, draft status,
 *     created_by, hashes recomputed, finished_* cleared);
 *   - its media folder `media/<uniqid>/` (images, sounds, videos, .vtt, files/),
 *     copied to `media/<newUniqid>/`. Every reference to the old uniqid inside
 *     data / medias / scenario_layout is rewritten so the copy never points at
 *     the source's files;
 *   - `scenario_files` (+ language variants via parent_file_id) and their
 *     `scenario_file_texts`;
 *   - the GO / Spot briefing slides (`go_tutorial_slides` with this
 *     scenario_id), each with its own copy of the image in media/go_tutorial/
 *     (deleting a slide unlinks its file, so files are never shared).
 *
 * Not copied: anything that belongs to games played (scores, launches,
 * summaries, rankings) and licensee grants (client_scenarios).
 *
 * The copy is always a DRAFT: a published product would otherwise reach every
 * premium licensee at once. Owner: none (Taghunter product, the source's
 * scenario_type kept) or one licensee (client_id set, scenario_type 'custom').
 */
require_once __DIR__ . '/ScenarioLanguages.php';
require_once __DIR__ . '/ScenarioHashes.php';

class ScenarioDuplicate {
    /** scenarios columns NOT carried over from the source row. */
    const SKIP_COLUMNS = [
        'id', 'uniqid', 'title', 'client_id', 'scenario_type', 'status', 'created_by',
        'created_at', 'updated_at', 'content_hash', 'data_hash', 'media_hashes',
        'finished_at', 'finished_by',
    ];

    /**
     * @return array the new scenario row (id, uniqid, title, client_id, scenario_type, status, game_type)
     * @throws RuntimeException with a user-facing message
     */
    public static function run($db, int $sourceId, string $newTitle, ?int $clientId, ?int $adminId): array {
        $pdo = $db->getConnection();
        $newTitle = trim($newTitle);
        if ($newTitle === '') {
            throw new RuntimeException('The new name is required');
        }

        $src = $db->fetch('SELECT * FROM scenarios WHERE id = ?', [$sourceId]);
        if (!$src) {
            throw new RuntimeException('Scenario not found');
        }
        if ($clientId !== null && !$db->fetch('SELECT id FROM clients WHERE id = ?', [$clientId])) {
            throw new RuntimeException('Licensee not found');
        }

        $oldUniqid = (string)($src['uniqid'] ?? '');
        $newUniqid = self::newUniqid($pdo);
        $mediaRoot = __DIR__ . '/../../media/';

        // 1) Media folder first: if the DB part fails, the folder is removed.
        $copiedDir = false;
        if ($oldUniqid !== '' && is_dir($mediaRoot . $oldUniqid)) {
            @set_time_limit(600); // videos can make this folder big
            try {
                self::copyDir($mediaRoot . $oldUniqid, $mediaRoot . $newUniqid);
            } catch (Throwable $e) {
                self::rrmdir($mediaRoot . $newUniqid);
                throw $e;
            }
            $copiedDir = true;
        }
        $newSlideFiles = [];

        try {
            $db->begin();

            // 2) The scenarios row.
            $row = $src;
            foreach (self::SKIP_COLUMNS as $c) unset($row[$c]);
            // game_data / game_meta: legacy columns still present on prod.
            foreach (['data', 'medias', 'scenario_layout', 'game_data', 'game_meta'] as $c) {
                if (isset($row[$c]) && is_string($row[$c]) && $oldUniqid !== '') {
                    $row[$c] = str_replace($oldUniqid, $newUniqid, $row[$c]);
                }
            }
            if (array_key_exists('data', $row)) {
                $row['data'] = self::retitleData($row['data'], $newTitle);
            }
            $row['uniqid'] = $newUniqid;
            $row['title'] = $newTitle;
            $row['client_id'] = $clientId;
            $row['scenario_type'] = $clientId !== null ? 'custom' : ($src['scenario_type'] ?: 'product');
            $row['status'] = 'draft';
            $row['created_by'] = $adminId;
            $newId = self::insertRow($pdo, 'scenarios', $row);

            // 3) Uploaded documents (primaries before their language variants).
            $files = $db->fetchAll(
                'SELECT * FROM scenario_files WHERE scenario_id = ? ORDER BY (parent_file_id IS NOT NULL), id',
                [$sourceId]
            );
            $fileMap = [];
            foreach ($files as $f) {
                $oldFileId = (int)$f['id'];
                unset($f['id'], $f['created_at'], $f['updated_at']);
                $f['scenario_id'] = $newId;
                if (!empty($f['parent_file_id'])) {
                    $f['parent_file_id'] = $fileMap[(int)$f['parent_file_id']] ?? null;
                }
                $f['file_path'] = self::copyFilePath((string)$f['file_path'], $oldUniqid, $newUniqid, $mediaRoot);
                $fileMap[$oldFileId] = self::insertRow($pdo, 'scenario_files', $f);
            }
            if ($fileMap && self::tableExists($pdo, 'scenario_file_texts')) {
                $in = implode(',', array_fill(0, count($fileMap), '?'));
                $texts = $db->fetchAll("SELECT * FROM scenario_file_texts WHERE file_id IN ($in)", array_keys($fileMap));
                foreach ($texts as $t) {
                    unset($t['id'], $t['created_at'], $t['updated_at']);
                    $t['file_id'] = $fileMap[(int)$t['file_id']];
                    self::insertRow($pdo, 'scenario_file_texts', $t);
                }
            }

            // 4) GO / Spot briefing slides, each with its own image file.
            if (self::tableHasColumn($pdo, 'go_tutorial_slides', 'scenario_id')) {
                $slides = $db->fetchAll('SELECT * FROM go_tutorial_slides WHERE scenario_id = ? ORDER BY id', [$sourceId]);
                foreach ($slides as $s) {
                    unset($s['id'], $s['created_at'], $s['updated_at']);
                    $s['scenario_id'] = $newId;
                    if (!empty($s['filename'])) {
                        $s['filename'] = self::copySlideFile((string)$s['filename'], (string)($s['app'] ?? 'go'), $mediaRoot);
                        if ($s['filename'] !== null) $newSlideFiles[] = $s['filename'];
                    }
                    self::insertRow($pdo, 'go_tutorial_slides', $s);
                }
            }

            $db->commit();
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            if ($copiedDir) self::rrmdir($mediaRoot . $newUniqid);
            foreach ($newSlideFiles as $fn) @unlink($mediaRoot . 'go_tutorial/' . $fn);
            throw $e;
        }

        try {
            ScenarioHashes::recompute($pdo, $newUniqid);
        } catch (Throwable $e) {
            // The manifest builder has a NULL-hash fallback; never fail the copy for it.
        }

        return [
            'id' => (int)$newId,
            'uniqid' => $newUniqid,
            'title' => $newTitle,
            'client_id' => $clientId,
            'scenario_type' => $row['scenario_type'],
            'status' => 'draft',
            'game_type' => $src['game_type'] ?? null,
        ];
    }

    /**
     * Puts the new name in game_meta.title (flat or `data.game_meta` envelope).
     * The title becomes the new name in the default language only: the other
     * languages' titles were translations of the OLD name, so they are dropped
     * and fall back to the default language until translated again.
     */
    private static function retitleData($data, string $title) {
        if (!is_string($data) || $data === '') return $data;
        $obj = json_decode($data, true);
        if (!is_array($obj)) return $data;
        $lang = ScenarioLanguages::fromData($obj)[0];
        if (isset($obj['game_meta']) && is_array($obj['game_meta'])) {
            $obj['game_meta']['title'] = is_string($obj['game_meta']['title'] ?? null) ? $title : [$lang => $title];
        } elseif (isset($obj['data']['game_meta']) && is_array($obj['data']['game_meta'])) {
            $obj['data']['game_meta']['title'] = is_string($obj['data']['game_meta']['title'] ?? null) ? $title : [$lang => $title];
        } else {
            return $data;
        }
        return json_encode($obj, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** scenario_files.file_path is relative to media/ ("<uniqid>/files/x.pdf"). */
    private static function copyFilePath(string $path, string $oldUniqid, string $newUniqid, string $mediaRoot): string {
        if ($oldUniqid !== '' && strpos($path, $oldUniqid . '/') === 0) {
            // Already copied with the media folder.
            return $newUniqid . substr($path, strlen($oldUniqid));
        }
        // Legacy path outside the scenario folder: give the copy its own file,
        // since deleting a scenario unlinks its registered files.
        $full = $mediaRoot . $path;
        if ($path === '' || !is_file($full)) return $path;
        $dir = $mediaRoot . $newUniqid . '/files/';
        if (!is_dir($dir)) mkdir($dir, 0755, true);
        $name = basename($path);
        if (!copy($full, $dir . $name)) {
            throw new RuntimeException('Could not copy file ' . $name);
        }
        return $newUniqid . '/files/' . $name;
    }

    private static function copySlideFile(string $filename, string $app, string $mediaRoot): ?string {
        $dir = $mediaRoot . 'go_tutorial/';
        $src = $dir . basename($filename);
        if (!is_file($src)) return null;
        $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
        $app = preg_replace('/[^a-z]/', '', $app) ?: 'go';
        $new = 'slide_' . $app . '_' . date('Ymd_His') . '_' . bin2hex(random_bytes(3)) . '.' . $ext;
        if (!copy($src, $dir . $new)) {
            throw new RuntimeException('Could not copy a briefing slide image');
        }
        return $new;
    }

    private static $generatedCols = [];

    private static function insertRow(PDO $pdo, string $table, array $row): int {
        // A generated column cannot be written: leave those out.
        if (!isset(self::$generatedCols[$table])) {
            $stmt = $pdo->prepare("SELECT COLUMN_NAME FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
                AND (EXTRA LIKE '%VIRTUAL GENERATED%' OR EXTRA LIKE '%STORED GENERATED%')");
            $stmt->execute([$table]);
            self::$generatedCols[$table] = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
        }
        foreach (self::$generatedCols[$table] as $g) unset($row[$g]);
        $cols = array_keys($row);
        $sql = 'INSERT INTO `' . $table . '` (`' . implode('`, `', $cols) . '`) VALUES ('
            . implode(', ', array_fill(0, count($cols), '?')) . ')';
        $stmt = $pdo->prepare($sql);
        $stmt->execute(array_values($row));
        return (int)$pdo->lastInsertId();
    }

    private static function tableExists(PDO $pdo, string $table): bool {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?');
        $stmt->execute([$table]);
        return (int)$stmt->fetchColumn() > 0;
    }

    private static function tableHasColumn(PDO $pdo, string $table, string $column): bool {
        $stmt = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
        $stmt->execute([$table, $column]);
        return (int)$stmt->fetchColumn() > 0;
    }

    /** Same shape as ScenarioCreator.tsx: 9 base-36 random chars + base-36 ms timestamp. */
    private static function newUniqid(PDO $pdo): string {
        $alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
        for ($i = 0; $i < 5; $i++) {
            $rand = '';
            for ($j = 0; $j < 9; $j++) $rand .= $alphabet[random_int(0, 35)];
            $uniqid = $rand . base_convert((string)(int)floor(microtime(true) * 1000), 10, 36);
            $stmt = $pdo->prepare('SELECT 1 FROM scenarios WHERE uniqid = ?');
            $stmt->execute([$uniqid]);
            if (!$stmt->fetchColumn()) return $uniqid;
        }
        throw new RuntimeException('Could not generate a unique id');
    }

    private static function copyDir(string $from, string $to): void {
        if (!is_dir($to) && !mkdir($to, 0755, true) && !is_dir($to)) {
            throw new RuntimeException('Could not create the media folder');
        }
        foreach (array_diff(scandir($from), ['.', '..']) as $entry) {
            $s = $from . '/' . $entry;
            $d = $to . '/' . $entry;
            if (is_dir($s)) {
                self::copyDir($s, $d);
            } elseif (!copy($s, $d)) {
                throw new RuntimeException('Could not copy media file ' . $entry);
            }
        }
    }

    private static function rrmdir(string $dir): void {
        if (!is_dir($dir)) return;
        foreach (array_diff(scandir($dir), ['.', '..']) as $entry) {
            $full = $dir . '/' . $entry;
            is_dir($full) ? self::rrmdir($full) : @unlink($full);
        }
        @rmdir($dir);
    }
}
