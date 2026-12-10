<?php
ini_set('display_errors', '1');
ini_set('display_startup_errors', '1');
error_reporting(E_ALL);
ini_set('log_errors', '1');

// Register shutdown function to catch fatal errors
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error !== null && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        error_log('FATAL ERROR in patterns.php: ' . json_encode($error));
        if (!headers_sent()) {
            header('Content-Type: application/json');
            http_response_code(500);
            echo json_encode([
                'error' => 'Fatal error: ' . $error['message'],
                'file' => basename($error['file']),
                'line' => $error['line']
            ]);
        }
    }
});

error_log('patterns.php: Starting script execution');

try {
    require_once __DIR__ . '/../config/database.php';
    error_log('patterns.php: database.php loaded');

    require_once __DIR__ . '/../database/Database.php';
    error_log('patterns.php: Database.php loaded');

    require_once __DIR__ . '/../utils/cors.php';
    error_log('patterns.php: cors.php loaded');

    require_once __DIR__ . '/../utils/Logger.php';
    error_log('patterns.php: Logger.php loaded');

    require_once __DIR__ . '/../utils/SecurityHeaders.php';
    error_log('patterns.php: SecurityHeaders.php loaded');

    require_once __DIR__ . '/../utils/TokenManager.php';
    error_log('patterns.php: TokenManager.php loaded');
} catch (Exception $e) {
    error_log('FATAL: Failed to load required files: ' . $e->getMessage());
    header('Content-Type: application/json');
    http_response_code(500);
    echo json_encode(['error' => 'Failed to initialize: ' . $e->getMessage()]);
    exit;
}

SecurityHeaders::setHeaders();
setCorsHeaders();
session_start();
// This endpoint only READS the session. Release its lock straight away so the
// browser's parallel requests do not queue behind one another (a slow save or
// hash recompute used to hold every other call - retours sept. 2026 #42).
session_write_close();

function getRequestData() {
    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';

    if (strpos($contentType, 'application/json') !== false) {
        $json = file_get_contents('php://input');
        return json_decode($json, true) ?? [];
    }

    return $_POST;
}

function jsonResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    header('Content-Type: application/json');
    echo json_encode($data);
    exit;
}

function requireAuth() {
    // Token first: it is authoritative. Licensee pages always send it, and
    // sibling endpoints (scenarios.php, clients.php) copy a licensee's
    // user_id/user_type into the shared PHP session, so the session alone can
    // hold a client id.
    $authHeader = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';

    if (!empty($authHeader)) {
        $db = Database::getInstance();
        $tokenData = TokenManager::validateToken($db, $authHeader);

        if ($tokenData) {
            return $tokenData;
        }
    }

    // Session fallback (admin web UI, which sends no token). Read the email
    // from the table matching user_type: client ids and admin ids overlap
    // (client 12 != admin 12), and looking a client id up in admin_users
    // stamped an admin's email on a licensee-created pattern (pattern 46).
    if (isset($_SESSION['user_id']) && isset($_SESSION['user_type'])) {
        $db = Database::getInstance();
        $sessionType = $_SESSION['user_type'];
        $table = $sessionType === 'admin' ? 'admin_users' : ($sessionType === 'client' ? 'clients' : null);
        $user = $table
            ? $db->fetch('SELECT id, email, name FROM ' . $table . ' WHERE id = ?', [$_SESSION['user_id']])
            : null;

        if ($user) {
            return [
                'user_id' => $user['id'],
                'user_type' => $sessionType,
                'email' => $user['email']
            ];
        }
    }

    // No valid authentication found
    jsonResponse(['error' => 'Authentication required'], 401);
}

/**
 * Patterns rows can live in the normalized `pattern_items` table (admin/default
 * patterns) while the denormalized `pattern_data` JSON column is left empty.
 * For any pattern whose `pattern_data` is empty, rebuild the nested
 * `[{index, assignments:{type:station}}]` shape from pattern_items so the
 * client always receives renderable rows. Mutates the passed array in place.
 */
