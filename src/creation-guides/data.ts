import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { canSeeLang } from './release';
import type { Guide, GuideData } from './types';

// Loaded on demand. The glob is simply empty when nothing has been generated yet, so the
// Studio still builds and runs: the guides just don't show up.
const files = import.meta.glob<GuideData>('./_generated/guides.*.json', { import: 'default' });
const SOURCE_LANG = 'fr';
const fileOf = (lang: string) => `./_generated/guides.${lang}.json`;

/** The guide languages, in menu order. */
export const GUIDE_LANGS = ['fr', 'en', 'es'] as const;
export type GuideLang = (typeof GUIDE_LANGS)[number];
export const GUIDE_LANG_NAMES: Record<GuideLang, string> = { fr: 'Français', en: 'English', es: 'Español' };

/** The languages that have been generated. */
export const generatedLangs = (): GuideLang[] => GUIDE_LANGS.filter((l) => files[fileOf(l)]);

const cache = new Map<string, Promise<GuideData | null>>();

function load(lang: string): Promise<GuideData | null> {
  const file = [lang, SOURCE_LANG].map(fileOf).find((f) => files[f]);
  if (!file) return Promise.resolve(null);
  let data = cache.get(file);
  if (!data) {
    data = files[file]().catch((err) => {
      console.error('[creation-guides] could not load', file, err);
      cache.delete(file); // let the next page try again
      return null;
    });
    cache.set(file, data);
  }
  return data;
}

// ── The language an admin picked (shared by the pages and the upload help) ──
const STORE_KEY = 'th.creationGuides.lang';
const listeners = new Set<() => void>();
let adminChoice: string | null = null;
try {
  adminChoice = localStorage.getItem(STORE_KEY);
} catch {
  /* private mode: no saved choice */
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
/** Admins only: shows the guides in another language, remembered on this browser. */
export function setAdminGuideLang(lang: GuideLang) {
  adminChoice = lang;
  try {
    localStorage.setItem(STORE_KEY, lang);
  } catch {
    /* not saved, still applied */
  }
  listeners.forEach((fn) => fn());
}

/**
 * The language the guides are shown in. Admins see every generated language (their choice,
 * else the Studio's language). Others see the Studio's language once it is released to them
 * (release.ts), French until then.
 */
export function useGuideLang(): GuideLang {
  const { i18n } = useTranslation();
  const { userType } = useAuth();
  const choice = useSyncExternalStore(subscribe, () => adminChoice);
  const have = generatedLangs();
  const ui = i18n.language.split('-')[0] as GuideLang;
  if (userType === 'admin') {
    if (choice && have.includes(choice as GuideLang)) return choice as GuideLang;
    return have.includes(ui) ? ui : SOURCE_LANG;
  }
  return have.includes(ui) && canSeeLang(ui) ? ui : SOURCE_LANG;
}

/** The guides in the language of useGuideLang(). */
export function useGuides(): { data: GuideData | null; loading: boolean } {
  const lang = useGuideLang();
  const [state, setState] = useState<{ lang: string; data: GuideData | null } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void load(lang).then((data) => {
      if (!cancelled) setState({ lang, data });
    });
    return () => {
      cancelled = true;
    };
  }, [lang]);
  return { data: state?.data ?? null, loading: state?.lang !== lang };
}

const slotPattern = (slot: string) =>
  new RegExp(`^${slot.split('*').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\d+')}$`);

/**
 * The guide of an upload slot. Matched on the game type AND the slot: Mystery and Track
 * share slot names (e.g. score_background_image) but not their guides.
 */
export function findGuide(data: GuideData | null, gameType: string, slotKey: string): Guide | null {
  if (!data) return null;
  return (
    Object.values(data.guides).find(
      (g) => (g.appliesTo as string[]).includes(gameType) && g.slots.some((s) => slotPattern(s).test(slotKey)),
    ) ?? null
  );
}
