<?php
/**
 * Commandes: the scenario(s) a purchase or rental is for (products with scenario_choice).
 *
 * forClient() is the licensee's own list, i.e. what "Mes scénarios" shows. It
 * mirrors client_scenarios.php?action=list plus, for GO/Spot-only accounts,
 * src/components/client/heldScenarios.ts. Keep the three in step.
 * It is also what a submitted scenario id is checked against, so a licensee can
 * never read the title of a scenario that isn't theirs by guessing ids.
 * A product can narrow that list to some game types (scenario_types): see ofTypes().
 *
 * A request line keeps a snapshot: [{"id":12,"title":"…","type":"Mystery"}], with
 * id and type null when the licensee typed the title in ("Autre").
 * Memory: project_studio_commandes_equipment_orders.
 */
require_once __DIR__ . '/ScenarioLanguages.php';
require_once __DIR__ . '/GameTypes.php';

class OrdersScenarios {
    public const MAX_TYPED = 5;
    public const MAX_TITLE = 120;

    /** @return array<int, array{id:int, title:string, type:?string, type_code:?string}> sorted by title */
    public static function forClient($db, array $client): array {
        $cid = (int)$client['id'];
        $playground = (int)($client['playground_enabled'] ?? 1) === 1;
        $go = (int)($client['go_enabled'] ?? 0) === 1;
        $spot = (int)($client['spot_enabled'] ?? 0) === 1;
        if (!$playground && !$go && !$spot) return [];

        $cols = 's.id, s.title, s.game_type, s.scenario_type, s.client_id, s.data, s.validated_languages';
        if (($client['license_type'] ?? '') === 'premium') {
            $rows = ScenarioLanguages::filterProducts(
                $db->fetchAll("SELECT $cols FROM scenarios s WHERE s.scenario_type = 'product' AND s.status = 'published'"),
                ScenarioLanguages::clientLanguage($db, $cid), $db, $cid
            );
            $rows = array_merge($rows, $db->fetchAll(
                "SELECT $cols FROM scenarios s WHERE s.scenario_type != 'product'
                  AND (s.client_id = ? OR s.id IN (SELECT scenario_id FROM client_scenarios WHERE client_id = ?))", [$cid, $cid]
            ));
        } else {
            $rows = $db->fetchAll(
                "SELECT $cols FROM scenarios s
                  WHERE s.id IN (SELECT scenario_id FROM client_scenarios WHERE client_id = ?)
                     OR (s.client_id = ? AND s.scenario_type != 'product')", [$cid, $cid]
            );
        }

        $disabled = GameTypes::disabledForClient($db->getConnection(), $cid);
        $rows = array_filter($rows, fn($r) => !in_array($r['game_type'] ?? '', $disabled, true));

        // GO/Spot-only account: granted products (and own scenarios) playable in its apps.
        if (!$playground) {
            $modes = array_values(array_filter([$go ? 'go' : null, $spot ? 'spot' : null]));
            $in = implode(',', array_fill(0, count($modes), '?'));
            $granted = array_map('intval', array_column(
                $db->fetchAll("SELECT DISTINCT scenario_id FROM client_scenarios WHERE client_id = ? AND mode IN ($in)", array_merge([$cid], $modes)),
                'scenario_id'
            ));
            $rows = array_filter($rows, function ($r) use ($granted, $go, $spot) {
                if ($r['scenario_type'] === 'product' && !in_array((int)$r['id'], $granted, true)) return false;
                $d = json_decode($r['data'] ?? '', true);
                $gm = is_array($d) ? ($d['game_meta'] ?? ($d['data']['game_meta'] ?? null)) : null;
                return is_array($gm) && (($go && !empty($gm['adaptable_go'])) || ($spot && !empty($gm['adaptable_spot'])));
            });
        }

        $typeNames = array_column($db->fetchAll('SELECT code, name FROM game_types'), 'name', 'code');
        $out = array_map(fn($r) => [
            'id' => (int)$r['id'],
            'title' => (string)$r['title'],
            'type' => $r['game_type'] ? ($typeNames[$r['game_type']] ?? $r['game_type']) : null,
            'type_code' => $r['game_type'] ?: null,
        ], array_values($rows));
        usort($out, fn($a, $b) => strnatcasecmp($a['title'], $b['title']) ?: $a['id'] <=> $b['id']);
        return $out;
    }