function synthesizePatternRows($db, array &$patterns): void {
    $ids = [];
    foreach ($patterns as $p) {
        $pd = trim((string)($p['pattern_data'] ?? ''));
        $decoded = ($pd === '') ? null : json_decode($pd, true);
        if (empty($decoded)) $ids[] = $p['id'];
    }
    if (!$ids) return;

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $items = $db->fetchAll(
        "SELECT pattern_id, item_index, assignment_type, station_key_number
         FROM pattern_items WHERE pattern_id IN ($placeholders)
         ORDER BY pattern_id, item_index",
        $ids
    );

    $byPattern = [];
    foreach ($items as $it) {
        $pid = $it['pattern_id'];
        $idx = (int)$it['item_index'];
        $byPattern[$pid][$idx][$it['assignment_type']] = (int)$it['station_key_number'];
    }

    $built = [];
    foreach ($byPattern as $pid => $rowsByIdx) {
        ksort($rowsByIdx);
        $rows = [];
        $i = 1;
        foreach ($rowsByIdx as $assignments) {
            $rows[] = ['index' => $i++, 'assignments' => (object)$assignments];
        }
        $built[$pid] = $rows;
    }

    foreach ($patterns as &$p) {
        if (isset($built[$p['id']])) {
            $p['pattern_data'] = json_encode($built[$p['id']]);
        }
    }
    unset($p);
}

