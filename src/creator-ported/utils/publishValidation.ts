import { TRACKS_MAX_CHECKPOINTS } from '../../scenarios/bodies/tracks/limits';
import { DEFAULT_CLASH_PURGE_STATION } from '../../scenarios/bodies/clash/defaults';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  field: string;
  message: string;
  severity: ValidationSeverity;
}

/** One rule that was evaluated, whether it passed or not. */
export interface ValidationCheck extends ValidationIssue {
  ok: boolean;
  /**
   * A guard against an inconsistent or over-limit setup (not something to fill
   * in): only meaningful when it fails, so the Scenario overview hides it once
   * it passes.
   */
  guard?: boolean;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  /** Every rule evaluated, passed ones included - the Scenario overview's checklist. */
  checks: ValidationCheck[];
}

// The cover (`game_visual`) is optional for every game type (user, 2026-12-04):
// no rule here, so the Scenario overview lists it under "Optional, not provided".
function check(issues: ValidationCheck[], condition: boolean, field: string, message: string, severity: ValidationSeverity) {
  issues.push({ field, message, severity, ok: condition });
}

function guard(issues: ValidationCheck[], condition: boolean, field: string, message: string, severity: ValidationSeverity) {
  issues.push({ field, message, severity, ok: condition, guard: true });
}

function result(checks: ValidationCheck[]): ValidationResult {
  const failed = checks.filter((c) => !c.ok).map(({ field, message, severity }) => ({ field, message, severity }));
  return {
    valid: failed.filter((i) => i.severity === 'error').length === 0,
    errors: failed.filter((i) => i.severity === 'error'),
    warnings: failed.filter((i) => i.severity === 'warning'),
    checks,
  };
}

export function validateTagquestConfig(config: any, scenarioTitle: string, scenarioDescription: string): ValidationResult {
  const issues: ValidationCheck[] = [];

  check(issues, !!scenarioTitle?.trim(), 'title', 'Titre du scénario requis', 'error');
  check(issues, !!scenarioDescription?.trim(), 'description', 'Description du scénario requise', 'warning');
  check(issues, !!config.background_image, 'background_image', 'Image de fond requise', 'error');
  if (config.use_default_template === false) {
    check(issues, !!config.custom_template, 'custom_template', 'Modèle personnalisé requis quand « Utiliser le modèle par défaut » est désactivé', 'error');
  }

  const questCount = config.quests?.length ?? 0;
  check(issues, questCount > 0, 'quests', 'Au moins une quête requise', 'error');
  guard(issues, questCount <= 6, 'quests', 'Quest accepte 6 quêtes au maximum', 'error');

  if (questCount > 0) {
    config.quests.forEach((q: any, i: number) => {
      check(issues, !!q.main_image, `quests[${i}].main_image`, `Quête ${i + 1} : image principale requise`, 'error');
      check(issues, !!q.image_1, `quests[${i}].image_1`, `Quête ${i + 1} : pièce en haut à gauche requise`, 'error');
      check(issues, !!q.image_2, `quests[${i}].image_2`, `Quête ${i + 1} : pièce en haut à droite requise`, 'error');
      check(issues, !!q.image_3, `quests[${i}].image_3`, `Quête ${i + 1} : pièce en bas à gauche requise`, 'error');
      check(issues, !!q.image_4, `quests[${i}].image_4`, `Quête ${i + 1} : pièce en bas à droite requise`, 'error');
      check(issues, !!q.name, `quests[${i}].name`, `Quête ${i + 1} : nom requis`, 'warning');
      check(issues, !!q.points && q.points !== '0', `quests[${i}].points`, `Quête ${i + 1} : les points doivent être supérieurs à 0`, 'warning');
    });
  }

  const levelCount = Object.keys(config.levels ?? {}).length;
  check(issues, levelCount > 0, 'levels', 'Au moins un niveau requis', 'warning');

  // Malus station: the trap balise whose every punch costs `malus_points`.
  // Points without a station (or the reverse) is always an authoring oversight
  // - the feature is inert either way. The "not also a pattern station" rule
  // needs pattern_items, which this sync validator has no access to; it is
  // enforced at selection time by both pickers in the tagquest editor.
  // Signed or not: the editor asks for a negative value, older scenarios are positive.
  const malusPoints = Math.abs(parseInt(String(config.malus_points ?? '0'), 10) || 0);
  const malusStation = config.malus_station ?? null;
  guard(issues, !(malusPoints > 0 && malusStation == null), 'malus_station', "Des points de malus sont définis mais aucune balise malus n'est choisie : aucun bip ne déclenchera le malus", 'warning');
  guard(issues, !(malusStation != null && malusPoints <= 0), 'malus_points', 'Une balise malus est choisie mais les points de malus sont à 0 : la biper ne coûtera rien', 'warning');

  check(issues, !!config.end_station && config.end_station !== '0', 'end_station', 'Le numéro de la balise de fin doit être renseigné', 'warning');
  check(issues, !!config.default_time && config.default_time !== '0', 'default_time', 'La durée de jeu par défaut doit être supérieure à 0', 'warning');

  return result(issues);
}

