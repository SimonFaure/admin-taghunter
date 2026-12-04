<?php

// Applies the GO/Spot access-control migration (client_scenarios.access_mode +
// access_secret, go_access_codes, go_trusted_devices). Idempotent + guarded -
// safe to re-run. CLI equivalent of pasting database/add_go_access_control.sql
// into phpMyAdmin (run BEFORE deploying go.php: its `load` action reads the new
// columns). See project_go_spot_access_codes.

require_once __DIR__ . '/database/Database.php';

try {
    $db = Database::getInstance();
    $pdo = $db->getConnection();

    echo "Applying GO/Spot access control migration (idempotent)...\n";

    $sql = file_get_contents(__DIR__ . '/database/add_go_access_control.sql');
    $pdo->exec($sql);

    echo "Migration applied successfully!\n";

    $cols = array_column($db->fetchAll('DESCRIBE client_scenarios'), 'Field');
    foreach (['access_mode', 'access_secret'] as $c) {
        echo "  client_scenarios.$c: " . (in_array($c, $cols, true) ? 'ok' : 'MISSING') . "\n";
    }
    foreach (['go_access_codes', 'go_trusted_devices'] as $t) {
        $found = $db->fetch(
            'SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
            [$t]
        );
        echo "  $t: " . ($found ? 'ok' : 'MISSING') . "\n";
    }
} catch (Exception $e) {
    echo "Error: " . $e->getMessage() . "\n";
    exit(1);
}
