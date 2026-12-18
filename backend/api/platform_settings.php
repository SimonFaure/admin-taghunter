<?php
// Platform-wide settings (table platform_settings, add_platform_settings.sql).
//
//   GET  support        any signed-in user (licensee or admin): {email, phone}
//                       for the D-060 "Contact et support" block
//   POST support_save   admin: {email, phone}

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

ini_set('display_errors', '0');

session_start();
session_write_close();

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/TokenManager.php';
require_once __DIR__ . '/../utils/AdminSession.php';
require_once __DIR__ . '/../utils/Logger.php';

function psJson($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

/** True for a valid token of any kind, or an admin session. */
function psSignedIn($db): bool {
    $header = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    $header = preg_replace('/^Bearer\s+/i', '', trim((string)$header));
    if ($header !== '' && TokenManager::validateToken($db, $header)) return true;
    return AdminSession::adminId($db) !== null;
}

function psGet($db, string $name, string $default = ''): string {
    $row = $db->fetch('SELECT value FROM platform_settings WHERE name = ?', [$name]);
    return $row && $row['value'] !== null ? (string)$row['value'] : $default;
}

function psSet($db, string $name, string $value, ?int $by): void {
    $db->execute(
        'INSERT INTO platform_settings (name, value, updated_by) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE value = VALUES(value), updated_by = VALUES(updated_by)',
        [$name, $value, $by]
    );
}

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

try {
    $db = Database::getInstance();
    $action = $_GET['action'] ?? '';

    switch ($action) {
        case 'support':
            if (!psSignedIn($db)) psJson(['error' => 'Unauthorized'], 401);
            psJson(['data' => [
                'email' => psGet($db, 'support_email', 'support@taghunter.fr'),
                'phone' => psGet($db, 'support_phone', ''),
            ]]);
            break;

        case 'support_save':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') psJson(['error' => 'Method not allowed'], 405);
            $adminId = AdminSession::adminId($db);
            if ($adminId === null) psJson(['error' => 'Forbidden'], 403);
            $data = json_decode(file_get_contents('php://input'), true) ?: [];
            $email = trim((string)($data['email'] ?? ''));
            $phone = trim((string)($data['phone'] ?? ''));
            if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                psJson(['error' => 'Adresse e-mail invalide'], 400);
            }
            if (mb_strlen($phone) > 40 || ($phone !== '' && !preg_match('/^[0-9+().\s-]+$/', $phone))) {
                psJson(['error' => 'Numéro de téléphone invalide'], 400);
            }
            psSet($db, 'support_email', $email, $adminId);
            psSet($db, 'support_phone', $phone, $adminId);
            Logger::log('platform_settings', 'POST', 'support_save', $adminId, ['email' => $email, 'phone' => $phone], ['ok' => true], 200);
            psJson(['ok' => true, 'data' => ['email' => $email, 'phone' => $phone]]);
            break;

        default:
            psJson(['error' => 'Unknown action'], 400);
    }
} catch (Throwable $e) {
    error_log('platform_settings: ' . $e->getMessage());
    psJson(['error' => 'Server error'], 500);
}
