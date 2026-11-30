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

const PLR_MAX_BODY_BYTES = 262144;   // 256 KiB per push
const PLR_MAX_ROWS = 300;            // teams / clans per board
const PLR_MAX_BOARDS_PER_CLIENT = 50; // live + recently ended
const PLR_KEEP_ENDED_HOURS = 24;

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

    default:
        jsonResponse(['error' => 'unknown_action'], 400);
}
