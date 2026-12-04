import type { Guide, GuideGameType, GuideScope } from './types';

/**
 * Release switch, one per game type. While a type is off, only admins see its guides:
 * pages, menu entries, upload help and upload checks. Shared images (background, cover)
 * open with the first type.
 *
 * Turn a type on only when its French, English and Spanish versions are approved.
 * Exception: Mystery (2026-12-01), then Clash and Quest (2026-12-03), were opened in French
 * only, at the owner's request.
 * Other languages see the French text with a notice until it is translated.
 */
const RELEASED: Record<GuideGameType, boolean> = {
  mystery: true,
  tagquest: true,
  tracks: false,
  clash: true,
};

/** At least one game type is open to licensees. */
export const GUIDES_OPEN = Object.values(RELEASED).some(Boolean);

export function canSeeScope(scope: GuideScope, isAdmin: boolean): boolean {
  return isAdmin || (scope === 'common' ? GUIDES_OPEN : RELEASED[scope]);
}

export const canSeeGuide = (guide: Guide, isAdmin: boolean): boolean => canSeeScope(guide.gameType, isAdmin);