export function validateMysteryConfig(config: any, scenarioTitle: string, scenarioDescription: string): ValidationResult {
  const issues: ValidationCheck[] = [];

  check(issues, !!scenarioTitle?.trim(), 'title', 'Titre du scénario requis', 'error');
  check(issues, !!scenarioDescription?.trim(), 'description', 'Description du scénario requise', 'warning');
  check(issues, !!config.background_image, 'background_image', 'Image de fond requise', 'error');
  check(issues, !!config.levels_gauge_image, 'levels_gauge_image', 'Jauge vide, fond requise', 'warning');
  check(issues, !!config.levels_gauge_image_with_content, 'levels_gauge_image_with_content', 'Jauge vide, cadre requise', 'warning');
  check(issues, !!config.time_background_image, 'time_background_image', 'Fond du temps requis', 'warning');
  check(issues, !!config.score_background_image, 'score_background_image', 'Fond du score requis', 'warning');
  check(issues, !!config.enigmas_header_image, 'enigmas_header_image', 'En-tête des énigmes requis', 'warning');

  const enigmaCount = config.enigmas?.length ?? 0;
  check(issues, enigmaCount > 0, 'enigmas', 'Au moins une énigme requise', 'error');

  if (enigmaCount > 0) {
    config.enigmas.forEach((e: any, i: number) => {
      check(issues, !!e.good_answer_image, `enigmas[${i}].good_answer_image`, `Énigme ${i + 1} : image de la bonne réponse requise`, 'error');
      check(issues, !!e.text, `enigmas[${i}].text`, `Énigme ${i + 1} : question / texte requis`, 'warning');
      check(issues, !!e.good_answer_points && e.good_answer_points !== '0', `enigmas[${i}].good_answer_points`, `Énigme ${i + 1} : les points de bonne réponse doivent être supérieurs à 0`, 'warning');
    });
  }

  const levelCount = Object.keys(config.levels ?? {}).length;
  check(issues, levelCount > 0, 'levels', 'Au moins un niveau requis', 'warning');

  check(issues, !!config.default_time && config.default_time !== '0', 'default_time', 'La durée de jeu par défaut doit être supérieure à 0', 'warning');
  check(issues, !!config.score_full_game && config.score_full_game !== '0', 'score_full_game', 'Le score pour remplir la jauge doit être supérieur à 0', 'warning');

  return result(issues);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateClashConfig(config: any, scenarioTitle: string, scenarioDescription: string): ValidationResult {
  const issues: ValidationCheck[] = [];

  check(issues, !!scenarioTitle?.trim(), 'title', 'Titre du scénario requis', 'error');
  check(issues, !!scenarioDescription?.trim(), 'description', 'Description du scénario requise', 'warning');
  check(issues, !!config.map_image, 'map_image', 'Carte des territoires requise', 'error');

  const clans = config.clans ?? [];
  check(issues, clans.length >= 2, 'clans', 'Au moins 2 clans requis', 'error');
  guard(issues, clans.length <= 4, 'clans', 'Clash accepte 4 clans au maximum', 'error');
  clans.forEach((clan: any, i: number) => {
    check(issues, !!clan.banner, `clans[${i}].banner`, `Clan ${i + 1} : bannière requise`, 'error');
    check(issues, !!clan.logo, `clans[${i}].logo`, `Clan ${i + 1} : logo / emblème requis`, 'error');
    check(issues, !!clan.name, `clans[${i}].name`, `Clan ${i + 1} : nom par défaut requis`, 'warning');
  });

  const territories = config.territories ?? [];
  check(issues, territories.length >= 2, 'territories', 'Au moins 2 territoires requis', 'error');
  territories.forEach((t: any, ti: number) => {
    const balises = Array.isArray(t.balises) ? t.balises : [];
    check(issues, balises.length > 0, `territories[${ti}].balises`, `Territoire ${ti + 1} : au moins une balise requise`, 'error');
    check(issues, !!t.points && t.points !== '0', `territories[${ti}].points`, `Territoire ${ti + 1} : les points par minute doivent être supérieurs à 0`, 'warning');
  });

  // A balise belongs to at most one territory - the playground's validation
  // model has no notion of shared balises, so a duplicate silently breaks
  // crediting. The editor's picker prevents this; guard hand-edited data.
  const baliseOwner = new Map<number, number>();
  territories.forEach((t: { balises?: unknown }, ti: number) => {
    (Array.isArray(t.balises) ? t.balises : []).forEach((n: number) => {
      if (baliseOwner.has(n)) {
        guard(issues, false, `territories[${ti}].balises`, `Territoire ${ti + 1} : la balise ${n} est déjà utilisée par le territoire ${baliseOwner.get(n)! + 1} (une balise ne peut appartenir qu'à un seul territoire)`, 'error');
      } else {
        baliseOwner.set(n, ti);
      }
    });
  });

  // The Purge media is optional (no image ⇒ feature disabled at launch), but a
  // sound without an image will never play - flag the likely oversight.
  guard(issues, !(config.purge_sound && !config.purge_image), 'purge_sound', "Un son de purge est défini mais il n'y a pas d'image de purge : la purge reste désactivée (et le son ne joue jamais) tant qu'aucune image n'est téléversée", 'warning');

  // The purge station can never double as a territory balise: the same physical
  // punch cannot both validate a territory and fire a purge, and the playground
  // silently disables the purge for the whole launch when it collides. Refuse
  // it here instead (retours #50).
  const purgeStation = Number(config.purge_station ?? DEFAULT_CLASH_PURGE_STATION);
  territories.forEach((t: { balises?: unknown }, ti: number) => {
    const balises = Array.isArray(t.balises) ? t.balises : [];
    guard(
      issues,
      !balises.includes(purgeStation),
      `territories[${ti}].balises`,
      `Territoire ${ti + 1} : la balise ${purgeStation} est la balise de purge. Une balise ne peut pas à la fois valider un territoire et déclencher une purge : retirez-la ici, ou changez la balise de purge dans « La Purge ».`,
      'error',
    );
  });

  check(issues, !!config.default_time && config.default_time !== '0', 'default_time', 'La durée de jeu par défaut doit être supérieure à 0', 'warning');

  return result(issues);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function validateTracksConfig(config: any, scenarioTitle: string, scenarioDescription: string): ValidationResult {
  const issues: ValidationCheck[] = [];

  check(issues, !!scenarioTitle?.trim(), 'title', 'Titre du scénario requis', 'error');
  check(issues, !!scenarioDescription?.trim(), 'description', 'Description du scénario requise', 'warning');
  check(issues, !!config.background_image, 'background_image', 'Image de fond requise', 'error');
  check(issues, !!config.map_image, 'map_image', 'Image de la carte requise', 'error');
  check(issues, !!config.team_name_background_image, 'team_name_background_image', "Cadre du nom d'équipe requis", 'warning');
  check(issues, !!config.timer_background_image, 'timer_background_image', 'Cadre du chronomètre requis', 'warning');
  check(issues, !!config.score_background_image, 'score_background_image', 'Cadre du score requis', 'warning');

  const checkpointCount = config.checkpoints?.length ?? 0;
  check(issues, checkpointCount > 0, 'checkpoints', 'Au moins un point de contrôle requis', 'error');
  // Hard cap (retours point 48) - blocks publishing a course over the limit
  // instead of quietly cutting it down. The editor also refuses to add past it.
  guard(
    issues,
    checkpointCount <= TRACKS_MAX_CHECKPOINTS,
    'checkpoints',
    `Un scénario Track ne peut pas dépasser ${TRACKS_MAX_CHECKPOINTS} points de contrôle (celui-ci en a ${checkpointCount}) : supprimez ceux en trop`,
    'error',
  );

  if (checkpointCount > 0 && config.checkpoints_unique_image !== true) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    config.checkpoints.forEach((c: any, i: number) => {
      check(issues, !!c.image, `checkpoints[${i}].image`, `Point de contrôle ${i + 1} : image requise quand chaque point de contrôle a sa propre icône`, 'warning');
    });
  }
  if (checkpointCount > 0 && config.checkpoints_unique_image === true) {
    check(issues, !!config.checkpoints_unique_image_id, 'checkpoints_unique_image_id', 'Icône de point de contrôle commune requise quand le mode icône commune est activé', 'error');
  }

  const routes = config.routes ?? {};
  const anyRoute = Object.values(routes).some((r) => (r as { enabled?: boolean })?.enabled);
  check(issues, anyRoute, 'routes', 'Au moins un parcours doit être activé', 'error');

  const displays = config.displays ?? {};
  const anyDisplay = Object.values(displays).some((d) => (d as { enabled?: boolean })?.enabled);
  check(issues, anyDisplay, 'displays', "Au moins un mode d'affichage doit être activé", 'error');

  const playModes = config.play_modes ?? {};
  const anyPlayMode = Object.values(playModes).some((p) => (p as { enabled?: boolean })?.enabled);
  check(issues, anyPlayMode, 'play_modes', 'Au moins un mode de jeu doit être activé', 'error');

  const scoreTypes = config.score_types ?? {};
  const enabledScores = Object.entries(scoreTypes).filter(([, v]) => (v as { enabled?: boolean })?.enabled);
  check(issues, enabledScores.length > 0, 'score_types', 'Au moins un type de score doit être activé', 'error');
  const hasDefault = enabledScores.some(([, v]) => (v as { default?: boolean })?.default);
  check(issues, enabledScores.length === 0 || hasDefault, 'score_types', 'Un des types de score activés doit être marqué par défaut', 'warning');

  check(issues, !!config.default_time && config.default_time !== '0', 'default_time', 'La durée de jeu par défaut doit être supérieure à 0', 'warning');

  return result(issues);
}
