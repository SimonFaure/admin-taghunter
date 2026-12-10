import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Film, Loader2, Maximize2, Play, ShoppingBag, X } from 'lucide-react';
import { authFetch } from '../../lib/authFetch';
import { getDifficultyBadgeClass, getDifficultyLabel } from '../../types/difficulty';
import { getAudienceLabel } from '../../types/audience';
import { GameTypeBadge, NewBadge } from './GameTypeBadge';
import { ScenarioOrdersSection } from './orders/ScenarioOrdersSection';

// GO/Spot-only Catalogue: the page of a scenario the licensee has NOT bought
// (/my/catalog/:uniqid). A shop page, not the details page: one image (the
// cover, else the background image), the intro video to watch but not to
// download, the texts and taxonomy, and the kits it can be bought as
// (products ticked "Proposé sur les scénarios non achetés"). No files, no GO
// answer sheet, no recap. Data: client_scenarios.php?action=preview, which
// answers {owned:true} for a scenario the licensee holds (-> full page).

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const MEDIA_BASE_URL = import.meta.env.VITE_MEDIA_BASE_URL || '';

interface PreviewData {
  uniqid: string;
  owned: boolean;
  title?: string;
  description?: string | null;
  game_type?: string | null;
  is_new?: boolean;
  difficulty?: string | number | null;
  audience?: string | null;
  apps?: ('go' | 'spot')[];
  image?: string | null;
  video?: string | null;
}

const mediaUrl = (path: string) => (path.startsWith('http') ? path : `${MEDIA_BASE_URL}${path}`);

export function CatalogScenarioPreviewView() {
  const { t } = useTranslation('scenarioDetail');
  const { uniqid = '' } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=preview&uniqid=${encodeURIComponent(uniqid)}`);
        const body = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok || !body?.data) setError(res.status === 404 ? t('scenarioNotFound') : body?.error || t('failedToLoad'));
        else setData(body.data as PreviewData);
      } catch {
        if (!cancelled) setError(t('networkError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqid]); // eslint-disable-line react-hooks/exhaustive-deps

  const back = (
    <button
      onClick={() => navigate('/my/catalog')}
      className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors group"
    >
      <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
      <span className="text-sm font-medium">{t('backToCatalog')}</span>
    </button>
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }
  if (data?.owned) return <Navigate to={`/my/scenarios/${data.uniqid}`} replace />;
  if (error || !data) {
    return (
      <div className="space-y-3">
        {back}
        <div className="bg-red-50 p-6 rounded-xl border border-red-200">
          <p className="text-red-600">{error || t('scenarioNotFound')}</p>
        </div>
      </div>
    );
  }

  const image = data.image ? mediaUrl(data.image) : null;
  const video = data.video ? mediaUrl(data.video) : null;
  const title = data.title ?? '';

  return (
    <div>
      <div className="flex items-center justify-between mb-6">{back}</div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          {image ? (
            <div className="relative bg-slate-900 rounded-2xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
              <img src={image} alt={title} className="w-full h-full object-cover" />
              <button
                onClick={() => setLightboxOpen(true)}
                title={t('expand')}
                className="absolute top-3 right-3 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="bg-gradient-to-br from-slate-100 to-slate-200 rounded-2xl flex items-center justify-center" style={{ aspectRatio: '16/9' }}>
              <Film className="w-16 h-16 text-slate-300" />
            </div>
          )}

          <div className="pt-2">
            <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Play className="w-4 h-4" />
              {t('scenarioVideo')}
            </h3>
            {video ? (
              // To watch only: no download button or subtitle files, and the
              // player's own download / picture-in-picture / context menu are off.
              <div className="rounded-xl overflow-hidden bg-slate-900 aspect-video" onContextMenu={(e) => e.preventDefault()}>
                <video
                  src={video}
                  controls
                  controlsList="nodownload noplaybackrate noremoteplayback"
                  disablePictureInPicture
                  className="w-full h-full"
                />
              </div>
            ) : (
              <p className="text-sm text-slate-500">{t('noVideo')}</p>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div>
            <div className="flex items-start gap-3 mb-2 flex-wrap">
              <GameTypeBadge type={data.game_type ?? undefined} size="md" />
              {data.is_new && <NewBadge size="md" />}
              {data.difficulty != null && data.difficulty !== '' && (
                <span className={`px-3 py-1 text-xs font-semibold rounded-full capitalize tracking-wide ${getDifficultyBadgeClass(data.difficulty)}`}>
                  {getDifficultyLabel(data.difficulty, t)}
                </span>
              )}
              {data.audience && (
                <span className="px-3 py-1 bg-violet-50 text-violet-700 text-xs font-semibold rounded-full capitalize tracking-wide">
                  {getAudienceLabel(data.audience, t)}
                </span>
              )}
              {data.apps?.includes('go') && (
                <span className="px-3 py-1 bg-emerald-50 text-emerald-700 text-xs font-bold rounded-full">GO</span>
              )}
              {data.apps?.includes('spot') && (
                <span className="px-3 py-1 bg-sky-50 text-sky-700 text-xs font-bold rounded-full">SPOT</span>
              )}
            </div>
            <h1 className="text-3xl font-bold text-slate-900 mb-3">{title}</h1>
            {data.description && <p className="text-slate-600 leading-relaxed">{data.description}</p>}
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <ShoppingBag className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{t('notOwned.title')}</p>
              <p className="mt-0.5 text-amber-800">{t('notOwned.body')}</p>
            </div>
          </div>
        </div>
      </div>

      {/* The kits (Kit complet GO / Spot) this scenario can be bought as. */}
      <ScenarioOrdersSection uniqid={data.uniqid} variant="purchase" />

      {lightboxOpen && image && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4" onClick={() => setLightboxOpen(false)}>
          <button
            onClick={() => setLightboxOpen(false)}
            title={t('close')}
            className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
          <img src={image} alt={title} className="max-w-full max-h-full object-contain" onClick={(e) => e.stopPropagation()} />
        </div>
      )}
    </div>
  );
}
