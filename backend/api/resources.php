<?php
// D-063 Ressources: the licensee Dropbox (TAG HUNTER folder) moved into Studio.
// Memory: project_licensee_resources_d063. Tables: add_licensee_resources.sql.
//
// Licensee token (own account; a playground device token is refused):
//   GET  list                     private files, general sections, "Par scénario"
//   GET  download&id=N[&inline=1] one file (also takes ?token= for a plain link)
//   GET  zip&section_id=N[&lang=xx|&all_languages=1]  the section's files it may see,
//        its sub-sections as folders
// Admin token:
//   GET  scenario&uniqid=X        the general items tied to that scenario (directly or
//        by its game type) that this viewer may see: the scenario page's "Ressources"
//   GET  admin_list               every section with every item
//   GET  scenario_choices         official scenarios, for the "tied to" picker
//   GET  preview_as&client_id=N   what that licensee sees, hidden items with a reason
//   GET  private_list&client_id=N
//   GET  download&id=N            any item
//   POST section_save {id?, name, name_i18n:{en,es}, parent_id?}  parent_id null = top level
//   POST section_delete {id}      only when it has no item and no sub-section
//   POST section_reorder {ids:[]} the sections of one parent, in order
//   POST upload (multipart) file, section_id | client_id, title?, description?,
//        products (csv, general only; empty = every licensee), language?
//   POST replace (multipart) id, file
//   POST link_save {id?, section_id | client_id, title, description?, url, products?, language?}
//   POST item_update {id, title?, description?, products?, language?, section_id?, game_types?, scenario_ids?}
//        game_types / scenario_ids tie a general item to game types / scenarios
//        (Tag Hunter only: products must then be exactly playground)
//   POST item_delete {id}
//   POST item_bulk_update {ids:[], products?, language?, section_id?, game_types?, scenario_ids?}
//        general items, all or nothing
//   POST item_bulk_delete {ids:[]}
//
// Files live in backend/storage/resources/ (denied by backend/.htaccess and the
// folder's own .htaccess); every read goes through download/zip here.

require_once __DIR__ . '/../utils/cors.php';
setCorsHeaders();

ini_set('display_errors', '0');

require_once __DIR__ . '/../database/Database.php';
require_once __DIR__ . '/../utils/TokenManager.php';
require_once __DIR__ . '/../utils/Logger.php';
require_once __DIR__ . '/../utils/LicenseeProducts.php';
require_once __DIR__ . '/../utils/ScenarioFileApps.php';
require_once __DIR__ . '/../utils/ScenarioFileCategory.php';
require_once __DIR__ . '/../utils/ScenarioLanguages.php';
require_once __DIR__ . '/../utils/GameTypes.php';

const RES_LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'ru', 'ja', 'zh', 'ar'];
const RES_NEW_DAYS = 30;
const RES_BLOCKED_EXT = ['php', 'php3', 'php4', 'php5', 'php7', 'phtml', 'phar', 'cgi', 'pl', 'sh', 'exe', 'bat', 'cmd', 'htaccess'];

function resJson($data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function resFail(string $code, int $status = 400): void {
    resJson(['error' => $code], $status);
}

function resStorageRoot(): string {
    $dir = __DIR__ . '/../storage/resources';
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    // Belt and braces: backend/.htaccess already refuses storage/.
    $ht = $dir . '/.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "<IfModule mod_authz_core.c>\n    Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n</IfModule>\n");
    }
    return $dir;
}

function resMigrated(PDO $pdo): bool {
    try {
        $pdo->query('SELECT 1 FROM resources LIMIT 0');
        $pdo->query('SELECT 1 FROM resource_sections LIMIT 0');
        return true;
    } catch (Throwable $e) {
        return false;
    }
}

function resBody(): array {
    $in = json_decode(file_get_contents('php://input') ?: '[]', true);
    if (!is_array($in)) resFail('invalid_json');
    return $in;
}

