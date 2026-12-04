<?php
// Live Playground rankings published to Studio ("Diffuser sur Studio").
// Plan: .claude/plans/playground-studio-live-rankings.md
// Schema: backend/database/add_playground_live_boards.sql (run BEFORE this file).
//
// The Playground MOTHER pushes already-ranked rows; Studio stores one row per
// published game and never recomputes a ranking. Licensee pages poll a single
// row by key. Kept deliberately light: it is hit every few seconds per
// published game and per open board, so no heavy includes, no auth_state
// wrapper, no success logging.
//
//   Mother (Playground bearer token):
//     POST ?action=push       { summary_uuid, game_name, game_type, scenario_uniqid,
//                               is_test, options, status: live|ended, payload? }
//     POST ?action=end        { summary_uuid }   (game archived/deleted: close, keep rows)
//     POST ?action=unpublish  { summary_uuid }
//   Licensee (X-Auth-Token, client):
//     GET  ?action=list
//     GET  ?action=board&uuid=<summary_uuid>&v=<version>
//     GET  ?action=period_scenarios
//     GET  ?action=period&scenario=<uniqid>&range=today|week|month|year|all&tz=<IANA>
//                        (or range=custom&from=&to=, UTC)&v=<sig>
//
// Period rankings (all teams of one scenario over a time window, like GO/Spot)
// read playground_team_results: every ended game, published or not, sent by the
// Playground through telemetry.php (add_playground_team_results.sql). Games
// being published right now are merged in from their live board until their
// final results arrive.
//
// payload (opaque here, shape owned by the Playground publisher):
//   { victory: 'score'|'speed',
//     rows: [{ rank, name, score, duration_s, status, color?, rate?, members? }],
//     territories?: { clans: [{ name, color }], rows: [{ name, owner, counts: [] }] } }

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

header('Content-Type: application/json');
// Polled responses sit behind the Google Cloud LB/CDN: never cacheable, or a
// board freezes on a stale snapshot (same lesson as go.php public_board).
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');

// A crash must still answer JSON, never a PHP warning or an HTML 500.
ini_set('display_errors', '0');
function plrFailJson($message) {
    error_log('playground_rankings.php: ' . $message);
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'server_error']);
    }
}
set_exception_handler(function ($e) {
    plrFailJson(get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
});
register_shutdown_function(function () {
    $err = error_get_last();
    if ($err !== null && in_array($err['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
        plrFailJson('fatal: ' . $err['message'] . ' @ ' . basename($err['file']) . ':' . $err['line']);
    }
});

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/TokenManager.php';
require_once __DIR__ . '/../utils/RankingRange.php';

const PLR_MAX_BODY_BYTES = 262144;   // 256 KiB per push
const PLR_MAX_ROWS = 300;            // teams / clans per board
const PLR_MAX_BOARDS_PER_CLIENT = 50; // live + recently ended
const PLR_KEEP_ENDED_HOURS = 24;
const PLR_PERIOD_MAX_ROWS = 500;     // teams shown per period ranking section

function jsonResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data);
    exit;
}

// Token from either header: the Playground sends `Authorization: Bearer`, the
// Studio frontend sends `X-Auth-Token`. Both must be a client token.
// (No devices.last_seen_at bump here, unlike requirePlaygroundClient: the push
// runs every few seconds and the telemetry heartbeat already keeps it fresh.)
function plrRequireClient($db): array {
    $token = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? '';
    if ($token === '') {
        $token = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        if (strpos($token, 'Bearer ') === 0) {
            $token = substr($token, 7);
        }
    }
    if ($token === '') {
        jsonResponse(['error' => 'unauthorized'], 401);
    }
    $auth = TokenManager::validateToken($db, $token);
    if (!$auth) {
        jsonResponse(['error' => 'unauthorized'], 401);
    }
    if (($auth['user_type'] ?? '') !== 'client') {
        jsonResponse(['error' => 'forbidden'], 403);
    }
    return [
        'client_id' => (int)$auth['user_id'],
        'device_id' => !empty($auth['device_id']) ? (int)$auth['device_id'] : null,
    ];
}

function plrRequireMethod(string $method): void {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        jsonResponse(['error' => 'method_not_allowed'], 405);
    }
}

function plrReadBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false) {
        return [];
    }
    if (strlen($raw) > PLR_MAX_BODY_BYTES) {
        jsonResponse(['error' => 'payload_too_large'], 413);
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function plrUuid($value): ?string {
    $value = is_string($value) ? strtolower(trim($value)) : '';
    return preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) ? $value : null;
}

function plrStr($value, int $max): ?string {
    if (!is_string($value)) {
        return null;
    }
    $value = trim($value);
    if ($value === '') {
        return null;
    }
    return mb_substr($value, 0, $max);
}

// Only the known option keys survive, as booleans.
function plrOptions($value): array {
    $value = is_array($value) ? $value : [];
    $out = [];
    foreach (['only_finished', 'clash_territories', 'compact', 'auto_scroll'] as $key) {
        $out[$key] = !empty($value[$key]);
    }
    return $out;
}

function plrBoardMeta(array $row): array {
    $options = json_decode($row['options_json'] ?? '', true);
    return [
        'summary_uuid' => $row['summary_uuid'],
        'game_name' => $row['game_name'],
        'game_type' => $row['game_type'],
        'scenario_uniqid' => $row['scenario_uniqid'],
        'scenario_title' => $row['scenario_title'] ?? null,
        'device_name' => $row['device_name'] ?? null,
        'is_test' => (bool)$row['is_test'],
        'options' => plrOptions($options),
        'status' => $row['status'],
        'version' => (int)$row['version'],
        'seconds_since_push' => max(0, (int)$row['seconds_since_push']),
        'seconds_since_end' => $row['seconds_since_end'] === null ? null : max(0, (int)$row['seconds_since_end']),
    ];
}

