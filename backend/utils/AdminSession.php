<?php
/**
 * One rule for "is this request from a Studio admin?".
 *
 * The PHP session is shared by every endpoint, and several of them
 * (scenarios.php, clients.php, scenario_import*.php, media.php) copy the
 * caller's token into it, licensee tokens included. Client ids and admin ids
 * overlap (client 12 and admin 12 are different people), so "the session has a
 * user_id" or "that user_id exists in admin_users" says nothing about being an
 * admin. Endpoints that trusted either let a licensee act as an admin.
 *
 * Admin  = the request carries a valid ADMIN token, or carries no valid token
 *          and its session is explicitly typed 'admin'.
 * A valid non-admin token is never upgraded by the session.
 */

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/TokenManager.php';

final class AdminSession {
    /** The admin's id, or null when the request is not from an admin. */
    public static function adminId($db = null): ?int {
        $header = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        $header = preg_replace('/^Bearer\s+/i', '', trim((string)$header));
        if ($header !== '') {
            $tokenData = TokenManager::validateToken($db ?? Database::getInstance(), $header);
            if ($tokenData) {
                return ($tokenData['user_type'] ?? '') === 'admin' ? (int)$tokenData['user_id'] : null;
            }
        }
        if (isset($_SESSION['user_id']) && ($_SESSION['user_type'] ?? '') === 'admin') {
            return (int)$_SESSION['user_id'];
        }
        return null;
    }
}
