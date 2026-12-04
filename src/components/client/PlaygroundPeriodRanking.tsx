import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Calendar, Clock, Image as ImageIcon, Maximize2, Minimize2, Star, Trophy, Zap } from 'lucide-react';
import { authFetch } from '../../lib/authFetch';
import { useAuth } from '../../auth/AuthContext';
import { parseRange, rangeQuery, type RangeKey } from '../../lib/goRanking';
import { GameTypeBadge } from './GameTypeBadge';
import { getGameVisualUrl } from './MyScenariosView';
import { RankingRangePicker } from './RankingRangePicker';
import {
  PG_THEME,
  RankIcon,
  formatRunTime,
  getRankBg,
  getRankColor,
  useBoardAutoScroll,
  useBoardFullscreen,
  useScreenAwake,
} from './playgroundBoard';

// Period rankings of the Playground games: pick a scenario, then a time window
// (today / week / month / year / all / custom), like the GO / Spot leaderboards.
// Data: playground_rankings.php?action=period - every ended game the Playground
// sent (no need to publish it), plus the games being published right now.
//
// The board is a port of Playground's TimeRangeLeaderboard: keep them in step.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const ENDPOINT = `${API_BASE_URL}/playground_rankings.php`;
const BOARD_POLL_MS = 10000;
const PREFS_KEY = 'plr_period_view';

interface PeriodScenario {
  uniqid: string;
  title: string;
  medias: string | Record<string, unknown> | null;
  game_type: string;
}

interface PeriodRow {
  key: string;
  team_name: string;
  score: number;
  duration_s: number | null;
  finished: boolean;
  /** Live board: the team is still out. */
  playing: boolean;
  /** UTC "YYYY-MM-DD HH:MM:SS". */
  played_at: string;
  game_name: string | null;
}

interface PeriodSection {
  victory: 'score' | 'speed';
  total: number;
  rows: PeriodRow[];
}

interface Prefs {
  compact: boolean;
  autoScroll: boolean;
}

function readPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null') as Partial<Prefs> | null;
    return { compact: saved?.compact === true, autoScroll: saved?.autoScroll !== false };
  } catch {
    return { compact: false, autoScroll: true };
  }
}

