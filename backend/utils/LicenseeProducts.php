<?php

/**
 * D-063: which products (Tag Hunter classique = playground, GO, SPOT) currently
 * COUNT for a licensee when deciding what resources it may see.
 *
 * A product counts when it is switched on (clients.*_enabled) and its billing
 * is not past the grace period: the same overdue_since + grace clock the apps
 * lock on (go.php, PlaygroundAuthState, EventsSettings). A D-048 pause does NOT
 * cut resources (a park closed for the winter prepares its season), nor does
 * the Playground devices_disabled emergency lock.
 *
 * Memory: project_licensee_resources_d063.
 */
class LicenseeProducts {
    const PRODUCTS = ['playground', 'go', 'spot'];

    /**
     * Per product: ['enabled' => bool, 'billing_ok' => bool, 'active' => bool,
     * 'reason' => null|'off'|'billing'].
     */
    public static function state(PDO $pdo, int $clientId): array {
        $stmt = $pdo->prepare(
            'SELECT playground_enabled, billing_overdue_since, billing_grace_days,
                    go_enabled, go_billing_overdue_since, go_billing_grace_days,
                    spot_enabled, spot_billing_overdue_since, spot_billing_grace_days
               FROM clients WHERE id = ?'
        );
        $stmt->execute([$clientId]);
        $c = $stmt->fetch(PDO::FETCH_ASSOC);
        $out = [];
        foreach (self::PRODUCTS as $p) {
            if (!$c) {
                $out[$p] = ['enabled' => false, 'billing_ok' => false, 'active' => false, 'reason' => 'off'];
                continue;
            }
            $prefix = $p === 'playground' ? '' : $p . '_';
            $enabled = (int)($c[$p . '_enabled'] ?? 0) === 1;
            $billingOk = self::withinGrace(
                $c[$prefix . 'billing_overdue_since'] ?? null,
                (int)($c[$prefix . 'billing_grace_days'] ?? 30)
            );
            $out[$p] = [
                'enabled' => $enabled,
                'billing_ok' => $billingOk,
                'active' => $enabled && $billingOk,
                'reason' => !$enabled ? 'off' : (!$billingOk ? 'billing' : null),
            ];
        }
        return $out;
    }

    /** The products that count right now, in canonical order. */
    public static function active(PDO $pdo, int $clientId): array {
        return array_keys(array_filter(self::state($pdo, $clientId), fn($s) => $s['active']));
    }

    /** The products switched on, whatever their billing. */
    public static function enabled(PDO $pdo, int $clientId): array {
        return array_keys(array_filter(self::state($pdo, $clientId), fn($s) => $s['enabled']));
    }

    /** Not overdue, or overdue for no longer than the grace days. */
    public static function withinGrace($overdueSince, int $graceDays): bool {
        if (empty($overdueSince)) return true;
        $ts = strtotime((string)$overdueSince);
        if ($ts === false) return true;
        return time() <= $ts + $graceDays * 86400;
    }

    /** Stored comma list -> products (canonical order, known codes only). */
    public static function parse($raw): array {
        if ($raw === null || $raw === '') return [];
        return array_values(array_intersect(self::PRODUCTS, explode(',', (string)$raw)));
    }

    /** Admin input -> stored comma list. Throws on an empty or unknown list. */
    public static function encode($products): string {
        if (!is_array($products) || !$products) {
            throw new InvalidArgumentException('Pick at least one product');
        }
        foreach ($products as $p) {
            if (!in_array($p, self::PRODUCTS, true)) throw new InvalidArgumentException('Unknown product');
        }
        return implode(',', array_values(array_intersect(self::PRODUCTS, $products)));
    }
}
