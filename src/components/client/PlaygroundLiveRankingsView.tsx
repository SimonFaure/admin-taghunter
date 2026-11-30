import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, ChevronRight, Clock, Maximize2, Medal, Minimize2, Minus, Radio,
  Star, Trophy, Users, WifiOff, Zap,
} from 'lucide-react';
import { authFetch } from '../../lib/authFetch';
import { GameTypeBadge } from './GameTypeBadge';

// Live Playground rankings, published from Playground ("Diffuser sur Studio").
// The mother pushes already-ranked rows to playground_rankings.php; this page
// only displays them. Plan: .claude/plans/playground-studio-live-rankings.md
//
// The board itself is a port of Playground's LeaderboardPage
// (taghunter_playground/src/components/LeaderboardPage.tsx): same layout,
// classes, colours and wording, so a licensee sees in Studio exactly what the
// room sees. Keep the two in step when one changes.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const ENDPOINT = `${API_BASE_URL}/playground_rankings.php`;
const BOARD_POLL_MS = 5000;
const ENDED_POLL_MS = 15000;
const LIST_POLL_MS = 15000;
// The mother re-confirms at least every ~20 s even when nothing moved; past this
// it is most likely offline (venue internet down, app closed).
const STALE_AFTER_S = 45;
const VIEW_KEY = (uuid: string) => `plr_view_${uuid}`;

// Playground's default (dark) theme tokens, scoped to the board so the ported
// `var(--pg-*)` classes render with Playground's exact colours.
const PG_THEME = {
  '--pg-app-bg': '#060608',
  '--pg-surface-2': '#1c1c1f',
  '--pg-surface-3': '#232327',
  '--pg-line': 'rgba(255, 255, 255, 0.09)',
  '--pg-line-strong': 'rgba(255, 255, 255, 0.14)',
  '--pg-text': '#f5f5f7',
  '--pg-text-muted': '#c8c8ce',
  '--pg-text-dim': '#83838b',
  '--pg-accent-bright': '#ff5a5a',
} as CSSProperties;

type TeamStatus = 'finished' | 'playing' | 'not_finished' | 'not_started';

interface BoardOptions {
  only_finished: boolean;
  clash_territories: boolean;
  compact: boolean;
  auto_scroll: boolean;
}

interface BoardMeta {
  summary_uuid: string;
  game_name: string | null;
  game_type: string;
  scenario_uniqid: string | null;
  scenario_title: string | null;
  device_name: string | null;
  is_test: boolean;
  options: BoardOptions;
  status: 'live' | 'ended';
  version: number;
  seconds_since_push: number;
  seconds_since_end: number | null;
}

interface BoardRow {
  rank: number;
  name: string;
  score: number;
  duration_s?: number | null;
  status: TeamStatus;
  /** Clash clans only. */
  color?: string;
  rate?: number;
  members?: number;
  /** Team mode (newer Playground builds). */
  teammates?: { name: string; chip: number }[];
}

interface Territories {
  clans: { name: string; color?: string }[];
  /** points (pts/min) sent by newer Playground builds. */
  rows: { name: string; owner: number | null; counts: number[]; points?: number }[];
}

interface BoardPayload {
  victory?: 'score' | 'speed';
  team_mode?: boolean;
  rows: BoardRow[];
  territories?: Territories;
}

interface Board extends BoardMeta {
  payload: BoardPayload | null;
}

interface ViewPrefs {
  compact: boolean;
  autoScroll: boolean;
}

function readPrefs(uuid: string, fallback: BoardOptions): ViewPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_KEY(uuid)) || 'null') as Partial<ViewPrefs> | null;
    if (saved) {
      return { compact: saved.compact === true, autoScroll: saved.autoScroll !== false };
    }
  } catch {
    /* private mode */
  }
  return { compact: fallback.compact, autoScroll: fallback.auto_scroll };
}

/** Same as LeaderboardPage's formatDuration (m:ss). */
function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function getRankColor(index: number): string {
  if (index === 0) return 'text-yellow-400';
  if (index === 1) return 'text-slate-300';
  if (index === 2) return 'text-amber-500';
  return 'text-[var(--pg-text-muted)]';
}