export function PlaygroundPeriodRanking() {
  const { t } = useTranslation('liveRankings');
  const { user } = useAuth();
  // Scenario and range live in the URL: a refresh or a bookmark keeps the board.
  const [search, setSearch] = useSearchParams();
  const selected = search.get('s');
  const range = parseRange(search.get('range'));
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [scenarios, setScenarios] = useState<PeriodScenario[] | null>(null);
  const [listError, setListError] = useState(false);

  const setParam = useCallback(
    (name: string, value: string) => {
      setSearch(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(name, value);
          return next;
        },
        { replace: true },
      );
    },
    [setSearch],
  );

  useEffect(() => {
    let cancelled = false;
    let retry = 0;
    const load = async () => {
      try {
        const res = await authFetch(`${ENDPOINT}?action=period_scenarios`);
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (cancelled) return;
        setScenarios((json.data || []) as PeriodScenario[]);
        setListError(false);
      } catch {
        if (cancelled) return;
        setListError(true);
        retry = window.setTimeout(() => void load(), BOARD_POLL_MS);
      }
    };
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, []);

  const scenario = scenarios?.find((s) => s.uniqid === selected) ?? null;

  if (!scenarios) {
    return listError ? (
      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">{t('listError')}</div>
    ) : (
      <div className="flex justify-center items-center py-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900" />
      </div>
    );
  }

  if (scenarios.length === 0) {
    return (
      <div className="bg-slate-50 p-10 rounded-xl border border-slate-200 text-center">
        <Trophy className="w-14 h-14 text-slate-300 mx-auto mb-4" />
        <h3 className="text-lg font-semibold text-slate-900 mb-2">{t('period.emptyTitle')}</h3>
        <p className="text-slate-600 text-sm max-w-xl mx-auto">{t('period.emptyText')}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      {/* Scenario picker */}
      <div className="lg:col-span-1 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-semibold text-slate-800 mb-3">{t('period.pickScenario')}</div>
        <div className="grid grid-cols-2 gap-2.5 max-h-[70vh] overflow-y-auto p-0.5">
          {scenarios.map((s) => {
            const img = getGameVisualUrl(s.medias, s.uniqid, user?.language);
            const isSel = s.uniqid === scenario?.uniqid;
            return (
              <button
                key={s.uniqid}
                type="button"
                onClick={() => setParam('s', s.uniqid)}
                title={s.title}
                aria-pressed={isSel}
                className={`overflow-hidden rounded-lg border bg-white text-left transition-colors ${
                  isSel ? 'border-emerald-500 ring-2 ring-emerald-400' : 'border-slate-200 hover:border-emerald-400'
                }`}
              >
                <div className="aspect-video bg-slate-100">
                  {img ? (
                    <img src={img} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <ImageIcon className="h-6 w-6 text-slate-300" />
                    </div>
                  )}
                </div>
                <div className="px-2 py-1.5 space-y-1">
                  <div className="truncate text-xs font-medium text-slate-800">{s.title}</div>
                  <GameTypeBadge type={s.game_type} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Ranking */}
      <div className="lg:col-span-2 space-y-4 min-w-0">
        {!scenario ? (
          <div className="text-center py-16 bg-slate-50 rounded-xl border border-slate-200">
            <Trophy className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <p className="text-slate-500">{t('period.pickPrompt')}</p>
          </div>
        ) : (
          <>
            <RankingRangePicker
              range={range}
              onRange={(r) => setParam('range', r)}
              customFrom={customFrom}
              customTo={customTo}
              onCustomFrom={setCustomFrom}
              onCustomTo={setCustomTo}
            />
            {/* Keyed: switching scenario or window never shows the previous one's teams. */}
            <PeriodBoard
              key={`${scenario.uniqid}|${range}|${customFrom}|${customTo}`}
              scenario={scenario}
              range={range}
              customFrom={customFrom}
              customTo={customTo}
            />
          </>
        )}
      </div>
    </div>
  );
}

function PeriodBoard({
  scenario,
  range,
  customFrom,
  customTo,
}: {
  scenario: PeriodScenario;
  range: RangeKey;
  customFrom: string;
  customTo: string;
}) {
  const { t, i18n } = useTranslation('liveRankings');
  const [sections, setSections] = useState<PeriodSection[] | null>(null);
  const [netError, setNetError] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(readPrefs);
  const sigRef = useRef('');
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fullscreen, toggleFullscreen] = useBoardFullscreen(frameRef);
  useBoardAutoScroll(scrollRef, fullscreen && prefs.autoScroll);
  useScreenAwake();

  const updatePrefs = (next: Prefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  // Poll; a hidden tab skips its polls and refreshes when looked at again.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      const qs = new URLSearchParams({
        action: 'period',
        scenario: scenario.uniqid,
        ...rangeQuery(range, customFrom, customTo),
      });
      if (sigRef.current) qs.set('v', sigRef.current);
      try {
        const res = await authFetch(`${ENDPOINT}?${qs.toString()}`);
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (cancelled) return;
        if (!json.unchanged) {
          sigRef.current = String(json.sig ?? '');
          setSections((json.sections || []) as PeriodSection[]);
        }
        setNetError(false);
      } catch {
        // Keep the last ranking on screen, flagged.
        if (!cancelled) setNetError(true);
      } finally {
        inFlight = false;
      }
    };
    const loadIfVisible = () => {
      if (!document.hidden) void load();
    };
    void load();
    const timer = window.setInterval(loadIfVisible, BOARD_POLL_MS);
    document.addEventListener('visibilitychange', loadIfVisible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', loadIfVisible);
    };
  }, [scenario.uniqid, range, customFrom, customTo]);

  const { compact } = prefs;
  const shown = (sections ?? []).filter((s) => s.rows.length > 0);

  // The window in words: what a projected "Custom" board covers.
  const fmtBound = (value: string) =>
    new Date(value).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' });
  const rangeLabel =
    range !== 'custom' || (!customFrom && !customTo)
      ? t(`client:goSessions.range_${range}`)
      : [customFrom, customTo].map((v) => (v ? fmtBound(v) : '…')).join(' → ');
  const fmtPlayed = (utc: string) => {
    const d = new Date(`${utc.replace(' ', 'T')}Z`);
    return range === 'today'
      ? d.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const victoryPill = (victory: PeriodSection['victory']) =>
    victory === 'speed' ? (
      <span className="flex items-center gap-1.5 text-orange-400 text-xs font-semibold uppercase tracking-wide">
        <Zap size={13} />
        {t('board.speed')}
      </span>
    ) : (
      <span className="flex items-center gap-1.5 text-[var(--pg-accent-bright)] text-xs font-semibold uppercase tracking-wide">
        <Star size={13} />
        {t('board.score')}
      </span>
    );

  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void, hint?: string) => (
    <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none" title={hint}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="w-4 h-4 accent-emerald-600"
      />
      {label}
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-4 flex-wrap">
        {toggle(t('compact'), prefs.compact, (v) => updatePrefs({ ...prefs, compact: v }))}
        {toggle(t('autoScroll'), prefs.autoScroll, (v) => updatePrefs({ ...prefs, autoScroll: v }), t('autoScrollHint'))}
        <button
          type="button"
          onClick={toggleFullscreen}
          className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 text-sm font-medium"
        >
          <Maximize2 className="w-4 h-4" />
          {t('fullscreen')}
        </button>
      </div>

      {/* The board - Playground look. */}
      <div
        ref={frameRef}
        style={PG_THEME}
        className={`relative bg-[var(--pg-app-bg)] text-[var(--pg-text)] ${
          fullscreen ? 'h-full' : 'rounded-xl overflow-hidden min-h-[60vh]'
        }`}
      >
        <div ref={scrollRef} className={fullscreen ? 'h-full overflow-auto [scrollbar-width:none]' : ''}>
          <div style={fullscreen ? { zoom: 1.5 } : undefined}>
            <div className="flex items-center justify-between gap-3 px-6 pt-5">
              <div>
                {fullscreen && (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label={t('exitFullscreen')}
                    className="flex items-center text-[var(--pg-text-dim)] hover:text-[var(--pg-text)] transition-colors"
                  >
                    <Minimize2 size={16} />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pg-surface-2)] border border-[var(--pg-line)] text-[var(--pg-text-dim)] text-xs font-medium">
                  <Calendar size={12} />
                  {rangeLabel}
                </span>
                {shown.length === 1 && victoryPill(shown[0].victory)}
              </div>
            </div>

            <div className={`flex flex-col items-center px-4 ${compact ? 'py-4' : 'py-10'} max-w-2xl mx-auto w-full`}>
              {compact ? (
                <div className="mb-4 flex items-center justify-center gap-2.5 text-center max-w-full">
                  <div className="inline-flex items-center justify-center w-9 h-9 shrink-0 rounded-full bg-yellow-400/10 border border-yellow-400/40">
                    <Trophy size={18} className="text-yellow-400" />
                  </div>
                  <h1 className="text-xl font-bold tracking-tight">{t('board.title')}</h1>
                  <p className="text-[var(--pg-accent-bright)] font-medium text-sm truncate">· {scenario.title}</p>
                </div>
              ) : (
                <div className="mb-10 text-center">
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-yellow-400/10 border-2 border-yellow-400/40 mb-5">
                    <Trophy size={36} className="text-yellow-400" />
                  </div>
                  <h1 className="text-4xl font-bold tracking-tight mb-1">{t('board.title')}</h1>
                  <p className="text-[var(--pg-accent-bright)] font-medium text-base mt-1">{scenario.title}</p>
                </div>
              )}

              {sections === null ? (
                <div className="text-[var(--pg-text-dim)] text-center py-16">{t('board.loading')}</div>
              ) : shown.length === 0 ? (
                <div className="text-center py-16">
                  <Trophy size={36} className="text-[var(--pg-text-dim)] mx-auto mb-3" />
                  <p className="text-[var(--pg-text-dim)]">{t('period.noResults')}</p>
                </div>
              ) : (
                <div className={`w-full ${compact ? 'space-y-4' : 'space-y-8'}`}>
                  {shown.map((section) => (
                    <section key={section.victory}>
                      {/* Quest played both for points and for speed: two
                          rankings, the ranks restart in each. */}
                      {shown.length > 1 && <div className={compact ? 'mb-1.5' : 'mb-3'}>{victoryPill(section.victory)}</div>}
                      <div className={compact ? 'space-y-1' : 'space-y-3'}>
                        {section.rows.map((row, index) => (
                          <PeriodTeamRow
                            key={row.key}
                            row={row}
                            index={index}
                            victory={section.victory}
                            compact={compact}
                            playedAt={fmtPlayed(row.played_at)}
                          />
                        ))}
                      </div>
                      {section.total > section.rows.length && (
                        <p className="mt-3 text-center text-xs text-[var(--pg-text-dim)]">
                          {t('period.truncated', { shown: section.rows.length, total: section.total })}
                        </p>
                      )}
                    </section>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {netError && (
          <div className="absolute bottom-3 left-3 z-10 px-3 py-1.5 rounded-lg bg-amber-500/90 text-black text-xs font-semibold shadow">
            {t('netError')}
          </div>
        )}
      </div>
    </div>
  );
}

function PeriodTeamRow({
  row,
  index,
  victory,
  compact,
  playedAt,
}: {
  row: PeriodRow;
  index: number;
  victory: PeriodSection['victory'];
  compact: boolean;
  playedAt: string;
}) {
  const { t } = useTranslation('liveRankings');
  const main = compact ? 'text-base' : 'text-xl';
  const second = `text-[var(--pg-text-dim)] text-xs tabular-nums ${compact ? '' : 'mt-0.5'}`;
  return (
    <div className={`border ${getRankBg(index)} ${compact ? 'rounded-lg px-3 py-1' : 'rounded-xl px-5 py-4'}`}>
      <div className={`flex items-center ${compact ? 'gap-3' : 'gap-4'}`}>
        <div className={`flex items-center justify-center shrink-0 ${compact ? 'w-8' : 'w-10'}`}>
          <RankIcon index={index} compact={compact} />
        </div>

        <div className={compact ? 'flex-1 min-w-0 flex items-center gap-3' : 'flex-1 min-w-0'}>
          <div
            className={`font-bold leading-tight truncate ${compact ? 'text-[0.95rem] min-w-0' : 'text-lg'} ${getRankColor(index)}`}
          >
            {row.team_name}
          </div>
          <div
            className={`flex items-center gap-2 text-[var(--pg-text-dim)] text-xs ${
              compact ? 'shrink-0 whitespace-nowrap' : 'mt-1 flex-wrap'
            }`}
          >
            {row.game_name && <span className="truncate max-w-[180px]">{row.game_name}</span>}
            {row.playing ? (
              <span className="flex items-center gap-1.5 text-emerald-400">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {t('board.statusInProgress')}
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Calendar size={10} />
                {playedAt}
              </span>
            )}
            {!row.playing && !row.finished && <span>{t('board.statusNotFinished')}</span>}
          </div>
        </div>

        {/* Points then time, or (Quest speed) time then points. */}
        <div className={compact ? 'shrink-0 flex items-baseline justify-end gap-2 text-right' : 'text-right shrink-0'}>
          {victory === 'speed' ? (
            <>
              {row.duration_s !== null ? (
                <div className={`${main} font-bold tabular-nums ${getRankColor(index)}`}>{formatRunTime(row.duration_s)}</div>
              ) : (
                <div className="text-[var(--pg-text-dim)] text-sm">&mdash;</div>
              )}
              {row.score > 0 && (
                <div className={second}>
                  {row.score} {t('board.pts')}
                </div>
              )}
            </>
          ) : (
            <>
              <div className={`${main} font-bold tabular-nums ${index === 0 ? 'text-yellow-400' : ''}`}>
                {row.score}
                <span className="text-[var(--pg-text-dim)] text-sm font-normal ml-1">{t('board.pts')}</span>
              </div>
              {row.duration_s !== null && (
                <div className={`${second} flex items-center justify-end gap-1`}>
                  <Clock size={10} />
                  {formatRunTime(row.duration_s)}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
