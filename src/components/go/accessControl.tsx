import { useCallback, useEffect, useMemo, useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Loader2,
  Pencil,
  Printer,
  RefreshCw,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

// GO / Spot player access control (project_go_spot_access_codes). Per
// (scenario, app), on the grant row like the challenges and languages:
//   - free:       the QR starts the game (trails included in the entry ticket)
//   - daily:      one code a day, derived server-side - nothing to type in
//                 Studio each morning, any day can be printed in advance
//   - individual: a sheet of one-game codes, one handed out per sale
// Plus the licensee's own phones, registered once by scanning a QR, which
// never need a code. go.php `load` applies all of it. `clientId` is only passed
// by the admin page; a client always acts on itself.

export type AccessMode = 'free' | 'daily' | 'individual';

const GO_BASE_URL = import.meta.env.VITE_GO_BASE_URL || 'https://go.taghunter.fr';
const SPOT_BASE_URL = import.meta.env.VITE_SPOT_BASE_URL || 'https://spot.taghunter.fr';

export function playerBaseUrl(app: 'go' | 'spot'): string {
  return app === 'spot' ? SPOT_BASE_URL : GO_BASE_URL;
}

/** The launch URL of a scenario; with `code`, the app opens with it filled in. */
export function playerScenarioUrl(
  app: 'go' | 'spot',
  clientId: string | number,
  scenarioId: string | number,
  code?: string,
): string {
  const qs = new URLSearchParams({ c: String(clientId), s: String(scenarioId) });
  if (code) qs.set('code', code);
  return `${playerBaseUrl(app)}/?${qs.toString()}`;
}

const scope = (clientId?: string | number | null) =>
  clientId ? `&client_id=${encodeURIComponent(String(clientId))}` : '';

async function postJson(action: string, body: Record<string, unknown>) {
  const res = await authFetch(`${API_BASE_URL}/go.php?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.reason || json?.error || `HTTP ${res.status}`);
  return json;
}

async function getJson(action: string, qs: string) {
  const res = await authFetch(`${API_BASE_URL}/go.php?action=${action}${qs}`);
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.reason || json?.error || `HTTP ${res.status}`);
  return json;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function qrSvg(value: string, size: number): string {
  return renderToStaticMarkup(<QRCodeSVG value={value} size={size} level="M" marginSize={1} />);
}

function openPrintWindow(title: string, css: string, body: string) {
  const w = window.open('', '_blank', 'width=900,height=1200');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8" />
    <title>${esc(title)}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; color: #111; margin: 16px; }
      ${css}
    </style></head><body>${body}
    <script>window.onload = function () { setTimeout(function () { window.print(); }, 150); };</script>
    </body></html>`);
  w.document.close();
}

interface DailyCode {
  date: string;
  code: string;
}

interface AccessCodeRow {
  id: number;
  code: string;
  batch_label: string | null;
  created_at: string | null;
  used_at: string | null;
  voided_at: string | null;
  status: 'available' | 'used' | 'voided';
}

interface Counts {
  available: number;
  used: number;
  voided: number;
}

/**
 * The mode picker for one scenario in one app, with what each mode needs right
 * under it: today's code (daily) or the code sheet manager (individual).
 */
export function ScenarioAccessPicker({
  clientId,
  playerClientId,
  scenarioId,
  scenarioTitle,
  app,
  initial,
}: {
  /** Admin page only: the client being edited. */
  clientId?: string | number | null;
  /** The client id the player QR codes carry (always known). */
  playerClientId: string | number;
  scenarioId: string | number;
  scenarioTitle: string;
  app: 'go' | 'spot';
  initial?: AccessMode | null;
}) {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<AccessMode>(initial ?? 'free');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [daily, setDaily] = useState<DailyCode[] | null>(null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [showCodes, setShowCodes] = useState(false);
  const [showWeek, setShowWeek] = useState(false);

  const qsBase = `&scenario_id=${encodeURIComponent(String(scenarioId))}&app=${app}${scope(clientId)}`;

  const loadDaily = useCallback(async () => {
    try {
      const json = await getJson('access_daily_codes', `${qsBase}&days=7`);
      setDaily((json.data?.codes ?? []) as DailyCode[]);
    } catch {
      setDaily([]);
    }
  }, [qsBase]);

  const loadCounts = useCallback(async () => {
    try {
      const json = await getJson('access_codes_list', qsBase);
      setCounts(json.data?.counts ?? null);
    } catch {
      setCounts(null);
    }
  }, [qsBase]);

  useEffect(() => {
    if (mode === 'daily') void loadDaily();
    if (mode === 'individual') void loadCounts();
  }, [mode, loadDaily, loadCounts]);

  const choose = async (next: AccessMode) => {
    if (next === mode || saving) return;
    const prev = mode;
    setMode(next);
    setSaving(true);
    setError(null);
    try {
      await postJson('access_mode_save', {
        scenario_id: scenarioId,
        app,
        mode: next,
        ...(clientId ? { client_id: clientId } : {}),
      });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1500);
    } catch {
      setMode(prev);
      setError(t('goViews:access.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const rotate = async () => {
    if (!window.confirm(t('goViews:access.rotateConfirm'))) return;
    try {
      const json = await postJson('access_daily_rotate', {
        scenario_id: scenarioId,
        app,
        ...(clientId ? { client_id: clientId } : {}),
      });
      setDaily((json.data?.codes ?? []) as DailyCode[]);
    } catch {
      setError(t('goViews:access.saveError'));
    }
  };

  // Only the first letter up: "Jeudi 3 décembre", never "Jeudi 3 Décembre".
  const fmtDay = (ymd: string) => {
    const s = new Date(`${ymd}T12:00:00`).toLocaleDateString(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  const printDaily = (codes: DailyCode[]) => {
    const pages = codes
      .map(
        (c) => `<section class="day">
          <p class="scenario">${esc(scenarioTitle)}</p>
          <p class="label">${esc(t('goViews:access.dailyPrintLabel'))}</p>
          <p class="date">${esc(fmtDay(c.date))}</p>
          <p class="code">${esc(c.code)}</p>
        </section>`,
      )
      .join('');
    openPrintWindow(
      `${scenarioTitle} - ${t('goViews:access.modeDaily')}`,
      `.day { page-break-after: always; text-align: center; padding-top: 18vh; }
       .day:last-child { page-break-after: auto; }
       .scenario { font-size: 22px; font-weight: 700; margin: 0; }
       .label { font-size: 18px; color: #555; margin: 28px 0 0; }
       .date { font-size: 20px; margin: 6px 0 0; }
       .code { font-family: ui-monospace, monospace; font-size: 120px; font-weight: 800; letter-spacing: 12px; margin: 24px 0 0; }`,
      pages,
    );
  };

  const modes: Array<{ id: AccessMode; label: string }> = [
    { id: 'free', label: t('goViews:access.modeFree') },
    { id: 'daily', label: t('goViews:access.modeDaily') },
    { id: 'individual', label: t('goViews:access.modeIndividual') },
  ];

  return (
    <div className="w-full">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-400">
        {t('goViews:access.title')}
        {saving && <Loader2 className="h-3 w-3 animate-spin" />}
        {saved && !saving && <Check className="h-3 w-3 text-emerald-500" />}
      </div>

      <div className="inline-flex w-full rounded-lg border border-slate-300 p-0.5" role="radiogroup">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => void choose(m.id)}
            className={`flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors ${
              mode === m.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}

      {mode === 'free' && <p className="mt-1.5 text-xs text-slate-400">{t('goViews:access.freeHint')}</p>}

      {mode === 'daily' && (
        <div className="mt-2">
          <p className="text-xs text-slate-400">{t('goViews:access.dailyHint')}</p>
          {daily === null ? (
            <Loader2 className="mt-2 h-4 w-4 animate-spin text-slate-400" />
          ) : daily.length > 0 ? (
            <>
              <div className="mt-2 flex items-baseline justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-xs text-slate-500">{t('goViews:access.todayCode')}</span>
                <span className="font-mono text-xl font-bold tracking-[0.2em] text-slate-900">{daily[0].code}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowWeek((v) => !v)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  {showWeek ? t('goViews:access.hideWeek') : t('goViews:access.showWeek')}
                </button>
                <button
                  type="button"
                  onClick={() => printDaily(daily)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" /> {t('goViews:access.printWeek')}
                </button>
                <button
                  type="button"
                  onClick={() => void rotate()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> {t('goViews:access.rotate')}
                </button>
              </div>
              {showWeek && (
                <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
                  {daily.map((d) => (
                    <li key={d.date} className="flex items-center justify-between px-3 py-1.5">
                      <span className="text-slate-600">{fmtDay(d.date)}</span>
                      <span className="font-mono font-semibold tracking-widest text-slate-900">{d.code}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : null}
        </div>
      )}

      {mode === 'individual' && (
        <div className="mt-2">
          <p className="text-xs text-slate-400">{t('goViews:access.individualHint')}</p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
            <span className="text-xs text-slate-600">
              {counts
                ? t('goViews:access.counts', { available: counts.available, used: counts.used })
                : '…'}
            </span>
            <button
              type="button"
              onClick={() => setShowCodes(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
            >
              <KeyRound className="h-3.5 w-3.5" /> {t('goViews:access.manageCodes')}
            </button>
          </div>
        </div>
      )}

      {showCodes && (
        <AccessCodesModal
          clientId={clientId}
          playerClientId={playerClientId}
          scenarioId={scenarioId}
          scenarioTitle={scenarioTitle}
          app={app}
          onClose={() => {
            setShowCodes(false);
            void loadCounts();
          }}
        />
      )}
    </div>
  );
}

/** Generate, print and void the individual codes of one scenario. */
function AccessCodesModal({
  clientId,
  playerClientId,
  scenarioId,
  scenarioTitle,
  app,
  onClose,
}: {
  clientId?: string | number | null;
  playerClientId: string | number;
  scenarioId: string | number;
  scenarioTitle: string;
  app: 'go' | 'spot';
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<AccessCodeRow[] | null>(null);
  const [count, setCount] = useState('20');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'available' | 'used' | 'voided'>('available');
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const qsBase = `&scenario_id=${encodeURIComponent(String(scenarioId))}&app=${app}${scope(clientId)}`;
  const body = (extra: Record<string, unknown>) => ({
    scenario_id: scenarioId,
    app,
    ...(clientId ? { client_id: clientId } : {}),
    ...extra,
  });

  const load = useCallback(async () => {
    try {
      const json = await getJson('access_codes_list', qsBase);
      setRows((json.data?.codes ?? []) as AccessCodeRow[]);
    } catch {
      setRows([]);
      setError(t('goViews:access.loadError'));
    }
  }, [qsBase, t]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) : '';

  const printCodes = (codes: string[]) => {
    if (!codes.length) return;
    const tickets = codes
      .map(
        (code) => `<div class="ticket">
          <div class="qr">${qrSvg(playerScenarioUrl(app, playerClientId, scenarioId, code), 92)}</div>
          <div class="txt">
            <p class="scenario">${esc(scenarioTitle)}</p>
            <p class="label">${esc(t('goViews:access.ticketLabel'))}</p>
            <p class="code">${esc(code)}</p>
            <p class="hint">${esc(t('goViews:access.ticketHint'))}</p>
          </div>
        </div>`,
      )
      .join('');
    openPrintWindow(
      `${scenarioTitle} - ${t('goViews:access.modeIndividual')}`,
      `.sheet { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0; }
       .ticket { display: flex; gap: 10px; align-items: center; border: 1px dashed #999; padding: 10px; page-break-inside: avoid; }
       .qr svg { display: block; }
       .scenario { font-weight: 700; font-size: 12px; margin: 0; }
       .label { font-size: 10px; color: #555; margin: 4px 0 0; }
       .code { font-family: ui-monospace, monospace; font-size: 26px; font-weight: 800; letter-spacing: 4px; margin: 2px 0 0; }
       .hint { font-size: 9px; color: #777; margin: 4px 0 0; }`,
      `<div class="sheet">${tickets}</div>`,
    );
  };

  const generate = async () => {
    const n = parseInt(count, 10);
    if (!Number.isFinite(n) || n < 1 || n > 500) {
      setError(t('goViews:access.countRange'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const json = await postJson('access_codes_generate', body({ count: n, batch_label: label.trim() }));
      const created = (json.data?.codes ?? []) as Array<{ code: string }>;
      await load();
      setFilter('available');
      // The sheet to hand out is what was just made: offer it straight away.
      if (created.length && window.confirm(t('goViews:access.printNow', { count: created.length }))) {
        printCodes(created.map((c) => c.code));
      }
    } catch {
      setError(t('goViews:access.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const voidSelected = async () => {
    const ids = [...selected];
    if (!ids.length || !window.confirm(t('goViews:access.voidConfirm', { count: ids.length }))) return;
    setBusy(true);
    try {
      await postJson('access_codes_void', body({ ids }));
      setSelected(new Set());
      await load();
    } catch {
      setError(t('goViews:access.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const visible = useMemo(
    () => (rows ?? []).filter((r) => filter === 'all' || r.status === filter),
    [rows, filter],
  );
  const selectable = visible.filter((r) => r.status === 'available');
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.id));
  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const statusLabel = (s: AccessCodeRow['status']) =>
    s === 'available' ? t('goViews:access.statusAvailable') : s === 'used' ? t('goViews:access.statusUsed') : t('goViews:access.statusVoided');

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">{t('goViews:access.codesTitle')}</h2>
            <p className="text-sm text-slate-500">{scenarioTitle}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={t('goViews:access.close')}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-200 px-5 py-4">
          <p className="mb-2 text-sm text-slate-600">{t('goViews:access.generateHint')}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-500">
              {t('goViews:access.count')}
              <input
                type="number"
                min={1}
                max={500}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="mt-1 block w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <label className="min-w-[12rem] flex-1 text-xs text-slate-500">
              {t('goViews:access.batchLabel')}
              <input
                value={label}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t('goViews:access.batchPlaceholder')}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void generate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('goViews:access.generate')}
            </button>
          </div>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-5 pt-3">
          {(['available', 'used', 'voided', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                filter === f ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f === 'all' ? t('goViews:access.filterAll') : statusLabel(f)}
              {' '}({(rows ?? []).filter((r) => f === 'all' || r.status === f).length})
            </button>
          ))}
          <span className="flex-1" />
          <button
            type="button"
            disabled={!selectable.length}
            onClick={() =>
              printCodes((selected.size ? selectable.filter((r) => selected.has(r.id)) : selectable).map((r) => r.code))
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Printer className="h-3.5 w-3.5" />
            {selected.size ? t('goViews:access.printSelected', { count: selected.size }) : t('goViews:access.printAvailable')}
          </button>
          <button
            type="button"
            disabled={!selected.size || busy}
            onClick={() => void voidSelected()}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" /> {t('goViews:access.voidSelected')}
          </button>
        </div>

        <div className="min-h-[8rem] flex-1 overflow-y-auto px-5 py-3">
          {rows === null ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">{t('goViews:access.noCodes')}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="w-8 py-1">
                    {selectable.length > 0 && (
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={() =>
                          setSelected(allSelected ? new Set() : new Set(selectable.map((r) => r.id)))
                        }
                        aria-label={t('goViews:access.selectAll')}
                      />
                    )}
                  </th>
                  <th className="py-1">{t('goViews:access.colCode')}</th>
                  <th className="py-1">{t('goViews:access.colBatch')}</th>
                  <th className="py-1">{t('goViews:access.colStatus')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((r) => (
                  <tr key={r.id}>
                    <td className="py-1.5">
                      {r.status === 'available' && (
                        <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                      )}
                    </td>
                    <td className="py-1.5 font-mono font-semibold tracking-widest text-slate-900">{r.code}</td>
                    <td className="py-1.5 text-xs text-slate-500">
                      {r.batch_label || ''}
                      <span className="block text-[11px] text-slate-400">{fmt(r.created_at)}</span>
                    </td>
                    <td className="py-1.5 text-xs">
                      <span
                        className={
                          r.status === 'available'
                            ? 'text-emerald-700'
                            : r.status === 'used'
                              ? 'text-slate-500'
                              : 'text-red-500'
                        }
                      >
                        {statusLabel(r.status)}
                      </span>
                      {r.status !== 'available' && (
                        <span className="block text-[11px] text-slate-400">{fmt(r.used_at ?? r.voided_at)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

interface TrustedDevice {
  id: number;
  label: string | null;
  enroll_expires_at: string | null;
  enrolled_at: string | null;
  last_seen_at: string | null;
  created_at: string | null;
}

/**
 * The licensee's own phones for one app: they never need a code, in any
 * scenario. "Register a phone" shows a one-time QR to scan with that phone.
 */
export function TrustedDevicesCard({
  clientId,
  app,
  heading,
}: {
  clientId?: string | number | null;
  app: 'go' | 'spot';
  /** Card title in place of "Mes téléphones / tablettes" (the licensee's own page uses the app name). */
  heading?: string;
}) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<TrustedDevice[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ url: string; label: string; expires: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const json = await getJson('trusted_devices_list', `&app=${app}${scope(clientId)}`);
      setRows((json.data ?? []) as TrustedDevice[]);
    } catch {
      setRows([]);
    }
  }, [app, clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const fmt = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) : '';

  // D-051: inline rename of a row (registered or still pending).
  const [editing, setEditing] = useState<{ id: number; label: string } | null>(null);

  const saveRename = async () => {
    if (!editing) return;
    const name = editing.label.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      await postJson('trusted_device_rename', {
        id: editing.id,
        label: name,
        ...(clientId ? { client_id: clientId } : {}),
      });
      setEditing(null);
      await load();
    } catch {
      setError(t('goViews:access.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    const name = label.trim();
    // D-051: never register a nameless device.
    if (!name) return;
    setBusy(true);
    setError(null);
    try {
      const json = await postJson('trusted_device_create', {
        app,
        label: name,
        ...(clientId ? { client_id: clientId } : {}),
      });
      const d = json.data as { client_id: number; token: string; expires_at: string };
      const qs = new URLSearchParams({ c: String(d.client_id), enroll: d.token });
      setEnroll({ url: `${playerBaseUrl(app)}/?${qs.toString()}`, label: name, expires: d.expires_at });
      setLabel('');
      await load();
    } catch {
      setError(t('goViews:access.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (d: TrustedDevice) => {
    if (!window.confirm(t('goViews:trusted.revokeConfirm', { name: d.label || t('goViews:trusted.unnamed') }))) return;
    try {
      await postJson('trusted_device_revoke', { id: d.id, ...(clientId ? { client_id: clientId } : {}) });
      await load();
    } catch {
      setError(t('goViews:access.saveError'));
    }
  };

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-1 flex items-center gap-2">
        <Smartphone className="h-5 w-5 text-slate-500" />
        <h2 className="font-semibold text-slate-900">{heading ?? t('goViews:trusted.title')}</h2>
      </div>
      <p className="mb-3 text-sm text-slate-500">{t('goViews:trusted.hint')}</p>

      {rows === null ? (
        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
      ) : rows.length > 0 ? (
        <ul className="mb-3 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              {editing?.id === d.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveRename();
                  }}
                >
                  <input
                    autoFocus
                    value={editing.label}
                    maxLength={80}
                    onChange={(e) => setEditing({ id: d.id, label: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setEditing(null);
                    }}
                    placeholder={t('goViews:trusted.labelPlaceholder')}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy || !editing.label.trim()}
                    title={t('goViews:trusted.save')}
                    className="shrink-0 rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 disabled:opacity-40"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    title={t('goViews:trusted.cancel')}
                    className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <>
                  <div className="min-w-0">
                    <p className={`truncate font-medium ${d.label ? 'text-slate-800' : 'italic text-slate-400'}`}>
                      {d.label || t('goViews:trusted.unnamed')}
                    </p>
                    <p className="text-xs text-slate-400">
                      {d.enrolled_at
                        ? t('goViews:trusted.lastSeen', { date: fmt(d.last_seen_at ?? d.enrolled_at) })
                        : t('goViews:trusted.pending', { date: fmt(d.enroll_expires_at) })}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setEditing({ id: d.id, label: d.label ?? '' })}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      {t('goViews:trusted.rename')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void revoke(d)}
                      className="rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                    >
                      {d.enrolled_at ? t('goViews:trusted.revoke') : t('goViews:trusted.cancel')}
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <input
          value={label}
          maxLength={80}
          onChange={(e) => setLabel(e.target.value)}
          placeholder={t('goViews:trusted.labelPlaceholder')}
          className="min-w-[12rem] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        {/* D-051: no name, no registration. */}
        <button
          type="submit"
          disabled={busy || !label.trim()}
          title={label.trim() ? undefined : t('goViews:trusted.labelRequired')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {t('goViews:trusted.add')}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      {enroll && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4" onClick={() => setEnroll(null)}>
          <div className="w-full max-w-sm rounded-xl bg-white p-6 text-center shadow-xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-semibold text-slate-900">{t('goViews:trusted.qrTitle')}</h3>
            {enroll.label && <p className="text-sm text-slate-500">{enroll.label}</p>}
            <div className="mx-auto mt-4 w-fit rounded-lg border border-slate-100 p-2">
              <QRCodeSVG value={enroll.url} size={220} level="M" marginSize={2} />
            </div>
            <p className="mt-4 text-sm text-slate-600">{t('goViews:trusted.qrHint')}</p>
            {/* D-051: the private-browsing trap gets its own, unmissable alert. */}
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-left text-sm font-medium text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>{t('goViews:trusted.qrPrivateWarning')}</span>
            </div>
            <p className="mt-3 text-xs text-slate-400">{t('goViews:trusted.qrExpires', { date: fmt(enroll.expires) })}</p>
            <button
              type="button"
              onClick={() => setEnroll(null)}
              className="mt-5 rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              {t('goViews:access.close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
