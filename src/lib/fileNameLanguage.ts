/**
 * Guess a document's language from its file name, so uploading a translation
 * on the scenario details page pre-selects the Language dropdown.
 *
 * Translators usually tag the copy with a country / language code at the end
 * of the name: `Regles_GB.pdf`, `Rules-SP.docx`, `Reglas ES.pdf`,
 * `Rules (DE).pdf`. Only a code at the END of the base name counts, and it
 * must be separated from the rest by `_`, `-`, `.`, a space or brackets, so a
 * name merely ending in those letters ("Final.pdf" -> no "AL") never matches.
 */

import type { Lang } from '../i18n/languages';

/** Upper-cased suffix -> language. Country codes translators use as well. */
const SUFFIX_TO_LANG: Record<string, Lang> = {
  // English
  EN: 'en', GB: 'en', UK: 'en', US: 'en', ENG: 'en', ENGLISH: 'en', ANGLAIS: 'en',
  // French
  FR: 'fr', FRA: 'fr', FRE: 'fr', FRENCH: 'fr', FRANCAIS: 'fr',
  // Spanish
  ES: 'es', SP: 'es', SPA: 'es', ESP: 'es', SPANISH: 'es', ESPANOL: 'es', ESPAGNOL: 'es',
  // German
  DE: 'de', GE: 'de', GER: 'de', DEU: 'de', GERMAN: 'de', DEUTSCH: 'de', ALLEMAND: 'de',
  // Italian
  IT: 'it', ITA: 'it', ITALIAN: 'it', ITALIANO: 'it', ITALIEN: 'it',
  // Portuguese
  PT: 'pt', BR: 'pt', POR: 'pt', PORTUGUESE: 'pt', PORTUGUES: 'pt', PORTUGAIS: 'pt',
  // Dutch
  NL: 'nl', NLD: 'nl', DUT: 'nl', DUTCH: 'nl', NEDERLANDS: 'nl', NEERLANDAIS: 'nl',
  // Polish
  PL: 'pl', POL: 'pl', POLISH: 'pl', POLSKI: 'pl', POLONAIS: 'pl',
  // Russian
  RU: 'ru', RUS: 'ru', RUSSIAN: 'ru', RUSSE: 'ru',
  // Japanese
  JA: 'ja', JP: 'ja', JPN: 'ja', JAPANESE: 'ja', JAPONAIS: 'ja',
  // Chinese
  ZH: 'zh', CN: 'zh', ZHO: 'zh', CHI: 'zh', CHINESE: 'zh', CHINOIS: 'zh',
  // Arabic
  AR: 'ar', ARA: 'ar', ARABIC: 'ar', ARABE: 'ar',
};

/** Strip the extension: `Rules_GB.pdf` -> `Rules_GB`. */
export function fileBaseName(fileName: string): string {
  return fileName.replace(/\.[^/.]+$/, '');
}

const SUFFIX_RE = /^(.*?)[\s._-]*[([]?\s*([A-Za-zÀ-ſ]{2,10})\s*[)\]]?$/;
const SEPARATED_RE = /[\s._\-([]\s*[A-Za-zÀ-ſ]{2,10}\s*[)\]]?$/;

/**
 * Detect the language tagged at the end of a file name.
 * Returns the language and the base name without that tag (`Rules_GB.pdf` ->
 * `{ lang: 'en', baseName: 'Rules' }`), or null when nothing matches.
 */
export function detectLanguageFromFileName(
  fileName: string,
): { lang: Lang; baseName: string } | null {
  const base = fileBaseName(fileName).trim();
  if (!SEPARATED_RE.test(base)) return null;
  const m = base.match(SUFFIX_RE);
  if (!m) return null;
  const rest = m[1].replace(/[\s._-]+$/, '');
  if (!rest) return null; // the whole name is the code ("EN.pdf"): too weak
  const key = m[2]
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
  const lang = SUFFIX_TO_LANG[key];
  return lang ? { lang, baseName: rest } : null;
}
