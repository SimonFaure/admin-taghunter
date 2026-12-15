<?php

/**
 * Station visuals ("visuels balises") per language (D-049).
 *
 * Some translated scenarios are played with the SAME printed station visuals in
 * every language; others need one set of visuals per language. An admin sets
 * it by hand, nothing is detected: `scenarios.station_visuals_per_language`
 * = 0 (default) is "Visuels balises : les mêmes pour toutes les langues",
 * 1 is "un jeu par langue".
 *
 * When per-language, the languages the visuals EXIST in are read from the
 * scenario files: the "Visuels balises" document's primary file plus its
 * language versions. Playground then says which set to install at launch, or
 * that there is none in the game's language.
 *
 * Which file is the "Visuels balises" document: `scenario_files.doc_type =
 * 'visuels_balises'` (the checklist type an admin picks), or no explicit type
 * and a name containing "visuel(s) (de/des) balise(s)".
 * +--------------------------------------------------------------------------+
 * | DERIVED FROM studio-taghunter/src/scenarios/documentTypes.ts - KEEP IN    |
 * | SYNC (the game types that require the document and the name pattern).    |
 * +--------------------------------------------------------------------------+
 * A document ticked "Pas de traduction nécessaire" is the same in every
 * language by definition, so its languages are not listed.
 *
 * History: until 2026-12-15 the rule was automatic (per-language when the
 * document had 2+ languages), with a `station_visuals_shared` override. That
 * column is no longer read.
 */
class StationVisuals
{
    const DOC_TYPE = 'visuels_balises';

    /** The game types whose required documents include the station visuals. */
    const GAME_TYPES = ['tagquest', 'mystery', 'clash'];

    /**
     * documentTypes.ts STATION_VISUALS_NAME, applied to the same normalised
     * name. Stricter than the checklist's VISUELS_BALISES, whose bare "balise"
     * branch also matches documents such as "Correspondance cônes / balises".
     */
    const NAME_PATTERN = '/visuels?\s+(de\s+|des\s+)?balises?/';

    /** documentTypes.ts normalize(): lowercase, accents and punctuation removed. */
    private static function normalizeName($name)
    {
        $s = mb_strtolower((string)$name, 'UTF-8');
        if (class_exists('Normalizer')) {
            $s = Normalizer::normalize($s, Normalizer::FORM_D);
            $s = preg_replace('/\p{Mn}+/u', '', $s);
        }
        return trim(preg_replace('/[^a-z0-9]+/', ' ', $s));
    }

    /** Is this primary file the "Visuels balises" document of a $gameType scenario? */
    public static function isStationVisualsFile($gameType, array $primary)
    {
        if (!in_array($gameType, self::GAME_TYPES, true)) return false;
        $docType = $primary['doc_type'] ?? null;
        if ($docType !== null && $docType !== '') return $docType === self::DOC_TYPE;
        return preg_match(self::NAME_PATTERN, self::normalizeName($primary['name'] ?? '')) === 1;
    }

    /** Did an admin set "un jeu par langue" on this scenario row (needs game_type)? */
    public static function isPerLanguage(array $scenario)
    {
        return in_array($scenario['game_type'] ?? null, self::GAME_TYPES, true)
            && (int)($scenario['station_visuals_per_language'] ?? 0) === 1;
    }

