import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarOff, Loader2, Pause, Play, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

// D-048: pausing a licensee's GO or SPOT licence (closure periods of a park:
// not billed, no new game may start). go.php `load` refuses while a pause
// covers today (Europe/Paris dates). Admin edits; the licensee only sees a
// notice on its QR codes page.

export interface AppPause {
  id: number;
  starts_on: string;
  /** Last paused day, inclusive; null = until someone resumes it. */
  ends_on: string | null;
  note: string | null;
  state: 'active' | 'scheduled' | 'past';
}

const APP_LABEL = { go: 'GO', spot: 'SPOT' } as const;

/** 'YYYY-MM-DD' -> "lundi 22 décembre 2026" (in `lang`), without timezone drift. */
export function formatPauseDay(ymd: string, lang: string, withWeekday = false): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(lang, {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withWeekday ? { weekday: 'long' } : {}),
  });
}

function usePauses(app: 'go' | 'spot', clientId?: string | number | null) {
  const [pauses, setPauses] = useState<AppPause[] | null>(null);
  const [today, setToday] = useState('');
  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ action: 'pause_list', app });
      if (clientId) qs.set('client_id', String(clientId));
      const res = await authFetch(`${API_BASE_URL}/go.php?${qs.toString()}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error();
      setPauses((json?.data?.pauses ?? []) as AppPause[]);
      setToday(json?.data?.today ?? '');
    } catch {
      setPauses([]);
    }
  }, [app, clientId]);
  useEffect(() => {
    void load();
  }, [load]);
  return { pauses, today, reload: load };
}

async function post(action: string, body: Record<string, unknown>) {
  const res = await authFetch(`${API_BASE_URL}/go.php?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
  return json;
}

const ERRORS: Record<string, string> = {
  invalid_date: 'Date invalide.',
  end_before_start: 'La date de fin est avant la date de début.',
  in_the_past: 'Cette période est déjà passée.',
  already_paused: 'Déjà en pause aujourd’hui.',
};

