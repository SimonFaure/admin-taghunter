/**
 * Product-scenario catalog grid - the in-app reproduction of the "Scenarios TH"
 * sheet. Sections by game type (QUEST = tagquest, MYSTERY, TRACK, CLASH), each
 * split into Children / Teens-Adults row groups, with the six age-band columns,
 * a difficulty-stars column and a univers-tags column.
 *
 * Lightly interactive: click a row to open it, narrow with the band / difficulty
 * / univers filters, and use the browser Print button for a hard copy (no PDF
 * generator).
 *
 * Shared by BOTH portals, parameterized by `audience`:
 *   - 'admin'  (default) - rows open the studio editor.
 *   - 'client' - the whole product line, including scenarios the licensee has
 *                NOT bought. Owned rows carry a badge and open their detail
 *                page; the rest are read-only lines of the catalog, except for a
 *                GO/Spot-only licensee: it sees its granted scenarios plus the
 *                ones adaptable to its apps, and a scenario it has not bought
 *                opens the simplified shop page /my/catalog/:uniqid (kits).
 * Both read scenarios.php?action=catalog, which only ever returns product rows
 * and computes `owned` (plus the disabled-game-type cascade) server-side.
 */

import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Printer, Film, FileSpreadsheet, Check, ShoppingBag } from 'lucide-react';
import { authFetch } from '../lib/authFetch';
import {
  AUDIENCE_BANDS,
  type AudienceBand,
  type CatalogGroup,
  resolveBands,
  bandsToCatalogGroup,
  getBandLabel,
} from '../types/audience';
import { DIFFICULTY_LEVELS, coerceDifficulty, formatDifficultyStars } from '../types/difficulty';
import { normalizeUnivers } from '../types/univers';
import { GAME_TYPE_BG, type HomeGameType } from './client/home/gameTypeStyle';
import { NewBadge } from './client/GameTypeBadge';
import { useAuth } from '../auth/AuthContext';
import { getAppAccess } from '../auth/appAccess';
import { fetchGrantedScenarioIds, goOnlyCatalogRows } from './client/heldScenarios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

export type CatalogAudience = 'admin' | 'client';

/** One row of scenarios.php?action=catalog, before local derivation. */
interface CatalogRow {
  id: number;
  uniqid: string | null;
  title: string;
  game_type: string;
  status: string | null;
  audience_bands: unknown;
  audience: unknown;
  difficulty: unknown;
  univers: unknown;
  adaptable_go: boolean;
  adaptable_spot: boolean;
  // Already in the licensee's account (always true for admins).
  owned: boolean;
  // Published in the last two weeks (backend/utils/ScenarioNew.php).
  is_new?: boolean;
}

interface CatalogScenario {
  id: number;
  uniqid: string | null;
  title: string;
  game_type: string;
  bands: AudienceBand[];
  difficulty: number;
  univers: string[];
  group: CatalogGroup;
  // Tag Hunter GO / Spot adaptability. Two independent flags on game_meta -
  // a scenario can be both, either, or neither.
  adaptableGo: boolean;
  adaptableSpot: boolean;
  owned: boolean;
  isNew: boolean;
}

// The two companion apps a scenario can be adapted to, as filter chips.
type AppFlag = 'go' | 'spot';
const APP_FLAGS: { value: AppFlag; label: string; on: string; off: string }[] = [
  { value: 'go', label: 'GO', on: 'bg-emerald-600 text-white border-emerald-600', off: 'bg-white text-emerald-700 border-emerald-200 hover:border-emerald-300' },
  { value: 'spot', label: 'SPOT', on: 'bg-sky-600 text-white border-sky-600', off: 'bg-white text-sky-700 border-sky-200 hover:border-sky-300' },
];

// Catalog section order + display labels. QUEST is the tagquest game type.
// The labels are product names, deliberately untranslated.
const SECTIONS: { gameType: string; label: string }[] = [
  { gameType: 'tagquest', label: 'QUEST' },
  { gameType: 'mystery', label: 'MYSTERY' },
  { gameType: 'tracks', label: 'TRACK' },
  { gameType: 'clash', label: 'CLASH' },
];

const GROUP_ORDER: CatalogGroup[] = ['enfants', 'ados_adultes'];