const PLR_SELECT = 'SELECT b.*, COALESCE(s.title, b.scenario_uniqid) AS scenario_title,
        COALESCE(NULLIF(d.display_name, \'\'), d.device_label) AS device_name,
        TIMESTAMPDIFF(SECOND, b.pushed_at, NOW()) AS seconds_since_push,
        IF(b.ended_at IS NULL, NULL, TIMESTAMPDIFF(SECOND, b.ended_at, NOW())) AS seconds_since_end
     FROM playground_live_boards b
     LEFT JOIN scenarios s ON s.uniqid = b.scenario_uniqid
     LEFT JOIN devices d ON d.id = b.device_id';

// ---- period rankings --------------------------------------------------------

// Same rules as Playground's effectiveVictory / ranksFinishedFirst
// (taghunter_playground/src/services/ranking.ts).
function plrVictory(string $gameType, ?string $victory): string {
    return strtolower($gameType) === 'tagquest' && $victory === 'speed' ? 'speed' : 'score';
}

function plrFinishedFirst(string $gameType): bool {
    return in_array(strtolower($gameType), ['mystery', 'tracks'], true);
}

// Same order as Playground's period board (TimeRangeLeaderboard): finished teams
// first (Mystery / Tracks); then the score, with the run time breaking ties (a
// team without a time comes last). Quest in speed mode too: full points = every
// image found, so a team stopped mid-run can't beat one that found them all.
// Last resort: whoever did it first. plrPeriodCompare is the same order in PHP,
// used to merge the live boards: keep the two in step.
function plrPeriodOrderSql(bool $finishedFirst): string {
    return ($finishedFirst ? 't.finished DESC, ' : '')
        . 't.score DESC, (t.duration_s IS NULL), t.duration_s, t.played_at, t.game_summary_id, t.pos';
}

function plrPeriodCompare(bool $finishedFirst): callable {
    return function (array $a, array $b) use ($finishedFirst): int {
        if ($finishedFirst && $a['finished'] !== $b['finished']) {
            return $a['finished'] ? -1 : 1;
        }
        return ($b['score'] <=> $a['score'])
            ?: (($a['duration_s'] ?? PHP_INT_MAX) <=> ($b['duration_s'] ?? PHP_INT_MAX))
            ?: strcmp($a['played_at'], $b['played_at']);
    };
}

// The client's live boards that count in period rankings: real games whose
// final results have not arrived yet. $scenario null = every scenario.
function plrPeriodLiveBoards($db, int $clientId, ?string $scenario, bool $withPayload): array {
    return $db->fetchAll(
        'SELECT b.id, b.summary_uuid, b.game_name, b.game_type, b.scenario_uniqid, b.status, b.version,
                ' . ($withPayload ? 'b.payload,' : '') . '
                TIMESTAMPDIFF(SECOND, COALESCE(b.ended_at, b.pushed_at), NOW()) AS age_s
         FROM playground_live_boards b
         LEFT JOIN game_summaries gs ON gs.summary_uuid = b.summary_uuid AND gs.client_id = b.client_id
         WHERE b.client_id = ? AND b.is_test = 0 AND b.scenario_uniqid IS NOT NULL
           AND gs.results_at IS NULL' . ($scenario !== null ? ' AND b.scenario_uniqid = ?' : '') . '
         ORDER BY b.id',
        $scenario !== null ? [$clientId, $scenario] : [$clientId]
    );
}

// One live board's teams as period rows. A team that never played (not started,
// or closed with the game at 0 point and no run time) is not a result.
function plrPeriodLiveRows(array $board, ?array $payload, string $playedAt): array {
    $out = [];
    foreach (is_array($payload['rows'] ?? null) ? $payload['rows'] : [] as $i => $r) {
        if (!is_array($r)) {
            continue;
        }
        $status = (string)($r['status'] ?? '');
        $score = (int)($r['score'] ?? 0);
        $duration = (int)($r['duration_s'] ?? 0);
        if ($status === 'not_started' || ($status !== 'playing' && $score === 0 && $duration <= 0)) {
            continue;
        }
        $out[] = [
            'key' => 'live-' . $board['id'] . '-' . $i,
            'team_name' => (string)($r['name'] ?? ''),
            'score' => $score,
            'duration_s' => $duration > 0 ? $duration : null,
            'finished' => $status === 'finished',
            'playing' => $status === 'playing',
            'played_at' => $playedAt,
            'game_name' => $board['game_name'],
        ];
    }
    return $out;
}

$db = Database::getInstance();
$action = $_GET['action'] ?? '';

switch ($action) {
    // ---- Mother → Studio -----------------------------------------------------
    case 'push': {
        plrRequireMethod('POST');
        $auth = plrRequireClient($db);
        $body = plrReadBody();

        $uuid = plrUuid($body['summary_uuid'] ?? null);
        $gameType = plrStr($body['game_type'] ?? null, 40);
        if ($uuid === null || $gameType === null) {
            jsonResponse(['error' => 'missing_params'], 400);
        }
        $status = ($body['status'] ?? 'live') === 'ended' ? 'ended' : 'live';

        // payload is optional: a keep-alive or an "ended" notice after the game
        // was archived/deleted carries none, and the last rows are kept.
        $payloadJson = null;
        $payloadHash = null;
        if (array_key_exists('payload', $body) && $body['payload'] !== null) {
            $payload = $body['payload'];
            if (!is_array($payload) || !isset($payload['rows']) || !is_array($payload['rows'])) {
                jsonResponse(['error' => 'invalid_payload'], 400);
            }
            if (count($payload['rows']) > PLR_MAX_ROWS) {
                jsonResponse(['error' => 'too_many_rows'], 413);
            }
            $payloadJson = json_encode($payload, JSON_UNESCAPED_UNICODE);
            $payloadHash = sha1($payloadJson);
        }

        $existing = $db->fetch(
            'SELECT id, payload_hash, version FROM playground_live_boards WHERE client_id = ? AND summary_uuid = ?',
            [$auth['client_id'], $uuid]
        );

        $fields = [
            plrStr($body['game_name'] ?? null, 255),
            $gameType,
            plrStr($body['scenario_uniqid'] ?? null, 64),
            !empty($body['is_test']) ? 1 : 0,
            json_encode(plrOptions($body['options'] ?? null)),
            $auth['device_id'],
        ];

        if (!$existing) {
            $count = $db->fetch('SELECT COUNT(*) AS n FROM playground_live_boards WHERE client_id = ?', [$auth['client_id']]);
            if ((int)($count['n'] ?? 0) >= PLR_MAX_BOARDS_PER_CLIENT) {
                jsonResponse(['error' => 'too_many_boards'], 429);
            }
            $db->execute(
                'INSERT INTO playground_live_boards
                    (game_name, game_type, scenario_uniqid, is_test, options_json, device_id,
                     client_id, summary_uuid, payload, payload_hash, status, version,
                     published_at, pushed_at, ended_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW(), ' . ($status === 'ended' ? 'NOW()' : 'NULL') . ')',
                array_merge($fields, [$auth['client_id'], $uuid, $payloadJson, $payloadHash, $status])
            );
            jsonResponse(['ok' => true, 'version' => 1]);
        }

        $changed = $payloadHash !== null && $payloadHash !== $existing['payload_hash'];
        $version = (int)$existing['version'] + ($changed ? 1 : 0);
        $sql = 'UPDATE playground_live_boards
                SET game_name = ?, game_type = ?, scenario_uniqid = ?, is_test = ?, options_json = ?,
                    device_id = COALESCE(?, device_id), status = ?, version = ?, pushed_at = NOW(),
                    ended_at = ' . ($status === 'ended' ? 'COALESCE(ended_at, NOW())' : 'NULL');
        $params = array_merge($fields, [$status, $version]);
        if ($changed) {
            $sql .= ', payload = ?, payload_hash = ?';
            $params[] = $payloadJson;
            $params[] = $payloadHash;
        }
        $sql .= ' WHERE id = ?';
        $params[] = (int)$existing['id'];
        $db->execute($sql, $params);
        jsonResponse(['ok' => true, 'version' => $version]);
    }

    // The game was archived/deleted on the mother: close the board, keep its
    // last rows and metadata (24 h, like any ended board). Unknown uuid = no-op.
    case 'end': {
        plrRequireMethod('POST');
        $auth = plrRequireClient($db);
        $body = plrReadBody();
        $uuid = plrUuid($body['summary_uuid'] ?? null);
        if ($uuid === null) {
            jsonResponse(['error' => 'missing_params'], 400);
        }
        $db->execute(
            'UPDATE playground_live_boards
             SET status = \'ended\', ended_at = COALESCE(ended_at, NOW()), pushed_at = NOW()
             WHERE client_id = ? AND summary_uuid = ?',
            [$auth['client_id'], $uuid]
        );
        jsonResponse(['ok' => true]);
    }

    case 'unpublish': {
        plrRequireMethod('POST');
        $auth = plrRequireClient($db);
        $body = plrReadBody();
        $uuid = plrUuid($body['summary_uuid'] ?? null);
        if ($uuid === null) {
            jsonResponse(['error' => 'missing_params'], 400);
        }
        $db->execute(
            'DELETE FROM playground_live_boards WHERE client_id = ? AND summary_uuid = ?',
            [$auth['client_id'], $uuid]
        );
        jsonResponse(['ok' => true]);
    }

    // ---- Licensee pages --------------------------------------------------------
    case 'list': {
        plrRequireMethod('GET');
        $auth = plrRequireClient($db);
        // Housekeeping on read (no cron): ended boards live 24 h, and a "live"
        // board whose mother has been silent for 24 h is abandoned.
        $db->execute(
            'DELETE FROM playground_live_boards
             WHERE client_id = ?
               AND ((status = \'ended\' AND ended_at < NOW() - INTERVAL ' . PLR_KEEP_ENDED_HOURS . ' HOUR)
                    OR pushed_at < NOW() - INTERVAL ' . PLR_KEEP_ENDED_HOURS . ' HOUR)',
            [$auth['client_id']]
        );
        $rows = $db->fetchAll(
            PLR_SELECT . ' WHERE b.client_id = ? ORDER BY (b.status = \'live\') DESC, b.published_at DESC',
            [$auth['client_id']]
        );
        jsonResponse(['data' => array_map('plrBoardMeta', $rows)]);
    }

    case 'board': {
        plrRequireMethod('GET');
        $auth = plrRequireClient($db);
        $uuid = plrUuid($_GET['uuid'] ?? null);
        if ($uuid === null) {
            jsonResponse(['error' => 'missing_params'], 400);
        }
        $row = $db->fetch(PLR_SELECT . ' WHERE b.client_id = ? AND b.summary_uuid = ?', [$auth['client_id'], $uuid]);
        if (!$row) {
            jsonResponse(['error' => 'not_found'], 404);
        }
        $meta = plrBoardMeta($row);
        // Nothing moved since the caller's copy: a few bytes instead of the rows.
        if (isset($_GET['v']) && (int)$_GET['v'] === $meta['version']) {
            jsonResponse([
                'unchanged' => true,
                'status' => $meta['status'],
                'version' => $meta['version'],
                'seconds_since_push' => $meta['seconds_since_push'],
                'seconds_since_end' => $meta['seconds_since_end'],
            ]);
        }
        $payload = json_decode($row['payload'] ?? '', true);
        $meta['payload'] = is_array($payload) ? $payload : null;
        jsonResponse(['board' => $meta]);
    }

    // ---- Period rankings -------------------------------------------------------

    // Every scenario with something to rank, most recently played first.
    case 'period_scenarios': {
        plrRequireMethod('GET');
        $auth = plrRequireClient($db);
        $rows = $db->fetchAll(
            'SELECT gs.scenario_uniqid AS uniqid, MAX(gs.game_type) AS game_type, MAX(t.played_at) AS last_played
             FROM game_summaries gs
             JOIN playground_team_results t ON t.game_summary_id = gs.id
             WHERE gs.client_id = ? AND gs.scenario_uniqid IS NOT NULL
             GROUP BY gs.scenario_uniqid',
            [$auth['client_id']]
        );
        $scenarios = [];
        foreach ($rows as $r) {
            $scenarios[$r['uniqid']] = $r;
        }
        foreach (plrPeriodLiveBoards($db, $auth['client_id'], null, false) as $b) {
            $at = gmdate('Y-m-d H:i:s', time() - max(0, (int)$b['age_s']));
            $uniqid = $b['scenario_uniqid'];
            if (!isset($scenarios[$uniqid])) {
                $scenarios[$uniqid] = ['uniqid' => $uniqid, 'game_type' => $b['game_type'], 'last_played' => $at];
            } elseif ($at > $scenarios[$uniqid]['last_played']) {
                $scenarios[$uniqid]['last_played'] = $at;
            }
        }
        if ($scenarios) {
            $uniqids = array_map('strval', array_keys($scenarios));
            $infos = $db->fetchAll(
                'SELECT uniqid, title, medias FROM scenarios
                 WHERE uniqid IN (' . implode(',', array_fill(0, count($uniqids), '?')) . ')',
                $uniqids
            );
            foreach ($infos as $info) {
                if (isset($scenarios[$info['uniqid']])) {
                    $scenarios[$info['uniqid']]['title'] = $info['title'];
                    $scenarios[$info['uniqid']]['medias'] = $info['medias'];
                }
            }
        }
        $out = [];
        foreach ($scenarios as $s) {
            $out[] = [
                'uniqid' => (string)$s['uniqid'],
                'title' => ($s['title'] ?? '') !== '' ? $s['title'] : (string)$s['uniqid'],
                'medias' => $s['medias'] ?? null,
                'game_type' => $s['game_type'],
                'last_played' => $s['last_played'],
            ];
        }
        usort($out, fn($a, $b) => strcmp($b['last_played'], $a['last_played']));
        jsonResponse(['data' => $out]);
    }

    case 'period': {
        plrRequireMethod('GET');
        $auth = plrRequireClient($db);
        $scenario = plrStr($_GET['scenario'] ?? null, 64);
        if ($scenario === null) {
            jsonResponse(['error' => 'missing_params'], 400);
        }
        // UTC strings, like playground_team_results.played_at: no dependency on
        // the MySQL session time zone.
        [$from, $to] = resolveBoardBounds();
        foreach ([$from, $to] as $bound) {
            if ($bound !== '' && !preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/', $bound)) {
                jsonResponse(['error' => 'invalid_range'], 400);
            }
        }

        // Cheap fingerprint of everything the board depends on: most polls stop
        // here. results_at moves whenever a game's results are replaced, the
        // count and the checksum also when a game is removed.
        $state = $db->fetch(
            'SELECT COUNT(*) AS n, COALESCE(SUM(CRC32(CONCAT(id, \'|\', results_at))), 0) AS crc
             FROM game_summaries
             WHERE client_id = ? AND scenario_uniqid = ? AND results_at IS NOT NULL',
            [$auth['client_id'], $scenario]
        );
        $live = [];
        foreach (plrPeriodLiveBoards($db, $auth['client_id'], $scenario, true) as $b) {
            // When the board last moved: "now" for a game in play.
            $at = gmdate('Y-m-d H:i:s', time() - max(0, (int)$b['age_s']));
            if (($from !== '' && $at < $from) || ($to !== '' && $at > $to)) {
                continue;
            }
            $live[] = ['at' => $at, 'board' => $b];
        }
        $sig = sha1(json_encode([
            $scenario, $from, $to, $state,
            array_map(fn($l) => [$l['board']['id'], $l['board']['version'], $l['board']['status']], $live),
        ]));
        if (($_GET['v'] ?? '') === $sig) {
            jsonResponse(['unchanged' => true, 'sig' => $sig]);
        }

        $where = 'gs.client_id = ? AND gs.scenario_uniqid = ?';
        $params = [$auth['client_id'], $scenario];
        if ($from !== '') {
            $where .= ' AND t.played_at >= ?';
            $params[] = $from;
        }
        if ($to !== '') {
            $where .= ' AND t.played_at <= ?';
            $params[] = $to;
        }

        // Quest is played for points (images can be found again) or for speed
        // (each image pays once): the totals are not comparable, so each mode
        // gets its own ranking.
        $groups = [];
        $group = function (string $victory, string $gameType, int $count) use (&$groups): void {
            $groups[$victory] ??= ['total' => 0, 'finished_first' => false, 'rows' => []];
            $groups[$victory]['total'] += $count;
            if (plrFinishedFirst($gameType)) {
                $groups[$victory]['finished_first'] = true;
            }
        };
        $counts = $db->fetchAll(
            "SELECT gs.game_type, gs.results_victory, COUNT(*) AS n
             FROM game_summaries gs
             JOIN playground_team_results t ON t.game_summary_id = gs.id
             WHERE $where
             GROUP BY gs.game_type, gs.results_victory",
            $params
        );
        foreach ($counts as $c) {
            $group(plrVictory($c['game_type'], $c['results_victory']), $c['game_type'], (int)$c['n']);
        }
        $isSpeed = "(LOWER(gs.game_type) = 'tagquest' AND COALESCE(gs.results_victory, '') = 'speed')";
        foreach (array_keys($groups) as $victory) {
            $rows = $db->fetchAll(
                "SELECT t.game_summary_id, t.pos, t.team_name, t.score, t.duration_s, t.finished, t.played_at,
                        gs.name AS game_name
                 FROM game_summaries gs
                 JOIN playground_team_results t ON t.game_summary_id = gs.id
                 WHERE $where AND " . ($victory === 'speed' ? $isSpeed : "NOT $isSpeed") . '
                 ORDER BY ' . plrPeriodOrderSql($groups[$victory]['finished_first']) . '
                 LIMIT ' . PLR_PERIOD_MAX_ROWS,
                $params
            );
            foreach ($rows as $r) {
                $groups[$victory]['rows'][] = [
                    'key' => $r['game_summary_id'] . '-' . $r['pos'],
                    'team_name' => $r['team_name'],
                    'score' => (int)$r['score'],
                    'duration_s' => $r['duration_s'] === null ? null : (int)$r['duration_s'],
                    'finished' => (bool)$r['finished'],
                    'playing' => false,
                    'played_at' => $r['played_at'],
                    'game_name' => $r['game_name'],
                ];
            }
        }

        foreach ($live as $l) {
            $payload = json_decode($l['board']['payload'] ?? '', true);
            $payload = is_array($payload) ? $payload : null;
            $rows = plrPeriodLiveRows($l['board'], $payload, $l['at']);
            if (!$rows) {
                continue;
            }
            $victory = plrVictory($l['board']['game_type'], $payload['victory'] ?? null);
            $group($victory, $l['board']['game_type'], count($rows));
            array_push($groups[$victory]['rows'], ...$rows);
        }

        $sections = [];
        foreach (['score', 'speed'] as $victory) {
            if (!isset($groups[$victory])) {
                continue;
            }
            $rows = $groups[$victory]['rows'];
            usort($rows, plrPeriodCompare($groups[$victory]['finished_first']));
            $sections[] = [
                'victory' => $victory,
                'total' => $groups[$victory]['total'],
                'rows' => array_slice($rows, 0, PLR_PERIOD_MAX_ROWS),
            ];
        }
        jsonResponse(['sig' => $sig, 'sections' => $sections]);
    }

    default:
        jsonResponse(['error' => 'unknown_action'], 400);
}