/** Admin, licensee page: pause now / resume, schedule closure periods. French only (admin side). */
export function AppPauseAdminCard({
  clientId,
  app,
  embedded = false,
}: {
  clientId: string | number;
  app: 'go' | 'spot';
  /** Inside the "Activation et facturation" card: no box of its own, a separator on top. */
  embedded?: boolean;
}) {
  const { pauses, today, reload } = usePauses(app, clientId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [note, setNote] = useState('');
  const [showPast, setShowPast] = useState(false);
  const fr = (d: string) => formatPauseDay(d, 'fr-FR', true);
  const label = APP_LABEL[app];

  const run = async (action: string, body: Record<string, unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return false;
    setBusy(true);
    setError(null);
    try {
      await post(action, { client_id: clientId, app, ...body });
      await reload();
      return true;
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(ERRORS[code] ?? 'Échec de l’enregistrement.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const active = pauses?.find((p) => p.state === 'active') ?? null;
  const upcoming = (pauses ?? []).filter((p) => p.state === 'scheduled');
  const past = (pauses ?? []).filter((p) => p.state === 'past').reverse();

  const schedule = async () => {
    if (!startsOn) return;
    const ok = await run('pause_add', { starts_on: startsOn, ends_on: endsOn || null, note });
    if (ok) {
      setStartsOn('');
      setEndsOn('');
      setNote('');
    }
  };

  const period = (p: AppPause) =>
    p.ends_on ? `du ${fr(p.starts_on)} au ${fr(p.ends_on)} inclus` : `à partir du ${fr(p.starts_on)}, jusqu’à reprise`;

  return (
    <div
      className={
        embedded
          ? 'border-t border-slate-200 pt-5'
          : `mb-6 rounded-xl border p-5 ${active ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`
      }
    >
      <div className="mb-1 flex items-center gap-2">
        <CalendarOff className="h-5 w-5 text-slate-500" />
        {embedded ? (
          <h3 className="text-sm font-semibold text-slate-900">Mise en pause</h3>
        ) : (
          <h2 className="font-semibold text-slate-900">Mise en pause de {label}</h2>
        )}
      </div>
      <p className="mb-3 text-sm text-slate-500">
        Pendant une pause, aucune nouvelle partie {label} ne peut démarrer (message « jeu fermé » sur le téléphone).
        Une partie déjà commencée continue, et un téléphone sans réseau peut encore lancer une partie jusqu’à 24 h après
        son dernier chargement.
        {embedded && <> Enregistré immédiatement, sans passer par le bouton « Enregistrer » ci-dessus.</>}
      </p>

      {pauses === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            {active ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-200 px-3 py-1 text-sm font-semibold text-amber-900">
                  <Pause className="h-3.5 w-3.5" /> En pause {period(active)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run('pause_resume', {}, `Reprendre ${label} dès maintenant ? Les téléphones pourront relancer une partie.`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Play className="h-4 w-4" /> Reprendre maintenant
                </button>
              </>
            ) : (
              <>
                <span className="inline-flex items-center rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-800">
                  Actif aujourd’hui
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run('pause_now', { note }, `Mettre ${label} en pause dès maintenant, jusqu’à reprise ?`)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-sm font-medium text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                >
                  <Pause className="h-4 w-4" /> Mettre en pause maintenant
                </button>
              </>
            )}
          </div>

          {active?.note && <p className="-mt-2 mb-3 text-xs text-slate-500">Note : {active.note}</p>}

          {upcoming.length > 0 && (
            <div className="mb-4">
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Pauses programmées</h3>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                {upcoming.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span>
                      <span className="text-slate-800">{period(p)}</span>
                      {p.note && <span className="ml-2 text-xs text-slate-500">({p.note})</span>}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run('pause_delete', { id: p.id }, 'Supprimer cette pause programmée ?')}
                      title="Supprimer"
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void schedule();
            }}
          >
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-600">Programmer une fermeture : du</span>
              <input
                type="date"
                required
                min={today || undefined}
                value={startsOn}
                onChange={(e) => setStartsOn(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-600">au (inclus, vide = jusqu’à reprise)</span>
              <input
                type="date"
                min={startsOn || today || undefined}
                value={endsOn}
                onChange={(e) => setEndsOn(e.target.value)}
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="min-w-[160px] flex-1 text-sm">
              <span className="mb-1 block text-xs font-medium text-slate-600">Note (facultatif)</span>
              <input
                type="text"
                maxLength={255}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Fermeture hivernale"
                className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={busy || !startsOn}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
            >
              Programmer
            </button>
          </form>

          {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

          {past.length > 0 && (
            <div className="mt-4">
              <button type="button" onClick={() => setShowPast((v) => !v)} className="text-xs text-slate-500 underline">
                {showPast ? 'Masquer' : 'Voir'} les pauses passées ({past.length})
              </button>
              {showPast && (
                <ul className="mt-2 space-y-1 text-xs text-slate-500">
                  {past.slice(0, 20).map((p) => (
                    <li key={p.id}>
                      {period(p)}
                      {p.note ? ` (${p.note})` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Licensee, QR codes page: what the admin set (read-only). Nothing when there is no current or upcoming pause. */
export function AppPauseNotice({ app }: { app: 'go' | 'spot' }) {
  const { t, i18n } = useTranslation('goViews');
  const { pauses } = usePauses(app);
  if (!pauses) return null;
  const active = pauses.find((p) => p.state === 'active');
  const next = pauses.find((p) => p.state === 'scheduled');
  if (!active && !next) return null;
  const day = (d: string) => formatPauseDay(d, i18n.language);
  const label = APP_LABEL[app];

  const text = active
    ? active.ends_on
      ? t('pause.activeUntil', { app: label, end: day(active.ends_on) })
      : t('pause.activeOpen', { app: label })
    : next!.ends_on
      ? t('pause.scheduled', { app: label, start: day(next!.starts_on), end: day(next!.ends_on) })
      : t('pause.scheduledOpen', { app: label, start: day(next!.starts_on) });

  return (
    <div
      role="status"
      className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${
        active ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-sky-200 bg-sky-50 text-sky-900'
      }`}
    >
      <CalendarOff className="mt-0.5 h-5 w-5 flex-none" />
      <div>
        <p className="font-semibold">{text}</p>
        <p className="mt-0.5 opacity-80">{t('pause.hint')}</p>
      </div>
    </div>
  );
}