/** Header token, or ?token= so a plain <a href> can stream a big file. */
function resAuth($db): array {
    $header = $_SERVER['HTTP_X_AUTH_TOKEN'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if (strpos($header, 'Bearer ') === 0) $header = substr($header, 7);
    if ($header === '') $header = (string)($_GET['token'] ?? '');
    $tok = $header !== '' ? TokenManager::validateToken($db, $header) : null;
    if (!$tok) resFail('Unauthorized', 401);
    $type = $tok['user_type'] ?? '';
    if ($type === 'admin') return ['type' => 'admin', 'id' => (int)$tok['user_id']];
    if ($type === 'client' && empty($tok['device_id'])) return ['type' => 'client', 'id' => (int)$tok['user_id']];
    resFail('Forbidden', 403);
    return [];
}

function resRequireAdmin(array $auth): void {
    if ($auth['type'] !== 'admin') resFail('Forbidden', 403);
}

function resLang($raw) {
    if ($raw === null || $raw === '') return null;
    if (!in_array($raw, RES_LANGS, true)) resFail('invalid_language');
    return $raw;
}

function resSectionOut(array $s): array {
    $i18n = !empty($s['name_i18n']) ? json_decode($s['name_i18n'], true) : null;
    return [
        'id' => (int)$s['id'],
        'parent_id' => isset($s['parent_id']) ? (int)$s['parent_id'] : null,
        'name' => $s['name'],
        'name_i18n' => is_array($i18n) ? (object)$i18n : (object)[],
        'sort_order' => (int)$s['sort_order'],
    ];
}

function resItemOut(array $r, bool $admin): array {
    $out = [
        'id' => (int)$r['id'],
        'kind' => $r['kind'],
        'title' => $r['title'],
        'description' => $r['description'],
        'url' => $r['kind'] === 'link' ? $r['url'] : null,
        'original_name' => $r['original_name'],
        'file_size' => (int)$r['file_size'],
        'mime_type' => $r['mime_type'],
        'language' => $r['language'],
        'game_types' => resCsv($r['game_types'] ?? null),
        'is_new' => strtotime((string)$r['content_updated_at']) >= time() - RES_NEW_DAYS * 86400,
        'updated_at' => $r['content_updated_at'],
    ];
    if ($admin) {
        $out['section_id'] = $r['section_id'] !== null ? (int)$r['section_id'] : null;
        $out['client_id'] = $r['client_id'] !== null ? (int)$r['client_id'] : null;
        $out['products'] = LicenseeProducts::parse($r['products']);
        $out['created_at'] = $r['created_at'];
    }
    return $out;
}

function resCsv($raw): array {
    return $raw === null || $raw === '' ? [] : array_values(array_filter(explode(',', (string)$raw)));
}

/** Input list: an array, or a comma list (multipart upload). */
function resList($raw): array {
    if ($raw === null || $raw === '') return [];
    if (is_string($raw)) $raw = explode(',', $raw);
    if (!is_array($raw)) resFail('invalid_links');
    return array_values(array_unique(array_filter(array_map('trim', array_map('strval', $raw)), fn($v) => $v !== '')));
}

/** Game types to tie an item to -> stored comma list (game_types.code), NULL = none. */
function resGameTypes(PDO $pdo, $raw): ?string {
    $codes = resList($raw);
    if (!$codes) return null;
    $known = $pdo->query('SELECT code FROM game_types')->fetchAll(PDO::FETCH_COLUMN);
    foreach ($codes as $c) {
        if (!in_array($c, $known, true)) resFail('invalid_game_types');
    }
    return implode(',', $codes);
}

/** Scenarios to tie an item to: official scenarios (no licensee's own), checked to exist. */
function resScenarioIds(PDO $pdo, $raw): array {
    $ids = array_values(array_unique(array_filter(array_map('intval', resList($raw)), fn($i) => $i > 0)));
    if (!$ids) return [];
    if (count($ids) > 500) resFail('invalid_links');
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM scenarios WHERE id IN ($in) AND client_id IS NULL");
    $stmt->execute($ids);
    if ((int)$stmt->fetchColumn() !== count($ids)) resFail('scenario_not_found', 404);
    return $ids;
}

/** A general item tied to game types or scenarios is Tag Hunter only. */
function resCheckTied(?string $products, ?string $gameTypes, array $scenarioIds): void {
    if (($gameTypes !== null || $scenarioIds) && $products !== 'playground') resFail('links_need_tag_hunter');
}

function resTiedScenarioIds(PDO $pdo, int $id): array {
    $stmt = $pdo->prepare('SELECT scenario_id FROM resource_scenarios WHERE resource_id = ?');
    $stmt->execute([$id]);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
}

function resSetScenarios(PDO $pdo, int $id, array $scenarioIds): void {
    $pdo->prepare('DELETE FROM resource_scenarios WHERE resource_id = ?')->execute([$id]);
    $stmt = $pdo->prepare('INSERT INTO resource_scenarios (resource_id, scenario_id) VALUES (?, ?)');
    foreach ($scenarioIds as $sid) $stmt->execute([$id, $sid]);
}

/** Adds 'scenarios' (the tied scenarios: id, uniqid, title, game_type) to output items. */
function resWithScenarios(PDO $pdo, array $items): array {
    if (!$items) return $items;
    $ids = array_map(fn($i) => (int)$i['id'], $items);
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare(
        "SELECT rs.resource_id, s.id, s.uniqid, s.title, s.game_type
           FROM resource_scenarios rs JOIN scenarios s ON s.id = rs.scenario_id
          WHERE rs.resource_id IN ($in) ORDER BY s.title"
    );
    $stmt->execute($ids);
    $map = [];
    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $map[(int)$r['resource_id']][] = ['id' => (int)$r['id'], 'uniqid' => $r['uniqid'], 'title' => $r['title'], 'game_type' => $r['game_type']];
    }
    foreach ($items as &$it) $it['scenarios'] = $map[(int)$it['id']] ?? [];
    unset($it);
    return $items;
}

/** One item as the admin screens get it. */
function resOneOut(PDO $pdo, int $id): array {
    $stmt = $pdo->prepare('SELECT * FROM resources WHERE id = ?');
    $stmt->execute([$id]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$row) resFail('not_found', 404);
    return resWithScenarios($pdo, [resItemOut($row, true)])[0];
}

/** Every section row, keyed by id, in display order (sort_order among siblings). */
function resAllSections(PDO $pdo): array {
    $out = [];
    foreach ($pdo->query('SELECT * FROM resource_sections ORDER BY sort_order, id')->fetchAll(PDO::FETCH_ASSOC) as $s) {
        $out[(int)$s['id']] = $s;
    }
    return $out;
}

/** The ids of a section's sub-sections, at every depth (not the section itself). */
function resDescendants(array $all, int $id): array {
    $children = [];
    foreach ($all as $sid => $s) {
        if (!empty($s['parent_id'])) $children[(int)$s['parent_id']][] = $sid;
    }
    $out = [];
    $stack = $children[$id] ?? [];
    while ($stack) {
        $sid = array_pop($stack);
        if (isset($out[$sid])) continue; // a cycle in bad data must not loop forever
        $out[$sid] = true;
        foreach ($children[$sid] ?? [] as $c) $stack[] = $c;
    }
    return array_keys($out);
}

/** A section's name in the viewer's language (FR name when there is no translation). */
function resSectionName(array $s, string $lang): string {
    $i18n = !empty($s['name_i18n']) ? json_decode($s['name_i18n'], true) : null;
    $name = is_array($i18n) && !empty($i18n[$lang]) ? $i18n[$lang] : $s['name'];
    return trim(preg_replace('/[\\\\\/:*?"<>|\r\n]+/', '-', (string)$name)) ?: 'ressources';
}

/**
 * Why a GENERAL item is hidden from a licensee with this product state, or null
 * when it is visible: 'product' (none of its products is switched on) or
 * 'billing' (switched on, but past the billing grace). An item with no product
 * is for every licensee: any of their products counts, so it is still cut when
 * none is active (end of licence or subscription).
 */
function resHiddenReason(array $item, array $state) {
    $products = LicenseeProducts::parse($item['products']) ?: LicenseeProducts::PRODUCTS;
    $enabled = false;
    foreach ($products as $p) {
        if (!empty($state[$p]['active'])) return null;
        if (!empty($state[$p]['enabled'])) $enabled = true;
    }
    return $enabled ? 'billing' : 'product';
}

