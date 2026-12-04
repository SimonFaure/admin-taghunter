<?php
// Telemetry ingest endpoint. Receives batched, non-blocking events from the
// Playground outbox: device heartbeats, error reports, and (future) game-launch
// stats. Every event carries a client-generated event_uuid for idempotency, so
// the outbox can safely retry after a mid-response network drop.
//
// Wire shape:
//   POST /telemetry.php?action=ingest
//   Bearer auth via PlaygroundAuth::requirePlaygroundClient.
//   Body: {
//     events: [
//       {
//         event_uuid: "<uuid v4>",
//         event_type: "heartbeat" | "error" | "launch" | "game_summary" | "recovery_code_used"
//                   | "sync_item_failed" | "sync_item_resolved" | "bug_report" | "customer_upsert"
//                   | "game_results",
//         occurred_at: "<ISO 8601>",
//         payload: {...event-type-specific...}
//       },
//       ...up to 50
//     ]
//   }
//   Response: { results: [ { event_uuid, status: "ok"|"rejected" }, ... ] }
//
// "rejected" = malformed / unknown event_type; client should drop the row
// (retrying won't help). "ok" = persisted or idempotent no-op.

require_once __DIR__ . '/../utils/cors.php';
require_once __DIR__ . '/../utils/SecurityHeaders.php';
require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/PlaygroundAuth.php';
require_once __DIR__ . '/../utils/DeviceManager.php';
require_once __DIR__ . '/../utils/LicenseeCustomers.php';
require_once __DIR__ . '/../utils/EventsCheckin.php';

SecurityHeaders::setHeaders();
setCorsHeaders();

header('Content-Type: application/json');

const MAX_EVENTS_PER_BATCH = 50;
const MAX_PAYLOAD_BYTES = 1048576; // 1 MiB upper bound per request

function getRequestData(): array {
    return json_decode(file_get_contents('php://input'), true) ?? [];
}

function eventStatus(string $uuid, string $status): array {
    return ['event_uuid' => $uuid, 'status' => $status];
}

function ingestHeartbeat(object $db, int $clientId, ?int $authDeviceId, array $payload): bool {
    $deviceUniq = trim((string)($payload['device_uniq'] ?? ''));
    if ($deviceUniq === '') {
        return false;
    }

    DeviceManager::findOrCreate($db, $clientId, $deviceUniq, [
        'device_label' => $payload['device_label'] ?? null,
        'os' => $payload['os'] ?? null,
        'os_version' => $payload['os_version'] ?? null,
        'app_version' => $payload['app_version'] ?? null,
        // Device role flag (manage-only). Only honoured when the heartbeat
        // actually carries it, so older clients don't reset it to false.
        'operator_only' => array_key_exists('operator_only', $payload)
            ? (bool)$payload['operator_only']
            : null,
        // Active recovery-code reprieve deadline (device-lock). Passed through
        // only when carried; an explicit null clears a lapsed reprieve. Design:
        // project_client_device_lock.
    ] + (array_key_exists('billing_reprieve_until', $payload)
        ? ['billing_reprieve_until' => $payload['billing_reprieve_until']]
        : []));

    return true;
}

