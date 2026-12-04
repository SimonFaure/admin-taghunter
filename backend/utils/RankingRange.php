<?php
// Time windows of the ranking boards (today / week / month / year / all /
// custom), shared by the GO/Spot boards (go.php) and the Playground period
// rankings (playground_rankings.php) so "today" means the same everywhere.

// Lower bound (UTC 'Y-m-d H:i:s') for a named time range, computed on the SERVER
// so it shares the exact clock that stamps go_scores.updated_at. This is why a
// just-finished game reliably lands in "today": both the row's timestamp and
// this boundary come from the same now(), so no browser/server clock or timezone
// mismatch can push a fresh game out of its own day.
//
// `tz` is the viewer's IANA zone (e.g. "Europe/Paris") so "today" / "this week"
// still mean the operator's calendar period; it defaults to the server's own
// zone and falls back to it if the browser sends garbage. `all`, `custom`, and
// anything unrecognized return null (no lower bound).
function namedRangeStartUtc($range, $tz) {
    if (!$range || $range === 'all' || $range === 'custom') return null;
    try {
        $zone = $tz ? new DateTimeZone($tz) : new DateTimeZone(date_default_timezone_get());
    } catch (Exception $e) {
        $zone = new DateTimeZone(date_default_timezone_get());
    }
    $start = new DateTime('now', $zone);
    switch ($range) {
        case 'today':
            $start->setTime(0, 0, 0);
            break;
        case 'week': // Week starts Monday.
            $start->setTime(0, 0, 0);
            $start->modify('-' . ((int)$start->format('N') - 1) . ' days');
            break;
        case 'month':
            $start->setDate((int)$start->format('Y'), (int)$start->format('n'), 1)->setTime(0, 0, 0);
            break;
        case 'year':
            $start->setDate((int)$start->format('Y'), 1, 1)->setTime(0, 0, 0);
            break;
        default:
            return null;
    }
    $start->setTimezone(new DateTimeZone('UTC'));
    return $start->format('Y-m-d H:i:s');
}

// Resolve the from/to filter for a board request from either a named `range`
// (+ optional `tz`), computed server-side, or explicit `from`/`to` bounds
// (custom range, client-supplied UTC). Explicit bounds win when present, so old
// callers that only sent from/to keep working unchanged.
function resolveBoardBounds() {
    $from = trim((string)($_GET['from'] ?? ''));
    $to = trim((string)($_GET['to'] ?? ''));
    if ($from === '' && $to === '') {
        $named = namedRangeStartUtc($_GET['range'] ?? '', $_GET['tz'] ?? '');
        if ($named !== null) $from = $named;
    }
    return [$from, $to];
}