/** A licensee's view: private items, sections with their visible items, scenario kits. */
function resClientView(PDO $pdo, int $clientId, bool $withHidden): array {
    $state = LicenseeProducts::state($pdo, $clientId);

    $stmt = $pdo->prepare('SELECT * FROM resources WHERE client_id = ? ORDER BY title');
    $stmt->execute([$clientId]);
    $private = array_map(fn($r) => resItemOut($r, false), $stmt->fetchAll(PDO::FETCH_ASSOC));

    $sections = [];
    foreach ($pdo->query('SELECT * FROM resource_sections ORDER BY sort_order, id')->fetchAll(PDO::FETCH_ASSOC) as $s) {
        $sections[(int)$s['id']] = resSectionOut($s) + ['items' => []];
    }
    foreach ($pdo->query('SELECT * FROM resources WHERE section_id IS NOT NULL ORDER BY title')->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $sid = (int)$r['section_id'];
        if (!isset($sections[$sid])) continue;
        $reason = resHiddenReason($r, $state);
        if ($reason !== null && !$withHidden) continue;
        $item = resItemOut($r, $withHidden);
        if ($withHidden) $item['hidden_reason'] = $reason;
        $sections[$sid]['items'][] = $item;
    }
    // A section shows when it, or one of its sub-sections, has at least one item
    // (for the admin preview: one item at all, hidden ones greyed out). Sections
    // stay a flat list with parent_id; the page nests them.
    $keep = [];
    foreach ($sections as $sid => $s) {
        if (!$s['items']) continue;
        for ($id = $sid; $id && isset($sections[$id]) && !isset($keep[$id]); $id = $sections[$id]['parent_id']) {
            $keep[$id] = true;
        }
    }
    $sections = array_values(array_filter($sections, fn($s) => isset($keep[$s['id']])));
    foreach ($sections as &$sec) $sec['items'] = resWithScenarios($pdo, $sec['items']);
    unset($sec);

    $stmt = $pdo->prepare('SELECT language, license_type FROM clients WHERE id = ?');
    $stmt->execute([$clientId]);
    $client = $stmt->fetch(PDO::FETCH_ASSOC) ?: ['language' => 'fr', 'license_type' => null];

    return [
        'language' => $client['language'] ?: 'fr',
        'products' => $state,
        'private' => $private,
        'sections' => $sections,
        'scenarios' => resScenarioKits($pdo, $clientId, $client, $withHidden),
    ];
}

/**
 * "Par scénario": the scenarios this licensee holds that have at least one
 * visible file in a resource category (Kit de communication, Réseaux sociaux).
 * Same holding rule as scenario_files.php (scenarioFileAppsFor): premium +
 * published product released in its language, or an explicit grant; files
 * filtered by ScenarioFileApps (apps + products counting).
 */
function resScenarioKits(PDO $pdo, int $clientId, array $client, bool $withHidden): array {
    if (!ScenarioFileCategory::migrated($pdo)) return [];
    $cats = ScenarioFileCategory::RESOURCE_CATEGORIES;
    $in = implode(',', array_fill(0, count($cats), '?'));
    $stmt = $pdo->prepare("
        SELECT DISTINCT s.id, s.uniqid, s.title, s.game_type, s.scenario_type, s.status, s.data,
               s.client_id, s.validated_languages, s.medias
          FROM scenarios s
          JOIN scenario_files f ON f.scenario_id = s.id AND f.parent_file_id IS NULL AND f.category IN ($in)
    ");
    $stmt->execute($cats);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if (!$rows) return [];

    $disabledTypes = GameTypes::disabledForClient($pdo, $clientId);
    $lang = ScenarioLanguages::clientLanguage($pdo, $clientId);
    $heldBy = [];
    $byId = [];
    foreach ($rows as $s) {
        if (in_array($s['game_type'], $disabledTypes, true)) continue;
        $premiumProduct = $s['scenario_type'] === 'product'
            && $s['status'] === 'published'
            && ($client['license_type'] ?? null) === 'premium'
            && ScenarioLanguages::hasVisibleLanguage($pdo, $s, $clientId, $lang);
        $held = ScenarioFileApps::heldByClient($pdo, $clientId, $s, $premiumProduct);
        if ($held === []) continue; // not held: never listed
        $heldBy[(int)$s['id']] = $held;
        $byId[(int)$s['id']] = $s;
    }
    $counts = ScenarioFileCategory::countsByScenario($pdo, $heldBy);

    $out = [];
    foreach ($byId as $sid => $s) {
        $c = $counts[$sid] ?? [];
        $kit = [];
        foreach ($cats as $cat) {
            if (!empty($c[$cat])) $kit[$cat] = $c[$cat];
        }
        $hidden = $heldBy[$sid] === false;
        if (!$kit && !($withHidden && $hidden)) continue;
        $medias = $s['medias'] ? json_decode($s['medias'], true) : null;
        $out[] = [
            'id' => $sid,
            'uniqid' => $s['uniqid'],
            'title' => $s['title'],
            'game_type' => $s['game_type'],
            'cover' => ScenarioLanguages::gameVisual(is_array($medias) ? ($medias['images'] ?? null) : null, $lang),
            'counts' => (object)$kit,
            'hidden_reason' => $hidden ? 'billing' : null,
        ];
    }
    usort($out, fn($a, $b) => strcasecmp($a['title'], $b['title']));
    return $out;
}

/** May this caller read the item? Returns the row (dies with 403/404 otherwise). */
function resReadableItem(PDO $pdo, array $auth, int $id): array {
    $stmt = $pdo->prepare('SELECT * FROM resources WHERE id = ?');
    $stmt->execute([$id]);
    $r = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$r) resFail('not_found', 404);
    if ($auth['type'] === 'admin') return $r;
    if ($r['client_id'] !== null) {
        if ((int)$r['client_id'] !== $auth['id']) resFail('not_found', 404);
        return $r;
    }
    if (resHiddenReason($r, LicenseeProducts::state($pdo, $auth['id'])) !== null) resFail('Forbidden', 403);
    return $r;
}

