<?php

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

header('Content-Type: application/json');
session_start();

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/Logger.php';
require_once __DIR__ . '/../utils/RecoveryCodes.php';
require_once __DIR__ . '/../utils/TokenManager.php';

function jsonResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data);
    exit;
}

function getRequestData() {
    return json_decode(file_get_contents('php://input'), true) ?? [];
}

// Token takes precedence; the session is only a fallback. The studio is
// token-based (secure_auth.php sets no PHP session), so without bridging the
// X-Auth-Token here this endpoint 401s unless a sibling endpoint happened to
// set the session first. Mirrors scenarios.php::requireAuth().
function requireAuth() {
    $header = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if ($header !== '') {
        if (strpos($header, 'Bearer ') === 0) {
            $header = substr($header, 7);
        }
        $tokenData = TokenManager::validateToken(Database::getInstance(), $header);
        if ($tokenData) {
            // Overwrite any stale session with the authoritative token values.
            $_SESSION['user_id'] = $tokenData['user_id'];
            $_SESSION['user_type'] = $tokenData['user_type'];
            return $tokenData['user_id'];
        }
    }

    if (isset($_SESSION['user_id']) && isset($_SESSION['user_type'])) {
        return $_SESSION['user_id'];
    }

    jsonResponse(['error' => 'Unauthorized'], 401);
}

// Every action in this file manages licensee accounts (identity, billing,
// app flags, passwords), so it is admin-only. Licensees edit their own
// profile through secure_auth.php, never here. Before this guard any licensee
// token could list all licensees and flip their billing / app flags.
function requireAdmin() {
    $userId = requireAuth();
    if (($_SESSION['user_type'] ?? '') !== 'admin') {
        jsonResponse(['error' => 'Forbidden'], 403);
    }
    return $userId;
}

function formatClientData($client) {
    if (!$client) return $client;

    // Never send the password hash to the browser.
    unset($client['password_hash']);

    if (isset($client['billing_up_to_date'])) {
        $client['billing_up_to_date'] = (bool)$client['billing_up_to_date'];
    }
    if (array_key_exists('devices_disabled', $client)) {
        $client['devices_disabled'] = (bool)$client['devices_disabled'];
    }
    if (isset($client['billing_grace_days'])) {
        $client['billing_grace_days'] = (int)$client['billing_grace_days'];
    }
    if (isset($client['billing_reprieve_days'])) {
        $client['billing_reprieve_days'] = (int)$client['billing_reprieve_days'];
    }
    // Per-app provisioning + billing flags (project_client_app_section).
    if (array_key_exists('playground_enabled', $client)) {
        $client['playground_enabled'] = (bool)$client['playground_enabled'];
    }
    if (array_key_exists('go_enabled', $client)) {
        $client['go_enabled'] = (bool)$client['go_enabled'];
    }
    if (array_key_exists('go_subscription_active', $client)) {
        $client['go_subscription_active'] = (bool)$client['go_subscription_active'];
    }
    if (array_key_exists('spot_enabled', $client)) {
        $client['spot_enabled'] = (bool)$client['spot_enabled'];
    }
    if (array_key_exists('spot_billing_ok', $client)) {
        $client['spot_billing_ok'] = (bool)$client['spot_billing_ok'];
    }
    if (isset($client['go_billing_grace_days'])) {
        $client['go_billing_grace_days'] = (int)$client['go_billing_grace_days'];
    }
    if (isset($client['spot_billing_grace_days'])) {
        $client['spot_billing_grace_days'] = (int)$client['spot_billing_grace_days'];
    }
    // "Use my logo on reports" (project_report_layouts_editor_labels).
    if (array_key_exists('report_use_brand_logo', $client)) {
        $client['report_use_brand_logo'] = (bool)$client['report_use_brand_logo'];
    }
    // Per-client statistics flags (add_client_stats_flags.sql) + e-mail export
    // exclusion (add_client_email_export_excluded.sql).
    foreach (['stats_excluded_global', 'stats_disabled', 'sees_draft_languages', 'email_export_excluded'] as $flag) {
        if (array_key_exists($flag, $client)) {
            $client[$flag] = (bool)$client[$flag];
        }
    }

    return $client;
}

// The client UI language is constrained to the studio/playground chrome set.
// Anything else collapses to the default so a bad value can never strand a
// client on an untranslated surface. Design: project_client_language.
const CLIENT_LANGUAGES = ['fr', 'en', 'es'];
function sanitizeLanguage($value) {
    return in_array($value, CLIENT_LANGUAGES, true) ? $value : 'fr';
}