export function ScenarioCatalogView({ audience = 'admin' }: { audience?: CatalogAudience } = {}) {
  const { t } = useTranslation(['catalog', 'taxonomy']);
  const navigate = useNavigate();
  const isClient = audience === 'client';
  const { user } = useAuth();
  const access = getAppAccess(user);
  // GO/SPOT-only licensee: its GO / SPOT grants (owned) plus the scenarios
  // adaptable to its apps that it could buy as a kit (goOnlyCatalogRows).
  const heldOnly = isClient && access.scenariosGoOnly;
  const showOwned = isClient;
  const [scenarios, setScenarios] = useState<CatalogScenario[]>([]);
  const [loading, setLoading] = useState(true);
  // Load failures are shown with the localized message; the effect stays free of
  // `t` so it never re-runs (and re-fetches) on a language switch.
  const [loadFailed, setLoadFailed] = useState(false);

  const [bandFilters, setBandFilters] = useState<Set<AudienceBand>>(new Set());
  const [difficultyFilters, setDifficultyFilters] = useState<Set<number>>(new Set());
  const [universFilters, setUniversFilters] = useState<Set<string>>(new Set());
  const [appFilters, setAppFilters] = useState<Set<AppFlag>>(new Set());
  // Client-only extra axis: the scenarios already in the account, or the others.
  const [ownership, setOwnership] = useState<'all' | 'owned' | 'unowned'>('all');

  const groupLabel = (group: CatalogGroup) => t(`taxonomy:catalogGroup.${group}`);
  const bandLabel = (band: AudienceBand) => getBandLabel(band, t);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [res, granted] = await Promise.all([
          authFetch(`${API_BASE_URL}/scenarios.php?action=catalog`),
          heldOnly ? fetchGrantedScenarioIds(access) : Promise.resolve(null),
        ]);
        if (!res.ok) throw new Error('catalog fetch failed');
        const json = await res.json();
        const all = (json.scenarios || []) as CatalogRow[];
        const source = granted ? goOnlyCatalogRows(all, granted, access) : all;
        const rows: CatalogScenario[] = source.map((s) => {
          const bands = resolveBands(s.audience_bands, s.audience);
          return {
            id: s.id,
            uniqid: s.uniqid,
            title: s.title,
            game_type: s.game_type,
            bands,
            difficulty: coerceDifficulty(s.difficulty),
            univers: normalizeUnivers(s.univers),
            group: bandsToCatalogGroup(bands),
            adaptableGo: s.adaptable_go === true,
            adaptableSpot: s.adaptable_spot === true,
            owned: s.owned === true,
            isNew: s.is_new === true,
          };
        });
        if (!cancelled) setScenarios(rows);
      } catch {
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [heldOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const universPool = useMemo(() => {
    const pool = new Set<string>();
    for (const s of scenarios) for (const tag of s.univers) pool.add(tag);
    return Array.from(pool).sort((a, b) => a.localeCompare(b));
  }, [scenarios]);

  const toggle = <T,>(set: React.Dispatch<React.SetStateAction<Set<T>>>, item: T) =>
    set((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });

  const matches = (s: CatalogScenario): boolean => {
    if (isClient && ownership === 'owned' && !s.owned) return false;
    if (isClient && ownership === 'unowned' && s.owned) return false;
    if (bandFilters.size > 0 && !s.bands.some((b) => bandFilters.has(b))) return false;
    if (difficultyFilters.size > 0 && !difficultyFilters.has(s.difficulty)) return false;
    if (universFilters.size > 0) {
      const tags = s.univers.map((tag) => tag.toLowerCase());
      if (!tags.some((tag) => universFilters.has(tag))) return false;
    }
    // OR within the app chips: GO+SPOT selected means "adapted to either".
    if (appFilters.size > 0) {
      const apps: AppFlag[] = [];
      if (s.adaptableGo) apps.push('go');
      if (s.adaptableSpot) apps.push('spot');
      if (!apps.some((a) => appFilters.has(a))) return false;
    }
    return true;
  };

  const filtered = useMemo(
    () => scenarios.filter(matches),
    [scenarios, bandFilters, difficultyFilters, universFilters, appFilters, ownership, isClient],
  );

  const sections = useMemo(
    () =>
      SECTIONS.map((section) => {
        const rows = filtered.filter((s) => s.game_type === section.gameType);
        const groups = GROUP_ORDER.map((group) => ({
          group,
          rows: rows
            .filter((s) => s.group === group)
            .sort((a, b) => a.title.localeCompare(b.title)),
        })).filter((g) => g.rows.length > 0);
        return { ...section, groups, count: rows.length };
      }).filter((s) => s.count > 0),
    [filtered],
  );

  // Total column count, used by the group-header colSpan. Base = title + bands +
  // difficulty + apps + univers; the client grid adds the "owned" column.
  const columnCount = AUDIENCE_BANDS.length + 4 + (showOwned ? 1 : 0);

  const openScenario = (s: CatalogScenario) => {
    if (!s.uniqid) return;
    if (isClient) {
      // A scenario the licensee holds opens its detail page; GO/Spot-only, one
      // it has not bought opens the shop page (no downloads, kits to order).
      if (s.owned) navigate(`/my/scenarios/${s.uniqid}`);
      else if (heldOnly) navigate(`/my/catalog/${s.uniqid}`);
      return;
    }
    navigate(`/studio/scenarios/${s.uniqid}`);
  };

  const isClickable = (s: CatalogScenario) => !!s.uniqid && (!isClient || s.owned || heldOnly);

  const exportXlsx = async () => {
    // Build a single sheet mirroring the on-screen catalog: game-type section
    // banners, Children/Teens-Adults group headers, then one row per scenario
    // with the six age-band columns, difficulty (numeric) and univers tags.
    const XLSX = await import('xlsx');
    const header = [
      t('catalog:columns.scenario'),
      ...AUDIENCE_BANDS.map((b) => bandLabel(b.value)),
      t('catalog:columns.difficulty'),
      t('catalog:columns.apps'),
      ...(showOwned ? [t('catalog:columns.owned')] : []),
      t('catalog:columns.univers'),
    ];
    const cols = header.length;
    const aoa: (string | number)[][] = [header];
    for (const section of sections) {
      aoa.push([section.label, ...Array(cols - 1).fill('')]);
      for (const g of section.groups) {
        aoa.push([groupLabel(g.group), ...Array(cols - 1).fill('')]);
        for (const s of g.rows) {
          const bandSet = new Set(s.bands);
          aoa.push([
            s.title,
            ...AUDIENCE_BANDS.map((b) => (bandSet.has(b.value) ? '●' : '')),
            s.difficulty,
            [s.adaptableGo ? 'GO' : '', s.adaptableSpot ? 'SPOT' : ''].filter(Boolean).join(' + '),
            ...(showOwned ? [s.owned ? '●' : ''] : []),
            s.univers.join(', '),
          ]);
        }
      }
    }
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 40 },
      ...AUDIENCE_BANDS.map(() => ({ wch: 6 })),
      { wch: 10 },
      { wch: 12 },
      ...(showOwned ? [{ wch: 12 }] : []),
      { wch: 30 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Catalog');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scenario-catalog-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900" />
      </div>
    );
  }
  if (loadFailed) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-800">{t('catalog:errors.load')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2 flex-wrap print:hidden">
        <p className="text-slate-600">{t('catalog:count', { count: filtered.length })}</p>
        <div className="flex items-center gap-2">
          <button
            onClick={exportXlsx}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {t('catalog:exportXls')}
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Printer className="w-4 h-4" />
            {t('catalog:print')}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-1.5 flex-wrap print:hidden">
        {showOwned && (
          <>
            <button
              type="button"
              onClick={() => setOwnership((v) => (v === 'owned' ? 'all' : 'owned'))}
              className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
                ownership === 'owned'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t('catalog:filters.ownedOnly')}
            </button>
            <button
              type="button"
              onClick={() => setOwnership((v) => (v === 'unowned' ? 'all' : 'unowned'))}
              className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
                ownership === 'unowned'
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {t('catalog:filters.unownedOnly')}
            </button>
            <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
          </>
        )}
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">{t('catalog:filters.age')}</span>
        {AUDIENCE_BANDS.map((b) => (
          <button
            key={b.value}
            type="button"
            onClick={() => toggle(setBandFilters, b.value)}
            className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
              bandFilters.has(b.value)
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {bandLabel(b.value)}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">{t('catalog:filters.difficulty')}</span>
        {DIFFICULTY_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => toggle<number>(setDifficultyFilters, level)}
            className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
              difficultyFilters.has(level)
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {'★'.repeat(level)}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">{t('catalog:filters.apps')}</span>
        {APP_FLAGS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => toggle(setAppFilters, f.value)}
            className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
              appFilters.has(f.value) ? f.on : f.off
            }`}
          >
            {f.label}
          </button>
        ))}
        {universPool.length > 0 && (
          <>
            <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">{t('catalog:filters.univers')}</span>
            {universPool.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => toggle(setUniversFilters, tag.toLowerCase())}
                className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
                  universFilters.has(tag.toLowerCase())
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {tag}
              </button>
            ))}
          </>
        )}
      </div>

      {sections.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
          <Film className="w-12 h-12 text-slate-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-900 mb-2">{t('catalog:empty')}</h3>
        </div>
      ) : (
        <div className="space-y-8">
          {sections.map((section) => (
            <div key={section.gameType} className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden print:shadow-none print:break-inside-auto">
              {/* Game-type color of the home badges (gameTypeStyle). */}
              <div className={`${GAME_TYPE_BG[section.gameType as HomeGameType] ?? 'bg-th-ink2'} text-white px-4 py-2 font-bold tracking-wide`}>{section.label}</div>
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                      <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide">{t('catalog:columns.scenario')}</th>
                      {AUDIENCE_BANDS.map((b) => (
                        <th key={b.value} className="px-2 py-2 text-xs font-semibold text-center w-16">
                          {bandLabel(b.value)}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-center">{t('catalog:columns.difficulty')}</th>
                      <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-center">{t('catalog:columns.apps')}</th>
                      {showOwned && (
                        <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-center">{t('catalog:columns.owned')}</th>
                      )}
                      <th className="px-3 py-2 text-xs font-semibold uppercase tracking-wide">{t('catalog:columns.univers')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.groups.map((g) => (
                      <Fragment key={`${section.gameType}-${g.group}`}>
                        <tr className="bg-slate-100/70">
                          <td colSpan={columnCount} className="px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-500">
                            {groupLabel(g.group)}
                          </td>
                        </tr>
                        {g.rows.map((s) => {
                          const bandSet = new Set(s.bands);
                          return (
                            <tr
                              key={s.id}
                              onClick={() => openScenario(s)}
                              className={`border-b border-slate-100 ${isClickable(s) ? 'cursor-pointer hover:bg-slate-50' : ''}`}
                            >
                              <td className={`px-3 py-2 font-medium ${isClient && !s.owned ? 'text-slate-500' : 'text-slate-900'}`}>
                                <span className="inline-flex flex-wrap items-center gap-2">
                                  {s.title}
                                  {s.isNew && <NewBadge />}
                                  {/* Not in the account. GO/Spot-only: the row opens
                                      the page to buy it (kits), hence "À acheter".
                                      Bordered text, not a fill, so it prints. */}
                                  {isClient && !s.owned && (
                                    <span
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-semibold ${
                                        heldOnly ? 'border-amber-300 text-amber-700' : 'border-slate-300 text-slate-500'
                                      }`}
                                    >
                                      {heldOnly && <ShoppingBag className="w-3 h-3" aria-hidden="true" />}
                                      {t(heldOnly ? 'catalog:toBuy' : 'catalog:notOwned')}
                                    </span>
                                  )}
                                </span>
                              </td>
                              {AUDIENCE_BANDS.map((b) => (
                                <td key={b.value} className="px-2 py-2 text-center">
                                  {bandSet.has(b.value) ? (
                                    // A colored glyph (foreground color) prints reliably;
                                    // a bg-filled span disappears when the browser drops
                                    // background graphics on print.
                                    <span className="text-indigo-600 text-base leading-none print:text-lg">●</span>
                                  ) : (
                                    <span className="text-slate-200">·</span>
                                  )}
                                </td>
                              ))}
                              <td className="px-3 py-2 text-center text-amber-500 whitespace-nowrap" title={`${s.difficulty} / 5`}>
                                {formatDifficultyStars(s.difficulty)}
                              </td>
                              {/* Foreground-colored text, not filled badges, so the
                                  column survives printing (same reason as the band dots). */}
                              <td className="px-3 py-2 text-center whitespace-nowrap text-xs font-bold">
                                {!s.adaptableGo && !s.adaptableSpot ? (
                                  <span className="text-slate-200">·</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5">
                                    {s.adaptableGo && <span className="text-emerald-600">GO</span>}
                                    {s.adaptableSpot && <span className="text-sky-600">SPOT</span>}
                                  </span>
                                )}
                              </td>
                              {showOwned && (
                                <td className="px-3 py-2 text-center">
                                  {s.owned ? (
                                    <Check className="w-4 h-4 text-emerald-600 inline-block" aria-label={t('catalog:ownedYes')} />
                                  ) : (
                                    <span className="text-slate-200">·</span>
                                  )}
                                </td>
                              )}
                              <td className="px-3 py-2">
                                <div className="flex flex-wrap gap-1">
                                  {s.univers.map((tag) => (
                                    <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-violet-100 text-violet-800">
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