function resFullPath(array $r): ?string {
    if ($r['kind'] !== 'file' || empty($r['file_path'])) return null;
    $root = realpath(resStorageRoot());
    $full = realpath($root . '/' . $r['file_path']);
    if ($full === false || strpos($full, $root) !== 0 || !is_file($full)) return null;
    return $full;
}

/** "Title.ext": the title the licensee clicked, the stored file's extension. */
function resDownloadName(array $r): string {
    $ext = pathinfo((string)($r['original_name'] ?: $r['file_path']), PATHINFO_EXTENSION);
    $base = trim(preg_replace('/[\\\\\/:*?"<>|\r\n]+/', '-', (string)$r['title']));
    if ($base === '') $base = 'fichier';
    if ($ext && strtolower(pathinfo($base, PATHINFO_EXTENSION)) !== strtolower($ext)) $base .= '.' . $ext;
    return $base;
}

function resStream(string $full, string $name, ?string $mime, bool $inline): void {
    while (ob_get_level()) ob_end_clean();
    // Served from the Studio origin: a page or an SVG opened inline could run
    // script with the viewer's session. HTML always downloads; SVG/XML open in
    // a sandbox (no CSP on PDFs: Chrome's viewer refuses a sandboxed PDF).
    $m = strtolower((string)$mime);
    if (strpos($m, 'html') !== false) $inline = false;
    if ($inline && (strpos($m, 'svg') !== false || strpos($m, 'xml') !== false)) {
        header("Content-Security-Policy: default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox");
    }
    $ascii = preg_replace('/[^\x20-\x7E]/', '_', str_replace('"', '', $name));
    header('Content-Type: ' . ($mime ?: 'application/octet-stream'));
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    header('Content-Length: ' . filesize($full));
    header('Cache-Control: private, no-cache, must-revalidate');
    header('X-Content-Type-Options: nosniff');
    readfile($full);
    exit;
}

/** Validate and move an uploaded file into storage; returns the columns to save. */
function resStoreUpload(string $subdir): array {
    if (empty($_FILES['file']) || !is_array($_FILES['file'])) resFail('missing_file');
    $f = $_FILES['file'];
    if (($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        resFail(in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'file_too_large' : 'upload_failed');
    }
    $original = basename((string)$f['name']);
    $ext = strtolower(pathinfo($original, PATHINFO_EXTENSION));
    if ($ext !== '' && in_array($ext, RES_BLOCKED_EXT, true)) resFail('file_type_refused');
    $dir = resStorageRoot() . '/' . $subdir;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) resFail('storage_unavailable', 500);
    $stored = bin2hex(random_bytes(12)) . ($ext !== '' ? '.' . preg_replace('/[^a-z0-9]/', '', $ext) : '');
    if (!move_uploaded_file($f['tmp_name'], $dir . '/' . $stored)) resFail('upload_failed', 500);
    $mime = null;
    if (function_exists('finfo_open')) {
        $fi = finfo_open(FILEINFO_MIME_TYPE);
        $mime = $fi ? (finfo_file($fi, $dir . '/' . $stored) ?: null) : null;
    }
    return [
        'file_path' => $subdir . '/' . $stored,
        'original_name' => mb_substr($original, 0, 255),
        'file_size' => (int)filesize($dir . '/' . $stored),
        'mime_type' => $mime ?: ($f['type'] ?? null),
    ];
}

function resDeleteStored(?string $rel): void {
    if (!$rel) return;
    $root = realpath(resStorageRoot());
    $full = realpath($root . '/' . $rel);
    if ($full !== false && strpos($full, $root) === 0 && is_file($full)) @unlink($full);
}

/** "My file name.pdf" -> "My file name". */
function resTitleFromName(string $name): string {
    $t = trim(pathinfo($name, PATHINFO_FILENAME));
    return $t !== '' ? mb_substr($t, 0, 255) : 'Fichier';
}

/** A bulk request's ids: 1 to 500 distinct positive integers. */
function resIds($raw): array {
    if (!is_array($raw)) resFail('invalid_ids');
    $ids = array_values(array_unique(array_filter(array_map('intval', $raw), fn($i) => $i > 0)));
    if (!$ids || count($ids) > 500) resFail('invalid_ids');
    return $ids;
}

/** The rows of these ids, all of them GENERAL items (in a section), or the request fails. */
function resGeneralRows(PDO $pdo, array $ids): array {
    $in = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT * FROM resources WHERE id IN ($in)");
    $stmt->execute($ids);
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
    if (count($rows) !== count($ids)) resFail('not_found', 404);
    foreach ($rows as $r) {
        if ($r['section_id'] === null) resFail('not_general');
    }
    return $rows;
}

/** section_id XOR client_id from the request, both checked to exist. */
function resTarget(PDO $pdo, array $in): array {
    $sectionId = (int)($in['section_id'] ?? 0);
    $clientId = (int)($in['client_id'] ?? 0);
    if (($sectionId > 0) === ($clientId > 0)) resFail('section_or_client_required');
    if ($sectionId > 0) {
        $stmt = $pdo->prepare('SELECT id FROM resource_sections WHERE id = ?');
        $stmt->execute([$sectionId]);
        if (!$stmt->fetch()) resFail('section_not_found', 404);
        return [$sectionId, null];
    }
    $stmt = $pdo->prepare('SELECT id FROM clients WHERE id = ?');
    $stmt->execute([$clientId]);
    if (!$stmt->fetch()) resFail('client_not_found', 404);
    return [null, $clientId];
}

/** Products from input: required (>=1) for a general item, NULL for a private one. */
/**
 * Products of a GENERAL item, as stored. None ticked = NULL = for every licensee
 * (who has at least one active product, see resHiddenReason). Private items: NULL.
 */
function resProducts($raw, ?int $sectionId) {
    if ($sectionId === null) return null;
    if (is_string($raw)) $raw = array_values(array_filter(explode(',', $raw)));
    if ($raw === null || $raw === []) return null;
    try {
        return LicenseeProducts::encode($raw);
    } catch (InvalidArgumentException $e) {
        resFail('invalid_products');
    }
}

