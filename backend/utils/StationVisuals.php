<?php

/**
 * Station visuals ("visuels balises") per language (D-049).
 *
 * Some translated scenarios are played with the SAME printed station visuals in
 * every language; others need one set of visuals per language. Nothing is set by
 * hand: a scenario needs one set per language exactly when its "Visuels
 * balises" document exists in several languages in the scenario files (a
 * primary file plus language versions).
 *
 * Which file is the "Visuels balises" document: `scenario_files.doc_type =
 * 'visuels_balises'` (the checklist type an admin picks), or no explicit type
 * and a name containing "visuel(s) (de/des) balise(s)".
 * +--------------------------------------------------------------------------+
 * | DERIVED FROM studio-taghunter/src/scenarios/documentTypes.ts - KEEP IN    |
 * | SYNC (the game types that require the document and the name pattern).    |
 * +--------------------------------------------------------------------------+
 * A document ticked "Pas de traduction nécessaire" is the same in every
 * language by definition, so it never makes a scenario per-language.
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

    /**
     * `{per_language: bool, languages: [codes]}` for a scenario, from its rows
     * in scenario_files (each needing id, name, language, parent_file_id,
     * doc_type, no_translation). `languages` lists the languages the visuals
     * exist in (only filled when per_language). Languages outside $visibleLangs
     * (not released to the caller yet) are ignored, as everywhere else.
     */
    public static function fromFiles($gameType, $defaultLang, array $files, ?array $visibleLangs = null)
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

            $docLangs = [];
            foreach ($members as $m) {
                // A primary with no language tag is in the scenario's own language.
                $lang = $m['language'] ?: (($m['parent_file_id'] ?? null) === null ? $defaultLang : null);
                if (!$lang) continue;
                if ($visibleLangs !== null && !in_array($lang, $visibleLangs, true)) continue;
                $docLangs[$lang] = true;
            }
            if (count($docLangs) >= 2) $languages += $docLangs;
        }

        $codes = array_keys($languages);
        sort($codes);
        return ['per_language' => count($codes) >= 2, 'languages' => $codes];
    }

    /**
     * The Playground sync manifest's `station_visuals` map: uniqid =>
     * {per_language: true, languages: [...]}, ONLY for the scenarios among
     * $uniqids that need one set per language (absent = one set for all).
     * Languages are narrowed to what $clientId is served. Two queries whatever
     * the number of scenarios.
     */
    public static function manifestMap($db, array $uniqids, $clientId)
    {
        $uniqids = array_values(array_unique(array_filter($uniqids, 'is_string')));
        if (!$uniqids) return [];
        $marks = implode(',', array_fill(0, count($uniqids), '?'));
        $typeMarks = implode(',', array_fill(0, count(self::GAME_TYPES), '?'));
        $scenarios = $db->fetchAll(
            "SELECT id, uniqid, game_type, data, client_id, validated_languages, scenario_type
             FROM scenarios WHERE uniqid IN ($marks) AND game_type IN ($typeMarks)",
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
            $files = $byScenario[(int)$s['id']] ?? [];
            if (!$files) continue;
            $result = self::fromFiles(
                (string)$s['game_type'],
                ScenarioLanguages::fromData($s['data'] ?? null)[0],
                $files,
                ScenarioLanguages::visibleLanguages($db, $s, $clientId)
            );
            if ($result['per_language']) $map[$s['uniqid']] = $result;
        }
        return $map;
    }

    /** Same, reading the scenario's files from the database (Database wrapper). */
    public static function forScenario($db, array $scenario, ?array $visibleLangs = null)
    {
        $files = $db->fetchAll(
            'SELECT id, name, language, parent_file_id, doc_type, no_translation
             FROM scenario_files WHERE scenario_id = ?',
            [(int)$scenario['id']]
        );
        $defaultLang = ScenarioLanguages::fromData($scenario['data'] ?? null)[0];
        return self::fromFiles((string)($scenario['game_type'] ?? ''), $defaultLang, $files ?: [], $visibleLangs);
    }
}
