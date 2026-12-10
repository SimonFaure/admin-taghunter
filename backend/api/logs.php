<?php

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

header('Content-Type: application/json');
session_start();
// This endpoint only READS the session. Release its lock straight away so the
// browser's parallel requests do not queue behind one another (a slow save or
// hash recompute used to hold every other call - retours sept. 2026 #42).
session_write_close();

require_once __DIR__ . '/../utils/Logger.php';

function jsonResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data);
    exit;
}

require_once __DIR__ . '/../utils/AdminSession.php';

// Admin only: an admin token, or a session typed 'admin' (see AdminSession).
function requireAuth() {
    if (AdminSession::adminId() === null) {
        jsonResponse(['error' => 'Unauthorized'], 401);
    }
}

try {
    requireAuth();

    $action = $_GET['action'] ?? 'list';

    switch ($action) {
        case 'list':
            if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 100;
            $offset = isset($_GET['offset']) ? (int)$_GET['offset'] : 0;

            $logs = Logger::getLogs($limit, $offset);
            $total = Logger::getLogCount();

            jsonResponse([
                'logs' => $logs,
                'total' => $total,
                'limit' => $limit,
                'offset' => $offset
            ]);
            break;

        case 'clear':
            if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
                jsonResponse(['error' => 'Method not allowed'], 405);
            }

            Logger::clearLogs();
            jsonResponse([
                'success' => true,
                'message' => 'Logs cleared successfully'
            ]);
            break;

        default:
            jsonResponse(['error' => 'Invalid action. Available actions: list, clear'], 400);
    }
} catch (Exception $e) {
    jsonResponse(['error' => 'Server error: ' . $e->getMessage()], 500);
}