    /**
     * Apps ('playground' | 'go' | 'spot') this licensee can play one of its scenarios
     * in (the scenario must come from forClient()). Used by the scenario details page
     * so a GO-only product is never offered for a Playground-only scenario, etc.
     * - playground: the account has Playground (every listed scenario syncs to it);
     * - go / spot: the app is on, the scenario is adaptable to it, and a product
     *   scenario has a grant for that mode (own custom scenarios need no grant),
     *   as in forClient()'s GO/Spot-only branch.
     * @return string[]
     */
    public static function appsFor($db, array $client, int $scenarioId): array {
        $row = $db->fetch('SELECT id, scenario_type, data FROM scenarios WHERE id = ?', [$scenarioId]);
        if (!$row) return [];
        $apps = [];
        if ((int)($client['playground_enabled'] ?? 1) === 1) $apps[] = 'playground';
        $d = json_decode($row['data'] ?? '', true);
        $gm = is_array($d) ? ($d['game_meta'] ?? ($d['data']['game_meta'] ?? null)) : null;
        foreach (['go' => 'adaptable_go', 'spot' => 'adaptable_spot'] as $app => $flag) {
            if ((int)($client[$app . '_enabled'] ?? 0) !== 1) continue;
            if (!is_array($gm) || empty($gm[$flag])) continue;
            if ($row['scenario_type'] === 'product' && !$db->fetch(
                'SELECT 1 FROM client_scenarios WHERE client_id = ? AND scenario_id = ? AND mode = ? LIMIT 1',
                [(int)$client['id'], $scenarioId, $app]
            )) continue;
            $apps[] = $app;
        }
        return $apps;
    }

    /**
     * GO/Spot-only account (no Playground): the product scenarios it has NOT bought
     * yet and could buy as a kit, i.e. what its Catalogue shows besides its own:
     * published, released in its language, game type not switched off, adaptable to
     * GO and/or Spot with that app on the account, and not already in forClient().
     * Each row also says which of those apps it fits (`apps`). Empty for any
     * account with Playground. Front: goOnlyCatalogRows() in heldScenarios.ts.
     * @param array|null $owned forClient(), when the caller already has it
     * @return array<int, array{id:int, title:string, type:?string, type_code:?string, apps:string[], purchasable:bool}>
     */
    public static function purchasableFor($db, array $client, ?array $owned = null): array {
        $cid = (int)$client['id'];
        $go = (int)($client['go_enabled'] ?? 0) === 1;
        $spot = (int)($client['spot_enabled'] ?? 0) === 1;
        if ((int)($client['playground_enabled'] ?? 1) === 1 || (!$go && !$spot)) return [];

        $ownedIds = array_column($owned ?? self::forClient($db, $client), 'id');
        $ownedIds = array_flip($ownedIds);
        $disabled = GameTypes::disabledForClient($db->getConnection(), $cid);
        $lang = ScenarioLanguages::clientLanguage($db, $cid);
        $typeNames = array_column($db->fetchAll('SELECT code, name FROM game_types'), 'name', 'code');

        $out = [];
        $rows = $db->fetchAll(
            "SELECT s.id, s.title, s.game_type, s.scenario_type, s.client_id, s.data, s.validated_languages
               FROM scenarios s WHERE s.scenario_type = 'product' AND s.status = 'published'"
        );
        foreach ($rows as $r) {
            if (isset($ownedIds[(int)$r['id']])) continue;
            if (in_array($r['game_type'] ?? '', $disabled, true)) continue;
            $d = json_decode($r['data'] ?? '', true);
            $gm = is_array($d) ? ($d['game_meta'] ?? ($d['data']['game_meta'] ?? null)) : null;
            if (!is_array($gm)) continue;
            $apps = array_values(array_filter([
                $go && !empty($gm['adaptable_go']) ? 'go' : null,
                $spot && !empty($gm['adaptable_spot']) ? 'spot' : null,
            ]));
            if (!$apps) continue;
            if (!ScenarioLanguages::hasVisibleLanguage($db, $r, $cid, $lang)) continue;
            $out[] = [
                'id' => (int)$r['id'],
                'title' => (string)$r['title'],
                'type' => $r['game_type'] ? ($typeNames[$r['game_type']] ?? $r['game_type']) : null,
                'type_code' => $r['game_type'] ?: null,
                'apps' => $apps,
                'purchasable' => true,
            ];
        }
        usort($out, fn($a, $b) => strnatcasecmp($a['title'], $b['title']) ?: $a['id'] <=> $b['id']);
        return $out;
    }

