import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Guide, GuideData } from './types';

// Loaded on demand. The glob is simply empty when nothing has been generated yet, so the
// Studio still builds and runs: the guides just don't show up.
const files = import.meta.glob<GuideData>('./_generated/guides.*.json', { import: 'default' });
const SOURCE_LANG = 'fr';

const cache = new Map<string, Promise<GuideData | null>>();

function load(lang: string): Promise<GuideData | null> {
  const wanted = lang.split('-')[0];
  const file = [wanted, SOURCE_LANG].map((l) => `./_generated/guides.${l}.json`).find((f) => files[f]);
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

/** The guides in the display language (French until a translation exists). */
export function useGuides(): { data: GuideData | null; loading: boolean } {
  const { i18n } = useTranslation();
  const lang = i18n.language;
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