function getRankBg(index: number, movingUp: boolean, movingDown: boolean): string {
  if (movingUp) return 'bg-emerald-500/15 border-emerald-400/50';
  if (movingDown) return 'bg-red-500/10 border-red-400/35';
  if (index === 0) return 'bg-yellow-400/10 border-yellow-400/30';
  if (index === 1) return 'bg-slate-300/10 border-slate-300/20';
  if (index === 2) return 'bg-amber-500/10 border-amber-500/25';
  return 'bg-[var(--pg-surface-2)] border-[var(--pg-line)]';
}

function RankIcon({ index, compact = false }: { index: number; compact?: boolean }) {
  const size = compact ? 16 : 22;
  if (index === 0) return <Trophy size={size} className="text-yellow-400" />;
  if (index === 1) return <Medal size={size} className="text-slate-300" />;
  if (index === 2) return <Medal size={size} className="text-amber-500" />;
  return (
    <span className={`text-[var(--pg-text-dim)] font-bold ${compact ? 'text-xs' : 'text-sm'} w-5 text-center`}>
      #{index + 1}
    </span>
  );
}

/** Stable per-row identity across polls (names can repeat: suffix the occurrence). */
function rowKeys(rows: BoardRow[]): string[] {
  const seen = new Map<string, number>();
  return rows.map((r) => {
    const n = (seen.get(r.name) ?? 0) + 1;
    seen.set(r.name, n);
    return `${r.name}#${n}`;
  });
}

const isStale = (b: Pick<BoardMeta, 'status' | 'seconds_since_push'>) =>
  b.status === 'live' && b.seconds_since_push > STALE_AFTER_S;

/** "il y a 3 min" style, coarse on purpose. */
function useAgo() {
  const { t } = useTranslation('liveRankings');
  return (seconds: number) => {
    if (seconds < 60) return t('ago.seconds', { count: Math.max(1, Math.round(seconds)) });
    if (seconds < 3600) return t('ago.minutes', { count: Math.round(seconds / 60) });
    return t('ago.hours', { count: Math.round(seconds / 3600) });
  };
}