try {
    $db = Database::getInstance();
    error_log('patterns.php: Database instance created');

    $action = $_GET['action'] ?? 'list';
    error_log('patterns.php: Action = ' . $action);

    switch ($action) {
        case 'health':
            // Simple health check endpoint
            error_log('patterns.php: Health check requested');
            jsonResponse([
                'status' => 'ok',
                'timestamp' => date('Y-m-d H:i:s'),
                'action' => 'health'
            ]);
            break;

        case 'stations':
            // The list of SI balises (stations) used to assign pattern rows,
            // mirroring the admin pattern editor's station picker. Token-authed
            // so clients can build patterns with the real station list.
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }
            requireAuth();
            $stations = $db->fetchAll(
                'SELECT id, station_name, station_function FROM si_balises ORDER BY id'
            );
            jsonResponse(['data' => $stations]);
            break;

        case 'list':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $gameType = $_GET['game_type'] ?? null;

            if ($userType === 'admin') {
                $query = 'SELECT * FROM patterns WHERE 1=1';
                $params = [];

                if ($gameType) {
                    $query .= ' AND game_type = ?';
                    $params[] = $gameType;
                }

                $query .= ' ORDER BY game_type, is_default DESC, name';
                $patterns = $db->fetchAll($query, $params);
            } else {
                // Clients see only published default patterns (never admin draft
                // or archived ones) plus all of their own patterns, any status.
                $query = 'SELECT * FROM patterns
                          WHERE (is_default = TRUE AND status = "published")
                          OR (owner_type = ? AND owner_id = ?)';
                $params = [$userType, $userId];

                if ($gameType) {
                    $query .= ' AND game_type = ?';
                    $params[] = $gameType;
                }

                $query .= ' ORDER BY game_type, is_default DESC, name';
                $patterns = $db->fetchAll($query, $params);
            }

            synthesizePatternRows($db, $patterns);

            $response = ['data' => $patterns];
            Logger::log('patterns', 'GET', 'list', $userId, ['user_type' => $userType, 'game_type' => $gameType], $response, 200);
            jsonResponse($response);
            break;

        case 'get':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $id = $_GET['id'] ?? '';
            if (empty($id)) {
                Logger::log('patterns', 'GET', 'get', $userId, ['id' => ''], ['error' => 'Pattern ID required'], 400);
                jsonResponse(['error' => 'Pattern ID is required'], 400);
            }

            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);

            if (!$pattern) {
                Logger::log('patterns', 'GET', 'get', $userId, ['id' => $id], ['error' => 'Pattern not found'], 404);
                jsonResponse(['error' => 'Pattern not found'], 404);
            }

            if ($userType !== 'admin' && !$pattern['is_default']) {
                if ($pattern['owner_type'] !== $userType || $pattern['owner_id'] != $userId) {
                    Logger::log('patterns', 'GET', 'get', $userId, ['id' => $id], ['error' => 'Access denied'], 403);
                    jsonResponse(['error' => 'Access denied'], 403);
                }
            }

            $single = [$pattern];
            synthesizePatternRows($db, $single);
            $pattern = $single[0];

            $response = ['data' => $pattern];
            Logger::log('patterns', 'GET', 'get', $userId, ['id' => $id], $response, 200);
            jsonResponse($response);
            break;

        case 'upload':
            try {
                if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                    jsonResponse(['error' => 'Method not allowed'], 405);
                }

                error_log('=== Pattern Upload Started ===');
                error_log('Request method: ' . $_SERVER['REQUEST_METHOD']);
                error_log('Content-Type: ' . ($_SERVER['CONTENT_TYPE'] ?? 'not set'));

                $data = getRequestData();
                error_log('Data retrieved, keys: ' . json_encode(array_keys($data)));

                error_log('Pattern upload request received: ' . json_encode([
                    'has_email' => !empty($data['email'] ?? ''),
                    'has_name' => !empty($data['name'] ?? ''),
                    'has_pattern_data' => !empty($data['pattern_data'] ?? null),
                    'game_type' => $data['game_type'] ?? 'not set',
                    'is_default' => $data['is_default'] ?? false,
                    'all_keys' => array_keys($data)
                ]));

                // Login required. This action used to trust a POSTed `email`, so
                // anyone could create, overwrite or publish a pattern (matched by
                // id or uniqid) in anyone's name. Identity and email now come from
                // the token (or a typed session); the posted email is only logged.
                $authUser = requireAuth();
                $postedEmail = $data['email'] ?? '';
                $email = $authUser['email'] ?? '';
                $patternData = $data['pattern_data'] ?? null;
                $name = $data['name'] ?? '';
                $version = isset($data['version']) ? (string)$data['version'] : '1.0';
                $gameType = $data['game_type'] ?? '';
                $isDefault = $data['is_default'] ?? false;
                $patternUniqid = $data['pattern_uniqid'] ?? $data['uniqid'] ?? null;
                $patternSlug = $data['pattern_slug'] ?? $data['slug'] ?? null;
                // Tag Hunter GO: 'go' patterns map letters -> image slots (vs RFID
                // 'playground' patterns mapping balises). answer_count is 2 or 4 for
                // GO, null otherwise. Defaults keep RFID patterns unchanged.
                $mode = ($data['mode'] ?? 'playground') === 'go' ? 'go' : 'playground';
                $answerCount = isset($data['answer_count']) && in_array((int)$data['answer_count'], [2, 4], true)
                    ? (int)$data['answer_count']
                    : null;
                // Studio's editor always carries the row's numeric primary key; the
                // external Creator app does not. Used to upsert the right row below.
                $patternRowId = (isset($data['id']) && is_numeric($data['id'])) ? (int)$data['id'] : null;

                if (empty($patternData)) {
                    error_log('Upload failed: Pattern data required');
                    Logger::log('patterns', 'POST', 'upload', null, ['email' => $email], ['error' => 'Pattern data required'], 400, 'creator');
                    jsonResponse(['error' => 'Pattern data is required'], 400);
                }

                if (empty($name)) {
                    error_log('Upload failed: Pattern name required');
                    Logger::log('patterns', 'POST', 'upload', null, ['email' => $email], ['error' => 'Pattern name required'], 400, 'creator');
                    jsonResponse(['error' => 'Pattern name is required'], 400);
                }

                if (empty($gameType)) {
                    error_log('Upload failed: Game type required');
                    Logger::log('patterns', 'POST', 'upload', null, ['email' => $email], ['error' => 'Game type required'], 400, 'creator');
                    jsonResponse(['error' => 'Game type is required'], 400);
                }

                $ownerType = ($authUser['user_type'] ?? '') === 'admin' ? 'admin' : 'client';
                $ownerId = (int)$authUser['user_id'];

                if ($ownerType !== 'admin' && ($isDefault === true || $isDefault === 1 || $isDefault === '1')) {
                    Logger::log('patterns', 'POST', 'upload', $ownerId, ['email' => $email, 'posted_email' => $postedEmail], ['error' => 'Only admins can create default patterns'], 403, 'creator');
                    jsonResponse(['error' => 'Only admins can create default patterns'], 403);
                }

                $rawPreview = substr(is_string($patternData) ? $patternData : json_encode($patternData), 0, 500);
                Logger::log('patterns', 'POST', 'transform-1-raw-input', $ownerId, [
                    'email' => $email,
                    'pattern_data_type' => gettype($patternData),
                    'pattern_data_preview' => $rawPreview
                ], ['step' => 'raw input received from Creator'], 200, 'creator');

                $jsonData = is_string($patternData) ? $patternData : json_encode($patternData);

                Logger::log('patterns', 'POST', 'transform-2-after-encode', $ownerId, [
                    'email' => $email,
                    'was_already_string' => is_string($patternData),
                    'json_length' => strlen($jsonData),
                    'json_preview' => substr($jsonData, 0, 500)
                ], ['step' => 'after json_encode / string passthrough'], 200, 'creator');

                if (json_decode($jsonData) === null && json_last_error() !== JSON_ERROR_NONE) {
                    $jsonError = json_last_error_msg();
                    Logger::log('patterns', 'POST', 'upload', $ownerId, ['email' => $email], ['error' => 'Invalid JSON data: ' . $jsonError], 400, 'creator');
                    jsonResponse(['error' => 'Invalid JSON pattern data: ' . $jsonError], 400);
                }

                $isDefaultInt = ($isDefault === true || $isDefault === 1 || $isDefault === '1') ? 1 : 0;

                Logger::log('patterns', 'POST', 'transform-3-before-insert', $ownerId, [
                    'email' => $email,
                    'name' => $name,
                    'game_type' => $gameType,
                    'version' => $version,
                    'is_default' => $isDefaultInt,
                    'owner_type' => $ownerType,
                    'pattern_uniqid' => $patternUniqid,
                    'pattern_slug' => $patternSlug,
                    'pattern_data_length' => strlen($jsonData),
                    'pattern_data_preview' => substr($jsonData, 0, 500)
                ], ['step' => 'about to run INSERT'], 200, 'creator');

                // Upsert an existing pattern. Re-publishing from the studio editor
                // must UPDATE the row and mark it published - inserting a duplicate
                // would break the editor route, which loads patterns by uniqid via
                // maybeSingle(). Match by numeric id first (the editor always sends
                // it), then fall back to pattern_uniqid. A genuinely new pattern
                // (no match) still inserts as a draft so the external Creator
                // submission/approval flow is preserved.
                $existing = null;
                if ($patternRowId !== null) {
                    $existing = $db->fetch('SELECT id FROM patterns WHERE id = ? LIMIT 1', [$patternRowId]);
                }
                if (!$existing && !empty($patternUniqid)) {
                    $existing = $db->fetch('SELECT id FROM patterns WHERE pattern_uniqid = ? LIMIT 1', [$patternUniqid]);
                }

                if ($existing) {
                    // A licensee may only overwrite its own patterns; admins any.
                    if ($ownerType !== 'admin') {
                        $existingOwner = $db->fetch('SELECT owner_type, owner_id FROM patterns WHERE id = ?', [$existing['id']]);
                        if (!$existingOwner || $existingOwner['owner_type'] !== 'client' || (int)$existingOwner['owner_id'] !== $ownerId) {
                            Logger::log('patterns', 'POST', 'upload', $ownerId, ['email' => $email, 'pattern_id' => $existing['id']], ['error' => 'Access denied'], 403, 'creator');
                            jsonResponse(['error' => 'Access denied'], 403);
                        }
                    }
                    $patternId = $existing['id'];
                    $db->execute(
                        'UPDATE patterns SET name = ?, game_type = ?, version = ?, pattern_data = ?, pattern_slug = COALESCE(?, pattern_slug), status = ?, mode = ?, answer_count = ? WHERE id = ?',
                        [$name, $gameType, $version, $jsonData, $patternSlug, 'published', $mode, $answerCount, $patternId]
                    );
                } else {
                    $patternId = $db->execute(
                        'INSERT INTO patterns (name, game_type, version, pattern_data, is_default, owner_type, owner_id, created_by_email, pattern_uniqid, pattern_slug, status, mode, answer_count)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        [$name, $gameType, $version, $jsonData, $isDefaultInt, $ownerType, $ownerId, $email, $patternUniqid, $patternSlug, 'draft', $mode, $answerCount]
                    );
                }

                $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$patternId]);

                $fetchedLength = strlen($pattern['pattern_data'] ?? '');
                $dataMatches = $jsonData === ($pattern['pattern_data'] ?? '');
                Logger::log('patterns', 'POST', 'transform-4-after-select', $ownerId, [
                    'email' => $email,
                    'pattern_id' => $patternId,
                    'inserted_length' => strlen($jsonData),
                    'fetched_length' => $fetchedLength,
                    'data_matches_inserted' => $dataMatches,
                    'fetched_preview' => substr($pattern['pattern_data'] ?? 'NULL', 0, 500)
                ], ['step' => 'SELECT after INSERT', 'match' => $dataMatches], 200, 'creator');

                if (!$pattern) {
                    error_log('WARNING: Pattern inserted but not found in database, ID: ' . $patternId);
                }

                $response = ['success' => true, 'data' => $pattern];
                Logger::log('patterns', 'POST', 'upload', $ownerId, [
                    'email' => $email,
                    'name' => $name,
                    'game_type' => $gameType,
                    'version' => $version,
                    'owner_type' => $ownerType,
                    'is_default' => $isDefault,
                    'pattern_id' => $patternId
                ], $response, 201, 'creator');

                $notifMeta = json_encode([
                    'creator_email' => $email,
                    'item_id' => $patternId,
                    'item_name' => $name,
                    'navigate_to' => 'patterns'
                ]);
                $db->execute(
                    'INSERT INTO admin_notifications (type, title, message, metadata) VALUES (?, ?, ?, ?)',
                    ['pattern_created', 'New pattern uploaded', '"' . $name . '" was uploaded by ' . $email, $notifMeta]
                );

                error_log('=== Pattern Upload Successful ===');
                jsonResponse($response, 201);
            } catch (Exception $uploadException) {
                error_log('PATTERN UPLOAD EXCEPTION: ' . $uploadException->getMessage());
                error_log('Stack trace: ' . $uploadException->getTraceAsString());

                Logger::log('patterns', 'POST', 'upload', null, [
                    'email' => $email ?? 'unknown',
                    'name' => $name ?? 'unknown'
                ], [
                    'error' => $uploadException->getMessage(),
                    'file' => $uploadException->getFile(),
                    'line' => $uploadException->getLine()
                ], 500, 'creator');

                jsonResponse([
                    'error' => 'Pattern upload failed: ' . $uploadException->getMessage(),
                    'details' => [
                        'file' => basename($uploadException->getFile()),
                        'line' => $uploadException->getLine()
                    ]
                ], 500);
            }
            break;

        case 'create':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];
            $email = $tokenData['email'];

            $data = getRequestData();
            $name = $data['name'] ?? '';
            $description = $data['description'] ?? null;
            $version = $data['version'] ?? '1.0';
            $gameType = $data['game_type'] ?? '';
            $patternData = $data['pattern_data'] ?? null;
            $isDefault = $data['is_default'] ?? false;
            $patternUniqid = $data['pattern_uniqid'] ?? null;
            $patternSlug = $data['pattern_slug'] ?? null;
            // Tag Hunter GO (see the 'save' action for rationale).
            $mode = ($data['mode'] ?? 'playground') === 'go' ? 'go' : 'playground';
            $answerCount = isset($data['answer_count']) && in_array((int)$data['answer_count'], [2, 4], true)
                ? (int)$data['answer_count']
                : null;

            if ($userType !== 'admin' && $isDefault) {
                Logger::log('patterns', 'POST', 'create', $userId, ['user_type' => $userType], ['error' => 'Only admins can create default patterns'], 403);
                jsonResponse(['error' => 'Only admins can create default patterns'], 403);
            }

            if (empty($name)) {
                Logger::log('patterns', 'POST', 'create', $userId, [], ['error' => 'Name required'], 400);
                jsonResponse(['error' => 'Pattern name is required'], 400);
            }

            if (empty($gameType)) {
                Logger::log('patterns', 'POST', 'create', $userId, [], ['error' => 'Game type required'], 400);
                jsonResponse(['error' => 'Game type is required'], 400);
            }

            if (empty($patternData)) {
                Logger::log('patterns', 'POST', 'create', $userId, [], ['error' => 'Pattern data required'], 400);
                jsonResponse(['error' => 'Pattern data is required'], 400);
            }

            $jsonData = is_string($patternData) ? $patternData : json_encode($patternData);

            if (json_decode($jsonData) === null && json_last_error() !== JSON_ERROR_NONE) {
                Logger::log('patterns', 'POST', 'create', $userId, [], ['error' => 'Invalid JSON data'], 400);
                jsonResponse(['error' => 'Invalid JSON pattern data'], 400);
            }

            // Generate uniqid/slug server-side if frontend didn't provide them.
            if (empty($patternUniqid)) {
                $patternUniqid = bin2hex(random_bytes(8));
            }
            if (empty($patternSlug)) {
                $slugBase = strtolower(preg_replace('/[^a-z0-9]+/i', '-', $name));
                $patternSlug = trim($slugBase, '-');
                if ($patternSlug === '') $patternSlug = $patternUniqid;
                $patternSlug = substr($patternSlug, 0, 64);
            }

            $db->execute(
                'INSERT INTO patterns (name, description, version, game_type, pattern_data, is_default, owner_type, owner_id, created_by_email, status, pattern_uniqid, pattern_slug, mode, answer_count)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$name, $description, $version, $gameType, $jsonData, $isDefault ? 1 : 0, $userType, $userId, $email, 'draft', $patternUniqid, $patternSlug, $mode, $answerCount]
            );

            $patternId = $db->lastInsertId();
            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$patternId]);

            $response = ['success' => true, 'data' => $pattern];
            Logger::log('patterns', 'POST', 'create', $userId, [
                'name' => $name,
                'version' => $version,
                'game_type' => $gameType,
                'is_default' => $isDefault
            ], $response, 201);

            $notifMetadata = json_encode([
                'creator_email' => $email,
                'item_id' => $patternId,
                'item_name' => $name,
                'navigate_to' => 'patterns'
            ]);
            $db->execute(
                'INSERT INTO admin_notifications (type, title, message, metadata) VALUES (?, ?, ?, ?)',
                ['pattern_created', 'New pattern created', '"' . $name . '" was created by ' . $email, $notifMetadata]
            );

            jsonResponse($response, 201);
            break;

        case 'update':
            if ($_SERVER['REQUEST_METHOD'] !== 'PUT' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $data = getRequestData();
            $id = $data['id'] ?? $_GET['id'] ?? '';

            if (empty($id)) {
                Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, [], ['error' => 'Pattern ID required'], 400);
                jsonResponse(['error' => 'Pattern ID is required'], 400);
            }

            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);

            if (!$pattern) {
                Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, ['id' => $id], ['error' => 'Pattern not found'], 404);
                jsonResponse(['error' => 'Pattern not found'], 404);
            }

            if ($userType !== 'admin') {
                if ($pattern['owner_type'] !== $userType || $pattern['owner_id'] != $userId) {
                    Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, ['id' => $id], ['error' => 'Access denied'], 403);
                    jsonResponse(['error' => 'Access denied'], 403);
                }
            }

            $name = $data['name'] ?? $pattern['name'];
            $description = $data['description'] ?? $pattern['description'];
            $gameType = $data['game_type'] ?? $pattern['game_type'];
            $patternData = $data['pattern_data'] ?? null;
            $isDefault = isset($data['is_default']) ? $data['is_default'] : $pattern['is_default'];
            // Tag Hunter GO: preserve existing values when the caller omits them.
            $mode = isset($data['mode'])
                ? ($data['mode'] === 'go' ? 'go' : 'playground')
                : ($pattern['mode'] ?? 'playground');
            $answerCount = isset($data['answer_count'])
                ? (in_array((int)$data['answer_count'], [2, 4], true) ? (int)$data['answer_count'] : null)
                : ($pattern['answer_count'] ?? null);

            if ($userType !== 'admin' && $isDefault && !$pattern['is_default']) {
                Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, ['id' => $id], ['error' => 'Cannot set pattern as default'], 403);
                jsonResponse(['error' => 'Only admins can set patterns as default'], 403);
            }

            $patternDataChanged = false;
            $jsonData = null;
            if ($patternData !== null) {
                $jsonData = is_string($patternData) ? $patternData : json_encode($patternData);

                if (json_decode($jsonData) === null && json_last_error() !== JSON_ERROR_NONE) {
                    Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, ['id' => $id], ['error' => 'Invalid JSON data'], 400);
                    jsonResponse(['error' => 'Invalid JSON pattern data'], 400);
                }
                $patternDataChanged = true;
            } else {
                $jsonData = $pattern['pattern_data'];
            }

            $newStatus = $patternDataChanged ? 'draft' : ($pattern['status'] ?? 'draft');

            $db->execute(
                'UPDATE patterns SET name = ?, description = ?, game_type = ?, pattern_data = ?, is_default = ?, status = ?, mode = ?, answer_count = ? WHERE id = ?',
                [$name, $description, $gameType, $jsonData, $isDefault ? 1 : 0, $newStatus, $mode, $answerCount, $id]
            );

            $updatedPattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);

            $response = ['success' => true, 'data' => $updatedPattern];
            Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'update', $userId, ['id' => $id], $response, 200);
            jsonResponse($response);
            break;

        case 'publish':
            // Publish a pattern: bump the version by 0.1 (same logic as the
            // admin pattern editor) and flip status -> published. Owner or admin.
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $data = getRequestData();
            $id = $data['id'] ?? $_GET['id'] ?? '';
            if (empty($id)) {
                jsonResponse(['error' => 'Pattern ID is required'], 400);
            }

            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);
            if (!$pattern) {
                jsonResponse(['error' => 'Pattern not found'], 404);
            }

            if ($userType !== 'admin') {
                if ($pattern['owner_type'] !== $userType || $pattern['owner_id'] != $userId) {
                    jsonResponse(['error' => 'Access denied'], 403);
                }
            }

            // Same 0.1 increment the admin editor uses: base = current (or 1.0),
            // next = base + 0.1, formatted to one decimal.
            $current = (float)($pattern['version'] ?? 0);
            $base = ($current > 0) ? $current : 1.0;
            $nextVersion = number_format(round($base * 10) / 10 + 0.1, 1, '.', '');

            $db->execute(
                'UPDATE patterns SET version = ?, status = ? WHERE id = ?',
                [$nextVersion, 'published', $id]
            );

            $updated = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);
            $response = ['success' => true, 'data' => $updated];
            Logger::log('patterns', 'POST', 'publish', $userId, ['id' => $id, 'version' => $nextVersion], $response, 200);
            jsonResponse($response);
            break;

        case 'update_status':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST' && $_SERVER['REQUEST_METHOD'] !== 'PATCH') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $data = getRequestData();
            $id = $data['id'] ?? $_GET['id'] ?? '';
            $newStatus = $data['status'] ?? '';

            $validStatuses = ['draft', 'published', 'archived'];

            if (empty($id)) {
                jsonResponse(['error' => 'Pattern ID is required'], 400);
            }

            if (!in_array($newStatus, $validStatuses)) {
                jsonResponse(['error' => 'Status must be one of: draft, published, archived'], 400);
            }

            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);

            if (!$pattern) {
                jsonResponse(['error' => 'Pattern not found'], 404);
            }

            if ($userType !== 'admin') {
                if ($pattern['owner_type'] !== $userType || $pattern['owner_id'] != $userId) {
                    jsonResponse(['error' => 'Access denied'], 403);
                }
            }

            $db->execute('UPDATE patterns SET status = ? WHERE id = ?', [$newStatus, $id]);

            $updated = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);
            $response = ['success' => true, 'data' => $updated];
            Logger::log('patterns', 'POST', 'update_status', $userId, ['id' => $id, 'new_status' => $newStatus], $response, 200);
            jsonResponse($response);
            break;

        case 'delete':
            if ($_SERVER['REQUEST_METHOD'] !== 'DELETE' && $_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $tokenData = requireAuth();
            $userId = $tokenData['user_id'];
            $userType = $tokenData['user_type'];

            $id = $_GET['id'] ?? '';
            if (empty($id)) {
                Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'delete', $userId, [], ['error' => 'Pattern ID required'], 400);
                jsonResponse(['error' => 'Pattern ID is required'], 400);
            }

            $pattern = $db->fetch('SELECT * FROM patterns WHERE id = ?', [$id]);

            if (!$pattern) {
                Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'delete', $userId, ['id' => $id], ['error' => 'Pattern not found'], 404);
                jsonResponse(['error' => 'Pattern not found'], 404);
            }

            if ($userType !== 'admin') {
                if ($pattern['owner_type'] !== $userType || $pattern['owner_id'] != $userId) {
                    Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'delete', $userId, ['id' => $id], ['error' => 'Access denied'], 403);
                    jsonResponse(['error' => 'Access denied'], 403);
                }
            }

            $db->execute('DELETE FROM patterns WHERE id = ?', [$id]);

            $response = ['success' => true, 'message' => 'Pattern deleted successfully'];
            Logger::log('patterns', $_SERVER['REQUEST_METHOD'], 'delete', $userId, ['id' => $id], $response, 200);
            jsonResponse($response);
            break;

        default:
            Logger::log('patterns', $_SERVER['REQUEST_METHOD'], $action, null, [], ['error' => 'Invalid action'], 400);
            jsonResponse(['error' => 'Invalid action'], 400);
    }
} catch (Exception $e) {
    $errorDetails = [
        'error' => $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ];

    error_log('Pattern API error: ' . json_encode($errorDetails));

    Logger::log('patterns', $_SERVER['REQUEST_METHOD'], $action ?? 'unknown', null, [], $errorDetails, 500);

    jsonResponse([
        'error' => 'Server error: ' . $e->getMessage(),
        'details' => [
            'file' => basename($e->getFile()),
            'line' => $e->getLine()
        ]
    ], 500);
}
