<?php

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

header('Content-Type: application/json');
session_start();
// This endpoint only READS the session. Release its lock straight away so the
// browser's parallel requests do not queue behind one another (a slow save or
// hash recompute used to hold every other call - retours sept. 2026 #42).
session_write_close();

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/AdminSession.php';

// Admin only: an admin token, or a session typed 'admin' (see AdminSession).
if (AdminSession::adminId() === null) {
    http_response_code(401);
    echo json_encode(['error' => 'Unauthorized']);
    exit;
}

try {
    $config = require __DIR__ . '/../config/database.php';
    $db = Database::getInstance()->getConnection();

    $serverVersion = $db->getAttribute(PDO::ATTR_SERVER_VERSION);
    $serverInfo = $db->getAttribute(PDO::ATTR_CONNECTION_STATUS);

    echo json_encode([
        'success' => true,
        'data' => [
            'host' => $config['host'],
            'port' => (int)$config['port'],
            'database' => $config['database'],
            'charset' => $config['charset'],
            'server_version' => $serverVersion,
            'connection_status' => $serverInfo,
        ],
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
    ]);
}