    /**
     * `{per_language, languages, document_languages}` for a scenario, from its
     * rows in scenario_files (each needing id, name, language, parent_file_id,
     * doc_type, no_translation) and the admin setting $perLanguage.
     * - document_languages: the languages the "Visuels balises" document
     *   exists in, whatever the setting (sorted).
     * - per_language: the admin setting (always false for a game type without
     *   station visuals).
     * - languages: document_languages when per_language, else empty.
     * Languages outside $visibleLangs (not released to the caller yet) are
     * ignored, as everywhere else.
     */
    public static function fromFiles($gameType, $defaultLang, array $files, ?array $visibleLangs = null, $perLanguage = false)
    {
        $groups = [];
        foreach ($files as $f) {
            $key = ($f['parent_file_id'] ?? null) !== null ? (int)$f['parent_file_id'] : (int)$f['id'];
            $groups[$key][] = $f;
        }

        $languages = [];
        foreach ($groups as $members) {
            $primary = null;
            foreach ($members as $m) {
                if (($m['parent_file_id'] ?? null) === null) $primary = $m;
            }
            // A variant whose primary is gone: nothing to classify it by.
            if ($primary === null || !self::isStationVisualsFile($gameType, $primary)) continue;
            if ((int)($primary['no_translation'] ?? 0) === 1) continue;

            foreach ($members as $m) {
                // A primary with no language tag is in the scenario's own language.
                $lang = $m['language'] ?: (($m['parent_file_id'] ?? null) === null ? $defaultLang : null);
                if (!$lang) continue;
                if ($visibleLangs !== null && !in_array($lang, $visibleLangs, true)) continue;
                $languages[$lang] = true;
            }
        }

        $codes = array_keys($languages);
        sort($codes);
        $perLanguage = (bool)$perLanguage && in_array($gameType, self::GAME_TYPES, true);
        return [
            'per_language'       => $perLanguage,
            'languages'          => $perLanguage ? $codes : [],
            'document_languages' => $codes,
        ];
    }

    /**
     * The Playground sync manifest's `station_visuals` map: uniqid =>
     * {per_language: true, languages: [...]}, ONLY for the scenarios among
     * $uniqids set to one set per language (absent = one set for all).
     * `languages` may hold fewer than two codes (even none) when the
     * translated visuals are not uploaded yet. Languages are narrowed to what
     * $clientId is served. Two queries whatever the number of scenarios.
     */
    public static function manifestMap($db, array $uniqids, $clientId)
    {
        $uniqids = array_values(array_unique(array_filter($uniqids, 'is_string')));
        if (!$uniqids) return [];
        $marks = implode(',', array_fill(0, count($uniqids), '?'));
        $typeMarks = implode(',', array_fill(0, count(self::GAME_TYPES), '?'));
        $scenarios = $db->fetchAll(
            "SELECT id, uniqid, game_type, data, client_id, validated_languages, scenario_type
             FROM scenarios
             WHERE uniqid IN ($marks) AND game_type IN ($typeMarks) AND station_visuals_per_language = 1",
            array_merge($uniqids, self::GAME_TYPES)
        );
        if (!$scenarios) return [];

        $ids = array_map(function ($s) { return (int)$s['id']; }, $scenarios);
        $idMarks = implode(',', array_fill(0, count($ids), '?'));
        $byScenario = [];
        foreach ($db->fetchAll(
            "SELECT id, scenario_id, name, language, parent_file_id, doc_type, no_translation
             FROM scenario_files WHERE scenario_id IN ($idMarks)",
            $ids
        ) ?: [] as $f) {
            $byScenario[(int)$f['scenario_id']][] = $f;
        }

        $map = [];
        foreach ($scenarios as $s) {
            $result = self::fromFiles(
                (string)$s['game_type'],
                ScenarioLanguages::fromData($s['data'] ?? null)[0],
                $byScenario[(int)$s['id']] ?? [],
                ScenarioLanguages::visibleLanguages($db, $s, $clientId),
                true
            );
            $map[$s['uniqid']] = ['per_language' => true, 'languages' => $result['languages']];
        }
        return $map;
    }

    /**
     * Same, reading the scenario's files from the database. $db is a PDO or
     * the Database wrapper; $scenario needs id, game_type, data and
     * station_visuals_per_language.
     */
    public static function forScenario($db, array $scenario, ?array $visibleLangs = null)
    {
        $sql = 'SELECT id, name, language, parent_file_id, doc_type, no_translation
                FROM scenario_files WHERE scenario_id = ?';
        $params = [(int)$scenario['id']];
        if ($db instanceof PDO) {
            $stmt = $db->prepare($sql);
            $stmt->execute($params);
            $files = $stmt->fetchAll(PDO::FETCH_ASSOC);
        } else {
            $files = $db->fetchAll($sql, $params);
        }
        $defaultLang = ScenarioLanguages::fromData($scenario['data'] ?? null)[0];
        return self::fromFiles(
            (string)($scenario['game_type'] ?? ''),
            $defaultLang,
            $files ?: [],
            $visibleLangs,
            self::isPerLanguage($scenario)
        );
    }
}