function ingestError(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    string $eventUuid,
    string $occurredAt,
    array $payload
): bool {
    $fingerprint = trim((string)($payload['fingerprint_hash'] ?? ''));
    $message = (string)($payload['error_message'] ?? '');
    if ($fingerprint === '' || $message === '') {
        return false;
    }

    // Hash must be sha256 hex (64 chars). Reject anything else so the index column
    // stays clean.
    if (strlen($fingerprint) !== 64 || !ctype_xdigit($fingerprint)) {
        return false;
    }

    $stack = $payload['stack_trace'] ?? null;
    $count = max(1, (int)($payload['occurrence_count'] ?? 1));
    $firstSeen = $payload['first_seen_at'] ?? $occurredAt;
    $lastSeen = $payload['last_seen_at'] ?? $occurredAt;
    $appVersion = $payload['app_version'] ?? null;
    $context = $payload['context'] ?? null;

    // ON DUPLICATE KEY UPDATE keyed by event_uuid: retries from the outbox
    // collapse onto the same row, accumulating count + bumping last_seen.
    $db->execute(
        'INSERT INTO error_reports
           (event_uuid, client_id, device_id, app_version, fingerprint_hash,
            error_message, stack_trace, occurrence_count, first_seen_at,
            last_seen_at, context_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           occurrence_count = occurrence_count + VALUES(occurrence_count),
           last_seen_at = GREATEST(last_seen_at, VALUES(last_seen_at)),
           first_seen_at = LEAST(first_seen_at, VALUES(first_seen_at))',
        [
            $eventUuid,
            $clientId,
            $authDeviceId,
            $appVersion,
            $fingerprint,
            $message,
            $stack,
            $count,
            normalizeDatetime($firstSeen),
            normalizeDatetime($lastSeen),
            $context !== null ? json_encode($context) : null,
        ]
    );

    return true;
}

function ingestLaunch(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    string $eventUuid,
    array $payload
): bool {
    // INSERT IGNORE on the unique event_uuid: a duplicate from a retry collapses
    // silently. Schema is sized for the future stats feature; this endpoint
    // accepts launches now so the wire shape is locked.
    $db->execute(
        'INSERT IGNORE INTO game_launches
           (event_uuid, client_id, device_id, scenario_uniqid, duration_seconds,
            teams_count, started_at, ended_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
            $eventUuid,
            $clientId,
            $authDeviceId,
            $payload['scenario_uniqid'] ?? null,
            isset($payload['duration_seconds']) ? (int)$payload['duration_seconds'] : null,
            isset($payload['teams_count']) ? (int)$payload['teams_count'] : null,
            normalizeDatetime($payload['started_at'] ?? null),
            normalizeDatetime($payload['ended_at'] ?? null),
        ]
    );

    return true;
}

function ingestGameSummary(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    array $payload
): bool {
    $summaryUuid = trim((string)($payload['summary_uuid'] ?? ''));
    $gameType = trim((string)($payload['game_type'] ?? ''));
    if ($summaryUuid === '' || strlen($summaryUuid) > 36 || $gameType === '') {
        return false;
    }

    $params = [
        $summaryUuid,
        $clientId,
        $authDeviceId,
        isset($payload['name']) ? (string)$payload['name'] : null,
        $gameType,
        $payload['scenario_uniqid'] ?? null,
        normalizeDatetime($payload['played_at'] ?? null),
        isset($payload['teams_launched']) && $payload['teams_launched'] !== null
            ? (int)$payload['teams_launched'] : null,
        (int)($payload['teams_played'] ?? 0),
        (int)($payload['players_played'] ?? 0),
    ];

    if (LicenseeCustomers::migrated()) {
        return ingestGameSummaryWithCustomer($db, $clientId, $summaryUuid, $payload, $params);
    }

    // Upsert keyed on summary_uuid (the playground's stable per-game id):
    // last-write-wins, so a post-game score edit that re-emits refreshes the
    // same row rather than duplicating it.
    $db->execute(
        'INSERT INTO game_summaries
           (summary_uuid, client_id, device_id, name, game_type, scenario_uniqid,
            played_at, teams_launched, teams_played, players_played)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           device_id = VALUES(device_id),
           name = VALUES(name),
           game_type = VALUES(game_type),
           scenario_uniqid = VALUES(scenario_uniqid),
           played_at = VALUES(played_at),
           teams_launched = VALUES(teams_launched),
           teams_played = VALUES(teams_played),
           players_played = VALUES(players_played)',
        $params
    );

    return true;
}

// game_summary upsert carrying the licensee-customer assignment
// (add_licensee_customers.sql). customer_assigned_at decides between this
// playground value and a studio edit: strictly newest wins. A payload without
// customer_assigned_at (older playgrounds) never touches the customer columns.
function ingestGameSummaryWithCustomer(object $db, int $clientId, string $summaryUuid, array $payload, array $params): bool {
    $assignedAt = LicenseeCustomers::isoToUtc($payload['customer_assigned_at'] ?? null);
    $customerId = null;
    if ($assignedAt !== null && ($payload['customer_id'] ?? null) !== null) {
        $customerId = LicenseeCustomers::resolveForIngest(
            $db, $clientId, (string)$payload['customer_id'], $payload['customer_name'] ?? null
        );
        if ($customerId === null) {
            // Unusable id (foreign / malformed): store the game, leave the customer alone.
            $assignedAt = null;
        }
    }

    $before = $db->fetch(
        'SELECT customer_id, played_at, scenario_uniqid FROM game_summaries WHERE summary_uuid = ?',
        [$summaryUuid]
    );

    // MySQL evaluates ON DUPLICATE KEY UPDATE assignments left to right and
    // later ones see earlier results: customer_assigned_at MUST be assigned
    // last so the two conditions before it compare against the old value.
    $newer = '(? IS NOT NULL AND (customer_assigned_at IS NULL OR ? > customer_assigned_at))';
    $db->execute(
        'INSERT INTO game_summaries
           (summary_uuid, client_id, device_id, name, game_type, scenario_uniqid,
            played_at, teams_launched, teams_played, players_played,
            customer_id, customer_assigned_at, customer_assigned_source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           device_id = VALUES(device_id),
           name = VALUES(name),
           game_type = VALUES(game_type),
           scenario_uniqid = VALUES(scenario_uniqid),
           played_at = VALUES(played_at),
           teams_launched = VALUES(teams_launched),
           teams_played = VALUES(teams_played),
           players_played = VALUES(players_played),
           customer_id = IF(' . $newer . ', ?, customer_id),
           customer_assigned_source = IF(' . $newer . ', \'playground\', customer_assigned_source),
           customer_assigned_at = IF(' . $newer . ', ?, customer_assigned_at)',
        array_merge($params, [
            $customerId, $assignedAt, $assignedAt !== null ? 'playground' : null,
            $assignedAt, $assignedAt, $customerId,
            $assignedAt, $assignedAt,
            $assignedAt, $assignedAt, $assignedAt,
        ])
    );

    // Devices' badges ("already played") follow the version counter.
    $after = $db->fetch('SELECT customer_id FROM game_summaries WHERE summary_uuid = ?', [$summaryUuid]);
    $changed = ($before['customer_id'] ?? null) !== ($after['customer_id'] ?? null)
        || ($after['customer_id'] !== null && (!$before
            || $before['played_at'] !== $params[6] || $before['scenario_uniqid'] !== $params[5]));
    if ($changed) {
        LicenseeCustomers::bumpVersion($db, $clientId);
    }
    return true;
}

// Every team's result of one ended game, for the Studio period rankings
// (add_playground_team_results.sql). payload: {summary_uuid, results_at (ISO UTC),
// victory: score|speed, teams: [{name, score, duration_s, finished, at (epoch s)}]}.
// Replaces all the rows of the game; an event older than the stored results is
// ignored. A game with no game_summaries row (statistics reset, or disabled when
// it was sent) is ignored too: it must not come back.
const MAX_GAME_RESULT_TEAMS = 300;

function ingestGameResults(object $db, int $clientId, array $payload): bool {
    $summaryUuid = trim((string)($payload['summary_uuid'] ?? ''));
    $resultsAt = LicenseeCustomers::isoToUtc($payload['results_at'] ?? null);
    $teams = $payload['teams'] ?? null;
    if ($summaryUuid === '' || strlen($summaryUuid) > 36 || $resultsAt === null || !is_array($teams)) {
        return false;
    }
    $victory = ($payload['victory'] ?? '') === 'speed' ? 'speed' : 'score';

    $db->begin();
    try {
        $game = $db->fetch(
            'SELECT id, results_at FROM game_summaries WHERE summary_uuid = ? AND client_id = ? FOR UPDATE',
            [$summaryUuid, $clientId]
        );
        if (!$game || ($game['results_at'] !== null && $game['results_at'] > $resultsAt)) {
            $db->commit();
            return true;
        }
        $gameId = (int)$game['id'];
        $db->execute('DELETE FROM playground_team_results WHERE game_summary_id = ?', [$gameId]);

        $values = [];
        $params = [];
        foreach (array_slice(array_values($teams), 0, MAX_GAME_RESULT_TEAMS) as $pos => $team) {
            if (!is_array($team)) continue;
            $at = (int)($team['at'] ?? 0);
            if ($at <= 0) continue;
            $duration = isset($team['duration_s']) ? (int)$team['duration_s'] : 0;
            $values[] = '(?, ?, ?, ?, ?, ?, ?)';
            array_push(
                $params,
                $gameId,
                $pos,
                mb_substr(trim((string)($team['name'] ?? '')), 0, 255),
                max(-2147483648, min(2147483647, (int)($team['score'] ?? 0))),
                $duration > 0 ? min($duration, 4294967295) : null,
                !empty($team['finished']) ? 1 : 0,
                // A device clock set in the future must not pin a team in "today".
                gmdate('Y-m-d H:i:s', min($at, time()))
            );
        }
        if ($values) {
            $db->execute(
                'INSERT INTO playground_team_results
                    (game_summary_id, pos, team_name, score, duration_s, finished, played_at)
                 VALUES ' . implode(', ', $values),
                $params
            );
        }
        $db->execute(
            'UPDATE game_summaries SET results_at = ?, results_victory = ?, updated_at = updated_at WHERE id = ?',
            [$resultsAt, $victory, $gameId]
        );
        $db->commit();
    } catch (Throwable $e) {
        $db->rollBack();
        throw $e;
    }
    return true;
}

// Event-day check-in from a device. payload: {client_uuid, booking_uuid,
// ticket_ids: int[]|null, action: in|undo, occurred_at}. Idempotent on
// client_uuid; for a ticket the action with the latest occurred_at wins.
function ingestEventCheckin(object $db, int $clientId, ?int $deviceId, array $payload): bool {
    if (!EventsCheckin::migrated($db)) return false;
    $uuid = (string)($payload['client_uuid'] ?? '');
    $bookingUuid = (string)($payload['booking_uuid'] ?? '');
    if (!preg_match(EventsTokens::UUID_RE, $uuid) || !preg_match(EventsTokens::UUID_RE, $bookingUuid)) return false;
    $b = $db->fetch('SELECT * FROM bookings WHERE uuid = ? AND client_id = ?', [$bookingUuid, $clientId]);
    if (!$b || $b['status'] !== 'confirmed') return true; // cancelled since: nothing to do, ack
    EventsCheckin::apply($db, $b, is_array($payload['ticket_ids'] ?? null) ? $payload['ticket_ids'] : null,
        ($payload['action'] ?? 'in') === 'undo' ? 'undo' : 'in', 'playground', $payload['occurred_at'] ?? null, $uuid, null, $deviceId);
    return true;
}

// A customer quick-created in the playground (offline-capable, device UUID).
// Create-only: studio owns the fields once the row exists, so a re-push is a
// no-op. Accepted even when stats_disabled - a customer is not a statistic.
function ingestCustomerUpsert(object $db, int $clientId, array $payload): bool {
    $id = (string)($payload['customer_id'] ?? '');
    $name = LicenseeCustomers::str($payload['name'] ?? null, 190);
    if (!LicenseeCustomers::isUuid($id) || $name === null) {
        return false;
    }
    $row = $db->fetch('SELECT client_id FROM licensee_customers WHERE id = ?', [$id]);
    if ($row) {
        return (int)$row['client_id'] === $clientId;
    }
    $createdAt = LicenseeCustomers::isoToUtc($payload['created_at'] ?? null) ?? LicenseeCustomers::utcNowMs();
    $db->execute(
        'INSERT IGNORE INTO licensee_customers (id, client_id, name, customer_type, created_source, created_at)
         VALUES (?, ?, ?, ?, ?, ?)',
        [$id, $clientId, $name, LicenseeCustomers::normalizeType($payload['type'] ?? null), 'playground', $createdAt]
    );
    LicenseeCustomers::bumpVersion($db, $clientId);
    return true;
}

function ingestRecoveryCodeUsed(
    object $db,
    int $clientId,
    string $occurredAt,
    array $payload
): bool {
    $codeIndex = (int)($payload['code_index'] ?? 0);
    if ($codeIndex <= 0) {
        return false;
    }
    $poolVersion = isset($payload['pool_version']) ? (int)$payload['pool_version'] : null;
    $deviceLabel = isset($payload['device_label']) && $payload['device_label'] !== null
        ? substr((string)$payload['device_label'], 0, 255)
        : null;
    // Which gate burned the code: 'pin' (PIN reset) or 'billing' (device-lock
    // reprieve). Lets the recovery panel tell a forgotten-PIN from a non-payment
    // bypass. Unknown values collapse to null. Design: project_client_device_lock.
    $usedContext = in_array($payload['context'] ?? null, ['pin', 'billing'], true)
        ? $payload['context']
        : null;

    // Defensive: the tables may not be migrated yet on older installs. Treat a
    // missing table as "nothing to record" (ack so the outbox drops the row).
    try {
        // Only stamp if the device's pool matches the current studio pool - a
        // report against a since-regenerated pool would otherwise mark a fresh,
        // unused code as used. A null reported version skips the gate (legacy).
        if ($poolVersion !== null) {
            $meta = $db->fetch('SELECT current_version FROM recovery_codes_meta WHERE client_id = ?', [$clientId]);
            $currentVersion = (int)($meta['current_version'] ?? 0);
            if ($poolVersion !== $currentVersion) {
                return true; // stale report - ack and drop, no change.
            }
        }

        // Idempotent: the used_at IS NULL guard means a retry (same code) or a
        // second device reporting the same index is a no-op after the first.
        $usedAt = normalizeDatetime($occurredAt) ?? date('Y-m-d H:i:s');
        $db->execute(
            'UPDATE recovery_codes
                SET used_at = ?, used_device_label = ?, used_context = ?
              WHERE client_id = ? AND code_index = ? AND used_at IS NULL',
            [$usedAt, $deviceLabel, $usedContext, $clientId, $codeIndex]
        );
    } catch (Exception $e) {
        error_log('[telemetry.recovery_code_used] ' . $e->getMessage());
    }

    return true;
}

// â”€â”€â”€ sync-failure lifecycle â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//
// Per-item content-sync failures from the playground. One CURRENT-STATE row per
// (client_id, device_id, item_key) that flips status failed<->resolved. We
// upsert manually (not ON DUPLICATE KEY - device_id is nullable, so its NULLs
// would defeat the unique index) and apply a last-write-wins guard on
// last_event_at so a reordered stale event can't clobber newer state. The
// FIFO outbox already delivers a single device's events in causal order; the
// guard is belt-and-braces. Defensive try/catch: an un-migrated install acks
// and drops the row rather than 500-ing the whole batch.

function syncFailureExistingRow(object $db, int $clientId, ?int $authDeviceId, string $itemKey): ?array {
    if ($authDeviceId === null) {
        return $db->fetch(
            'SELECT id, status, times_failed, last_event_at, first_failed_at
               FROM device_sync_failures
              WHERE client_id = ? AND device_id IS NULL AND item_key = ?',
            [$clientId, $itemKey]
        ) ?: null;
    }
    return $db->fetch(
        'SELECT id, status, times_failed, last_event_at, first_failed_at
           FROM device_sync_failures
          WHERE client_id = ? AND device_id = ? AND item_key = ?',
        [$clientId, $authDeviceId, $itemKey]
    ) ?: null;
}

// A stale event (older than what we've already applied) is ignored.
function syncFailureIsStale(?array $existing, ?string $eventAt): bool {
    if ($existing === null || $eventAt === null) return false;
    $prev = $existing['last_event_at'] ?? null;
    // 'Y-m-d H:i:s' strings compare chronologically as plain strings.
    return $prev !== null && $eventAt < $prev;
}

function ingestSyncItemFailed(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    string $occurredAt,
    array $payload
): bool {
    $itemKey = trim((string)($payload['item_key'] ?? ''));
    if ($itemKey === '' || strlen($itemKey) > 255) {
        return false;
    }

    try {
        $eventAt = normalizeDatetime($occurredAt) ?? date('Y-m-d H:i:s');
        $firstFailed = normalizeDatetime($payload['first_failed_at'] ?? null) ?? $eventAt;
        $lastFailed = normalizeDatetime($payload['last_failed_at'] ?? null) ?? $eventAt;
        $kind = isset($payload['kind']) ? substr((string)$payload['kind'], 0, 48) : null;
        $label = isset($payload['label']) ? substr((string)$payload['label'], 0, 512) : null;
        $version = isset($payload['version']) && $payload['version'] !== null ? (int)$payload['version'] : null;
        $errorType = isset($payload['error_type']) && $payload['error_type'] !== null
            ? substr((string)$payload['error_type'], 0, 64) : null;
        $httpStatus = isset($payload['http_status']) && $payload['http_status'] !== null
            ? (int)$payload['http_status'] : null;
        $errorMessage = isset($payload['error_message']) && $payload['error_message'] !== null
            ? substr((string)$payload['error_message'], 0, 2000) : null;

        $existing = syncFailureExistingRow($db, $clientId, $authDeviceId, $itemKey);
        if (syncFailureIsStale($existing, $eventAt)) {
            return true; // older than what we've recorded - ack and drop.
        }

        if ($existing === null) {
            $db->execute(
                'INSERT INTO device_sync_failures
                   (client_id, device_id, item_key, kind, label, version, status,
                    error_type, http_status, error_message, times_failed,
                    first_failed_at, last_failed_at, resolved_at, resolution, last_event_at)
                 VALUES (?, ?, ?, ?, ?, ?, \'failed\', ?, ?, ?, 1, ?, ?, NULL, NULL, ?)',
                [
                    $clientId, $authDeviceId, $itemKey, $kind, $label, $version,
                    $errorType, $httpStatus, $errorMessage, $firstFailed, $lastFailed, $eventAt,
                ]
            );
            return true;
        }

        // Re-failure after a resolve bumps times_failed; a same-episode refresh
        // (signature change) leaves the count alone.
        $bump = (($existing['status'] ?? '') === 'resolved') ? 1 : 0;
        $db->execute(
            'UPDATE device_sync_failures
                SET status = \'failed\', kind = ?, label = ?, version = ?,
                    error_type = ?, http_status = ?, error_message = ?,
                    times_failed = times_failed + ?, last_failed_at = ?,
                    resolved_at = NULL, resolution = NULL, last_event_at = ?
              WHERE id = ?',
            [
                $kind, $label, $version, $errorType, $httpStatus, $errorMessage,
                $bump, $lastFailed, $eventAt, (int)$existing['id'],
            ]
        );
    } catch (Exception $e) {
        error_log('[telemetry.sync_item_failed] ' . $e->getMessage());
    }

    return true;
}

function ingestSyncItemResolved(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    string $occurredAt,
    array $payload
): bool {
    $itemKey = trim((string)($payload['item_key'] ?? ''));
    if ($itemKey === '' || strlen($itemKey) > 255) {
        return false;
    }
    $resolution = (string)($payload['resolution'] ?? 'downloaded');
    if ($resolution !== 'downloaded' && $resolution !== 'removed') {
        $resolution = 'downloaded';
    }

    try {
        $eventAt = normalizeDatetime($occurredAt) ?? date('Y-m-d H:i:s');
        $existing = syncFailureExistingRow($db, $clientId, $authDeviceId, $itemKey);
        // No prior failure row recorded (e.g. the failed event never reached us)
        // - nothing to resolve. Ack and drop.
        if ($existing === null) {
            return true;
        }
        if (syncFailureIsStale($existing, $eventAt)) {
            return true;
        }
        $db->execute(
            'UPDATE device_sync_failures
                SET status = \'resolved\', resolution = ?, resolved_at = ?, last_event_at = ?
              WHERE id = ?',
            [$resolution, $eventAt, $eventAt, (int)$existing['id']]
        );
    } catch (Exception $e) {
        error_log('[telemetry.sync_item_resolved] ' . $e->getMessage());
    }

    return true;
}

// Every new bug report is mailed here. Single constant so the recipient is one
// edit away.
const BUG_REPORT_NOTIFY_EMAIL = 'support@taghunter.fr';
const BUG_REPORT_MAX_COMMENT = 5000;

// A licensee's "Report a problem" from the launched-games page. The snapshot is
// stored verbatim (JSON string) - Studio > Bug reports renders it. INSERT IGNORE
// on event_uuid: a retried delivery collapses silently and does not re-mail.
function ingestBugReport(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    string $eventUuid,
    string $occurredAt,
    array $payload
): bool {
    $comment = trim((string)($payload['comment'] ?? ''));
    if ($comment === '') {
        return false;
    }
    if (mb_strlen($comment) > BUG_REPORT_MAX_COMMENT) {
        $comment = mb_substr($comment, 0, BUG_REPORT_MAX_COMMENT);
    }

    $str = function ($v, int $max): ?string {
        if ($v === null) return null;
        $s = trim((string)$v);
        return $s === '' ? null : mb_substr($s, 0, $max);
    };

    $teams = is_array($payload['teams_concerned'] ?? null) ? $payload['teams_concerned'] : [];
    $snapshot = $payload['snapshot'] ?? null;
    $role = $str($payload['device_role'] ?? null, 16);

    $stmt = $db->query(
        'INSERT IGNORE INTO bug_reports
           (event_uuid, client_id, device_id, app_version, launched_game_id, game_name,
            game_type, scenario_uniqid, summary_uuid, game_started_at, comment,
            teams_concerned_json, contact, device_role, snapshot_json, snapshot_error,
            snapshot_truncated, reported_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
            $eventUuid,
            $clientId,
            $authDeviceId,
            $str($payload['app_version'] ?? null, 32),
            isset($payload['launched_game_id']) ? (int)$payload['launched_game_id'] : null,
            $str($payload['game_name'] ?? null, 255),
            $str($payload['game_type'] ?? null, 32),
            $str($payload['scenario_uniqid'] ?? null, 64),
            $str($payload['summary_uuid'] ?? null, 36),
            normalizeDatetime($payload['game_started_at'] ?? null),
            $comment,
            count($teams) > 0 ? json_encode($teams) : null,
            $str($payload['contact'] ?? null, 255),
            $role,
            $snapshot !== null ? json_encode($snapshot) : null,
            $str($payload['snapshot_error'] ?? null, 2000),
            !empty($payload['snapshot_truncated']) ? 1 : 0,
            normalizeDatetime($occurredAt) ?? date('Y-m-d H:i:s'),
        ]
    );

    // Only a first delivery mails; a retried duplicate inserted nothing.
    if ($stmt->rowCount() > 0) {
        try {
            notifyBugReport($db, $clientId, $authDeviceId, $payload, $comment, $teams);
        } catch (Exception $e) {
            error_log('[telemetry.bug_report] notify failed: ' . $e->getMessage());
        }
    }

    return true;
}

function notifyBugReport(
    object $db,
    int $clientId,
    ?int $authDeviceId,
    array $payload,
    string $comment,
    array $teams
): void {
    $client = $db->fetch('SELECT name, email FROM clients WHERE id = ?', [$clientId]) ?: [];
    $device = $authDeviceId !== null
        ? ($db->fetch('SELECT display_name, device_label FROM devices WHERE id = ?', [$authDeviceId]) ?: [])
        : [];

    $licensee = trim((string)($client['name'] ?? '')) ?: ('#' . $clientId);
    $gameName = (string)($payload['game_name'] ?? '?');
    $teamNames = [];
    foreach ($teams as $t) {
        if (!is_array($t)) continue;
        $label = trim((string)($t['team_name'] ?? ''));
        $teamNames[] = $label !== '' ? $label : ('#' . ($t['team_number'] ?? '?'));
    }

    $lines = [
        "Licensee:  {$licensee}" . (!empty($client['email']) ? " <{$client['email']}>" : ''),
        'Device:    ' . (($device['display_name'] ?? '') ?: ($device['device_label'] ?? '') ?: '?')
            . (!empty($payload['device_role']) ? " ({$payload['device_role']})" : ''),
        'App:       v' . ($payload['app_version'] ?? '?'),
        "Game:      {$gameName} Â· " . ($payload['game_type'] ?? '?') . ' Â· #' . ($payload['launched_game_id'] ?? '?'),
        'Teams:     ' . (count($teamNames) > 0 ? implode(', ', $teamNames) : '-'),
        'Contact:   ' . (($payload['contact'] ?? '') ?: '-'),
    ];
    if (!empty($payload['snapshot_error'])) {
        $lines[] = 'Snapshot:  UNAVAILABLE - ' . $payload['snapshot_error'];
    } elseif (!empty($payload['snapshot_truncated'])) {
        $lines[] = 'Snapshot:  truncated (oldest punches dropped)';
    }
    $lines[] = '';
    $lines[] = $comment;
    $lines[] = '';
    $lines[] = 'Full report: Studio > Bug reports';

    $subject = "[Bug report] {$licensee} - {$gameName}";
    $headers = "From: Tag Hunter <noreply@taghunter.fr>\r\n";
    $headers .= "MIME-Version: 1.0\r\n";
    $headers .= "Content-Type: text/plain; charset=UTF-8\r\n";
    $headers .= "X-Mailer: PHP/" . phpversion();

    mail(
        BUG_REPORT_NOTIFY_EMAIL,
        '=?UTF-8?B?' . base64_encode($subject) . '?=',
        implode("\n", $lines),
        $headers
    );
}

function normalizeDatetime($value): ?string {
    if ($value === null || $value === '') return null;
    $ts = strtotime((string)$value);
    if ($ts === false) return null;
    return date('Y-m-d H:i:s', $ts);
}

try {
    $db = Database::getInstance();
    $action = $_GET['action'] ?? '';

    if ($action !== 'ingest') {
        jsonResponse(['error' => 'Invalid action'], 400);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        jsonResponse(['error' => 'Method not allowed'], 405);
    }

    $contentLength = isset($_SERVER['CONTENT_LENGTH']) ? (int)$_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLength > MAX_PAYLOAD_BYTES) {
        jsonResponse(['error' => 'Payload too large'], 413);
    }

    $client = requirePlaygroundClient($db);
    $clientId = (int)$client['id'];
    $authDeviceId = isset($client['device_id']) ? (int)$client['device_id'] : null;

    $data = getRequestData();
    $events = $data['events'] ?? null;

    if (!is_array($events)) {
        jsonResponse(['error' => 'events array is required'], 400);
    }

    if (count($events) === 0) {
        jsonResponse(['results' => []]);
    }

    if (count($events) > MAX_EVENTS_PER_BATCH) {
        jsonResponse(['error' => 'Too many events; max ' . MAX_EVENTS_PER_BATCH], 400);
    }

    // "No stats at all" client flag (add_client_stats_flags.sql): game stats
    // events are acked `ok` (so the playground outbox drops them) but never
    // stored. Guarded - an un-migrated studio simply records as before.
    $statsDisabled = false;
    try {
        $row = $db->fetch('SELECT stats_disabled FROM clients WHERE id = ?', [$clientId]);
        $statsDisabled = $row && (int)$row['stats_disabled'] === 1;
    } catch (Exception $e) {
        error_log('[telemetry.ingest] stats_disabled lookup: ' . $e->getMessage());
    }

    $results = [];

    foreach ($events as $event) {
        $uuid = (string)($event['event_uuid'] ?? '');
        $type = (string)($event['event_type'] ?? '');
        $occurredAt = (string)($event['occurred_at'] ?? '');
        $payload = is_array($event['payload'] ?? null) ? $event['payload'] : [];

        if ($uuid === '' || strlen($uuid) > 36) {
            // Can't address a result without a uuid; skip silently.
            continue;
        }

        try {
            $ok = false;
            switch ($type) {
                case 'heartbeat':
                    $ok = ingestHeartbeat($db, $clientId, $authDeviceId, $payload);
                    break;
                case 'error':
                    $ok = ingestError($db, $clientId, $authDeviceId, $uuid, $occurredAt, $payload);
                    break;
                case 'launch':
                    $ok = $statsDisabled || ingestLaunch($db, $clientId, $authDeviceId, $uuid, $payload);
                    break;
                case 'game_summary':
                    $ok = $statsDisabled || ingestGameSummary($db, $clientId, $authDeviceId, $payload);
                    break;
                case 'game_results':
                    $ok = $statsDisabled || ingestGameResults($db, $clientId, $payload);
                    break;
                case 'recovery_code_used':
                    $ok = ingestRecoveryCodeUsed($db, $clientId, $occurredAt, $payload);
                    break;
                case 'sync_item_failed':
                    $ok = ingestSyncItemFailed($db, $clientId, $authDeviceId, $occurredAt, $payload);
                    break;
                case 'sync_item_resolved':
                    $ok = ingestSyncItemResolved($db, $clientId, $authDeviceId, $occurredAt, $payload);
                    break;
                case 'bug_report':
                    // Deliberate licensee action, not a statistic: accepted
                    // even when stats_disabled.
                    $ok = ingestBugReport($db, $clientId, $authDeviceId, $uuid, $occurredAt, $payload);
                    break;
                case 'event_checkin':
                    // Event-day arrival scanned on a (possibly offline) device:
                    // not a statistic, accepted even when stats_disabled.
                    $ok = ingestEventCheckin($db, $clientId, $authDeviceId, $payload);
                    break;
                case 'event_team_results':
                    // Booked teams' results (results email): a buyer-facing
                    // service, accepted even when stats_disabled.
                    $ok = EventsCheckin::migrated($db) && EventsCheckin::ingestResults($db, $clientId, $payload) >= 0;
                    break;
                case 'customer_upsert':
                    // A licensee customer quick-created on a device: not a
                    // statistic, accepted even when stats_disabled.
                    $ok = ingestCustomerUpsert($db, $clientId, $payload);
                    break;
                default:
                    $ok = false;
            }
            $results[] = eventStatus($uuid, $ok ? 'ok' : 'rejected');
        } catch (Exception $e) {
            // Per-event failure: tell the client to drop the row. The error is
            // either malformed input or a schema problem we won't fix by
            // retrying. A transient DB outage will have already thrown out of
            // the outer try and returned 5xx, which the client treats as
            // retryable.
            error_log('[telemetry.ingest] event ' . $uuid . ' failed: ' . $e->getMessage());
            // A bug report is written by a person and is not reproducible:
            // leave it un-acked so the outbox keeps it and retries (e.g. the
            // bug_reports migration has not been applied yet).
            // Same for a customer created on a device (e.g. the customers
            // migration is late): dropping it would orphan the games tagged with it.
            // And for results: they are sent once, so a late migration or a lock
            // timeout would otherwise leave that game out of the rankings.
            if ($type === 'bug_report' || $type === 'customer_upsert' || $type === 'game_results') {
                continue;
            }
            $results[] = eventStatus($uuid, 'rejected');
        }
    }

    jsonResponseWithAuthState($db, $clientId, ['results' => $results]);

} catch (Exception $e) {
    error_log('[telemetry] ' . $e->getMessage());
    jsonResponse(['error' => $e->getMessage()], 500);
}
