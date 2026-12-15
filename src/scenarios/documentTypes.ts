/**
 * The documents a product scenario must ship with, per game type, and how a
 * scenario file is recognised as one of them.
 *
 * A file's type is `scenario_files.doc_type`: an explicit choice made in the
 * admin scenario details panel, or NULL = automatic, in which case it is
 * recognised from the file NAME here. The explicit choice always wins,
 * including "other". Checklist only - licensees and playgrounds never read it.
 *
 * Decision record: memory project_scenario_overview_mandatory_rules.
 */

export const OTHER_DOC_TYPE = 'other';

export interface DocumentType {
  id: string;
  label: string;
  /** Matched against the file name, lowercased, accents and punctuation removed. */
  pattern: RegExp;
}

const FICHE_MISSION = /fiche\s+(de\s+)?mission/;
const VISUELS_BALISES = /visuels?\s+(des?\s+)?balises?|balises?/;
const PHOTOCALL = /photo\s?call/;

const DOCS: Record<string, DocumentType> = {
  fiche_mission_a4: { id: 'fiche_mission_a4', label: 'Fiche de mission A4', pattern: FICHE_MISSION },
  fiche_mission_a5: { id: 'fiche_mission_a5', label: 'Fiche mission A5', pattern: FICHE_MISSION },
  livret_jeu_a5: { id: 'livret_jeu_a5', label: 'Livret de jeu A5', pattern: /livret/ },
  visuels_balises: { id: 'visuels_balises', label: 'Visuels balises', pattern: VISUELS_BALISES },
  photocall: { id: 'photocall', label: 'Photocall', pattern: PHOTOCALL },
  affiche_a3: { id: 'affiche_a3', label: 'Affiche A3', pattern: /affiche/ },
  roll_up: { id: 'roll_up', label: 'Roll Up', pattern: /roll\s?up|kakemono/ },
};

/** Required documents, in display order. Keyed by `scenarios.game_type`. */
export const REQUIRED_DOCUMENTS: Record<string, readonly DocumentType[]> = {
  tagquest: [DOCS.fiche_mission_a4, DOCS.visuels_balises, DOCS.photocall],
  mystery: [DOCS.livret_jeu_a5, DOCS.visuels_balises, DOCS.photocall],
  tracks: [DOCS.fiche_mission_a5],
  clash: [DOCS.affiche_a3, DOCS.roll_up, DOCS.visuels_balises],
};

export const requiredDocuments = (gameType: string): readonly DocumentType[] =>
  REQUIRED_DOCUMENTS[gameType] ?? [];

const normalize = (name: string): string =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** The required document a file NAME points at for this game type, or "other". */
export function detectDocumentType(gameType: string, fileName: string): string {
  const name = normalize(fileName);
  return requiredDocuments(gameType).find((d) => d.pattern.test(name))?.id ?? OTHER_DOC_TYPE;
}

/** A file's effective type: its explicit `doc_type`, else recognised from its name. */
export function resolveDocumentType(gameType: string, fileName: string, docType?: string | null): string {
  return docType || detectDocumentType(gameType, fileName);
}

/** The scenario file fields stationVisualsLanguages() reads. */
export interface StationVisualsFile {
  id: number;
  name: string;
  language?: string | null;
  parent_file_id?: number | null;
  doc_type?: string | null;
  no_translation?: boolean;
}

/**
 * A station visuals document recognised by NAME for D-049. Stricter than the
 * checklist's VISUELS_BALISES, whose bare "balise" branch also catches
 * documents such as "Correspondance cônes / balises".
 */
const STATION_VISUALS_NAME = /visuels?\s+(de\s+|des\s+)?balises?/;

/**
 * Station visuals per language (D-049): the languages the "Visuels balises"
 * document exists in when there are at least two of them, i.e. the scenario is
 * played with one set of printed visuals per language. Empty = one set for
 * every language (or no visuals document). A primary file without a language
 * is in the scenario's default language; a document ticked "Pas de traduction
 * nécessaire" never counts.
 *
 * These are the DOCUMENT's languages only: an admin can still set the scenario
 * by hand to "the same for every language" (`scenarios.station_visuals_shared`),
 * which the caller checks; the server applies it in StationVisuals::fromFiles.
 *
 * Mirrored server-side by backend/utils/StationVisuals.php (what Playground
 * gets) - KEEP IN SYNC.
 */
export function stationVisualsLanguages(
  gameType: string,
  files: readonly StationVisualsFile[],
  defaultLang: string,
): string[] {
  if (!requiredDocuments(gameType).some((d) => d.id === 'visuels_balises')) return [];
  const isVisuals = (f: StationVisualsFile) =>
    f.doc_type ? f.doc_type === 'visuels_balises' : STATION_VISUALS_NAME.test(normalize(f.name));
  const groups = new Map<number, StationVisualsFile[]>();
  for (const f of files) {
    const key = f.parent_file_id ?? f.id;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  const langs = new Set<string>();
  for (const members of groups.values()) {
    const primary = members.find((m) => m.parent_file_id == null);
    if (!primary || primary.no_translation) continue;
    if (!isVisuals(primary)) continue;
    const docLangs = new Set(
      members
        .map((m) => m.language || (m.parent_file_id == null ? defaultLang : ''))
        .filter((l): l is string => !!l),
    );
    if (docLangs.size >= 2) docLangs.forEach((l) => langs.add(l));
  }
  return [...langs].sort();
}

export function documentTypeLabel(gameType: string, id: string): string {
  return requiredDocuments(gameType).find((d) => d.id === id)?.label ?? 'Autre';
}