function resUrl($raw): string {
    $url = trim((string)$raw);
    if ($url !== '' && !preg_match('~^https?://~i', $url)) $url = 'https://' . $url;
    if ($url === '' || !filter_var($url, FILTER_VALIDATE_URL) || !preg_match('~^https?://~i', $url)) resFail('invalid_url');
    return mb_substr($url, 0, 2000);
}

function resText($raw, int $max): ?string {
    $t = trim((string)($raw ?? ''));
    return $t === '' ? null : mb_substr($t, 0, $max);
}

function resLog(array $auth, string $action, array $ctx): void {
    try {
        Logger::log('resources', $_SERVER['REQUEST_METHOD'] ?? 'GET', $action, $auth['id'], $ctx, ['success' => true], 200, $auth['type']);
    } catch (Throwable $e) {
        // logging never blocks
    }
}

try {
    $db = Database::getInstance();
    $pdo = $db->getConnection();
    $auth = resAuth($db);
    if (!resMigrated($pdo)) resFail('resources_unavailable', 503);
    $action = $_GET['action'] ?? 'list';
    $post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';

    switch ($action) {
        case 'list':
            if ($auth['type'] !== 'client') resFail('Forbidden', 403);
            resJson(resClientView($pdo, $auth['id'], false));

        case 'preview_as':
            resRequireAdmin($auth);
            $clientId = (int)($_GET['client_id'] ?? 0);
            $stmt = $pdo->prepare('SELECT id FROM clients WHERE id = ?');
            $stmt->execute([$clientId]);
            if (!$stmt->fetch()) resFail('client_not_found', 404);
            resJson(resClientView($pdo, $clientId, true));

        case 'download': {
            $r = resReadableItem($pdo, $auth, (int)($_GET['id'] ?? 0));
            $full = resFullPath($r);
            if ($full === null) resFail('file_missing', 404);
            resStream($full, resDownloadName($r), $r['mime_type'], !empty($_GET['inline']));
        }

        case 'scenario': {
            $stmt = $pdo->prepare('SELECT id, game_type FROM scenarios WHERE uniqid = ?');
            $stmt->execute([(string)($_GET['uniqid'] ?? '')]);
            $sc = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$sc) resFail('not_found', 404);
            $stmt = $pdo->prepare(
                "SELECT r.* FROM resources r
                  WHERE r.section_id IS NOT NULL
                    AND (FIND_IN_SET(?, r.game_types) > 0
                         OR EXISTS (SELECT 1 FROM resource_scenarios rs WHERE rs.resource_id = r.id AND rs.scenario_id = ?))
                  ORDER BY r.title"
            );
            $stmt->execute([(string)$sc['game_type'], (int)$sc['id']]);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            if ($auth['type'] === 'client') {
                $state = LicenseeProducts::state($pdo, $auth['id']);
                $rows = array_values(array_filter($rows, fn($r) => resHiddenReason($r, $state) === null));
            }
            $admin = $auth['type'] === 'admin';
            $items = resWithScenarios($pdo, array_map(fn($r) => resItemOut($r, $admin), $rows));
            // Each item's section, and the sections above it, so the page can
            // show which section ("rubrique") an item sits in.
            $all = resAllSections($pdo);
            $used = [];
            foreach ($rows as $i => $r) {
                $items[$i]['section_id'] = (int)$r['section_id'];
                for ($sid = (int)$r['section_id']; $sid && isset($all[$sid]) && !isset($used[$sid]); $sid = (int)$all[$sid]['parent_id']) {
                    $used[$sid] = true;
                }
            }
            $sections = [];
            foreach ($all as $sid => $s) {
                if (isset($used[$sid])) $sections[] = resSectionOut($s);
            }
            resJson(['items' => $items, 'sections' => $sections]);
        }

        case 'zip': {
            $sectionId = (int)($_GET['section_id'] ?? 0);
            $all = resAllSections($pdo);
            if (!isset($all[$sectionId])) resFail('not_found', 404);
            $section = $all[$sectionId];
            $lang = (string)($_GET['lang'] ?? '');
            // The section and its sub-sections; each sub-section is a folder in the zip.
            $ids = array_merge([$sectionId], resDescendants($all, $sectionId));
            $folder = [$sectionId => ''];
            $pathOf = function (int $id) use (&$pathOf, &$folder, $all, $lang): string {
                if (!isset($folder[$id])) {
                    $folder[$id] = $pathOf((int)$all[$id]['parent_id']) . resSectionName($all[$id], $lang) . '/';
                }
                return $folder[$id];
            };
            $in = implode(',', array_fill(0, count($ids), '?'));
            $stmt = $pdo->prepare("SELECT * FROM resources WHERE section_id IN ($in) AND kind = 'file' ORDER BY title");
            $stmt->execute($ids);
            $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
            if ($auth['type'] === 'client') {
                $state = LicenseeProducts::state($pdo, $auth['id']);
                $items = array_values(array_filter($items, fn($r) => resHiddenReason($r, $state) === null));
            }
            // Same language rule as the page: own language + language-neutral,
            // or everything when "Voir les autres langues" is on.
            if (empty($_GET['all_languages'])) {
                if ($lang !== '') $items = array_values(array_filter($items, fn($r) => $r['language'] === null || $r['language'] === $lang));
            }
            if (!$items) resFail('no_files', 404);
            if (!class_exists('ZipArchive')) resFail('zip_unavailable', 500);
            $tmp = tempnam(sys_get_temp_dir(), 'res');
            $zip = new ZipArchive();
            if ($zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) resFail('zip_failed', 500);
            $used = [];
            foreach ($items as $r) {
                $full = resFullPath($r);
                if ($full === null) continue;
                $name = $pathOf((int)$r['section_id']) . resDownloadName($r);
                // Two items with the same title in one folder: "Title (2).ext".
                $key = mb_strtolower($name);
                if (isset($used[$key])) {
                    $used[$key]++;
                    $ext = pathinfo($name, PATHINFO_EXTENSION);
                    $dir = pathinfo($name, PATHINFO_DIRNAME);
                    $name = ($dir !== '.' ? $dir . '/' : '') . pathinfo($name, PATHINFO_FILENAME) . ' (' . $used[$key] . ')' . ($ext ? '.' . $ext : '');
                } else {
                    $used[$key] = 1;
                }
                // Large media are already compressed: store, do not deflate.
                $zip->addFile($full, $name);
                $zip->setCompressionName($name, ZipArchive::CM_STORE);
            }
            $zip->close();
            $zipName = resSectionName($section, $lang);
            register_shutdown_function(fn() => @unlink($tmp));
            resStream($tmp, $zipName . '.zip', 'application/zip', false);
        }

        // ── admin ────────────────────────────────────────────────────────────
        case 'admin_list': {
            resRequireAdmin($auth);
            $sections = [];
            foreach ($pdo->query('SELECT * FROM resource_sections ORDER BY sort_order, id')->fetchAll(PDO::FETCH_ASSOC) as $s) {
                $sections[(int)$s['id']] = resSectionOut($s) + ['items' => []];
            }
            foreach ($pdo->query('SELECT * FROM resources WHERE section_id IS NOT NULL ORDER BY title')->fetchAll(PDO::FETCH_ASSOC) as $r) {
                if (isset($sections[(int)$r['section_id']])) $sections[(int)$r['section_id']]['items'][] = resItemOut($r, true);
            }
            foreach ($sections as &$sec) $sec['items'] = resWithScenarios($pdo, $sec['items']);
            unset($sec);
            resJson(['sections' => array_values($sections)]);
        }

        case 'scenario_choices': {
            resRequireAdmin($auth);
            $rows = $pdo->query(
                "SELECT id, uniqid, title, game_type, status FROM scenarios WHERE client_id IS NULL ORDER BY game_type, title"
            )->fetchAll(PDO::FETCH_ASSOC);
            resJson(['scenarios' => array_map(fn($r) => [
                'id' => (int)$r['id'], 'uniqid' => $r['uniqid'], 'title' => $r['title'],
                'game_type' => $r['game_type'], 'published' => $r['status'] === 'published',
            ], $rows)]);
        }

        case 'private_list': {
            resRequireAdmin($auth);
            $stmt = $pdo->prepare('SELECT * FROM resources WHERE client_id = ? ORDER BY title');
            $stmt->execute([(int)($_GET['client_id'] ?? 0)]);
            resJson(['items' => array_map(fn($r) => resItemOut($r, true), $stmt->fetchAll(PDO::FETCH_ASSOC))]);
        }

        case 'section_save': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $in = resBody();
            $name = resText($in['name'] ?? '', 190);
            if ($name === null) resFail('name_required');
            $i18n = [];
            foreach (['en', 'es'] as $l) {
                $v = resText($in['name_i18n'][$l] ?? '', 190);
                if ($v !== null) $i18n[$l] = $v;
            }
            $i18nJson = $i18n ? json_encode($i18n, JSON_UNESCAPED_UNICODE) : null;
            $id = (int)($in['id'] ?? 0);
            $all = resAllSections($pdo);
            if ($id > 0 && !isset($all[$id])) resFail('not_found', 404);
            // parent_id: absent = unchanged (new section: top level), null/0 = top level.
            $parentGiven = array_key_exists('parent_id', $in);
            $parentId = (int)($in['parent_id'] ?? 0) ?: null;
            if ($parentId !== null) {
                if (!isset($all[$parentId])) resFail('parent_not_found', 404);
                // Not inside itself, nor inside one of its own sub-sections.
                if ($id > 0 && ($parentId === $id || in_array($parentId, resDescendants($all, $id), true))) {
                    resFail('parent_loop');
                }
            }
            // Last among its new siblings.
            $nextOrder = function () use ($pdo, $parentId): int {
                $stmt = $pdo->prepare('SELECT COALESCE(MAX(sort_order), 0) FROM resource_sections WHERE parent_id <=> ?');
                $stmt->execute([$parentId]);
                return (int)$stmt->fetchColumn() + 1;
            };
            if ($id > 0) {
                $stmt = $pdo->prepare('UPDATE resource_sections SET name = ?, name_i18n = ? WHERE id = ?');
                $stmt->execute([$name, $i18nJson, $id]);
                $oldParent = !empty($all[$id]['parent_id']) ? (int)$all[$id]['parent_id'] : null;
                if ($parentGiven && $parentId !== $oldParent) {
                    $stmt = $pdo->prepare('UPDATE resource_sections SET parent_id = ?, sort_order = ? WHERE id = ?');
                    $stmt->execute([$parentId, $nextOrder(), $id]);
                }
            } else {
                $stmt = $pdo->prepare('INSERT INTO resource_sections (parent_id, name, name_i18n, sort_order) VALUES (?, ?, ?, ?)');
                $stmt->execute([$parentId, $name, $i18nJson, $nextOrder()]);
                $id = (int)$pdo->lastInsertId();
            }
            resLog($auth, 'section_save', ['id' => $id]);
            $stmt = $pdo->prepare('SELECT * FROM resource_sections WHERE id = ?');
            $stmt->execute([$id]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$row) resFail('not_found', 404);
            resJson(['section' => resSectionOut($row)]);
        }

        case 'section_delete': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $id = (int)(resBody()['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT COUNT(*) FROM resources WHERE section_id = ?');
            $stmt->execute([$id]);
            if ((int)$stmt->fetchColumn() > 0) resFail('section_not_empty', 409);
            $stmt = $pdo->prepare('SELECT COUNT(*) FROM resource_sections WHERE parent_id = ?');
            $stmt->execute([$id]);
            if ((int)$stmt->fetchColumn() > 0) resFail('section_has_children', 409);
            $pdo->prepare('DELETE FROM resource_sections WHERE id = ?')->execute([$id]);
            resLog($auth, 'section_delete', ['id' => $id]);
            resJson(['success' => true]);
        }

        case 'section_reorder': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $ids = resBody()['ids'] ?? [];
            if (!is_array($ids)) resFail('invalid_ids');
            $stmt = $pdo->prepare('UPDATE resource_sections SET sort_order = ? WHERE id = ?');
            foreach (array_values($ids) as $i => $id) $stmt->execute([$i + 1, (int)$id]);
            resJson(['success' => true]);
        }

        case 'upload': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            [$sectionId, $clientId] = resTarget($pdo, $_POST);
            $products = resProducts($_POST['products'] ?? '', $sectionId);
            $language = resLang($_POST['language'] ?? null);
            $gameTypes = $sectionId !== null ? resGameTypes($pdo, $_POST['game_types'] ?? '') : null;
            $tiedTo = $sectionId !== null ? resScenarioIds($pdo, $_POST['scenario_ids'] ?? '') : [];
            resCheckTied($products, $gameTypes, $tiedTo);
            $stored = resStoreUpload($sectionId !== null ? 'general/' . $sectionId : 'private/' . $clientId);
            $title = resText($_POST['title'] ?? '', 255) ?? resTitleFromName($stored['original_name']);
            $stmt = $pdo->prepare(
                "INSERT INTO resources (section_id, client_id, kind, title, description, file_path, original_name,
                                        file_size, mime_type, products, game_types, language, content_updated_at, created_by)
                 VALUES (?, ?, 'file', ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)"
            );
            $stmt->execute([
                $sectionId, $clientId, $title, resText($_POST['description'] ?? '', 500),
                $stored['file_path'], $stored['original_name'], $stored['file_size'], $stored['mime_type'],
                $products, $gameTypes, $language, $auth['id'],
            ]);
            $id = (int)$pdo->lastInsertId();
            if ($tiedTo) resSetScenarios($pdo, $id, $tiedTo);
            resLog($auth, 'upload', ['id' => $id, 'section_id' => $sectionId, 'client_id' => $clientId]);
            resJson(['item' => resOneOut($pdo, $id)]);
        }

        case 'replace': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $id = (int)($_POST['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM resources WHERE id = ?');
            $stmt->execute([$id]);
            $r = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$r) resFail('not_found', 404);
            if ($r['kind'] !== 'file') resFail('not_a_file');
            $stored = resStoreUpload($r['section_id'] !== null ? 'general/' . (int)$r['section_id'] : 'private/' . (int)$r['client_id']);
            $stmt = $pdo->prepare(
                'UPDATE resources SET file_path = ?, original_name = ?, file_size = ?, mime_type = ?, content_updated_at = NOW() WHERE id = ?'
            );
            $stmt->execute([$stored['file_path'], $stored['original_name'], $stored['file_size'], $stored['mime_type'], $id]);
            resDeleteStored($r['file_path']);
            resLog($auth, 'replace', ['id' => $id]);
            resJson(['item' => resOneOut($pdo, $id)]);
        }

        case 'link_save': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $in = resBody();
            $title = resText($in['title'] ?? '', 255);
            if ($title === null) resFail('title_required');
            $url = resUrl($in['url'] ?? '');
            $description = resText($in['description'] ?? '', 500);
            $language = resLang($in['language'] ?? null);
            $id = (int)($in['id'] ?? 0);
            if ($id > 0) {
                $stmt = $pdo->prepare("SELECT * FROM resources WHERE id = ? AND kind = 'link'");
                $stmt->execute([$id]);
                $r = $stmt->fetch(PDO::FETCH_ASSOC);
                if (!$r) resFail('not_found', 404);
                $sectionId = $r['section_id'] !== null ? (int)$r['section_id'] : null;
                $products = array_key_exists('products', $in) ? resProducts($in['products'], $sectionId) : $r['products'];
                $general = $sectionId !== null;
                $gameTypes = $general && array_key_exists('game_types', $in) ? resGameTypes($pdo, $in['game_types']) : ($r['game_types'] ?? null);
                $tiedTo = $general && array_key_exists('scenario_ids', $in) ? resScenarioIds($pdo, $in['scenario_ids']) : resTiedScenarioIds($pdo, $id);
                if ($general) resCheckTied($products, $gameTypes, $tiedTo);
                $changed = $url !== $r['url'];
                $stmt = $pdo->prepare(
                    'UPDATE resources SET title = ?, description = ?, url = ?, products = ?, game_types = ?, language = ?'
                    . ($changed ? ', content_updated_at = NOW()' : '') . ' WHERE id = ?'
                );
                $stmt->execute([$title, $description, $url, $products, $gameTypes, $language, $id]);
                if ($general && array_key_exists('scenario_ids', $in)) resSetScenarios($pdo, $id, $tiedTo);
            } else {
                [$sectionId, $clientId] = resTarget($pdo, $in);
                $products = resProducts($in['products'] ?? [], $sectionId);
                $gameTypes = $sectionId !== null ? resGameTypes($pdo, $in['game_types'] ?? null) : null;
                $tiedTo = $sectionId !== null ? resScenarioIds($pdo, $in['scenario_ids'] ?? null) : [];
                resCheckTied($products, $gameTypes, $tiedTo);
                $stmt = $pdo->prepare(
                    "INSERT INTO resources (section_id, client_id, kind, title, description, url, products, game_types, language, content_updated_at, created_by)
                     VALUES (?, ?, 'link', ?, ?, ?, ?, ?, ?, NOW(), ?)"
                );
                $stmt->execute([$sectionId, $clientId, $title, $description, $url, $products, $gameTypes, $language, $auth['id']]);
                $id = (int)$pdo->lastInsertId();
                if ($tiedTo) resSetScenarios($pdo, $id, $tiedTo);
            }
            resLog($auth, 'link_save', ['id' => $id]);
            resJson(['item' => resOneOut($pdo, $id)]);
        }

        case 'item_update': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $in = resBody();
            $id = (int)($in['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM resources WHERE id = ?');
            $stmt->execute([$id]);
            $r = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$r) resFail('not_found', 404);
            $sets = [];
            $params = [];
            if (array_key_exists('title', $in)) {
                $title = resText($in['title'], 255);
                if ($title === null) resFail('title_required');
                $sets[] = 'title = ?';
                $params[] = $title;
            }
            if (array_key_exists('description', $in)) {
                $sets[] = 'description = ?';
                $params[] = resText($in['description'], 500);
            }
            if (array_key_exists('language', $in)) {
                $sets[] = 'language = ?';
                $params[] = resLang($in['language']);
            }
            $sectionId = $r['section_id'] !== null ? (int)$r['section_id'] : null;
            if (array_key_exists('section_id', $in) && $sectionId !== null) {
                // Move to another section (general items only).
                [$sectionId] = resTarget($pdo, ['section_id' => $in['section_id']]);
                $sets[] = 'section_id = ?';
                $params[] = $sectionId;
            }
            $products = $r['products'];
            if (array_key_exists('products', $in)) {
                $products = resProducts($in['products'], $sectionId);
                $sets[] = 'products = ?';
                $params[] = $products;
            }
            $tiedTo = null;
            if ($sectionId !== null) {
                $gameTypes = $r['game_types'] ?? null;
                if (array_key_exists('game_types', $in)) {
                    $gameTypes = resGameTypes($pdo, $in['game_types']);
                    $sets[] = 'game_types = ?';
                    $params[] = $gameTypes;
                }
                if (array_key_exists('scenario_ids', $in)) $tiedTo = resScenarioIds($pdo, $in['scenario_ids']);
                resCheckTied($products, $gameTypes, $tiedTo ?? resTiedScenarioIds($pdo, $id));
            }
            if (!$sets && $tiedTo === null) resFail('nothing_to_update');
            if ($sets) {
                $params[] = $id;
                $pdo->prepare('UPDATE resources SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($params);
            }
            if ($tiedTo !== null) resSetScenarios($pdo, $id, $tiedTo);
            resLog($auth, 'item_update', ['id' => $id]);
            resJson(['item' => resOneOut($pdo, $id)]);
        }

        case 'item_delete': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $id = (int)(resBody()['id'] ?? 0);
            $stmt = $pdo->prepare('SELECT * FROM resources WHERE id = ?');
            $stmt->execute([$id]);
            $r = $stmt->fetch(PDO::FETCH_ASSOC);
            if (!$r) resFail('not_found', 404);
            $pdo->prepare('DELETE FROM resources WHERE id = ?')->execute([$id]);
            resDeleteStored($r['file_path']);
            resLog($auth, 'item_delete', ['id' => $id]);
            resJson(['success' => true]);
        }

        // Bulk edit from the admin page: several GENERAL items at once, in one
        // transaction (all or nothing). Only the fields sent change.
        case 'item_bulk_update': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $in = resBody();
            $ids = resIds($in['ids'] ?? null);
            $rows = resGeneralRows($pdo, $ids);
            $sets = [];
            $params = [];
            if (array_key_exists('language', $in)) {
                $sets[] = 'language = ?';
                $params[] = resLang($in['language']);
            }
            if (array_key_exists('section_id', $in)) {
                [$sectionId] = resTarget($pdo, ['section_id' => $in['section_id']]);
                $sets[] = 'section_id = ?';
                $params[] = $sectionId;
            }
            $newProducts = false;
            if (array_key_exists('products', $in)) {
                $newProducts = resProducts($in['products'], 0);
                $sets[] = 'products = ?';
                $params[] = $newProducts;
            }
            $newGameTypes = false;
            if (array_key_exists('game_types', $in)) {
                $newGameTypes = resGameTypes($pdo, $in['game_types']);
                $sets[] = 'game_types = ?';
                $params[] = $newGameTypes;
            }
            $tiedTo = array_key_exists('scenario_ids', $in) ? resScenarioIds($pdo, $in['scenario_ids']) : null;
            if (!$sets && $tiedTo === null) resFail('nothing_to_update');
            // Every item must still follow the Tag Hunter-only rule once changed.
            foreach ($rows as $r) {
                resCheckTied(
                    $newProducts !== false ? $newProducts : $r['products'],
                    $newGameTypes !== false ? $newGameTypes : ($r['game_types'] ?? null),
                    $tiedTo ?? resTiedScenarioIds($pdo, (int)$r['id'])
                );
            }
            $in_ = implode(',', array_fill(0, count($ids), '?'));
            $pdo->beginTransaction();
            if ($sets) $pdo->prepare('UPDATE resources SET ' . implode(', ', $sets) . " WHERE id IN ($in_)")->execute(array_merge($params, $ids));
            if ($tiedTo !== null) foreach ($ids as $rid) resSetScenarios($pdo, $rid, $tiedTo);
            $pdo->commit();
            resLog($auth, 'item_bulk_update', ['ids' => $ids, 'fields' => array_keys(array_intersect_key($in, ['language' => 1, 'section_id' => 1, 'products' => 1, 'game_types' => 1, 'scenario_ids' => 1]))]);
            $stmt = $pdo->prepare("SELECT * FROM resources WHERE id IN ($in_) ORDER BY title");
            $stmt->execute($ids);
            resJson(['items' => resWithScenarios($pdo, array_map(fn($r) => resItemOut($r, true), $stmt->fetchAll(PDO::FETCH_ASSOC)))]);
        }

        case 'item_bulk_delete': {
            resRequireAdmin($auth);
            if (!$post) resFail('method_not_allowed', 405);
            $ids = resIds(resBody()['ids'] ?? null);
            $rows = resGeneralRows($pdo, $ids);
            $in_ = implode(',', array_fill(0, count($ids), '?'));
            $pdo->beginTransaction();
            $pdo->prepare("DELETE FROM resources WHERE id IN ($in_)")->execute($ids);
            $pdo->commit();
            // Stored files go once the rows are gone.
            foreach ($rows as $r) resDeleteStored($r['file_path']);
            resLog($auth, 'item_bulk_delete', ['ids' => $ids]);
            resJson(['success' => true, 'deleted' => count($ids)]);
        }

        default:
            resFail('Invalid action');
    }
} catch (Throwable $e) {
    error_log('[resources] ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
    resJson(['error' => 'Server error'], 500);
}
