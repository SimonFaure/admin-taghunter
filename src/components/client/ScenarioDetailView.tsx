import { useState, useRef, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Eye, Upload, Play, ChevronLeft, ChevronRight, Film, FileArchive, FileText, Loader2, AlertCircle, CheckCircle, Pencil, Maximize2, X, Smartphone, BookOpen, Printer, Info, Languages, Globe, FolderDown, Folder } from 'lucide-react';
import { canPreviewFile, openFileInNewTab, previewMimeType } from '../../lib/filePreview';
import { formatLangCode } from '../../types/scenarioLanguages';
import { secureAuth } from '../../lib/secureAuth';
import { authFetch } from '../../lib/authFetch';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';
import { getGameVisualUrl } from './MyScenariosView';
import { getDifficultyLabel, getDifficultyBadgeClass } from '../../types/difficulty';
import { getAudienceLabel } from '../../types/audience';
import type { ClientScenario } from './types';
import { GoPreviewContent, type GoPreviewEnigma } from '../../scenarios/preview/GoPreviewContent';
import { ScenarioRecapView } from './ScenarioRecapView';
import { GameTypeBadge, NewBadge } from './GameTypeBadge';
import { ScenarioOrdersSection } from './orders/ScenarioOrdersSection';
import {
  inViewerLanguage,
  resourcesApi,
  sectionName,
  sectionOptions,
  type ResourceItem,
  type ResourceSection,
} from '../../lib/resourcesApi';
import { ResourceItemRow } from '../resources/ResourceViewer';

/** Game types the scenario recap covers - the three the old app had one for. */
const RECAP_GAME_TYPES = ['mystery', 'tagquest', 'tracks'];

/** D-049: one set of station visuals per language, or the same set for all. */
interface StationVisualsInfo {
  per_language: boolean;
  /** The languages the visuals exist in (may be empty when not uploaded yet). */
  languages: string[];
}

interface GoPreviewData {
  title: string;
  answer_count: 2 | 4;
  enigmas: GoPreviewEnigma[];
  warning: string | null;
}

interface ScenarioFile {
  id: number;
  /** Already resolved to the viewer's language by the server. */
  name: string;
  file_size: number;
  mime_type: string;
  filename: string;
  /** Which language edition this file actually is (may not be the viewer's). */
  language?: string | null;
  created_at?: string;
  /** Every released language edition of this document, this one included. */
  editions?: ScenarioFileEdition[];
  /** D-063: heading the file is listed under. */
  category?: FileCategory;
}

/** D-063 scenario file categories, in page order. */
type FileCategory = 'game' | 'communication' | 'social';
const FILE_CATEGORIES: FileCategory[] = ['game', 'communication', 'social'];

interface ScenarioFileEdition {
  id: number;
  language: string | null;
  file_size: number;
  mime_type: string | null;
  filename: string;
}

/** "Rules" + "rules_gb_17000.pdf" -> "Rules (EN).pdf": editions must not share a name. */
function editionDownloadName(baseName: string, edition: ScenarioFileEdition): string {
  const ext = edition.filename.includes('.') ? edition.filename.split('.').pop()! : '';
  const hasExt = ext !== '' && baseName.toLowerCase().endsWith(`.${ext.toLowerCase()}`);
  const stem = hasExt ? baseName.slice(0, -(ext.length + 1)) : baseName;
  const tag = edition.language ? ` (${edition.language.toUpperCase()})` : '';
  return `${stem}${tag}${ext ? `.${ext}` : ''}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let val = bytes / 1024;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(val < 10 ? 1 : 0)} ${units[i]}`;
}

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const MEDIA_BASE_URL = import.meta.env.VITE_MEDIA_BASE_URL || '';

function parseMedias(medias: string | Record<string, unknown> | null | undefined) {
  if (!medias) return {};
  try {
    return typeof medias === 'string' ? JSON.parse(medias) : medias;
  } catch {
    return {};
  }
}

function getVideoUrl(medias: string | Record<string, unknown> | null | undefined, uniqid?: string): string | null {
  const parsed = parseMedias(medias) as { video?: string };
  if (!parsed.video) return null;
  const v = parsed.video;
  if (v.startsWith('http')) return v;
  if (v.startsWith('/')) return `${MEDIA_BASE_URL}${v}`;
  return uniqid ? `${MEDIA_BASE_URL}/media/${uniqid}/${v}` : `${MEDIA_BASE_URL}/${v}`;
}