    /**
     * The scenarios a product line may name: the licensee's own (ofTypes), plus, for
     * a kit (unowned_page), the purchasable ones whose apps meet the product's apps
     * (no apps on the product = any) and that fit its game types. Front: scenarioFits().
     * @param array $owned forClient()
     * @param array $purchasable purchasableFor()
     * @param array $product Orders::productOut()
     */
    public static function allowedFor(array $owned, array $purchasable, array $product): array {
        $allowed = self::ofTypes($owned, $product['scenario_types']);
        if (empty($product['unowned_page'])) return $allowed;
        $papps = $product['apps'] ?? [];
        $kits = array_filter($purchasable, fn($s) => !$papps || array_intersect($papps, $s['apps']));
        return array_merge($allowed, self::ofTypes(array_values($kits), $product['scenario_types']));
    }

    /**
     * The part of forClient() a product accepts. No types = all of it. Titles typed
     * in have no game type, so they are never restricted. Front: scenarioFits().
     * @param string[] $types game_types codes (order_products.scenario_types)
     */
    public static function ofTypes(array $owned, array $types): array {
        if (!$types) return $owned;
        return array_values(array_filter($owned, fn($s) => in_array($s['type_code'], $types, true)));
    }

    /**
     * Submitted choice [{id} | {title}] -> snapshot rows, deduplicated and in a
     * stable order. Null when an id is not (or no longer) one of $owned.
     * @param array $owned forClient(), narrowed by ofTypes()
     */
    public static function resolve($choice, array $owned): ?array {
        $byId = array_column($owned, null, 'id');
        $listed = $typed = [];
        foreach (is_array($choice) ? $choice : [] as $c) {
            if (!is_array($c)) continue;
            if (!empty($c['id'])) {
                $id = (int)$c['id'];
                if (!isset($byId[$id])) return null;
                $listed[$id] = ['id' => $id, 'title' => $byId[$id]['title'], 'type' => $byId[$id]['type']];
            } elseif (is_string($c['title'] ?? null) && ($t = trim($c['title'])) !== '') {
                $t = mb_substr($t, 0, self::MAX_TITLE);
                $typed[mb_strtolower($t)] = ['id' => null, 'title' => $t, 'type' => null];
            }
        }
        ksort($listed);
        ksort($typed);
        return array_merge(array_values($listed), array_slice(array_values($typed), 0, self::MAX_TYPED));
    }

    /** Line column -> snapshot rows ([] when the line has none). */
    public static function decode(?string $json): array {
        $v = $json ? json_decode($json, true) : null;
        $out = [];
        foreach (is_array($v) ? $v : [] as $s) {
            if (!is_array($s) || !is_string($s['title'] ?? null) || $s['title'] === '') continue;
            $out[] = [
                'id' => isset($s['id']) ? (int)$s['id'] : null,
                'title' => $s['title'],
                'type' => is_string($s['type'] ?? null) ? $s['type'] : null,
            ];
        }
        return $out;
    }

    /** "Titre (Mystery), Autre titre" */
    public static function label(array $scenarios): string {
        return implode(', ', array_map(fn($s) => $s['title'] . ($s['type'] ? " ({$s['type']})" : ''), $scenarios));
    }
}
