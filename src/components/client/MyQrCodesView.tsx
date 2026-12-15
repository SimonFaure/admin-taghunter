import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { Download, Eye, Loader2, QrCode, Smartphone, X } from 'lucide-react';
import { GoPreviewContent, type GoPreviewEnigma } from '../../scenarios/preview/GoPreviewContent';
import { authFetch } from '../../lib/authFetch';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';
import { HelpButton } from '../../help';
import {
  DurationCatalogCard,
  ScenarioDurationPicker,
  useDurationCatalog,
} from '../go/durations';
import { ScenarioLanguagePicker, type PlayerLanguages } from '../go/playerLanguages';
import { ScenarioAccessPicker, TrustedDevicesCard, type AccessMode } from '../go/accessControl';
import { AppPauseNotice } from '../go/pauses';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
// The player PWAs. Each QR opens the app pointed at a specific client + scenario;
// the QR is durable/printable (memory project_taghunter_go / project_taghunter_spot).
const GO_BASE_URL = import.meta.env.VITE_GO_BASE_URL || 'https://go.taghunter.fr';
const SPOT_BASE_URL = import.meta.env.VITE_SPOT_BASE_URL || 'https://spot.taghunter.fr';

function playerUrl(base: string, clientId: string, scenarioId: string): string {
  return `${base}/?c=${encodeURIComponent(clientId)}&s=${encodeURIComponent(scenarioId)}`;
}

/** Normalized QR target - one card per scenario. */
interface QrItem {
  id: string;
  /** For the title link to the scenario details page (/my/scenarios/:uniqid). */
  uniqid: string | null;
  title: string;
  /** The challenges offered for this scenario in this app (minutes). */
  durations: number[];
  /** Language picker policy for this scenario in this app. */
  playerLanguages?: PlayerLanguages;
  /** The languages this client may be served the scenario in. */
  scenarioLanguages: string[];
  /** Who may play: free, code of the day, individual codes. */
  accessMode: AccessMode;
}

/** go.php?action=preview payload (GO answer key, or Spot answer images). */
interface RawPreview {
  title: string;
  answer_count: number;
  warning: string | null;
  enigmas: Array<{
    number: string;
    short_code: string;
    answers: Array<{ letter: string; correct: boolean; image_url: string | null }>;
  }>;
}

interface PreviewData {
  title: string;
  answerCount: 2 | 4;
  warning: string | null;
  enigmas: GoPreviewEnigma[];
}

/**
 * Client "QR codes" of ONE app - printable launch QR codes for the GO or Spot
 * scenarios this client has been granted. Each QR opens the matching player PWA
 * on a phone, scoped to this client + scenario (project_taghunter_go /
 * project_taghunter_spot). D-052: GO and SPOT have their own menu entries
 * (/my/go/qr-codes, /my/spot/qr-codes); the registered phones moved to
 * /my/phones (MyPhonesView).
 */
export function MyQrCodesView({ app }: { app: 'go' | 'spot' }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const access = getAppAccess(user);
  const clientId = user?.client_id ?? '';
  const heading = app === 'go' ? 'Tag Hunter GO' : 'Tag Hunter SPOT';

  // The other app's page when this one is off (old link, or apps changed).
  if (!access[app]) return <Navigate to={access.go ? '/my/go/qr-codes' : access.spot ? '/my/spot/qr-codes' : '/my/home'} replace />;

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center gap-3 mb-2">
        <QrCode className={`w-7 h-7 ${app === 'go' ? 'text-emerald-600' : 'text-sky-600'}`} />
        <h1 className="text-2xl font-bold text-slate-900">
          {t('clientGameConfig:qrCodes.title')} · {app === 'go' ? 'GO' : 'SPOT'}
        </h1>
        <HelpButton chapter={app === 'go' ? 'go-studio' : 'spot-studio'} className="ml-auto" />
      </div>
      <p className="text-slate-600 mb-6">
        {t('clientGameConfig:qrCodes.subtitle')}
      </p>

      {/* D-048: the admin paused this app (closure period). */}
      <AppPauseNotice key={`pause-${app}`} app={app} />

      <QrSection
        key={app}
        clientId={clientId}
        app={app}
        baseUrl={app === 'go' ? GO_BASE_URL : SPOT_BASE_URL}
        heading={heading}
        accent={app === 'go' ? 'emerald' : 'sky'}
        accountName={user?.name?.trim() || ''}
      />
    </div>
  );
}

/**
 * D-052: "Mes téléphones / tablettes" as its own page (it used to sit inside the
 * QR codes page): the licensee's own devices, one card per enabled app.
 */
export function MyPhonesView() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const access = getAppAccess(user);
  if (!access.go && !access.spot) return <Navigate to="/my/home" replace />;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <Smartphone className="w-7 h-7 text-emerald-600" />
        <h1 className="text-2xl font-bold text-slate-900">{t('goViews:trusted.title')}</h1>
        <HelpButton chapter={access.go ? 'go-studio' : 'spot-studio'} className="ml-auto" />
      </div>
      {/* One list per app: a device registered for GO is not registered for SPOT. */}
      {access.go && <TrustedDevicesCard app="go" heading="Tag Hunter GO" />}
      {access.spot && <TrustedDevicesCard app="spot" heading="Tag Hunter SPOT" />}
    </div>
  );
}