// The app-update channel a client (and, unless overridden, its devices) pulls
// builds from. A bad value collapses to 'stable' so a typo can never strand a
// client on a non-existent track. Design: project_client_tester_update_channel.
const UPDATE_CHANNELS = ['stable', 'test'];
function sanitizeChannel($value) {
    return in_array($value, UPDATE_CHANNELS, true) ? $value : 'stable';
}

try {
    $db = Database::getInstance();
    $action = $_GET['action'] ?? '';

    switch ($action) {
        case 'list':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'list', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();

            $clients = $db->fetchAll(
                'SELECT * FROM clients ORDER BY created_at DESC'
            );

            $clients = array_map('formatClientData', $clients);

            // Highest Playground version among each licensee's devices. Compared
            // with version_compare, not SQL MAX: as strings "1.1.99" > "1.1.180".
            $highest = [];
            $deviceRows = $db->fetchAll(
                "SELECT client_id, playground_version FROM devices WHERE playground_version <> ''"
            );
            foreach ($deviceRows as $row) {
                $cid = (string)$row['client_id'];
                $v = trim((string)$row['playground_version']);
                if ($v === '') continue;
                if (!isset($highest[$cid]) || version_compare($v, $highest[$cid], '>')) {
                    $highest[$cid] = $v;
                }
            }
            foreach ($clients as &$c) {
                $c['highest_device_version'] = $highest[(string)$c['id']] ?? null;
            }
            unset($c);

            $response = ['data' => $clients];
            Logger::log('clients', 'GET', 'list', $userId, [], $response, 200);
            jsonResponse($response);
            break;

        case 'get':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'get', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();

            $id = $_GET['id'] ?? '';
            if (empty($id)) {
                $response = ['error' => 'Client ID is required'];
                Logger::log('clients', 'GET', 'get', $userId, ['id' => ''], $response, 400);
                jsonResponse($response, 400);
            }

            $client = $db->fetch(
                'SELECT * FROM clients WHERE id = ?',
                [$id]
            );

            if (!$client) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'GET', 'get', $userId, ['id' => $id], $response, 404);
                jsonResponse($response, 404);
            }

            $client = formatClientData($client);

            $response = ['data' => $client];
            Logger::log('clients', 'GET', 'get', $userId, ['id' => $id], $response, 200);
            jsonResponse($response);
            break;

        case 'create':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'create', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();
            $data = getRequestData();

            $requiredFields = ['email', 'name'];
            foreach ($requiredFields as $field) {
                if (empty($data[$field])) {
                    $response = ['error' => ucfirst($field) . ' is required'];
                    Logger::log('clients', 'POST', 'create', $userId, $data, $response, 400);
                    jsonResponse($response, 400);
                }
            }

            // D-052: a licensee with no app at all could not use anything.
            if (array_key_exists('playground_enabled', $data)
                && empty($data['playground_enabled']) && empty($data['go_enabled']) && empty($data['spot_enabled'])) {
                $response = ['error' => 'Choisissez au moins une application'];
                Logger::log('clients', 'POST', 'create', $userId, $data, $response, 400);
                jsonResponse($response, 400);
            }

            $existingClient = $db->fetch(
                'SELECT id FROM clients WHERE email = ?',
                [$data['email']]
            );

            if ($existingClient) {
                $response = ['error' => 'A client with this email already exists'];
                Logger::log('clients', 'POST', 'create', $userId, $data, $response, 400);
                jsonResponse($response, 400);
            }

            $fields = [
                'email' => $data['email'],
                'name' => $data['name'],
                'company' => $data['company'] ?? null,
                'phone' => $data['phone'] ?? null,
                'notes' => $data['notes'] ?? null,
                'avatar_url' => $data['avatar_url'] ?? null,
                // Single licence type: every client is premium (whole published
                // product catalogue). GO / Spot are granted separately.
                'license_type' => 'premium',
                'billing_up_to_date' => (isset($data['billing_up_to_date']) ? $data['billing_up_to_date'] : true) ? 1 : 0,
                // GO billing starts "Up to date" like Spot (spot_billing_ok DEFAULT 1).
                // Explicit so it holds even before set_clients_go_billing_default_ok.sql
                // flips the DB default.
                'go_subscription_active' => 1,
                // D-052: the admin picks the apps at creation (Tag Hunter classique =
                // Playground, GO, SPOT, any mix). Absent keys keep the old defaults
                // (Playground on, GO / SPOT off) for callers that don't send them.
                'playground_enabled' => (array_key_exists('playground_enabled', $data) ? !empty($data['playground_enabled']) : true) ? 1 : 0,
                'go_enabled' => !empty($data['go_enabled']) ? 1 : 0,
                'spot_enabled' => !empty($data['spot_enabled']) ? 1 : 0,
                'language' => sanitizeLanguage($data['language'] ?? 'fr'),
                'update_channel' => sanitizeChannel($data['update_channel'] ?? 'stable'),
                'created_by' => $userId,
            ];

            // Hash password if provided
            if (!empty($data['password'])) {
                $fields['password_hash'] = password_hash($data['password'], PASSWORD_DEFAULT);
            }

            $placeholders = array_fill(0, count($fields), '?');
            $columns = implode(', ', array_keys($fields));
            $values = array_values($fields);

            $sql = "INSERT INTO clients ($columns) VALUES (" . implode(', ', $placeholders) . ")";
            $clientId = $db->execute($sql, $values);

            // Issue an offline PIN-recovery pool for the new client so their
            // devices sync codes from day one. Best-effort: a failure here must
            // never block client creation (it self-heals on first pool view).
            try {
                RecoveryCodes::ensureForClient($db, (int)$clientId);
            } catch (Exception $e) {
                error_log('[clients.create] recovery codes provisioning failed: ' . $e->getMessage());
            }

            $client = $db->fetch(
                'SELECT * FROM clients WHERE id = ?',
                [$clientId]
            );

            $client = formatClientData($client);

            $response = ['data' => $client];
            Logger::log('clients', 'POST', 'create', $userId, $data, $response, 200);
            jsonResponse($response);
            break;

        case 'update':
            if ($_SERVER['REQUEST_METHOD'] !== 'PUT') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'update', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();
            $data = getRequestData();

            $id = $data['id'] ?? '';
            if (empty($id)) {
                $response = ['error' => 'Client ID is required'];
                Logger::log('clients', 'PUT', 'update', $userId, $data, $response, 400);
                jsonResponse($response, 400);
            }

            $existingClient = $db->fetch(
                'SELECT id, billing_up_to_date, billing_overdue_since,
                        go_subscription_active, go_billing_overdue_since,
                        spot_billing_ok, spot_billing_overdue_since
                 FROM clients WHERE id = ?',
                [$id]
            );

            if (!$existingClient) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'PUT', 'update', $userId, $data, $response, 404);
                jsonResponse($response, 404);
            }

            $updates = [];
            $values = [];

            // devices_disabled (emergency hard switch) + the two billing-clock
            // tunables are admin-editable; billing_overdue_since is NOT - the
            // server stamps/clears it from the billing_up_to_date transition
            // below so the overdue clock can't be back-dated from the client.
            // Design: project_client_device_lock.
            // go_subscription_valid_until is retired (project_client_app_section):
            // GO billing is now the same overdue_since + grace clock as the other
            // apps, so the explicit expiry date is no longer read or written.
            // playground_enabled / spot_* are the per-app provisioning + billing
            // columns added by add_client_app_columns.sql.
            $allowedFields = ['email', 'name', 'company', 'phone', 'notes', 'avatar_url', 'billing_up_to_date', 'language', 'update_channel', 'playground_version', 'creator_version', 'playground_enabled', 'max_devices', 'go_enabled', 'go_subscription_active', 'go_billing_grace_days', 'spot_enabled', 'spot_billing_ok', 'spot_billing_grace_days', 'devices_disabled', 'billing_grace_days', 'billing_reprieve_days', 'report_use_brand_logo'];
            foreach ($allowedFields as $field) {
                if (array_key_exists($field, $data)) {
                    $updates[] = "$field = ?";
                    $value = $data[$field];
                    if ($field === 'billing_up_to_date') {
                        $value = $value ? 1 : 0;
                    } elseif ($field === 'language') {
                        $value = sanitizeLanguage($value);
                    } elseif ($field === 'update_channel') {
                        $value = sanitizeChannel($value);
                    } elseif (in_array($field, ['go_enabled', 'go_subscription_active', 'playground_enabled', 'spot_enabled', 'spot_billing_ok'], true)) {
                        // Per-app capability / billing-ok / portal-scope flags (booleans).
                        $value = $value ? 1 : 0;
                    } elseif ($field === 'devices_disabled' || $field === 'report_use_brand_logo') {
                        $value = $value ? 1 : 0;
                    } elseif (in_array($field, ['billing_grace_days', 'billing_reprieve_days', 'go_billing_grace_days', 'spot_billing_grace_days'], true)) {
                        // Whole non-negative days; clamp so a bad value can't
                        // produce a never-locks / never-reprieves window.
                        $value = max(0, (int)$value);
                    } elseif ($field === 'max_devices') {
                        // Per-client Playground device cap. Floor at 1 so a client
                        // can always run at least one device; to fully block use
                        // playground_enabled / devices_disabled instead.
                        $value = max(1, (int)$value);
                    }
                    $values[] = $value;
                }
            }

            // Statistics flags are admin-only: a client must not be able to opt
            // itself out of recording / the global stats. Silently ignored for
            // a client token (same payload shape, no error).
            if (($_SESSION['user_type'] ?? '') === 'admin') {
                // sees_draft_languages: tester flag - this client also gets the
                // scenario languages an admin has not validated yet.
                // email_export_excluded: left out of Licenciés > Exporter les e-mails.
                foreach (['stats_excluded_global', 'stats_disabled', 'sees_draft_languages', 'email_export_excluded'] as $flag) {
                    if (array_key_exists($flag, $data)) {
                        $updates[] = "$flag = ?";
                        $values[] = $data[$flag] ? 1 : 0;
                    }
                }
            }

            // Per-app billing-overdue clocks: stamp {app}_overdue_since when the
            // billing-ok flag flips Current -> Overdue, clear it on Overdue ->
            // Current. Only acts on an actual transition so re-saving an
            // already-overdue client never resets (and thus extends) the
            // countdown. Playground uses billing_up_to_date/billing_overdue_since;
            // GO uses go_subscription_active/go_billing_overdue_since; Spot uses
            // spot_billing_ok/spot_billing_overdue_since. (project_client_app_section)
            $billingClocks = [
                ['flag' => 'billing_up_to_date',     'since' => 'billing_overdue_since'],
                ['flag' => 'go_subscription_active', 'since' => 'go_billing_overdue_since'],
                ['flag' => 'spot_billing_ok',        'since' => 'spot_billing_overdue_since'],
            ];
            foreach ($billingClocks as $clock) {
                if (array_key_exists($clock['flag'], $data)) {
                    $wasOk = (bool)$existingClient[$clock['flag']];
                    $nowOk = (bool)$data[$clock['flag']];
                    if ($wasOk && !$nowOk && empty($existingClient[$clock['since']])) {
                        $updates[] = "{$clock['since']} = NOW()";
                    } elseif (!$wasOk && $nowOk) {
                        $updates[] = "{$clock['since']} = NULL";
                    }
                }
            }

            if (empty($updates)) {
                $response = ['error' => 'No fields to update'];
                Logger::log('clients', 'PUT', 'update', $userId, $data, $response, 400);
                jsonResponse($response, 400);
            }

            $values[] = $id;
            $sql = "UPDATE clients SET " . implode(', ', $updates) . " WHERE id = ?";
            $db->execute($sql, $values);

            $client = $db->fetch(
                'SELECT * FROM clients WHERE id = ?',
                [$id]
            );

            $client = formatClientData($client);

            $response = ['data' => $client];
            Logger::log('clients', 'PUT', 'update', $userId, $data, $response, 200);
            jsonResponse($response);
            break;

        // Admin: wipe every recorded game statistic of one client (the
        // game_summaries rows behind the Statistics pages + the raw
        // game_launches telemetry). Irreversible. Games the playground has not
        // pushed yet will still arrive afterwards unless stats_disabled is set.
        case 'reset_stats':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $userId = requireAuth();
            if (($_SESSION['user_type'] ?? '') !== 'admin') {
                $response = ['error' => 'Admin access required'];
                Logger::log('clients', 'POST', 'reset_stats', $userId, [], $response, 403);
                jsonResponse($response, 403);
            }

            $data = getRequestData();
            $clientId = (int)($data['client_id'] ?? 0);
            if ($clientId <= 0 || !$db->fetch('SELECT id FROM clients WHERE id = ?', [$clientId])) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'POST', 'reset_stats', $userId, $data, $response, 404);
                jsonResponse($response, 404);
            }

            $deletedSummaries = $db->query('DELETE FROM game_summaries WHERE client_id = ?', [$clientId])->rowCount();
            $deletedLaunches = $db->query('DELETE FROM game_launches WHERE client_id = ?', [$clientId])->rowCount();

            $response = [
                'success' => true,
                'deleted_games' => $deletedSummaries,
                'deleted_launches' => $deletedLaunches,
            ];
            Logger::log('clients', 'POST', 'reset_stats', $userId, $data, $response, 200);
            jsonResponse($response);
            break;

        // Admin one-click: flip every client to the single (premium) licence.
        // Same effect as database/set_clients_license_premium.sql, without
        // waiting for a migration run. Design: project_premium_client_grant_blind_spot.
        case 'set_all_premium':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $userId = requireAuth();
            if (($_SESSION['user_type'] ?? '') !== 'admin') {
                $response = ['error' => 'Admin access required'];
                Logger::log('clients', 'POST', 'set_all_premium', $userId, [], $response, 403);
                jsonResponse($response, 403);
            }

            $updated = $db->query(
                "UPDATE clients SET license_type = 'premium'
                  WHERE license_type IS NULL OR license_type <> 'premium'"
            )->rowCount();
            $total = (int)($db->fetch('SELECT COUNT(*) AS n FROM clients')['n'] ?? 0);

            $response = [
                'success' => true,
                'updated' => $updated,
                'total' => $total,
            ];
            Logger::log('clients', 'POST', 'set_all_premium', $userId, [], $response, 200);
            jsonResponse($response);
            break;

        case 'delete':
            if ($_SERVER['REQUEST_METHOD'] !== 'DELETE') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'delete', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();

            $id = $_GET['id'] ?? '';
            if (empty($id)) {
                $response = ['error' => 'Client ID is required'];
                Logger::log('clients', 'DELETE', 'delete', $userId, ['id' => ''], $response, 400);
                jsonResponse($response, 400);
            }

            $existingClient = $db->fetch(
                'SELECT id FROM clients WHERE id = ?',
                [$id]
            );

            if (!$existingClient) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'DELETE', 'delete', $userId, ['id' => $id], $response, 404);
                jsonResponse($response, 404);
            }

            $db->execute(
                'DELETE FROM clients WHERE id = ?',
                [$id]
            );

            // D-063: the licensee's private resources (rows go with the FK
            // cascade; their files live in backend/storage/resources/private/<id>).
            $privateDir = __DIR__ . '/../storage/resources/private/' . (int)$id;
            if (is_dir($privateDir)) {
                foreach (glob($privateDir . '/*') ?: [] as $f) {
                    if (is_file($f)) @unlink($f);
                }
                @rmdir($privateDir);
            }

            $response = ['message' => 'Client deleted successfully'];
            Logger::log('clients', 'DELETE', 'delete', $userId, ['id' => $id], $response, 200);
            jsonResponse($response);
            break;

        case 'upload_avatar':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'upload_avatar', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();

            $clientId = $_POST['client_id'] ?? '';
            if (empty($clientId)) {
                $response = ['error' => 'Client ID is required'];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, [], $response, 400);
                jsonResponse($response, 400);
            }

            $existingClient = $db->fetch(
                'SELECT id, avatar_url FROM clients WHERE id = ?',
                [$clientId]
            );

            if (!$existingClient) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 404);
                jsonResponse($response, 404);
            }

            if (!isset($_FILES['avatar']) || $_FILES['avatar']['error'] !== UPLOAD_ERR_OK) {
                $errorMsg = isset($_FILES['avatar']) ? 'Upload error: ' . $_FILES['avatar']['error'] : 'No file uploaded';
                $response = ['error' => $errorMsg];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 400);
                jsonResponse($response, 400);
            }

            $file = $_FILES['avatar'];

            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mimeType = finfo_file($finfo, $file['tmp_name']);
            finfo_close($finfo);

            $allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
            if (!in_array($mimeType, $allowedTypes)) {
                $response = ['error' => 'Only image files are allowed (JPEG, PNG, GIF, WebP)'];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 400);
                jsonResponse($response, 400);
            }

            if ($file['size'] > 2 * 1024 * 1024) {
                $response = ['error' => 'Image must be smaller than 2MB'];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 400);
                jsonResponse($response, 400);
            }

            $uploadDir = __DIR__ . '/../../media/avatars/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }

            if ($existingClient['avatar_url']) {
                $oldPath = __DIR__ . '/../../' . ltrim(parse_url($existingClient['avatar_url'], PHP_URL_PATH), '/');
                if (file_exists($oldPath) && is_file($oldPath)) {
                    unlink($oldPath);
                }
            }

            $fileExtension = pathinfo($file['name'], PATHINFO_EXTENSION);
            $uniqueName = 'client_' . $clientId . '_' . uniqid() . '.' . $fileExtension;
            $uploadPath = $uploadDir . $uniqueName;

            if (!move_uploaded_file($file['tmp_name'], $uploadPath)) {
                $response = ['error' => 'Failed to upload file'];
                Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 500);
                jsonResponse($response, 500);
            }

            $avatarUrl = '/media/avatars/' . $uniqueName;

            $db->execute(
                'UPDATE clients SET avatar_url = ? WHERE id = ?',
                [$avatarUrl, $clientId]
            );

            $client = $db->fetch(
                'SELECT * FROM clients WHERE id = ?',
                [$clientId]
            );

            $client = formatClientData($client);

            $response = ['data' => $client];
            Logger::log('clients', 'POST', 'upload_avatar', $userId, ['client_id' => $clientId], $response, 200);
            jsonResponse($response);
            break;

        case 'change_password':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'change_password', $_SESSION['user_id'] ?? null, [], $response, 405);
                jsonResponse($response, 405);
            }

            $userId = requireAdmin();
            $data = getRequestData();

            $clientId = $data['client_id'] ?? '';
            $newPassword = $data['new_password'] ?? '';

            if (empty($clientId)) {
                $response = ['error' => 'Client ID is required'];
                Logger::log('clients', 'POST', 'change_password', $userId, ['client_id' => ''], $response, 400);
                jsonResponse($response, 400);
            }

            if (empty($newPassword)) {
                $response = ['error' => 'New password is required'];
                Logger::log('clients', 'POST', 'change_password', $userId, ['client_id' => $clientId], $response, 400);
                jsonResponse($response, 400);
            }

            if (strlen($newPassword) < 8) {
                $response = ['error' => 'Password must be at least 8 characters long'];
                Logger::log('clients', 'POST', 'change_password', $userId, ['client_id' => $clientId], $response, 400);
                jsonResponse($response, 400);
            }

            $existingClient = $db->fetch(
                'SELECT id FROM clients WHERE id = ?',
                [$clientId]
            );

            if (!$existingClient) {
                $response = ['error' => 'Client not found'];
                Logger::log('clients', 'POST', 'change_password', $userId, ['client_id' => $clientId], $response, 404);
                jsonResponse($response, 404);
            }

            $passwordHash = password_hash($newPassword, PASSWORD_DEFAULT);

            $db->execute(
                'UPDATE clients SET password_hash = ? WHERE id = ?',
                [$passwordHash, $clientId]
            );

            $response = ['message' => 'Password changed successfully'];
            Logger::log('clients', 'POST', 'change_password', $userId, ['client_id' => $clientId], $response, 200);
            jsonResponse($response);
            break;

        case 'creator_list':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                $response = ['error' => 'Method not allowed'];
                Logger::log('clients', $_SERVER['REQUEST_METHOD'], 'creator_list', null, [], $response, 405, 'creator');
                jsonResponse($response, 405);
            }

            // Admin token required. This used to trust an `email` query
            // parameter alone, so anyone who knew an admin address could read
            // every licensee record. The parameter is still accepted (old
            // callers send it) but is no longer used for authorisation.
            $adminId = requireAdmin();
            $email = $_GET['email'] ?? '';
            $admin = ['id' => $adminId];

            $clients = $db->fetchAll(
                'SELECT * FROM clients ORDER BY created_at DESC'
            );

            $clients = array_map('formatClientData', $clients);

            $response = [
                'success' => true,
                'data' => $clients,
                'message' => 'Clients retrieved successfully'
            ];
            Logger::log('clients', 'GET', 'creator_list', $admin['id'], ['email' => $email], $response, 200, 'creator');
            jsonResponse($response);
            break;

        default:
            $response = ['error' => 'Invalid action'];
            Logger::log('clients', $_SERVER['REQUEST_METHOD'], $action, $_SESSION['user_id'] ?? null, [], $response, 400);
            jsonResponse($response, 400);
    }
} catch (Exception $e) {
    $response = ['error' => 'Server error: ' . $e->getMessage()];
    Logger::log('clients', $_SERVER['REQUEST_METHOD'], $action ?? 'unknown', $_SESSION['user_id'] ?? null, [], $response, 500);
    jsonResponse($response, 500);
}