// D-053: the intro video's subtitle tracks, `medias.sounds.scenario_video_subtitle_<lang>`
// (bare filenames under /media/<uniqid>/, written by the editor and the
// Translations page), as downloadable links.
function getVideoSubtitles(
  medias: string | Record<string, unknown> | null | undefined,
  uniqid?: string,
): { lang: string; url: string }[] {
  const parsed = parseMedias(medias) as { sounds?: unknown };
  const sounds = parsed.sounds;
  if (!sounds || typeof sounds !== 'object' || Array.isArray(sounds)) return [];
  const prefix = 'scenario_video_subtitle_';
  return Object.entries(sounds as Record<string, unknown>)
    .filter(([key, file]) => key.startsWith(prefix) && typeof file === 'string' && file.trim() !== '')
    .map(([key, file]) => ({ lang: key.slice(prefix.length), url: resolveMediaUrl(file as string, uniqid) }))
    .sort((a, b) => a.lang.localeCompare(b.lang));
}

/** "Mon scénario" + ".../intro_123.mp4" -> "Mon scénario - video.mp4". */
function videoDownloadName(title: string, url: string, suffix = 'video'): string {
  const path = url.split(/[?#]/)[0];
  const ext = path.includes('.') ? path.split('.').pop()!.toLowerCase() : 'mp4';
  const stem = (title || 'scenario').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'scenario';
  return `${stem} - ${suffix}.${ext}`;
}

function resolveMediaUrl(url: string, uniqid?: string): string {
  if (url.startsWith('http')) return url;
  if (url.startsWith('/')) return `${MEDIA_BASE_URL}${url}`;
  return uniqid ? `${MEDIA_BASE_URL}/media/${uniqid}/${url}` : `${MEDIA_BASE_URL}/${url}`;
}

function getExtraImages(medias: string | Record<string, unknown> | null | undefined, uniqid?: string): string[] {
  const parsed = parseMedias(medias) as { images?: Record<string, string> };
  if (!parsed.images) return [];
  return Object.entries(parsed.images)
    // The cover and its language versions: the cover is shown first, on its own.
    .filter(([key]) => key !== 'game_visual' && !key.startsWith('game_visual_'))
    .map(([, url]) => resolveMediaUrl(url, uniqid));
}

// Just the background image (one of the `images` map entries), resolved to a
// URL. Used by the "GO client only" portal, which shows only the game visual +
// background image (no other media). See memory project_go_client_only.
function getBackgroundImageUrl(
  medias: string | Record<string, unknown> | null | undefined,
  uniqid?: string
): string | null {
  const parsed = parseMedias(medias) as { images?: Record<string, string> };
  const bg = parsed.images?.background_image;
  return bg ? resolveMediaUrl(bg, uniqid) : null;
}

export function ScenarioDetailView() {
  const { t, i18n } = useTranslation('scenarioDetail');
  const { t: tRecap } = useTranslation('scenarioRecap');
  const { uniqid = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  // D-052: a GO/SPOT-only licensee reaches its scenarios from the Catalogue.
  const backToCatalog = getAppAccess(user).scenariosGoOnly;
  const onBack = () => navigate(backToCatalog ? '/my/catalog' : '/my/scenarios');
  const backLabel = backToCatalog ? 'backToCatalog' : 'backToScenarios';

  // TODO: replace with a single-row endpoint (e.g. client_scenarios.php?action=get&uniqid=)
  // when one is available. For now we fetch the full list and find the matching row.
  const [scenario, setScenario] = useState<ClientScenario | null>(null);
  const [loadingScenario, setLoadingScenario] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Extra details (difficulty / audience / per-file list) come from the
  // single-row get_scenario endpoint, which reads game_meta + scenario_files.
  const [difficulty, setDifficulty] = useState<string | null>(null);
  const [audience, setAudience] = useState<string | null>(null);
  // « Informations » typed by the author (game_meta.story), already resolved
  // to the viewer's language by get_scenario.
  const [information, setInformation] = useState<string | null>(null);
  const [files, setFiles] = useState<ScenarioFile[]>([]);
  // Files across every language edition; above files.length when translated
  // versions exist, which offers the "all languages" ZIP.
  const [editionsCount, setEditionsCount] = useState(0);
  // D-063: files under their category heading (game files first); headings
  // only when some file is not a game file.
  const { t: tRes } = useTranslation('resources');
  const location = useLocation();
  const fileGroups = useMemo(
    () =>
      FILE_CATEGORIES.map((category) => ({
        category,
        files: files.filter((f) => (f.category ?? 'game') === category),
      })).filter((g) => g.files.length > 0),
    [files],
  );
  const showFileHeadings = fileGroups.some((g) => g.category !== 'game');
  // D-063: "Mes ressources" items tied to this scenario or to its game type
  // (Tag Hunter only; the server drops what this licensee may not see).
  const [tiedResources, setTiedResources] = useState<ResourceItem[]>([]);
  const [resourceSections, setResourceSections] = useState<Omit<ResourceSection, 'items'>[]>([]);
  useEffect(() => {
    if (!uniqid) return;
    let alive = true;
    resourcesApi
      .forScenario(uniqid)
      .then((r) => {
        if (!alive) return;
        setTiedResources(r.items);
        setResourceSections(r.sections ?? []);
      })
      .catch(() => alive && setTiedResources([]));
    return () => {
      alive = false;
    };
  }, [uniqid]);
  const shownResources = tiedResources.filter((it) => inViewerLanguage(it, i18n.language));
  // Grouped by section ("rubrique"), in the Mes ressources order, each headed by
  // its path in the viewer's language ("Communication › Logos").
  const resourceGroups = (() => {
    const opts = sectionOptions(resourceSections.map((sec) => ({ ...sec, name: sectionName(sec, i18n.language) })));
    const groups = opts
      .map((o) => ({ id: o.section.id, label: o.label, items: shownResources.filter((it) => it.section_id === o.section.id) }))
      .filter((g) => g.items.length > 0);
    const known = new Set(opts.map((o) => o.section.id));
    const rest = shownResources.filter((it) => it.section_id == null || !known.has(it.section_id));
    if (rest.length > 0) groups.push({ id: 0, label: '', items: rest });
    return groups;
  })();
  // "Par scénario" links land on #files-<category>: scroll there once loaded.
  useEffect(() => {
    const id = location.hash.slice(1);
    if (!id.startsWith('files-') || files.length === 0) return;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [location.hash, files.length]);
  // The languages this licensee is served the scenario in, and (D-049) the
  // station visuals rule; null = a game type without station visuals.
  const [servedLanguages, setServedLanguages] = useState<string[]>([]);
  const [stationVisuals, setStationVisuals] = useState<StationVisualsInfo | null>(null);
  const [downloadingFileId, setDownloadingFileId] = useState<number | null>(null);
  const [viewingFileId, setViewingFileId] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingScenario(true);
      setLoadError(null);
      try {
        const res = await authFetch(`${API_BASE_URL}/client_scenarios.php?action=list`);
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(body?.error || t('failedToLoad'));
        } else {
          const list = (body?.data as ClientScenario[]) || [];
          const found = list.find((s) => s.uniqid === uniqid) || null;
          if (!found) setLoadError(t('scenarioNotFound'));
          setScenario(found);
        }
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : t('networkError'));
      } finally {
        if (!cancelled) setLoadingScenario(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqid]);

  useEffect(() => {
    if (!uniqid) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/scenario_files.php?action=get_scenario&uniqid=${encodeURIComponent(uniqid)}`
        );
        const body = await res.json();
        if (cancelled || !res.ok || !body?.data) return;
        setDifficulty(body.data.difficulty || null);
        setAudience(body.data.audience || null);
        setInformation(typeof body.data.information === 'string' ? body.data.information : null);
        setFiles(Array.isArray(body.data.files) ? body.data.files : []);
        setEditionsCount(typeof body.data.editions_count === 'number' ? body.data.editions_count : 0);
        setServedLanguages(
          Array.isArray(body.data.languages)
            ? body.data.languages.filter((l: unknown): l is string => typeof l === 'string')
            : [],
        );
        setStationVisuals(
          body.data.station_visuals && typeof body.data.station_visuals === 'object'
            ? (body.data.station_visuals as StationVisualsInfo)
            : null,
        );
      } catch {
        // Non-fatal: the core scenario view still renders without these extras.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqid]);

  // Tag Hunter GO preview - the answer-key sheet. We just try to fetch it: the
  // go.php?action=preview endpoint gates on the client having GO enabled + a GO
  // grant for this scenario, so a refusal simply means "don't show it".
  const [goPreview, setGoPreview] = useState<GoPreviewData | null>(null);
  const [goPreviewOpen, setGoPreviewOpen] = useState(false);
  // Open by default (Dec 2026, user request); the button folds it away.
  const [recapOpen, setRecapOpen] = useState(true);

  useEffect(() => {
    if (!uniqid) return;
    let cancelled = false;
    setGoPreview(null);
    (async () => {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/go.php?action=preview&uniqid=${encodeURIComponent(uniqid)}`,
          { credentials: 'include' },
        );
        if (cancelled || !res.ok) return;
        const body = await res.json();
        if (cancelled || !body?.data) return;
        const d = body.data as {
          title: string;
          answer_count: number;
          warning: string | null;
          enigmas: Array<{
            number: string;
            short_code: string;
            answers: Array<{ letter: string; correct: boolean; image_url: string | null }>;
          }>;
        };
        setGoPreview({
          title: d.title,
          answer_count: d.answer_count === 4 ? 4 : 2,
          warning: d.warning,
          enigmas: d.enigmas.map((e) => ({
            number: e.number,
            short_code: e.short_code,
            answers: e.answers.map((a) => ({ letter: a.letter, correct: a.correct, imageUrl: a.image_url })),
          })),
        });
      } catch {
        // Non-fatal: GO preview is simply not offered.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqid]);

  // Only the scenario's owner may open it in the Studio editor. Clients can edit
  // their own custom scenarios but NOT product scenarios (those are admin-owned
  // and granted read-only); admins may edit anything.
  const isAdmin = user?.user_type === 'admin';
  const isOwnCustom =
    scenario?.scenario_type !== 'product' &&
    scenario?.client_id != null &&
    String(scenario.client_id) === String(user?.client_id);
  const canEdit = isAdmin || isOwnCustom;

  // GO-only portal (GO/Spot without Playground): show only the game visual +
  // background image (no other scenario media). Derived per-app
  // (project_client_app_section).
  const goClientOnly = getAppAccess(user).scenariosGoOnly;
  // The recap (balise -> image per pattern) is a Playground tool; the server
  // refuses it too (scenario_files.php?action=recap) to a licensee without it.
  const hasPlayground = getAppAccess(user).playground;
  const gameVisual = getGameVisualUrl(scenario?.medias, scenario?.uniqid, user?.language);
  const extraImages = goClientOnly
    ? (getBackgroundImageUrl(scenario?.medias, scenario?.uniqid) ? [getBackgroundImageUrl(scenario?.medias, scenario?.uniqid)!] : [])
    : getExtraImages(scenario?.medias, scenario?.uniqid);
  const allImages = [...(gameVisual ? [gameVisual] : []), ...extraImages];

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoUploadError, setVideoUploadError] = useState<string | null>(null);
  const [videoUploadSuccess, setVideoUploadSuccess] = useState(false);
  /** Which ZIP is being prepared: this document set in the viewer's language, or all languages. */
  const [downloadingZip, setDownloadingZip] = useState<'one' | 'all' | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const videoSubtitles = getVideoSubtitles(scenario?.medias, scenario?.uniqid);

  useEffect(() => {
    setVideoUrl(getVideoUrl(scenario?.medias, scenario?.uniqid));
    setActiveImageIndex(0);
  }, [scenario]);

  const getAuthHeaders = (): Record<string, string> => {
    const token = secureAuth.getStoredToken();
    return token ? { 'X-Auth-Token': token } : {};
  };

  const handlePrevImage = () => {
    setActiveImageIndex((prev) => (prev === 0 ? allImages.length - 1 : prev - 1));
  };

  const handleNextImage = () => {
    setActiveImageIndex((prev) => (prev === allImages.length - 1 ? 0 : prev + 1));
  };

  const handleVideoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setVideoUploading(true);
    setVideoUploadError(null);
    setVideoUploadSuccess(false);

    const formData = new FormData();
    if (!scenario) return;
    formData.append('video', file);
    formData.append('uniqid', scenario.uniqid);

    try {
      const token = secureAuth.getStoredToken();
      const response = await fetch(`${API_BASE_URL}/scenario_files.php?action=upload_video`, {
        method: 'POST',
        credentials: 'include',
        headers: token ? { 'X-Auth-Token': token } : {},
        body: formData,
      });
      const result = await response.json();
      if (result.success) {
        setVideoUploadSuccess(true);
        setVideoUrl(result.video_url);
        setTimeout(() => setVideoUploadSuccess(false), 3000);
      } else {
        setVideoUploadError(result.error || t('failedToUploadVideo'));
      }
    } catch {
      setVideoUploadError(t('networkErrorUpload'));
    } finally {
      setVideoUploading(false);
      if (videoInputRef.current) videoInputRef.current.value = '';
    }
  };

  const handleDownloadZip = async (allLanguages: boolean) => {
    if (!scenario) return;
    setDownloadingZip(allLanguages ? 'all' : 'one');
    setDownloadError(null);

    try {
      const url = `${API_BASE_URL}/scenario_files.php?action=download_zip&uniqid=${encodeURIComponent(scenario.uniqid)}${allLanguages ? '&all_languages=1' : ''}`;
      const response = await fetch(url, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        const err = await response.json();
        setDownloadError(err.error || t('downloadFailed'));
        return;
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `scenario_${scenario.uniqid}${allLanguages ? '_all_languages' : ''}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setDownloadError(t('networkErrorDownload'));
    } finally {
      setDownloadingZip(null);
    }
  };

  /** Download one file by id: a document's main edition or one of its language editions. */
  const handleDownloadFile = async (fileId: number, saveAs: string) => {
    setDownloadingFileId(fileId);
    setDownloadError(null);
    try {
      const url = `${API_BASE_URL}/scenario_files.php?action=download_file&id=${encodeURIComponent(fileId)}`;
      const response = await fetch(url, {
        credentials: 'include',
        headers: getAuthHeaders(),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        setDownloadError(err.error || t('downloadFailed'));
        return;
      }

      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = saveAs || `file_${fileId}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(downloadUrl);
    } catch {
      setDownloadError(t('networkErrorDownload'));
    } finally {
      setDownloadingFileId(null);
    }
  };

  /** Open one file in a new browser tab instead of saving it (eye button). */
  const handleViewFile = async (fileId: number, mime: string | null, filename: string) => {
    const type = previewMimeType(mime, filename);
    if (!type) return;
    setViewingFileId(fileId);
    setDownloadError(null);
    const error = await openFileInNewTab(
      () =>
        fetch(`${API_BASE_URL}/scenario_files.php?action=download_file&id=${encodeURIComponent(fileId)}`, {
          credentials: 'include',
          headers: getAuthHeaders(),
        }),
      type,
      t('openFailed'),
    );
    if (error) setDownloadError(error);
    setViewingFileId(null);
  };

  if (loadingScenario) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (loadError || !scenario) {
    return (
      <div className="space-y-3">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          <span className="text-sm font-medium">{t(backLabel)}</span>
        </button>
        <div className="bg-red-50 p-6 rounded-xl border border-red-200">
          <p className="text-red-600">{loadError || t('scenarioNotFound')}</p>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-slate-500 hover:text-slate-900 transition-colors group"
        >
          <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
          <span className="text-sm font-medium">{t(backLabel)}</span>
        </button>
        {scenario.uniqid && canEdit && (
          <button
            onClick={() => navigate(`/studio/scenarios/${scenario.uniqid}`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-500"
          >
            <Pencil className="w-4 h-4" />
            {t('editInStudio')}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-4">
          {allImages.length > 0 ? (
            <div className="relative bg-slate-900 rounded-2xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
              <img
                src={allImages[activeImageIndex]}
                alt={scenario.title}
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setLightboxOpen(true)}
                title={t('expand')}
                className="absolute top-3 right-3 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              {allImages.length > 1 && (
                <>
                  <button
                    onClick={handlePrevImage}
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleNextImage}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5">
                    {allImages.map((_, i) => (
                      <button
                        key={i}
                        onClick={() => setActiveImageIndex(i)}
                        className={`w-2 h-2 rounded-full transition-colors ${i === activeImageIndex ? 'bg-white' : 'bg-white/40'}`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              className="bg-gradient-to-br from-slate-100 to-slate-200 rounded-2xl flex items-center justify-center"
              style={{ aspectRatio: '16/9' }}
            >
              <Film className="w-16 h-16 text-slate-300" />
            </div>
          )}

          {/* No thumbnail strip under the slider (Dec 2026): the slider's arrows
              and dots are enough. */}

          {/* Video under the images (Dec 2026 reorg), for every licensee. */}
          <div className="pt-2">
            <h3 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
              <Play className="w-4 h-4" />
              {t('scenarioVideo')}
            </h3>

            {videoUrl ? (
              <div className="space-y-3">
                <div className="rounded-xl overflow-hidden bg-slate-900 aspect-video">
                  <video src={videoUrl} controls className="w-full h-full" />
                </div>
                {/* D-053: the scenario video alone, as a file (plus its subtitle
                    tracks), without hunting for the player's "⋮" menu. Same-origin
                    media, so `download` saves instead of navigating. */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <a
                      href={videoUrl}
                      download={videoDownloadName(scenario.title, videoUrl)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-700"
                    >
                      <Download className="w-4 h-4" />
                      {t('downloadVideo')}
                    </a>
                    {videoSubtitles.length > 0 && (
                      <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {t('downloadSubtitles')}
                        {videoSubtitles.map((s) => (
                          <a
                            key={s.lang}
                            href={s.url}
                            download={videoDownloadName(scenario.title, s.url, `video ${s.lang.toUpperCase()}`)}
                            title={t('downloadSubtitlesTitle', { lang: s.lang.toUpperCase() })}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Download className="w-3 h-3" />
                            {s.lang.toUpperCase()}
                          </a>
                        ))}
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{t('downloadVideoHint')}</p>
                </div>
                {canEdit && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-500 cursor-pointer hover:text-slate-700 transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    {t('replaceVideo')}
                    <input
                      ref={videoInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/ogg,video/quicktime"
                      className="hidden"
                      onChange={handleVideoUpload}
                      disabled={videoUploading}
                    />
                  </label>
                )}
              </div>
            ) : !canEdit ? (
              // Product scenarios are read-only for licensees: nothing to upload here.
              <p className="text-sm text-slate-500">{t('noVideo')}</p>
            ) : (
              <div className="border-2 border-dashed border-slate-200 rounded-xl p-6 text-center">
                <Film className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-500 mb-3">{t('noVideoYet')}</p>
                <label
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium cursor-pointer transition-all ${
                    videoUploading
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-slate-900 text-white hover:bg-slate-700'
                  }`}
                >
                  {videoUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {t('uploading')}
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      {t('addVideo')}
                    </>
                  )}
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/ogg,video/quicktime"
                    className="hidden"
                    onChange={handleVideoUpload}
                    disabled={videoUploading}
                  />
                </label>
                <p className="text-xs text-slate-400 mt-2">{t('videoFormatsHint')}</p>
              </div>
            )}

            {videoUploadError && (
              <div className="flex items-center gap-2 p-3 mt-3 bg-red-50 rounded-lg text-sm text-red-600">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {videoUploadError}
              </div>
            )}
            {videoUploadSuccess && (
              <div className="flex items-center gap-2 p-3 mt-3 bg-green-50 rounded-lg text-sm text-green-600">
                <CheckCircle className="w-4 h-4 flex-shrink-0" />
                {t('videoUploadedSuccess')}
              </div>
            )}
          </div>

          {/* Scenario recap - which balise produces which image, per pattern. The
              old app's "little book" icon; rebuilt for retour #40. Only the three
              game types that had one are covered. Playground licensees only.
              First column, under the video, open by default (Dec 2026). */}
          {hasPlayground && RECAP_GAME_TYPES.includes(scenario.game_type ?? '') && (
            <>
            <div className="h-px bg-slate-100" />
            <div>
              <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <BookOpen className="w-4 h-4" />
                    {tRecap('sectionTitle')}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{tRecap('sectionSubtitle')}</p>
                </div>
                <button
                  onClick={() => setRecapOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-sm font-medium hover:bg-slate-200"
                >
                  {recapOpen ? tRecap('hide') : tRecap('show')}
                </button>
              </div>

              {recapOpen && (
                <>
                  <a
                    href={`/recap/${scenario.uniqid}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 mb-4 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-500"
                  >
                    <Printer className="w-4 h-4" />
                    {tRecap('openPrintable')}
                  </a>
                  <ScenarioRecapView uniqid={scenario.uniqid} />
                </>
              )}
            </div>
            </>
          )}
        </div>

        <div className="space-y-6">
          <div>
            <div className="flex items-start gap-3 mb-2 flex-wrap">
              <GameTypeBadge type={scenario.game_type} size="md" />
              {scenario.is_new && <NewBadge size="md" />}
              {scenario.scenario_type && (
                <span className="px-3 py-1 bg-slate-100 text-slate-600 text-xs font-semibold rounded-full capitalize tracking-wide">
                  {scenario.scenario_type}
                </span>
              )}
              {scenario.version && (
                <span className="px-3 py-1 bg-slate-50 text-slate-400 text-xs rounded-full">
                  v{scenario.version}
                </span>
              )}
              {difficulty && (
                <span
                  className={`px-3 py-1 text-xs font-semibold rounded-full capitalize tracking-wide ${getDifficultyBadgeClass(
                    difficulty
                  )}`}
                >
                  {getDifficultyLabel(difficulty, t)}
                </span>
              )}
              {audience && (
                <span className="px-3 py-1 bg-violet-50 text-violet-700 text-xs font-semibold rounded-full capitalize tracking-wide">
                  {getAudienceLabel(audience, t)}
                </span>
              )}
            </div>
            <h1 className="text-3xl font-bold text-slate-900 mb-3">{scenario.title}</h1>
            <p className="text-slate-600 leading-relaxed">{scenario.description}</p>

            {/* Available languages, and (D-049) whether the printed station
                visuals change with the game's language. */}
            {servedLanguages.length > 0 && (
              <div className="mt-4 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5" />
                    {t('availableLanguages')}
                  </span>
                  {servedLanguages.map((code) => (
                    <span
                      key={code}
                      className="px-2 py-0.5 bg-cyan-50 text-cyan-700 rounded-full text-xs font-semibold"
                    >
                      {formatLangCode(code)}
                    </span>
                  ))}
                </div>
                {stationVisuals && (servedLanguages.length > 1 || stationVisuals.per_language) && (
                  <div
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                      stationVisuals.per_language
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <Languages className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <span>
                      {stationVisuals.per_language ? (
                        <>
                          <strong>
                            {stationVisuals.languages.length > 0
                              ? t('stationVisualsPerLanguage', {
                                  languages: stationVisuals.languages.map(formatLangCode).join(', '),
                                })
                              : t('stationVisualsPerLanguageNoList')}
                          </strong>{' '}
                          {t('stationVisualsPerLanguageHint')}
                        </>
                      ) : (
                        <>
                          <strong>{t('stationVisualsShared')}</strong> {t('stationVisualsSharedHint')}
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {information && (
            <>
              <div className="h-px bg-slate-100" />
              <div>
                <h3 className="text-sm font-semibold text-slate-700 mb-2 flex items-center gap-2">
                  <Info className="w-4 h-4" />
                  {t('informationSection')}
                </h3>
                <p className="text-slate-600 text-sm leading-relaxed whitespace-pre-line">{information}</p>
              </div>
            </>
          )}

          {goPreview && (
            <>
              <div className="h-px bg-slate-100" />
              <div>
                <h3 className="text-sm font-semibold text-slate-700 mb-1 flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  {t('goSection')}
                </h3>
                <p className="text-xs text-slate-400 mb-3">{t('goPreviewHint')}</p>
                <button
                  onClick={() => setGoPreviewOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
                >
                  <Smartphone className="w-4 h-4" />
                  {t('goPreviewOpen')}
                </button>
              </div>
            </>
          )}

          <div className="h-px bg-slate-100" />

          <div>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <FileArchive className="w-4 h-4" />
                  {t('downloadableFiles')}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {files.length > 0
                    ? t('filesAvailable', { count: files.length })
                    : t('noFilesAvailable')}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {files.length > 1 && (
                  <button
                    onClick={() => handleDownloadZip(false)}
                    disabled={downloadingZip !== null}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                      downloadingZip !== null
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-900 text-white hover:bg-slate-700 active:scale-95'
                    }`}
                  >
                    {downloadingZip === 'one' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('preparing')}
                      </>
                    ) : (
                      <>
                        <Download className="w-4 h-4" />
                        {t('downloadAllZip')}
                      </>
                    )}
                  </button>
                )}
                {/* Translated editions exist: offer them all in one archive. */}
                {editionsCount > files.length && (
                  <button
                    onClick={() => handleDownloadZip(true)}
                    disabled={downloadingZip !== null}
                    title={t('downloadAllLanguagesZipHint')}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                      downloadingZip !== null
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95'
                    }`}
                  >
                    {downloadingZip === 'all' ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t('preparing')}
                      </>
                    ) : (
                      <>
                        <Languages className="w-4 h-4" />
                        {t('downloadAllLanguagesZip')}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>

            {fileGroups.map((group) => (
              <div key={group.category} id={`files-${group.category}`} className="scroll-mt-6">
              {showFileHeadings && (
                <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {tRes(`category.${group.category}`)} · {group.files.length}
                </h4>
              )}
              <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {group.files.map((file) => {
                  const busy = downloadingFileId === file.id;
                  const editions = file.editions ?? [];
                  // Some edition is in the viewer's UI language (it may not be the
                  // one served, when the account language differs from the UI's).
                  const hasViewerLanguage = editions.some((e) => e.language === i18n.language);
                  return (
                    <li
                      key={file.id}
                      className="flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 bg-slate-100 rounded-lg flex-shrink-0">
                          <FileText className="w-4 h-4 text-slate-500" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800 truncate">{file.name}</p>
                          <p className="text-xs text-slate-400 flex items-center gap-2">
                            {formatFileSize(file.file_size)}
                            {/* Only shown when this document is NOT in the
                                viewer's language, so a French-only asset is
                                labelled honestly instead of looking translated. */}
                            {editions.length < 2 && file.language && file.language !== i18n.language && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-semibold uppercase"
                                title={t('fileLanguageNotice', { lang: file.language.toUpperCase() })}
                              >
                                {file.language}
                              </span>
                            )}
                          </p>
                          {/* Translated document: every language edition is
                              downloadable on its own; the dark chip is the one
                              the Download button serves. */}
                          {editions.length > 1 && (
                            <div className="mt-1.5 flex items-center gap-1 flex-wrap">
                              <span
                                className="text-xs text-slate-400 mr-0.5"
                                title={
                                  !hasViewerLanguage && file.language
                                    ? t('fileLanguageNotice', { lang: file.language.toUpperCase() })
                                    : undefined
                                }
                              >
                                {t('fileLanguages')}
                              </span>
                              {editions.map((ed) => {
                                const edBusy = downloadingFileId === ed.id;
                                const current = ed.id === file.id;
                                const lang = (ed.language ?? '?').toUpperCase();
                                const edViewable = canPreviewFile(ed.mime_type, ed.filename);
                                const edViewing = viewingFileId === ed.id;
                                const chipColors = current
                                  ? 'bg-slate-700 text-white hover:bg-slate-600'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200';
                                return (
                                  <span key={ed.id} className="inline-flex items-stretch">
                                    <button
                                      onClick={() => handleDownloadFile(ed.id, editionDownloadName(file.name, ed))}
                                      disabled={downloadingFileId !== null}
                                      title={`${t('downloadLanguageVersion', { lang })} - ${formatFileSize(ed.file_size)}`}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-xs font-semibold uppercase transition-colors ${
                                        edViewable ? 'rounded-l' : 'rounded'
                                      } ${chipColors} ${downloadingFileId !== null && !edBusy ? 'opacity-60 cursor-not-allowed' : ''}`}
                                    >
                                      {edBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                                      {lang}
                                    </button>
                                    {edViewable && (
                                      <button
                                        onClick={() => handleViewFile(ed.id, ed.mime_type, ed.filename)}
                                        disabled={edViewing}
                                        title={t('openLanguageVersion', { lang })}
                                        aria-label={t('openLanguageVersion', { lang })}
                                        className={`inline-flex items-center px-1 py-0.5 rounded-r border-l transition-colors ${chipColors} ${
                                          current ? 'border-slate-500' : 'border-slate-200'
                                        }`}
                                      >
                                        {edViewing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Eye className="w-3 h-3" />}
                                      </button>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                      {canPreviewFile(file.mime_type, file.filename) && (
                        <button
                          onClick={() => handleViewFile(file.id, file.mime_type, file.filename)}
                          disabled={viewingFileId === file.id}
                          title={t('openFile')}
                          aria-label={t('openFile')}
                          className={`inline-flex items-center justify-center p-2 rounded-lg transition-all ${
                            viewingFileId === file.id
                              ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95'
                          }`}
                        >
                          {viewingFileId === file.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      )}
                      <button
                        onClick={() => handleDownloadFile(file.id, file.name || file.filename)}
                        disabled={busy}
                        title={t('download')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all flex-shrink-0 ${
                          busy
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200 active:scale-95'
                        }`}
                      >
                        {busy ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                        {t('download')}
                      </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              </div>
            ))}

            {downloadError && (
              <div className="flex items-center gap-2 p-3 mt-3 bg-red-50 rounded-lg text-sm text-red-600">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {downloadError}
              </div>
            )}
          </div>

          {shownResources.length > 0 && (
            <>
              <div className="h-px bg-slate-100" />
              <div id="files-resources" className="scroll-mt-6">
                <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <FolderDown className="w-4 h-4" />
                  {tRes('scenarioBlockTitle')}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{tRes('scenarioBlockHint')}</p>
                {resourceGroups.map((g) => (
                  <div key={g.id}>
                    {g.label && (
                      <h4 className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                        <Folder className="w-3.5 h-3.5" />
                        {g.label} · {g.items.length}
                      </h4>
                    )}
                    <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                      {g.items.map((it) => (
                        <ResourceItemRow key={it.id} item={it} hideTies />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}

        </div>
      </div>

      {/* Commandes: products the admin ticked "Visible sur la page du scénario"
          that fit this scenario's apps (Playground / GO / Spot) and game type. */}
      <ScenarioOrdersSection uniqid={scenario.uniqid} />

      {goPreview && goPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-bold text-gray-900">{t('goPreviewOpen')}</h2>
              <button onClick={() => setGoPreviewOpen(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto px-6 py-4">
              <GoPreviewContent
                title={typeof goPreview.title === 'string' ? goPreview.title : scenario.title}
                answerCount={goPreview.answer_count === 4 ? 4 : 2}
                enigmas={goPreview.enigmas}
                warning={goPreview.warning}
              />
            </div>
          </div>
        </div>
      )}

      {lightboxOpen && allImages.length > 0 && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            onClick={() => setLightboxOpen(false)}
            title={t('close')}
            className="absolute top-4 right-4 p-2 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={allImages[activeImageIndex]}
            alt={scenario.title}
            className="max-w-full max-h-full object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          {allImages.length > 1 && (
            <>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevImage();
                }}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextImage();
                }}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 bg-white/10 hover:bg-white/20 text-white rounded-full transition-colors"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
              <div className="absolute bottom-5 left-1/2 -translate-x-1/2 flex gap-2">
                {allImages.map((_, i) => (
                  <button
                    key={i}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveImageIndex(i);
                    }}
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      i === activeImageIndex ? 'bg-white' : 'bg-white/40'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
