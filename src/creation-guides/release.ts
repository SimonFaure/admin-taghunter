import type { Guide, GuideGameType, GuideScope } from './types';

/**
 * Release switch, one per game type. While a type is off, only admins see its guides:
 * pages, menu entries, upload help and upload checks. Shared images (background, cover)
 * open with the first type.
 *
 * Turn a type on only when its French, English and Spanish versions are approved.
 * Exception: Mystery (2026-12-01), then Clash and Quest (2026-12-03), were opened in French
 * only, at the owner's request.
 * Licensees whose language is not released (RELEASED_LANGS below) see the French text with a
 * notice.
 */
const RELEASED: Record<GuideGameType, boolean> = {
  mystery: true,
  tagquest: true,
  tracks: false,
  clash: true,
};

/**
 * Languages open to licensees. Admins see every generated language (language menu on the
 * guides page) so they can check a translation before it is opened here.
 * English and Spanish were added 2026-12-08, not yet approved.
 */
const RELEASED_LANGS: readonly string[] = ['fr'];

export const canSeeLang = (lang: string): boolean => RELEASED_LANGS.includes(lang);

/** At least one game type is open to licensees. */
export const GUIDES_OPEN = Object.values(RELEASED).some(Boolean);

export function canSeeScope(scope: GuideScope, isAdmin: boolean): boolean {
  return isAdmin || (scope === 'common' ? GUIDES_OPEN : RELEASED[scope]);
}

export const canSeeGuide = (guide: Guide, isAdmin: boolean): boolean => canSeeScope(guide.gameType, isAdmin);
