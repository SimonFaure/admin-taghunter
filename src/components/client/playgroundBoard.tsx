import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import { Medal, Trophy } from 'lucide-react';

// Shared by the two Playground boards in Studio, both ports of Playground's own
// boards (keep them in step): the live board (PlaygroundLiveRankingsView, from
// LeaderboardPage) and the period ranking (PlaygroundPeriodRanking, from
// TimeRangeLeaderboard).

/** Playground's default (dark) theme tokens, scoped to the board so the ported
 *  `var(--pg-*)` classes render with Playground's exact colours. */
export const PG_THEME = {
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

/** Same as Playground's formatDuration (m:ss). */
export function formatRunTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getRankColor(index: number): string {
  if (index === 0) return 'text-yellow-400';
  if (index === 1) return 'text-slate-300';
  if (index === 2) return 'text-amber-500';
  return 'text-[var(--pg-text-muted)]';
}

export function getRankBg(index: number): string {
  if (index === 0) return 'bg-yellow-400/10 border-yellow-400/30';
  if (index === 1) return 'bg-slate-300/10 border-slate-300/20';
  if (index === 2) return 'bg-amber-500/10 border-amber-500/25';
  return 'bg-[var(--pg-surface-2)] border-[var(--pg-line)]';
}

export function RankIcon({ index, compact = false }: { index: number; compact?: boolean }) {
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

/** Keeps the screen awake while mounted (the browser drops the lock when the
 *  tab is hidden, so it is re-requested on return). */
export function useScreenAwake(): void {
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
}

/** Fullscreen = Playground's projector window. Tracks Esc / browser exits too. */
export function useBoardFullscreen(frameRef: RefObject<HTMLElement>): [boolean, () => void] {
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setFullscreen(!!frameRef.current && document.fullscreenElement === frameRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [frameRef]);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void frameRef.current?.requestFullscreen().catch(() => undefined);
  };
  return [fullscreen, toggle];
}

/** Creep down, pause at the bottom, jump back to the top, pause, repeat. */
export function useBoardAutoScroll(scrollRef: RefObject<HTMLElement>, active: boolean): void {
  useEffect(() => {
    if (!active) return;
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
  }, [scrollRef, active]);
}