/** One app's QR grid, self-fetching its granted scenarios. */
function QrSection({
  clientId,
  app,
  baseUrl,
  heading,
  accent,
  accountName,
}: {
  clientId: string;
  app: 'go' | 'spot';
  baseUrl: string;
  heading: string;
  accent: 'emerald' | 'sky';
  /** The licensee these QR codes belong to: every score lands on ITS board (D-056). */
  accountName: string;
}) {
  const { t } = useTranslation();
  // Each app has its own catalog (GO 30/60/90, Spot 15/30/45 by default), loaded
  // once per section and handed to every QR card so the tick-box rows don't each
  // re-fetch it (project_go_spot_durations).
  const { catalog, loading: catalogLoading, save: saveCatalog } = useDurationCatalog(app);
  const [items, setItems] = useState<QrItem[]>([]);
  const [loading, setLoading] = useState(true);
  // Card shown full page - for projecting / holding up to a room.
  const [fullscreen, setFullscreen] = useState<QrItem | null>(null);
  // "Aperçu - codes & réponses" (same sheet as the scenario details page),
  // fetched on click so the grid doesn't load every scenario's answer key.
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);

  const openPreview = async (item: QrItem) => {
    setPreviewLoadingId(item.id);
    setPreviewErrorId(null);
    try {
      const res = await authFetch(
        `${API_BASE_URL}/go.php?action=preview&app=${app}&scenario_id=${encodeURIComponent(item.id)}`,
        { credentials: 'include' },
      );
      const body = res.ok ? await res.json() : null;
      const d = body?.data as RawPreview | undefined;
      if (!d) {
        setPreviewErrorId(item.id);
        return;
      }
      setPreview({
        title: typeof d.title === 'string' && d.title ? d.title : item.title,
        answerCount: d.answer_count === 4 ? 4 : 2,
        warning: d.warning,
        enigmas: d.enigmas.map((e) => ({
          number: e.number,
          short_code: e.short_code,
          answers: e.answers.map((a) => ({ letter: a.letter, correct: a.correct, imageUrl: a.image_url })),
        })),
      });
    } catch {
      setPreviewErrorId(item.id);
    } finally {
      setPreviewLoadingId(null);
    }
  };

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        // Both apps read their real grants (mode='go' / mode='spot') — exactly
        // the pairs go.php will serve. The generic `list` action returns the whole
        // playground catalogue for PREMIUM clients regardless of GO/Spot grants,
        // so a grid built from it would show QR codes for scenarios this client
        // was never granted in GO/Spot.
        const action = app === 'spot' ? 'list_spot' : 'list_go';
        const res = await authFetch(
          `${API_BASE_URL}/client_scenarios.php?action=${action}&client_id=${clientId}`,
          { credentials: 'include' },
        );
        if (res.ok) {
          const json = await res.json();
          const rows = (json.data || []) as Array<{
            scenario_id: string | number;
            uniqid?: string | null;
            title: string;
            durations?: number[];
            player_languages?: PlayerLanguages;
            scenario_languages?: string[];
            access_mode?: AccessMode;
          }>;
          if (!cancelled) {
            setItems(
              rows.map((r) => ({
                id: String(r.scenario_id),
                uniqid: r.uniqid || null,
                title: r.title,
                durations: r.durations ?? [],
                playerLanguages: r.player_languages,
                scenarioLanguages: r.scenario_languages ?? [],
                accessMode: r.access_mode ?? 'free',
              })),
            );
          }
        }
      } catch (err) {
        console.error(`Failed to load ${app} scenarios for QR codes:`, err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, app]);

  const headingColor = accent === 'sky' ? 'text-sky-600' : 'text-emerald-600';

  const qrId = (id: string) => `qr-${app}-${id}`;
  const downloadQr = (item: QrItem) => {
    const svg = document.getElementById(qrId(item.id));
    if (!(svg instanceof SVGSVGElement)) return;
    const data = new XMLSerializer().serializeToString(svg);
    const blob = new Blob([data], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    // The account in the file name too, so a QR file passed around still says
    // whose board its scores go to (D-056). The SVG itself stays a bare QR:
    // licensees drop it into their own poster layouts.
    const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
    const account = accountName ? `${slug(accountName)}-` : '';
    a.download = `tgh-${app}-${account}${slug((item.title || item.id).toString())}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="mb-10">
      <h2 className={`text-sm font-semibold uppercase tracking-wide mb-3 ${headingColor}`}>{heading}</h2>
      <DurationCatalogCard catalog={catalog} onSave={saveCatalog} loading={catalogLoading} />
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-900" />
        </div>
      ) : items.length === 0 ? (
        <div className="text-center py-12 bg-slate-50 rounded-lg">
          <QrCode className="w-12 h-12 text-slate-400 mx-auto mb-3" />
          <p className="text-slate-600">{t('clientGameConfig:qrCodes.noScenarios', { heading })}</p>
          <p className="text-sm text-slate-500 mt-1">
            {t('clientGameConfig:qrCodes.willAppear')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((s) => (
            <div key={s.id} className="relative border border-slate-200 rounded-xl p-5 flex flex-col items-center bg-white">
              <button
                onClick={() => setFullscreen(s)}
                title={t('clientGameConfig:qrCodes.showFullscreen')}
                aria-label={t('clientGameConfig:qrCodes.showFullscreen')}
                className="absolute top-3 right-3 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <Eye className="w-5 h-5" />
              </button>
              <h3 className={`font-semibold text-slate-900 text-center truncate w-full px-7 ${accountName ? '' : 'mb-3'}`}>
                {/* The title opens the scenario details page (any GO/Spot grant counts as owned there). */}
                {s.uniqid ? (
                  <Link
                    to={`/my/scenarios/${s.uniqid}`}
                    title={s.title}
                    className={`hover:underline ${app === 'go' ? 'hover:text-emerald-700' : 'hover:text-sky-700'}`}
                  >
                    {s.title}
                  </Link>
                ) : (
                  s.title
                )}
              </h3>
              {accountName && (
                <p className="mb-3 text-xs text-slate-500 text-center truncate w-full px-7">
                  {t('clientGameConfig:qrCodes.account', { name: accountName })}
                </p>
              )}
              <div className="bg-white p-2 rounded-lg border border-slate-100">
                <QRCodeSVG id={qrId(s.id)} value={playerUrl(baseUrl, clientId, s.id)} size={176} level="M" marginSize={2} />
              </div>
              <p className="mt-3 text-[11px] text-slate-400 break-all text-center">{playerUrl(baseUrl, clientId, s.id)}</p>
              <button
                onClick={() => downloadQr(s)}
                className="mt-3 inline-flex items-center gap-2 px-3 py-1.5 text-sm border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                <Download className="w-4 h-4" /> {t('clientGameConfig:qrCodes.downloadSvg')}
              </button>
              <button
                onClick={() => openPreview(s)}
                disabled={previewLoadingId === s.id}
                className={`mt-2 inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg text-white font-medium disabled:opacity-60 ${
                  app === 'go' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-sky-600 hover:bg-sky-700'
                }`}
              >
                {previewLoadingId === s.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Smartphone className="w-4 h-4" />
                )}
                {t(`clientGameConfig:qrCodes.${app === 'go' ? 'previewGo' : 'previewSpot'}`)}
              </button>
              {previewErrorId === s.id && (
                <p className="mt-1 text-xs text-red-600 text-center">{t('clientGameConfig:qrCodes.previewFailed')}</p>
              )}

              {/* Which challenges this QR proposes. One = applied silently;
                  several = the player picks on the setup screen. */}
              <div className="mt-4 w-full border-t border-slate-100 pt-3">
                <ScenarioDurationPicker
                  scenarioId={s.id}
                  app={app}
                  catalog={catalog}
                  initial={s.durations}
                />
              </div>
              <div className="mt-3 w-full border-t border-slate-100 pt-3">
                <ScenarioLanguagePicker
                  scenarioId={s.id}
                  app={app}
                  scenarioLanguages={s.scenarioLanguages}
                  initial={s.playerLanguages}
                />
              </div>
              <div className="mt-3 w-full border-t border-slate-100 pt-3">
                <ScenarioAccessPicker
                  playerClientId={clientId}
                  scenarioId={s.id}
                  scenarioTitle={s.title}
                  app={app}
                  initial={s.accessMode}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {fullscreen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-white p-6"
          onClick={() => setFullscreen(null)}
        >
          <button
            onClick={(e) => {
              e.stopPropagation();
              setFullscreen(null);
            }}
            title={t('clientGameConfig:qrCodes.exitFullscreen')}
            aria-label={t('clientGameConfig:qrCodes.exitFullscreen')}
            className="absolute top-4 right-4 rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
          >
            <X className="w-6 h-6" />
          </button>
          <h2 className="mb-1 text-2xl font-bold text-slate-900 text-center">{fullscreen.title}</h2>
          <p className={`text-sm font-semibold uppercase tracking-wide ${headingColor} ${accountName ? 'mb-1' : 'mb-6'}`}>{heading}</p>
          {accountName && <p className="mb-6 text-sm text-slate-500">{accountName}</p>}
          <QRCodeSVG
            value={playerUrl(baseUrl, clientId, fullscreen.id)}
            level="M"
            marginSize={2}
            className="h-[min(70vh,70vw)] w-[min(70vh,70vw)]"
          />
        </div>
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setPreview(null)}>
          <div
            className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-bold text-gray-900">
                {t(`clientGameConfig:qrCodes.${app === 'go' ? 'previewGo' : 'previewSpot'}`)} · {preview.title}
              </h2>
              <button onClick={() => setPreview(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto px-6 py-4">
              <GoPreviewContent
                title={preview.title}
                answerCount={preview.answerCount}
                enigmas={preview.enigmas}
                warning={preview.warning}
                showCodes={app === 'go'}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