export function PlaygroundLiveRankingsView() {
  const [search, setSearch] = useSearchParams();
  const selected = search.get('b');
  const [boards, setBoards] = useState<BoardMeta[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [listError, setListError] = useState(false);
  // A licensee with a single live board lands straight on it - once, so the
  // "back" button still leads to the list.
  const autoOpened = useRef(false);

  const open = useCallback(
    (uuid: string | null) => {
      const next = new URLSearchParams(search);
      if (uuid) next.set('b', uuid);
      else next.delete('b');
      setSearch(next, { replace: !uuid });
    },
    [search, setSearch],
  );

  const loadList = useCallback(async () => {
    try {
      const res = await authFetch(`${ENDPOINT}?action=list`);
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      const rows = (json.data || []) as BoardMeta[];
      setBoards(rows);
      setListError(false);
      if (!autoOpened.current) {
        autoOpened.current = true;
        if (!selected && rows.length === 1) open(rows[0].summary_uuid);
      }
    } catch {
      setListError(true);
    } finally {
      setListLoaded(true);
    }
  }, [open, selected]);

  // The list refreshes while it is on screen (a game published from Playground
  // appears without a reload). Hidden tabs skip their polls.
  useEffect(() => {
    if (selected) return;
    void loadList();
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadList();
    }, LIST_POLL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  if (selected) {
    return <LiveBoard uuid={selected} onBack={() => open(null)} />;
  }
  return <BoardList boards={boards} loaded={listLoaded} error={listError} onOpen={open} />;
}

// ---- List of published boards ---------------------------------------------------

function BoardList({
  boards,
  loaded,
  error,
  onOpen,
}: {
  boards: BoardMeta[];
  loaded: boolean;
  error: boolean;
  onOpen: (uuid: string) => void;
}) {
  const { t } = useTranslation('liveRankings');
  const ago = useAgo();

  return (
    <div className="space-y-6">
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Trophy className="w-6 h-6 text-amber-500" />
            <span>{t('title')}</span>
          </h2>
          <p className="text-slate-600 mt-1">{t('subtitle')}</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            {t('listError')}
          </div>
        )}

        {!loaded ? (
          <div className="flex justify-center items-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900" />
          </div>
        ) : boards.length === 0 ? (
          <div className="bg-slate-50 p-10 rounded-xl border border-slate-200 text-center">
            <Radio className="w-14 h-14 text-slate-300 mx-auto mb-4" />
            <h3 className="text-lg font-semibold text-slate-900 mb-3">{t('empty.title')}</h3>
            <ol className="text-slate-600 text-sm space-y-1 inline-block text-left list-decimal pl-5">
              <li>{t('empty.step1')}</li>
              <li>{t('empty.step2')}</li>
              <li>{t('empty.step3')}</li>
            </ol>
          </div>
        ) : (
          <ul className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {boards.map((b) => (
              <li key={b.summary_uuid}>
                <button
                  type="button"
                  onClick={() => onOpen(b.summary_uuid)}
                  className="w-full text-left border border-slate-200 rounded-lg p-4 hover:border-slate-300 hover:shadow-md transition-all flex items-center gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1.5">
                      <GameTypeBadge type={b.game_type} />
                      {b.is_test && (
                        <span className="rounded-full bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-bold uppercase">
                          {t('test')}
                        </span>
                      )}
                      <StatusPill board={b} />
                    </div>
                    <div className="font-semibold text-slate-900 truncate">{b.game_name || b.scenario_title}</div>
                    <div className="text-sm text-slate-500 truncate">
                      {[b.game_name ? b.scenario_title : null, b.device_name].filter(Boolean).join(' · ')}
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {b.status === 'ended' && b.seconds_since_end != null
                        ? t('endedAgo', { ago: ago(b.seconds_since_end) })
                        : t('updatedAgo', { ago: ago(b.seconds_since_push) })}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 shrink-0" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function StatusPill({ board }: { board: Pick<BoardMeta, 'status' | 'seconds_since_push'> }) {
  const { t } = useTranslation('liveRankings');
  if (board.status === 'ended') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-xs font-semibold">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {t('status.ended')}
      </span>
    );
  }
  if (isStale(board)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold">
        <WifiOff className="w-3.5 h-3.5" />
        {t('status.stale')}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold">
      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
      {t('status.live')}
    </span>
  );
}

// ---- One live board (port of Playground's LeaderboardPage) ---------------------

function LiveBoard({ uuid, onBack }: { uuid: string; onBack: () => void }) {
  const { t } = useTranslation('liveRankings');
  const ago = useAgo();
  const [board, setBoard] = useState<Board | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [gone, setGone] = useState(false);
  const [netError, setNetError] = useState(false);
  const [prefs, setPrefs] = useState<ViewPrefs | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [visible, setVisible] = useState(false);
  const boardRef = useRef<Board | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Rank changes, as on the Playground board: arrows + green/red highlight for
  // 2 s, and a FLIP slide of the rows that moved.
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [deltas, setDeltas] = useState<Map<string, number>>(new Map());
  const deltaTimerRef = useRef<number | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevRectsRef = useRef<Map<string, DOMRect>>(new Map());

  const trackRanks = useCallback((next: Board) => {
    const keys = rowKeys(next.payload?.rows ?? []);
    const prev = prevRanksRef.current;
    const moved = new Map<string, number>();
    if (prev.size > 0) {
      keys.forEach((k, i) => {
        const before = prev.get(k);
        if (before != null && before !== i + 1) moved.set(k, i + 1 - before);
      });
    }
    prevRanksRef.current = new Map(keys.map((k, i) => [k, i + 1]));
    if (moved.size === 0) return;
    // Positions BEFORE the re-render, for the FLIP below.
    const rects = new Map<string, DOMRect>();
    cardRefs.current.forEach((el, k) => rects.set(k, el.getBoundingClientRect()));
    prevRectsRef.current = rects;
    setDeltas(moved);
    if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
    deltaTimerRef.current = window.setTimeout(() => setDeltas(new Map()), 2000);
  }, []);

  useEffect(() => () => {
    if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
  }, []);

  useLayoutEffect(() => {
    if (deltas.size === 0) return;
    deltas.forEach((_, k) => {
      const el = cardRefs.current.get(k);
      const prevRect = prevRectsRef.current.get(k);
      if (!el || !prevRect) return;
      const nextRect = el.getBoundingClientRect();
      const dy = prevRect.top - nextRect.top;
      const scale = prevRect.height / nextRect.height;
      if (Math.abs(dy) < 1 && Math.abs(scale - 1) < 0.01) return;
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { transform: `translateY(${dy}px) scale(${scale})`, zIndex: '10' },
          { transform: 'translateY(0px) scale(1)', zIndex: '10' },
        ],
        { duration: 600, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', fill: 'forwards' },
      );
    });
  }, [deltas]);

  const load = useCallback(async () => {
    const current = boardRef.current;
    const qs = new URLSearchParams({ action: 'board', uuid });
    if (current) qs.set('v', String(current.version));
    try {
      const res = await authFetch(`${ENDPOINT}?${qs.toString()}`);
      if (res.status === 404) {
        setGone(true);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const json = await res.json();
      let next: Board | null = null;
      if (json.unchanged && current) {
        next = {
          ...current,
          status: json.status,
          seconds_since_push: json.seconds_since_push,
          seconds_since_end: json.seconds_since_end,
        };
      } else if (json.board) {
        next = json.board as Board;
        trackRanks(next);
      }
      if (next) {
        boardRef.current = next;
        setBoard(next);
      }
      setNetError(false);
    } catch {
      // Keep the last standings on screen, flagged.
      setNetError(true);
    } finally {
      setLoaded(true);
    }
  }, [uuid, trackRanks]);

  // Poll; a hidden tab skips its polls and refreshes when looked at again.
  const ended = board?.status === 'ended';
  useEffect(() => {
    if (gone) return;
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, ended ? ENDED_POLL_MS : BOARD_POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load, ended, gone]);

  // Rows fade in on first display, like the Playground board.
  useEffect(() => {
    if (!board || visible) return;
    const id = window.setTimeout(() => setVisible(true), 50);
    return () => window.clearTimeout(id);
  }, [board, visible]);

  // Display prefs: pre-filled from what was chosen in Playground, then the
  // viewer's own choice for this board (a phone and a projector differ).
  useEffect(() => {
    if (board && prefs === null) setPrefs(readPrefs(uuid, board.options));
  }, [board, prefs, uuid]);
  const updatePrefs = (next: ViewPrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(VIEW_KEY(uuid), JSON.stringify(next));
    } catch {
      /* private mode */
    }
  };

  // Screen stays awake while a board is open (the browser drops the lock when
  // the tab is hidden, so it is re-requested on return).
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const wakeLock = (navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Sentinel> } })
      .wakeLock;
    if (!wakeLock) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const s = await wakeLock.request('screen');
        if (cancelled) void s.release();
        else sentinel = s;
      } catch {
        /* refused (battery saver) */
      }
    };
    const onVisible = () => {
      if (!document.hidden) void acquire();
    };
    void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);

  // Fullscreen = Playground's projector window. Tracks Esc / browser exits too.
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void frameRef.current?.requestFullscreen().catch(() => undefined);
  };

  // Auto-scroll (fullscreen only - in the page the viewer scrolls normally):
  // creep down, pause at the bottom, jump back to the top, pause, repeat.
  const autoScroll = fullscreen && (prefs?.autoScroll ?? true);
  useEffect(() => {
    if (!autoScroll) return;
    const el = scrollRef.current;
    if (!el) return;
    let pauseUntil = Date.now() + 3000;
    const timer = window.setInterval(() => {
      if (Date.now() < pauseUntil) return;
      if (el.scrollHeight <= el.clientHeight + 2) return;
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 1) {
        pauseUntil = Date.now() + 4000;
        window.setTimeout(() => {
          el.scrollTop = 0;
        }, 3500);
        return;
      }
      el.scrollTop += 1;
    }, 40);
    return () => window.clearInterval(timer);
  }, [autoScroll]);

  const backButton = (
    <button
      type="button"
      onClick={onBack}
      className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 text-sm font-medium text-slate-700"
    >
      <ArrowLeft className="w-4 h-4" />
      {t('allBoards')}
    </button>
  );

  if (gone) {
    return (
      <div className="bg-white p-10 rounded-xl shadow-sm border border-slate-200 text-center space-y-4">
        <Radio className="w-14 h-14 text-slate-300 mx-auto" />
        <p className="text-slate-700">{t('gone')}</p>
        <div className="flex justify-center">{backButton}</div>
      </div>
    );
  }

  const compact = prefs?.compact ?? false;
  const payload = board?.payload ?? null;
  const rows = payload?.rows ?? [];
  const keys = rowKeys(rows);
  const gameType = (board?.game_type ?? '').toLowerCase();
  const isClash = gameType === 'clash';
  // Points first, the timer second - except Quest in speed mode. Re-checked
  // here because Playground ≤1.1.172 sent 'speed' for any game without a
  // victory type (Mystery, Tracks...).
  const victoryType = gameType === 'tagquest' && payload?.victory === 'speed' ? 'speed' : 'score';
  const teamMode = payload?.team_mode === true;
  const showOnlyFinished = !!board?.options.only_finished && (gameType === 'mystery' || gameType === 'tracks');
  const territories = isClash && board?.options.clash_territories ? payload?.territories : undefined;
  const clashSplit = !!territories && territories.rows.length > 0;
  const stale = !!board && (netError || isStale(board));
  const gameName = board?.game_name || board?.scenario_title || '';
  const subtitle = board ? [board.game_name ? board.scenario_title : null, board.device_name].filter(Boolean).join(' · ') : '';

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
      {/* Studio chrome: navigation + viewer options. */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          {backButton}
          {board && (
            <div className="flex items-center gap-2 min-w-0">
              <GameTypeBadge type={board.game_type} />
              {board.is_test && (
                <span className="rounded-full bg-slate-200 text-slate-700 px-2 py-0.5 text-[11px] font-bold uppercase">
                  {t('test')}
                </span>
              )}
              {subtitle && <span className="text-sm text-slate-500 truncate">{subtitle}</span>}
            </div>
          )}
        </div>
        <div className="flex items-center gap-4 flex-wrap">
          {prefs && toggle(t('compact'), prefs.compact, (v) => updatePrefs({ ...prefs, compact: v }))}
          {prefs &&
            toggle(t('autoScroll'), prefs.autoScroll, (v) => updatePrefs({ ...prefs, autoScroll: v }), t('autoScrollHint'))}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 text-sm font-medium"
          >
            <Maximize2 className="w-4 h-4" />
            {t('fullscreen')}
          </button>
        </div>
      </div>

      {/* The board - Playground look. */}
      <div
        ref={frameRef}
        style={PG_THEME}
        className={`relative bg-[var(--pg-app-bg)] text-[var(--pg-text)] ${
          fullscreen ? 'h-full' : 'rounded-xl overflow-hidden min-h-[70vh]'
        }`}
      >
        <div ref={scrollRef} className={fullscreen ? 'h-full overflow-auto [scrollbar-width:none]' : ''}>
          <div style={fullscreen ? { zoom: 1.5 } : undefined}>
            {/* Top strip: what Playground's header shows (live, team mode, victory). */}
            <div className="flex items-center justify-between gap-3 px-6 pt-5">
              <div>
                {fullscreen && (
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    aria-label={t('exitFullscreen')}
                    className="flex items-center gap-2 text-[var(--pg-text-dim)] hover:text-[var(--pg-text)] transition-colors text-sm font-medium"
                  >
                    <Minimize2 size={16} />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-3 text-[var(--pg-text-dim)] text-sm">
                {teamMode && (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-500/15 border border-teal-500/30 text-teal-400 text-xs font-semibold uppercase tracking-wide">
                    <Users size={12} />
                    {t('board.teamMode')}
                  </span>
                )}
                {ended ? (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pg-surface-2)] border border-[var(--pg-line)] text-[var(--pg-text-dim)] text-xs font-medium">
                    <CheckCircle2 size={12} />
                    {t('board.ended')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--pg-surface-2)] border border-[var(--pg-line)] text-[var(--pg-text-dim)] text-xs font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse inline-block" />
                    {t('board.live')}
                  </span>
                )}
                {victoryType === 'speed' ? (
                  <>
                    <Zap size={15} className="text-orange-400" />
                    <span className="text-orange-400 font-semibold uppercase tracking-wide text-xs">{t('board.speed')}</span>
                  </>
                ) : (
                  <>
                    <Star size={15} className="text-[var(--pg-accent-bright)]" />
                    <span className="text-[var(--pg-accent-bright)] font-semibold uppercase tracking-wide text-xs">
                      {t('board.score')}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div
              className={`flex flex-col items-center px-4 ${compact ? 'py-4' : isClash ? 'py-6' : 'py-10'} ${
                clashSplit ? 'max-w-[1600px] px-8' : 'max-w-2xl'
              } mx-auto w-full`}
            >
              {compact ? (
                <div className="mb-4 flex items-center justify-center gap-2.5 text-center">
                  <div className="inline-flex items-center justify-center w-9 h-9 shrink-0 rounded-full bg-yellow-400/10 border border-yellow-400/40">
                    <Trophy size={18} className="text-yellow-400" />
                  </div>
                  <h1 className="text-xl font-bold text-[var(--pg-text)] tracking-tight">{t('board.title')}</h1>
                  {gameName && <p className="text-[var(--pg-text-dim)] text-sm truncate">· {gameName}</p>}
                </div>
              ) : isClash ? (
                <div className="mb-6 flex items-center justify-center gap-3 text-center">
                  <div className="inline-flex items-center justify-center w-11 h-11 shrink-0 rounded-full bg-yellow-400/10 border-2 border-yellow-400/40">
                    <Trophy size={22} className="text-yellow-400" />
                  </div>
                  <div className="text-left">
                    <h1 className="text-2xl font-bold text-[var(--pg-text)] tracking-tight leading-tight">{t('board.title')}</h1>
                    {gameName && <p className="text-[var(--pg-text-dim)] text-sm leading-tight">{gameName}</p>}
                  </div>
                </div>
              ) : (
                <div className="mb-10 text-center">
                  <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-yellow-400/10 border-2 border-yellow-400/40 mb-5">
                    <Trophy size={36} className="text-yellow-400" />
                  </div>
                  <h1 className="text-4xl font-bold text-[var(--pg-text)] tracking-tight mb-1">{t('board.title')}</h1>
                  {gameName && <p className="text-[var(--pg-text-dim)] text-base mt-1">{gameName}</p>}
                </div>
              )}

              <div className={clashSplit ? 'w-full grid grid-cols-1 xl:grid-cols-2 gap-8 items-start' : 'w-full'}>
                <div className="min-w-0">
                  {!loaded || !board ? (
                    <div className="text-[var(--pg-text-dim)] text-center py-16">{t('board.loading')}</div>
                  ) : rows.length === 0 ? (
                    <div className="text-[var(--pg-text-dim)] text-center py-16">
                      {showOnlyFinished ? t('board.noFinishedTeams') : t('board.noTeams')}
                    </div>
                  ) : (
                    <div className={`w-full ${compact ? 'space-y-1' : 'space-y-3'}`}>
                      {rows.map((team, index) => {
                        const key = keys[index];
                        const delta = deltas.get(key) ?? null;
                        const movingUp = delta !== null && delta < 0;
                        const movingDown = delta !== null && delta > 0;
                        const duration = team.duration_s ?? null;
                        const valueFontSize = compact ? (movingUp ? '1.15rem' : '1rem') : movingUp ? '1.4rem' : '1.25rem';
                        const teammates = team.teammates ?? [];
                        return (
                          <div
                            key={key}
                            ref={(el) => {
                              if (el) cardRefs.current.set(key, el);
                              else cardRefs.current.delete(key);
                            }}
                            className={`border ${getRankBg(index, movingUp, movingDown)} ${
                              compact ? 'rounded-lg px-3 py-1' : 'rounded-xl px-5 pt-4 pb-4'
                            } will-change-transform`}
                            style={{
                              opacity: visible ? 1 : 0,
                              transition: delta === null
                                ? `opacity 0.4s ease ${index * 0.07}s, background-color 0.4s ease, border-color 0.4s ease`
                                : 'background-color 0.3s ease, border-color 0.3s ease',
                              transform: visible ? 'none' : 'translateX(-16px)',
                              boxShadow: movingUp
                                ? '0 0 0 2px rgb(52 211 153 / 0.6), 0 8px 32px rgb(52 211 153 / 0.2)'
                                : movingDown
                                  ? '0 0 0 1px rgb(248 113 113 / 0.4)'
                                  : 'none',
                            }}
                          >
                            <div className={`flex items-center ${compact ? 'gap-3' : 'gap-4'}`}>
                              <div
                                className={`flex items-center justify-center shrink-0 ${
                                  compact ? 'flex-row w-12 gap-1' : 'flex-col w-10 gap-1.5'
                                }`}
                              >
                                <div style={{ transition: 'transform 0.3s ease', transform: movingUp ? 'scale(1.25)' : 'scale(1)' }}>
                                  <RankIcon index={index} compact={compact} />
                                </div>
                                {delta !== null && delta !== 0 ? (
                                  <span
                                    className={`flex items-center gap-0.5 text-xs font-bold ${
                                      movingUp ? 'text-emerald-400' : 'text-red-400'
                                    }`}
                                  >
                                    {movingUp ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                                    {Math.abs(delta)}
                                  </span>
                                ) : (
                                  <span className="text-[var(--pg-text-dim)] text-xs">
                                    <Minus size={11} />
                                  </span>
                                )}
                              </div>

                              <div className={compact ? 'flex-1 min-w-0 flex items-center gap-3' : 'flex-1 min-w-0'}>
                                <div
                                  className={`font-bold leading-tight flex items-center gap-2 ${compact ? 'min-w-0' : ''} ${
                                    movingUp ? 'text-emerald-300' : getRankColor(index)
                                  }`}
                                  style={{
                                    fontSize: compact ? (movingUp ? '1.05rem' : '0.95rem') : movingUp ? '1.2rem' : '1.125rem',
                                    transition: 'font-size 0.3s ease, color 0.3s ease',
                                    ...(isClash && !movingUp && team.color ? { color: team.color } : {}),
                                  }}
                                >
                                  {isClash && (
                                    <span className="w-3 h-3 shrink-0 rounded-full" style={{ backgroundColor: team.color }} />
                                  )}
                                  <span className="truncate">{team.name}</span>
                                </div>
                                <div
                                  className={`text-[var(--pg-text-dim)] text-xs flex items-center gap-1 ${
                                    compact ? 'shrink-0 whitespace-nowrap' : 'mt-0.5'
                                  }`}
                                >
                                  {isClash ? (
                                    <>
                                      <Users size={11} />
                                      {t('board.clashMembers', { count: team.members ?? 0 })}
                                      <span className="opacity-50">·</span>
                                      {ended || team.status === 'finished'
                                        ? t('board.statusFinished')
                                        : team.status === 'playing'
                                          ? t('board.statusInProgress')
                                          : t('board.clashNoValidation')}
                                    </>
                                  ) : team.status === 'finished' ? (
                                    <>
                                      <CheckCircle2 size={11} />
                                      {t('board.statusFinished')}
                                    </>
                                  ) : team.status === 'playing' ? (
                                    t('board.statusInProgress')
                                  ) : team.status === 'not_finished' ? (
                                    t('board.statusNotFinished')
                                  ) : (
                                    t('board.statusNotStarted')
                                  )}
                                </div>
                              </div>

                              <div
                                className={compact ? 'shrink-0 flex items-baseline justify-end gap-2 text-right' : 'text-right shrink-0'}
                              >
                                {isClash ? (
                                  <>
                                    <div
                                      className={`font-bold transition-all duration-300 ${
                                        movingUp ? 'text-emerald-400' : 'text-[var(--pg-text)]'
                                      }`}
                                      style={{ fontSize: valueFontSize }}
                                    >
                                      {team.score}
                                      <span className="text-[var(--pg-text-dim)] text-sm font-normal ml-1">{t('board.pts')}</span>
                                    </div>
                                    {!ended && (team.rate ?? 0) > 0 && (
                                      <div className={`text-emerald-400 text-xs ${compact ? '' : 'mt-0.5'}`}>
                                        {t('board.clashRate', { n: team.rate })}
                                      </div>
                                    )}
                                  </>
                                ) : victoryType === 'score' ? (
                                  // Points are the headline; the timer
                                  // (tie-breaker) sits under them, smaller.
                                  <>
                                    <div
                                      className={`font-bold tabular-nums transition-all duration-300 ${
                                        movingUp ? 'text-emerald-400' : 'text-[var(--pg-text)]'
                                      }`}
                                      style={{ fontSize: valueFontSize }}
                                    >
                                      {team.score}
                                      <span className="text-[var(--pg-text-dim)] text-sm font-normal ml-1">{t('board.pts')}</span>
                                    </div>
                                    {duration !== null && (
                                      <div
                                        className={`text-[var(--pg-text-dim)] text-xs tabular-nums flex items-center justify-end gap-1 ${
                                          compact ? '' : 'mt-0.5'
                                        }`}
                                      >
                                        <Clock size={10} />
                                        {formatDuration(duration)}
                                      </div>
                                    )}
                                  </>
                                ) : duration !== null ? (
                                  <div
                                    className={`font-bold ${movingUp ? 'text-emerald-400' : getRankColor(index)}`}
                                    style={{ fontSize: valueFontSize, transition: 'font-size 0.3s ease, color 0.3s ease' }}
                                  >
                                    {formatDuration(duration)}
                                  </div>
                                ) : (
                                  <div className="text-[var(--pg-text-dim)] text-sm">&mdash;</div>
                                )}

                                {!isClash && victoryType === 'speed' && team.score > 0 && (
                                  <div className={`text-[var(--pg-text-dim)] text-xs ${compact ? '' : 'mt-0.5'}`}>
                                    {team.score} {t('board.pts')}
                                  </div>
                                )}
                              </div>
                            </div>

                            {teammates.length > 1 && (
                              <div
                                className={`border-t border-[var(--pg-line)] flex flex-wrap ${
                                  compact ? 'mt-1 pt-1 gap-1' : 'mt-3 pt-3 gap-2'
                                }`}
                              >
                                {teammates.map((mate, mi) => (
                                  <span
                                    key={mi}
                                    className={`flex items-center gap-1.5 bg-[var(--pg-surface-3)] rounded-full text-xs text-[var(--pg-text-muted)] ${
                                      compact ? 'px-2 py-0' : 'px-2.5 py-1'
                                    }`}
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-teal-400 inline-block" />
                                    {mate.name}
                                    <span className="text-[var(--pg-text-dim)]">#{mate.chip}</span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {clashSplit && territories && <TerritoriesTable territories={territories} />}
              </div>
            </div>
          </div>
        </div>

        {/* Same amber badge as Playground's offline badge: last standings kept. */}
        {stale && board && (
          <div className="absolute bottom-3 left-3 z-10 px-3 py-1.5 rounded-lg bg-amber-500/90 text-black text-xs font-semibold shadow">
            {netError ? t('netError') : t('staleBanner', { ago: ago(board.seconds_since_push) })}
          </div>
        )}
      </div>
    </div>
  );
}

/** Port of LeaderboardPage's Clash territory table: one row per territory, one
 *  column per clan, the controlling clan's cell tinted in its colour. */
function TerritoriesTable({ territories }: { territories: Territories }) {
  const { t } = useTranslation('liveRankings');
  return (
    <div className="min-w-0">
      <div className="rounded-xl border border-[var(--pg-line)] bg-[var(--pg-surface-2)] overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--pg-line)]">
              <th className="text-left font-semibold text-[var(--pg-text-dim)] px-4 py-2.5">{t('board.clashTerritory')}</th>
              {territories.clans.map((c, ci) => (
                <th key={ci} className="px-2 py-2.5 text-center font-semibold" style={{ color: c.color }}>
                  <span className="inline-flex items-center justify-center gap-1.5 max-w-[9rem]">
                    <span className="w-2.5 h-2.5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                    <span className="truncate">{c.name}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {territories.rows.map((terr, ti) => (
              <tr key={ti} className="border-b border-[var(--pg-line)] last:border-b-0">
                <td className="px-4 py-2 text-[var(--pg-text)]">
                  <div className="font-medium leading-tight">{terr.name}</div>
                  {terr.points != null && (
                    <div className="text-[var(--pg-text-dim)] text-xs">{t('board.clashTerritoryValue', { n: terr.points })}</div>
                  )}
                </td>
                {territories.clans.map((c, ci) => {
                  const n = terr.counts[ci] ?? 0;
                  const owner = terr.owner === ci;
                  const color = c.color ?? '#888888';
                  return (
                    <td
                      key={ci}
                      className={`px-2 py-2 text-center tabular-nums ${
                        owner ? 'font-bold' : n > 0 ? 'text-[var(--pg-text)]' : 'text-[var(--pg-text-dim)]'
                      }`}
                      style={owner ? { backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)`, color } : undefined}
                    >
                      {n}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
