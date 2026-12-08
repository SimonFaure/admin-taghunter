/** Data written by taghunter-help-content/creation-guides (scripts/guides.mjs). */

export type GuideGameType = 'mystery' | 'tagquest' | 'tracks' | 'clash';
export type GuideScope = GuideGameType | 'common';
export type GuideLevel = 'required' | 'recommended' | 'optional';

export interface GuideImage {
  src: string;
  w: number;
  h: number;
}

/** Upload checks. They only ever warn. */
export interface GuideCheck {
  formats: string[];
  alpha?: 'required' | 'none';
  ratioMin?: number;
  ratioMax?: number;
  /** What players see when the proportions are off. */
  effect?: 'zones' | 'smaller' | 'stretched' | 'cropped';
  minWidth?: number;
  maxMB?: number;
}

interface GuideBase {
  ref: string;
  version: number;
  gameType: GuideScope;
  /** Game types whose editor uses this image. */
  appliesTo: GuideGameType[];
  level: GuideLevel;
  /** Upload slot keys; `*` stands for an index. */
  slots: string[];
  title: string;
  slotPath: string;
  /** Replaces the automatic "size · format" line under the slot. */
  line: string | null;
  canvas: [number, number];
  check: GuideCheck;
}

export interface FullGuide extends GuideBase {
  short: false;
  where: string;
  specs: [string, string][];
  key: { n: number; color: string; measure: string | null; title: string; text: string }[];
  free: string;
  rules: string[];
  variants: { head: string[]; rows: string[][] } | null;
  examples: { title: string | null; items: { ok: boolean | null; text: string; img: GuideImage }[] }[];
  /** title: "Real example: <scenario>" (absent in data generated before 2026-12-08). */
  real: { title?: string; img: GuideImage; points: string[] } | null;
  after: string[];
  placement: { title: string; head: string[]; rows: (string | number)[][] } | null;
  test: string;
  hero: GuideImage;
  whereImg: GuideImage | null;
  files: { pdf: string; kit: string; gabarits: string[]; calques: string[] };
}

export interface ShortGuide extends GuideBase {
  short: true;
  size: string;
  shown: string;
  tip: string;
  pics: GuideImage[];
}

export type Guide = FullGuide | ShortGuide;

export interface GuideTypeData {
  version: number;
  guidePdf: string;
  kit: string;
  screen: { img: GuideImage; areas: { ref: string; box: [number, number, number, number] }[] };
  chapters: { id: string; title: string; heads: { id: string; text: string }[]; html: string }[];
  /** Refs in reading order, shared images included. */
  order: string[];
}

export interface GuideData {
  lang: string;
  guides: Record<string, Guide>;
  types: Partial<Record<GuideGameType, GuideTypeData>>;
}
