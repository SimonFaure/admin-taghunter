import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, User, Calendar, Trash2, Eye, Pencil, Image as ImageIcon, FileJson, Globe, Tag, Upload, File, FileImage, FileVideo, FileAudio, FileText, FileCode, ChevronDown, FileArchive, Plus, Download, Gauge, Languages, CornerDownRight, ListChecks, Search, X, Copy } from 'lucide-react';
import { SUPPORTED_LANGS, LANGUAGES } from '../i18n/languages';
import { authFetch } from '../lib/authFetch';
import { ImportLegacyZipModal } from './ImportLegacyZipModal';
import { ImportScenarioJsonModal } from './ImportScenarioJsonModal';
import { ManageGameTypesModal } from './ManageGameTypesModal';
import { DuplicateScenarioModal } from './DuplicateScenarioModal';
import { ScenarioListControls } from './scenarios/ScenarioListControls';
import { AUDIENCE_BANDS, type AudienceBand, getBandLabel, resolveBands } from '../types/audience';
import { DIFFICULTY_LEVELS, coerceDifficulty, formatDifficultyStars, getDifficultyBadgeClass } from '../types/difficulty';
import { normalizeUnivers } from '../types/univers';
import { formatLangCode, scenarioLanguagesFromData } from '../types/scenarioLanguages';
import { detectLanguageFromFileName, fileBaseName } from '../lib/fileNameLanguage';
import { canPreviewFile } from '../lib/filePreview';
import { listRegisteredAdapters } from '../scenarios';
import { GameTypeIcon } from './icons/GameTypeIcons';
import { HelpButton } from '../help';
// Side-effect import: registers every shipped adapter so the game-type filter
// chips below can be derived from the registry even when the editor route
// hasn't been visited yet.
import '../scenarios/bootstrap';
import {
  OTHER_DOC_TYPE,
  detectDocumentType,
  documentTypeLabel,
  requiredDocuments,
  stationVisualsLanguages,
} from '../scenarios/documentTypes';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const MEDIA_BASE_URL = import.meta.env.VITE_MEDIA_BASE_URL || '';

/** Apps a scenario file can be restricted to (scenario_files.apps; null = all). */
type FileApp = 'playground' | 'go' | 'spot';
const FILE_APPS: { id: FileApp; label: string }[] = [
  { id: 'playground', label: 'Playground' },
  { id: 'go', label: 'GO' },
  { id: 'spot', label: 'Spot' },
];

/** D-063: scenario file categories (scenario_files.category; null = game). */
const FILE_CATEGORIES: { id: 'game' | 'communication' | 'social'; label: string }[] = [
  { id: 'game', label: 'Fichiers de jeu' },
  { id: 'communication', label: 'Kit de communication' },
  { id: 'social', label: 'Réseaux sociaux' },
];

/** Display labels for scenario status / scenario_type values (keys unchanged). */
const STATUS_LABELS: Record<string, string> = { draft: 'Brouillon', published: 'Publié', archived: 'Archivé' };
const SCENARIO_TYPE_LABELS: Record<string, string> = {
  product: 'Produit',
  custom: 'Personnalisé',
  Uncategorized: 'Sans catégorie',
};

interface Scenario {
  id: number;
  title: string;
  description: string;
  game_type: string;
  scenario_type: string | null;
  client_id: number | null;
  client_name: string | null;
  client_email: string | null;
  creator_name: string | null;
  created_at: string;
  uniqid: string | null;
  data: string | null;
  medias: string | null;
  game_data?: string | null;
  scenario_layout?: string | null;
  status?: string | null;
  version?: string | null;
  /** D-049, set by the admin: 1 = one set of station visuals per language, 0 = the same for all. */
  station_visuals_per_language?: number | string | boolean | null;
}

function getGameVersion(scenario: Scenario): string | null {
  return scenario.version || null;
}

// Reads `game_meta` out of a scenario's `data` column, tolerating both the flat
// (`game_meta.…`) and wrapped (`data.game_meta.…`) envelopes.
function getScenarioMeta(scenario: Scenario): Record<string, unknown> {
  const dataSource = scenario.data || scenario.game_data;
  if (!dataSource) return {};
  try {
    const obj = typeof dataSource === 'string' ? JSON.parse(dataSource) : dataSource;
    return (obj?.game_meta ?? obj?.data?.game_meta ?? {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

// Resolved age bands, with the read-side fallback (synthesize from game_public
// for un-backfilled rows).
function getScenarioBands(scenario: Scenario): AudienceBand[] {
  const meta = getScenarioMeta(scenario);
  return resolveBands(meta.audience_bands, meta.game_public);
}

// Difficulty as an integer 1–5 (legacy enum strings coerced). Returns null when
// the scenario carries no difficulty at all.
function getScenarioDifficulty(scenario: Scenario): number | null {
  const meta = getScenarioMeta(scenario);
  if (meta.difficulty === undefined || meta.difficulty === null || meta.difficulty === '') return null;
  return coerceDifficulty(meta.difficulty);
}

// Free-text univers tags.
function getScenarioUnivers(scenario: Scenario): string[] {
  return normalizeUnivers(getScenarioMeta(scenario).univers);
}

/** A file queued as a language version of an existing document. */
interface PendingVariant {
  /** name|size|lastModified, to ignore the same file added twice. */
  key: string;
  file: File;
  /** '' until chosen. */
  lang: string;
  /** The language was guessed from the file name. */
  detected: boolean;
  /** Set when its upload failed; it stays queued for a retry. */
  error?: string;
}

// Languages the scenario is authored in (data.available_languages + default).
function getScenarioLanguages(scenario: Scenario): string[] {
  return scenarioLanguagesFromData(scenario.data || scenario.game_data);
}

// D-049: the admin set one set of station visuals per language ("1" from PDO).
function hasPerLanguageVisuals(scenario: Scenario): boolean {
  return (
    Number(scenario.station_visuals_per_language ?? 0) === 1 &&
    requiredDocuments(scenario.game_type ?? '').some((d) => d.id === 'visuels_balises')
  );
}

/** List card badge for hasPerLanguageVisuals. */
function StationVisualsBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold text-amber-800 bg-amber-50">
      <Languages className="w-3 h-3" />
      Visuels balises : un jeu par langue
    </span>
  );
}

// Tag Hunter GO: whether the scenario exists in GO mode.
function isScenarioGo(scenario: Scenario): boolean {
  return getScenarioMeta(scenario).adaptable_go === true;
}

// Tag Hunter Spot: the hardware-free on-screen-image variant. Independent of
// GO - a scenario can be both (project_taghunter_spot).
function isScenarioSpot(scenario: Scenario): boolean {
  return getScenarioMeta(scenario).adaptable_spot === true;
}

// The base provenance/status filters plus, dynamically, one entry per
// registered game type (its `kind`, e.g. 'mystery' | 'tagquest' | 'tracks').
// The `(string & {})` keeps literal autocomplete while accepting any game-type kind.
type ScenarioFilter = 'all' | 'products' | 'client-authored' | 'drafts' | (string & {});

export function ScenariosView({
  initialFilter = 'all',
  onOpenOverview,
  initialScenarioUniqid,
  onOpenTranslations,
}: {
  initialFilter?: ScenarioFilter;
  /** Opens the Scenario overview (production checklist) - a Dashboard tab. */
  onOpenOverview?: () => void;
  /** Open this scenario's details panel once the list has loaded. */
  initialScenarioUniqid?: string;
  /** Opens Admin > Translations > Scenarios on the given scenario - a Dashboard tab. */
  onOpenTranslations?: (uniqid: string) => void;
} = {}) {
  const navigate = useNavigate();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [filter, setFilter] = useState<ScenarioFilter>(initialFilter);
  // One filter chip per registered game type. Driven by the adapter registry,
  // so adding a game type (a `registerAdapter(...)` line in bootstrap.ts) makes
  // its chip appear here automatically.
  const gameTypeFilters = useMemo(
    () => listRegisteredAdapters().map((a) => ({ key: a.kind, label: a.label })),
    [],
  );
  // Map a game-type code to its registry display label (e.g. `tracks` → "Track").
  // Falls back to the raw value, so it's safe to call on scenario_type keys too.
  const gameTypeLabels = useMemo(
    () => Object.fromEntries(listRegisteredAdapters().map((a) => [a.kind, a.label])),
    [],
  );
  const labelForGameType = (code?: string) =>
    (code && (gameTypeLabels[code] || SCENARIO_TYPE_LABELS[code])) || code || '';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedScenario, setSelectedScenario] = useState<Scenario | null>(null);
  const [displayImage, setDisplayImage] = useState<string | null>(null);
  const [imageLabel, setImageLabel] = useState<string>('');
  const [imageError, setImageError] = useState(false);
  const [fallbackAttempted, setFallbackAttempted] = useState(false);
  const [detectedLanguages, setDetectedLanguages] = useState<string[]>([]);
  const [parsedGameData, setParsedGameData] = useState<any>(null);
  const [scenarioFiles, setScenarioFiles] = useState<any[]>([]);
  const [uploadFileName, setUploadFileName] = useState('');
  /** Language of the file being uploaded ('' = the scenario's default). */
  const [uploadLanguage, setUploadLanguage] = useState('');
  /** True while uploadLanguage was guessed from the file name (shows a hint). */
  const [uploadLanguageFromName, setUploadLanguageFromName] = useState(false);
  /** Non-null while uploading a language version OF an existing document. */
  const [variantParent, setVariantParent] = useState<any | null>(null);
  /** Files queued as language versions of `variantParent` (several at once). */
  const [variantFiles, setVariantFiles] = useState<PendingVariant[]>([]);
  /** Set while a batch of language versions is going up. */
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [zipDownloading, setZipDownloading] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [groupBy, setGroupBy] = useState<'scenario_type' | 'game_type'>('scenario_type');
  const [showImportModal, setShowImportModal] = useState(false);
  const [showJsonImportModal, setShowJsonImportModal] = useState(false);
  const [showGameTypesModal, setShowGameTypesModal] = useState(false);
  /** Scenario being duplicated (admin "Duplicate" modal); null = closed. */
  const [dupSource, setDupSource] = useState<Scenario | null>(null);
  /** A copy was made: refresh the list when the modal closes (refreshing
   *  earlier shows the loading spinner, which would unmount the modal). */
  const [dupMade, setDupMade] = useState(false);
  // Catalog metadata filters - independent multi-selects, AND across categories,
  // OR within each. A scenario passes the band filter if it includes ANY selected
  // band; the difficulty filter if its level is in the selected set; the univers
  // filter if it carries ANY selected tag.
  const [bandFilters, setBandFilters] = useState<Set<AudienceBand>>(new Set());
  const [difficultyFilters, setDifficultyFilters] = useState<Set<number>>(new Set());
  const [universFilters, setUniversFilters] = useState<Set<string>>(new Set());
  const [difficultySort, setDifficultySort] = useState<'none' | 'asc' | 'desc'>('none');
  // Free-text name search (case- and accent-insensitive), ANDed with the chips.
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchScenarios();
  }, []);

  // Distinct univers tags across all loaded scenarios - drives the univers filter chips.
  const universPool = useMemo(() => {
    const pool = new Set<string>();
    for (const s of scenarios) for (const tag of getScenarioUnivers(s)) pool.add(tag);
    return Array.from(pool).sort((a, b) => a.localeCompare(b));
  }, [scenarios]);

  const toggleSetItem = <T,>(setState: React.Dispatch<React.SetStateAction<Set<T>>>, item: T) =>
    setState((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item);
      else next.add(item);
      return next;
    });

  useEffect(() => {
    if (selectedScenario?.uniqid) {
      findImages(selectedScenario);
      detectLanguages(selectedScenario);
      fetchScenarioFiles(selectedScenario.id);
    }
  }, [selectedScenario]);

  const detectLanguages = (scenario: Scenario) => {
    setDetectedLanguages([]);
    setParsedGameData(null);

    const dataSource = scenario.data || scenario.game_data;
    if (!dataSource) {
      return;
    }

    try {
      const dataObj = JSON.parse(dataSource);
      setParsedGameData(dataObj);

      const languages = new Set<string>();

      if (dataObj.available_languages && Array.isArray(dataObj.available_languages)) {
        dataObj.available_languages.forEach((lang: string) => {
          languages.add(lang.toUpperCase());
        });
      }

      if (dataObj.translations && typeof dataObj.translations === 'object') {
        Object.keys(dataObj.translations).forEach(lang => {
          languages.add(lang.toUpperCase());
        });
      }

      if (dataObj.default_language && typeof dataObj.default_language === 'string') {
        languages.add(dataObj.default_language.toUpperCase());
      }

      if (languages.size === 0) {
        const commonLanguageCodes = ['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'ru', 'ja', 'zh', 'ar', 'ko'];

        const detectInObject = (obj: any) => {
          if (!obj || typeof obj !== 'object') return;

          Object.keys(obj).forEach(key => {
            const lowerKey = key.toLowerCase();

            commonLanguageCodes.forEach(langCode => {
              if (lowerKey.endsWith(`_${langCode}`) || lowerKey === langCode) {
                languages.add(langCode.toUpperCase());
              }
            });

            if (typeof obj[key] === 'object' && obj[key] !== null) {
              detectInObject(obj[key]);
            }
          });
        };

        detectInObject(dataObj);
      }

      setDetectedLanguages(Array.from(languages).sort());
    } catch (e) {
      console.error('Failed to detect languages in data', e);
    }
  };

  const findImages = (scenario: Scenario) => {
    setImageError(false);
    setFallbackAttempted(false);
    setDisplayImage(null);
    setImageLabel('');

    console.log('Finding images for scenario:', scenario.title);
    console.log('Scenario uniqid:', scenario.uniqid);
    console.log('Scenario medias:', scenario.medias);
    console.log('Scenario data:', scenario.data);

    if (!scenario.uniqid) {
      console.log('No uniqid found');
      return;
    }

    let gameVisualUrl: string | null = null;
    let backgroundUrl: string | null = null;

    if (scenario.medias) {
      try {
        const medias = JSON.parse(scenario.medias);
        console.log('Parsed medias:', medias);

        if (medias.images?.game_visual) {
          gameVisualUrl = medias.images.game_visual.startsWith('http')
            ? medias.images.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${medias.images.game_visual}`;
          console.log('Found game_visual from medias.images.game_visual:', gameVisualUrl);
        }

        if (medias.images?.background_image) {
          backgroundUrl = medias.images.background_image.startsWith('http')
            ? medias.images.background_image
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${medias.images.background_image}`;
          console.log('Found background_image from medias.images.background_image:', backgroundUrl);
        }
      } catch (e) {
        console.error('Failed to parse medias', e);
      }
    }

    if (!gameVisualUrl && !backgroundUrl && scenario.game_data) {
      try {
        const gameData = JSON.parse(scenario.game_data);
        console.log('Parsed game_data (fallback):', gameData);

        if (gameData.media?.images?.game_visual) {
          gameVisualUrl = gameData.media.images.game_visual.startsWith('http')
            ? gameData.media.images.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.media.images.game_visual}`;
          console.log('Found game_visual (new structure):', gameVisualUrl);
        } else if (gameData.data?.game_meta?.game_visual) {
          gameVisualUrl = gameData.data.game_meta.game_visual.startsWith('http')
            ? gameData.data.game_meta.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.data.game_meta.game_visual}`;
          console.log('Found game_visual (new data structure):', gameVisualUrl);
        } else if (gameData.game_meta?.game_visual) {
          gameVisualUrl = gameData.game_meta.game_visual.startsWith('http')
            ? gameData.game_meta.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.game_meta.game_visual}`;
          console.log('Found game_visual (old structure):', gameVisualUrl);
        } else if (gameData.game_visual) {
          gameVisualUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.game_visual}`;
          console.log('Found game_visual (legacy):', gameVisualUrl);
        }

        if (gameData.media?.images?.background_image) {
          backgroundUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.media.images.background_image}`;
          console.log('Found background_image (new structure):', backgroundUrl);
        } else if (gameData.data?.game_meta?.background_image) {
          backgroundUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.data.game_meta.background_image}`;
          console.log('Found background_image (new data structure):', backgroundUrl);
        } else if (gameData.game_meta?.background_image) {
          backgroundUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.game_meta.background_image}`;
          console.log('Found background_image (old structure):', backgroundUrl);
        } else if (gameData.backgroundImage) {
          backgroundUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.backgroundImage}`;
          console.log('Found backgroundImage (legacy):', backgroundUrl);
        }
      } catch (e) {
        console.error('Failed to parse game_data', e);
      }
    }

    if (gameVisualUrl) {
      console.log('Setting display image to game_visual');
      setDisplayImage(gameVisualUrl);
      setImageLabel('Visuel du jeu');
    } else if (backgroundUrl) {
      console.log('Setting display image to backgroundImage');
      setDisplayImage(backgroundUrl);
      setImageLabel('Image de fond');
    } else {
      console.log('No images found in game_data');
    }
  };

  const handleImageError = () => {
    console.log('Image failed to load:', displayImage);
    console.log('Current label:', imageLabel);
    console.log('Fallback attempted:', fallbackAttempted);

    if (!fallbackAttempted && selectedScenario?.uniqid) {
      try {
        let backgroundUrl: string | null = null;

        if (selectedScenario.medias) {
          const medias = JSON.parse(selectedScenario.medias);
          if (imageLabel === 'Visuel du jeu' && medias.images?.background_image) {
            backgroundUrl = medias.images.background_image;
          }
        }

        if (!backgroundUrl && selectedScenario.game_data) {
          const gameData = JSON.parse(selectedScenario.game_data);
          if (imageLabel === 'Visuel du jeu') {
            backgroundUrl = gameData.media?.images?.background_image ||
                           gameData.data?.game_meta?.background_image ||
                           gameData.game_meta?.background_image ||
                           gameData.backgroundImage;
          }
        }

        if (backgroundUrl) {
          console.log('Trying fallback to backgroundImage');
          setFallbackAttempted(true);
          const fullUrl = backgroundUrl.startsWith('http')
            ? backgroundUrl
            : `${MEDIA_BASE_URL}/media/${selectedScenario.uniqid}/${backgroundUrl}`;
          setDisplayImage(fullUrl);
          setImageLabel('Image de fond');
          setImageError(false);
          return;
        }
      } catch (e) {
        console.error('Failed to parse data for fallback', e);
      }
    }
    console.log('No fallback available, marking as error');
    setImageError(true);
  };

  const fetchScenarios = async () => {
    try {
      setLoading(true);
      const response = await authFetch(`${API_BASE_URL}/scenarios.php?action=list`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Impossible de charger les scénarios');
      }

      const data = await response.json();
      const list: Scenario[] = data.scenarios || [];
      setScenarios(list);
      // Opened from the editor's "Details" shortcut: land on that scenario.
      if (initialScenarioUniqid) {
        const target = list.find((s) => s.uniqid === initialScenarioUniqid);
        if (target) setSelectedScenario(target);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les scénarios');
    } finally {
      setLoading(false);
    }
  };

  const fetchScenarioFiles = async (scenarioId: number) => {
    try {
      const response = await authFetch(`${API_BASE_URL}/scenario_files.php?action=list&scenario_id=${scenarioId}`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch files');
      }

      const data = await response.json();
      setScenarioFiles(data.data || data.files || []);
    } catch (err) {
      console.error('Failed to fetch scenario files:', err);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!selectedScenario || newStatus === selectedScenario.status) return;
    setStatusUpdating(true);
    setStatusError(null);
    try {
      const formData = new FormData();
      formData.append('id', String(selectedScenario.id));
      formData.append('status', newStatus);
      const response = await authFetch(`${API_BASE_URL}/scenarios.php?action=update`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        throw new Error(data.error || 'Impossible de modifier le statut');
      }
      const updated = { ...selectedScenario, status: newStatus };
      setSelectedScenario(updated);
      setScenarios(prev => prev.map(s => s.id === selectedScenario.id ? updated : s));
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Impossible de modifier le statut');
    } finally {
      setStatusUpdating(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      if (variantParent) addVariantFiles(files);
      else handlePickUploadFile(files[0]);
    }
  };

  /**
   * Language versions: several files can be queued at once, each with its own
   * language (guessed from the name, editable). Re-adding the same file is a
   * no-op.
   */
  const addVariantFiles = (files: FileList | File[]) => {
    const picked = Array.from(files);
    setVariantFiles((current) => {
      const next = [...current];
      for (const file of picked) {
        const key = `${file.name}|${file.size}|${file.lastModified}`;
        if (next.some((p) => p.key === key)) continue;
        const detected = detectLanguageFromFileName(file.name);
        next.push({ key, file, lang: detected?.lang ?? '', detected: !!detected });
      }
      return next;
    });
  };

  /** POST one file to scenario_files.php; throws with the server's message. */
  const postScenarioFile = async (
    file: File,
    name: string,
    language: string,
    parentFileId: number | null,
  ) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', name);
    formData.append('scenario_id', selectedScenario!.id.toString());
    if (language) formData.append('language', language);
    if (parentFileId !== null) formData.append('parent_file_id', String(parentFileId));

    const response = await authFetch(`${API_BASE_URL}/scenario_files.php?action=upload`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
      throw new Error(errorData.error || 'Échec du téléversement du fichier');
    }
  };

  /**
   * Upload every queued language version, one request each, in order. The
   * ones that went up leave the queue; failures stay, with their error, so
   * they can be fixed and retried without re-sending the others.
   */
  const uploadVariantFiles = async () => {
    if (!variantParent || !selectedScenario) return;
    const queue = variantFiles;
    const failed: PendingVariant[] = [];
    setUploadLoading(true);
    try {
      for (let i = 0; i < queue.length; i++) {
        setUploadProgress({ done: i, total: queue.length });
        const p = queue[i];
        try {
          await postScenarioFile(p.file, variantParent.name, p.lang, variantParent.id);
        } catch (err) {
          failed.push({ ...p, error: err instanceof Error ? err.message : 'Échec du téléversement du fichier' });
        }
      }
      await fetchScenarioFiles(selectedScenario.id);
      setVariantFiles(failed);
      if (failed.length === 0) {
        setVariantParent(null);
        setUploadFileName('');
      }
      const fileInput = document.getElementById('file-upload') as HTMLInputElement;
      if (fileInput) fileInput.value = '';
    } finally {
      setUploadProgress(null);
      setUploadLoading(false);
    }
  };

  /**
   * A file was chosen (browse or drop). Pre-select its language from a
   * trailing tag in the name (`Rules_GB.pdf` -> English) and, for a new
   * document, default the display name to the name without that tag.
   */
  const handlePickUploadFile = (file: File | null) => {
    setUploadFile(file);
    if (!file) {
      setUploadLanguageFromName(false);
      return;
    }
    const detected = detectLanguageFromFileName(file.name);
    if (detected) {
      setUploadLanguage(detected.lang);
      setUploadLanguageFromName(true);
    } else if (uploadLanguageFromName) {
      // The previous file's guess no longer applies.
      setUploadLanguage('');
      setUploadLanguageFromName(false);
    }
    if (!uploadFileName) {
      setUploadFileName(detected ? detected.baseName : fileBaseName(file.name));
    }
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();

    if (variantParent) {
      await uploadVariantFiles();
      return;
    }

    if (!uploadFile || !uploadFileName || !selectedScenario) {
      alert('Veuillez remplir tous les champs');
      return;
    }

    try {
      setUploadLoading(true);

      await postScenarioFile(uploadFile, uploadFileName, uploadLanguage, null);

      // Re-fetch rather than prepending: the list is ordered by variant group,
      // so a new language version has to land under its primary.
      await fetchScenarioFiles(selectedScenario.id);
      setUploadFileName('');
      setUploadFile(null);
      setUploadLanguage('');
      setUploadLanguageFromName(false);
      setVariantParent(null);

      const fileInput = document.getElementById('file-upload') as HTMLInputElement;
      if (fileInput) {
        fileInput.value = '';
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Échec du téléversement du fichier');
    } finally {
      setUploadLoading(false);
    }
  };

  /** Set which language edition a file is. Optimistic; reverts on failure. */
  const handleSetFileLanguage = async (fileId: number, language: string) => {
    const previous = scenarioFiles;
    setScenarioFiles(
      scenarioFiles.map((f) => (f.id === fileId ? { ...f, language: language || null } : f)),
    );
    try {
      const response = await authFetch(
        `${API_BASE_URL}/scenario_translations.php?action=set_file_meta`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_id: fileId, language: language || null }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible de définir la langue');
      }
    } catch (err) {
      setScenarioFiles(previous);
      alert(err instanceof Error ? err.message : 'Impossible de définir la langue');
    }
  };

  /**
   * D-049, admin only: one set of station visuals per language, or (default)
   * "Visuels balises : les mêmes pour toutes les langues". Never deduced from
   * the files. Saved immediately, outside `data`; Playground follows at its
   * next sync. Optimistic; reverts on failure.
   */
  const [visualsSaving, setVisualsSaving] = useState(false);
  const handleSetStationVisualsPerLanguage = async (perLanguage: boolean) => {
    if (!selectedScenario?.uniqid) return;
    const previous = selectedScenario;
    const apply = (s: Scenario): Scenario => ({ ...s, station_visuals_per_language: perLanguage ? 1 : 0 });
    setSelectedScenario(apply(selectedScenario));
    setVisualsSaving(true);
    try {
      const response = await authFetch(`${API_BASE_URL}/scenario_overview.php?action=set_station_visuals_per_language`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ uniqid: selectedScenario.uniqid, per_language: perLanguage }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible d\'enregistrer le réglage des visuels balises');
      }
      setScenarios((prev) => prev.map((s) => (s.id === previous.id ? apply(s) : s)));
    } catch (err) {
      setSelectedScenario(previous);
      alert(err instanceof Error ? err.message : 'Impossible d\'enregistrer le réglage des visuels balises');
    } finally {
      setVisualsSaving(false);
    }
  };

  /**
   * Say which required document a file is ('' = automatic, recognised from
   * its name). Read by the Scenario overview only. Optimistic; reverts on failure.
   */
  const handleSetFileDocType = async (fileId: number, docType: string) => {
    const previous = scenarioFiles;
    setScenarioFiles(scenarioFiles.map((f) => (f.id === fileId ? { ...f, doc_type: docType || null } : f)));
    try {
      const response = await authFetch(
        `${API_BASE_URL}/scenario_translations.php?action=set_file_meta`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_id: fileId, doc_type: docType }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible de modifier le fichier');
      }
    } catch (err) {
      setScenarioFiles(previous);
      alert(err instanceof Error ? err.message : 'Impossible de modifier le fichier');
    }
  };

  /**
   * Mark a document as needing no translation: the Scenario overview then
   * leaves it out of its translation counts. Optimistic; reverts on failure.
   */
  const handleSetFileNoTranslation = async (fileId: number, noTranslation: boolean) => {
    const previous = scenarioFiles;
    setScenarioFiles(
      scenarioFiles.map((f) => (f.id === fileId ? { ...f, no_translation: noTranslation } : f)),
    );
    try {
      const response = await authFetch(
        `${API_BASE_URL}/scenario_translations.php?action=set_file_meta`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_id: fileId, no_translation: noTranslation }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible de modifier le fichier');
      }
    } catch (err) {
      setScenarioFiles(previous);
      alert(err instanceof Error ? err.message : 'Impossible de modifier le fichier');
    }
  };

  /**
   * Restrict a document to some apps: a licensee sees it on the portal only if
   * it holds the scenario through one of them. `apps` = every app ticked → no
   * restriction (stored as null). Optimistic; reverts on failure.
   */
  const handleSetFileApps = async (fileId: number, apps: FileApp[]) => {
    const previous = scenarioFiles;
    const stored = apps.length === FILE_APPS.length ? null : apps;
    setScenarioFiles(scenarioFiles.map((f) => (f.id === fileId ? { ...f, apps: stored } : f)));
    try {
      const response = await authFetch(
        `${API_BASE_URL}/scenario_translations.php?action=set_file_meta`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_id: fileId, apps }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible de modifier le fichier');
      }
    } catch (err) {
      setScenarioFiles(previous);
      alert(err instanceof Error ? err.message : 'Impossible de modifier le fichier');
    }
  };

  /**
   * D-063: heading the file is listed under on the licensee scenario page
   * (Fichiers de jeu / Kit de communication / Réseaux sociaux). Main file only,
   * language versions follow. Optimistic; reverts on failure.
   */
  const handleSetFileCategory = async (fileId: number, category: string) => {
    const previous = scenarioFiles;
    setScenarioFiles(
      scenarioFiles.map((f) => (f.id === fileId || f.parent_file_id === fileId ? { ...f, category } : f)),
    );
    try {
      const response = await authFetch(
        `${API_BASE_URL}/scenario_translations.php?action=set_file_meta`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_id: fileId, category }),
        },
      );
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Erreur inconnue' }));
        throw new Error(errorData.error || 'Impossible de modifier le fichier');
      }
    } catch (err) {
      setScenarioFiles(previous);
      alert(err instanceof Error ? err.message : 'Impossible de modifier le fichier');
    }
  };

  const handleDownloadFile = (file: { name?: string; file_path?: string }) => {
    if (!file.file_path) return;
    const url = `${MEDIA_BASE_URL}/media/${file.file_path}`;
    const ext = getFileExt(file);
    const suggested = file.name ? (ext && !file.name.toLowerCase().endsWith('.' + ext) ? `${file.name}.${ext}` : file.name) : '';
    const a = document.createElement('a');
    a.href = url;
    if (suggested) a.download = suggested;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  /** Open the file in a new tab instead of saving it (eye button). */
  const handleViewFile = (file: { file_path?: string }) => {
    if (!file.file_path) return;
    window.open(`${MEDIA_BASE_URL}/media/${file.file_path}`, '_blank', 'noopener');
  };

  const handleDownloadZip = async () => {
    if (!selectedScenario?.uniqid) return;
    try {
      setZipDownloading(true);
      const response = await authFetch(
        `${API_BASE_URL}/scenario_files.php?action=download_zip&uniqid=${encodeURIComponent(selectedScenario.uniqid)}`,
        { credentials: 'include' }
      );
      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: 'Échec du téléchargement du ZIP' }));
        throw new Error(err.error || 'Échec du téléchargement du ZIP');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `scenario_${selectedScenario.uniqid}_files.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Échec du téléchargement du ZIP');
    } finally {
      setZipDownloading(false);
    }
  };

  const handleDeleteFile = async (fileId: number) => {
    if (!confirm('Voulez-vous vraiment supprimer ce fichier ?')) {
      return;
    }

    try {
      const response = await authFetch(`${API_BASE_URL}/scenario_files.php?action=delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ id: fileId }),
      });

      if (!response.ok) {
        throw new Error('Impossible de supprimer le fichier');
      }

      setScenarioFiles(scenarioFiles.filter(f => f.id !== fileId));
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Impossible de supprimer le fichier');
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 octet';
    const k = 1024;
    const sizes = ['octets', 'Ko', 'Mo', 'Go'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
  };

  const getFileExt = (file: { name?: string; file_path?: string }): string => {
    const source = file.file_path || file.name || '';
    const m = source.match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/);
    return m ? m[1].toLowerCase() : '';
  };

  const getFileKind = (file: { mime_type?: string; name?: string; file_path?: string }):
    'image' | 'video' | 'audio' | 'archive' | 'pdf' | 'json' | 'code' | 'text' | 'other' => {
    const mime = (file.mime_type || '').toLowerCase();
    const ext = getFileExt(file);
    if (mime.startsWith('image/') || ['png','jpg','jpeg','gif','webp','svg','bmp','avif'].includes(ext)) return 'image';
    if (mime.startsWith('video/') || ['mp4','webm','mov','mkv','avi','ogv'].includes(ext)) return 'video';
    if (mime.startsWith('audio/') || ['mp3','wav','ogg','flac','m4a','aac'].includes(ext)) return 'audio';
    if (mime.includes('zip') || mime.includes('compressed') || ['zip','rar','7z','tar','gz'].includes(ext)) return 'archive';
    if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (mime.includes('json') || ext === 'json') return 'json';
    if (['js','jsx','ts','tsx','html','css','xml','yaml','yml','php','py','sh','rb','go','rs','java','c','cpp','cs'].includes(ext)) return 'code';
    if (mime.startsWith('text/') || ['txt','md','csv','log'].includes(ext)) return 'text';
    return 'other';
  };

  const getFileTypeLabel = (file: { mime_type?: string; name?: string; file_path?: string }): string => {
    const ext = getFileExt(file);
    if (ext) return ext.toUpperCase();
    const mime = file.mime_type || '';
    const sub = mime.split('/')[1];
    return sub ? sub.toUpperCase() : 'FICHIER';
  };

  const fileThumbnailUrl = (file: { file_path?: string }): string | null => {
    if (!file.file_path) return null;
    return `${MEDIA_BASE_URL}/media/${file.file_path}`;
  };

  const FileTypeIcon = ({ kind, className }: { kind: ReturnType<typeof getFileKind>; className?: string }) => {
    const cls = className ?? 'w-5 h-5';
    switch (kind) {
      case 'image': return <FileImage className={`${cls} text-emerald-500`} />;
      case 'video': return <FileVideo className={`${cls} text-purple-500`} />;
      case 'audio': return <FileAudio className={`${cls} text-pink-500`} />;
      case 'archive': return <FileArchive className={`${cls} text-amber-500`} />;
      case 'pdf': return <FileText className={`${cls} text-red-500`} />;
      case 'json': return <FileJson className={`${cls} text-blue-500`} />;
      case 'code': return <FileCode className={`${cls} text-indigo-500`} />;
      case 'text': return <FileText className={`${cls} text-slate-500`} />;
      default: return <File className={`${cls} text-slate-400`} />;
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Voulez-vous vraiment supprimer ce scénario ?')) {
      return;
    }

    try {
      const response = await authFetch(`${API_BASE_URL}/scenarios.php?action=delete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ id }),
      });

      if (!response.ok) {
        throw new Error('Impossible de supprimer le scénario');
      }

      setScenarios(scenarios.filter(s => s.id !== id));
      setSelectedScenario(null);
      setDisplayImage(null);
      setImageLabel('');
      setImageError(false);
      setFallbackAttempted(false);
      setDetectedLanguages([]);
      setParsedGameData(null);
      setScenarioFiles([]);
      setUploadFileName('');
      setUploadFile(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Impossible de supprimer le scénario');
    }
  };

  const duplicateModal = (
    <DuplicateScenarioModal
      source={dupSource}
      onDuplicated={() => setDupMade(true)}
      onClose={() => {
        setDupSource(null);
        if (dupMade) {
          setDupMade(false);
          fetchScenarios();
        }
      }}
    />
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-800">{error}</p>
      </div>
    );
  }

  if (selectedScenario) {
    const detailBands = getScenarioBands(selectedScenario);
    const detailUnivers = getScenarioUnivers(selectedScenario);
    const difficulty = getScenarioDifficulty(selectedScenario);

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <button
            onClick={() => {
              setSelectedScenario(null);
              setDisplayImage(null);
              setImageLabel('');
              setImageError(false);
              setFallbackAttempted(false);
              setDetectedLanguages([]);
              setParsedGameData(null);
              setScenarioFiles([]);
              setUploadFileName('');
              setUploadFile(null);
              setUploadLanguage('');
              setUploadLanguageFromName(false);
              setVariantParent(null);
              setVariantFiles([]);
            }}
            className="text-slate-600 hover:text-slate-900 font-medium"
          >
            ← Retour aux scénarios
          </button>
          {selectedScenario.uniqid && (
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate(`/studio/scenarios/${selectedScenario.uniqid}`)}
                className="px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-500 transition-all inline-flex items-center gap-1.5 text-sm"
              >
                <Pencil className="w-4 h-4" />
                <span>Modifier dans le Studio</span>
              </button>
              {onOpenTranslations && (
                <button
                  onClick={() => selectedScenario.uniqid && onOpenTranslations(selectedScenario.uniqid)}
                  className="px-3 py-1.5 bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all inline-flex items-center gap-1.5 text-sm"
                >
                  <Languages className="w-4 h-4" />
                  <span>Traductions</span>
                </button>
              )}
              <button
                onClick={() => setDupSource(selectedScenario)}
                className="px-3 py-1.5 bg-white text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-all inline-flex items-center gap-1.5 text-sm"
              >
                <Copy className="w-4 h-4" />
                <span>Dupliquer</span>
              </button>
            </div>
          )}
        </div>
        {duplicateModal}

        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-6 border-b border-slate-200">
            <h3 className="text-2xl font-bold text-slate-900 mb-2">{selectedScenario.title}</h3>

            <div className="flex items-center flex-wrap gap-6 text-sm text-slate-600 mb-4">
              <div className="flex items-center space-x-2">
                <GameTypeIcon type={selectedScenario.game_type} className="w-4 h-4" />
                <span className="font-medium capitalize">{labelForGameType(selectedScenario.game_type)}</span>
              </div>
              {getGameVersion(selectedScenario) && (
                <div className="flex items-center space-x-2">
                  <Tag className="w-4 h-4" />
                  <span className="px-2 py-1 bg-emerald-100 rounded text-xs font-semibold text-emerald-700">
                    Version {getGameVersion(selectedScenario)}
                  </span>
                </div>
              )}
              {selectedScenario.scenario_type && (
                <div className="flex items-center space-x-2">
                  <span className="px-2 py-1 bg-slate-100 rounded text-xs font-semibold text-slate-700 capitalize">
                    {SCENARIO_TYPE_LABELS[selectedScenario.scenario_type] ?? selectedScenario.scenario_type}
                  </span>
                </div>
              )}
              <div className="flex items-center space-x-2">
                <div className="relative">
                  <select
                    value={selectedScenario.status || 'draft'}
                    onChange={e => handleStatusChange(e.target.value)}
                    disabled={statusUpdating}
                    className={`appearance-none pl-2 pr-6 py-1 rounded text-xs font-semibold capitalize border cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed ${
                      (selectedScenario.status || 'draft') === 'published'
                        ? 'bg-green-100 text-green-700 border-green-200 focus:ring-green-400'
                        : (selectedScenario.status || 'draft') === 'archived'
                        ? 'bg-slate-200 text-slate-600 border-slate-300 focus:ring-slate-400'
                        : 'bg-amber-100 text-amber-700 border-amber-200 focus:ring-amber-400'
                    }`}
                  >
                    <option value="draft">brouillon</option>
                    <option value="published">publié</option>
                    <option value="archived">archivé</option>
                  </select>
                  <ChevronDown className="w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                </div>
                {statusUpdating && (
                  <span className="text-xs text-slate-400 animate-pulse">Enregistrement…</span>
                )}
                {statusError && (
                  <span className="text-xs text-red-500">{statusError}</span>
                )}
              </div>
              {selectedScenario.creator_name && (
                <div className="flex items-center space-x-2">
                  <User className="w-4 h-4" />
                  <span>Publié par {selectedScenario.creator_name}</span>
                </div>
              )}
              {(detailBands.length > 0 || difficulty !== null || detailUnivers.length > 0) && (
                <div className="flex items-center gap-2 flex-wrap">
                  {detailBands.map((band) => (
                    <span key={band} className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                      {getBandLabel(band)}
                    </span>
                  ))}
                  {difficulty !== null && (
                    <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-semibold ${getDifficultyBadgeClass(difficulty)}`}>
                      <Gauge className="w-3 h-3" />
                      {formatDifficultyStars(difficulty)}
                    </span>
                  )}
                  {detailUnivers.map((tag) => (
                    <span key={tag} className="inline-flex items-center px-2 py-1 rounded-full text-xs font-semibold bg-violet-100 text-violet-800">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4" />
                <span>{new Date(selectedScenario.created_at).toLocaleDateString('fr-FR')}</span>
              </div>
            </div>

            {detectedLanguages.length > 0 && (
              <div className="mt-4 flex items-start space-x-2">
                <Globe className="w-4 h-4 text-slate-600 mt-0.5" />
                <div>
                  <span className="text-sm font-semibold text-slate-700 block mb-2">Langues disponibles</span>
                  <div className="flex flex-wrap gap-2">
                    {detectedLanguages.map((lang) => (
                      <span
                        key={lang}
                        className="px-3 py-1 bg-blue-100 text-blue-800 rounded-full text-xs font-semibold"
                      >
                        {lang}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* D-049: one set of station visuals per language, or one for all.
                Set by the admin only (default: the same for every language).
                The languages listed come from the "Visuels balises" document
                (files below). Licensees see it on the scenario page,
                Playground at launch. */}
            {requiredDocuments(selectedScenario.game_type ?? '').some((d) => d.id === 'visuels_balises') &&
              (() => {
                const docLangs = stationVisualsLanguages(
                  selectedScenario.game_type ?? '',
                  scenarioFiles,
                  (typeof parsedGameData?.default_language === 'string' && parsedGameData.default_language) || 'fr',
                ).map((l) => l.toUpperCase());
                // "1" (PDO string), 1 or true.
                const perLanguage = Number(selectedScenario.station_visuals_per_language ?? 0) === 1;
                // Scenario languages with no visuals version yet (detectedLanguages is uppercase).
                const missing = detectedLanguages.filter((l) => !docLangs.includes(l));
                return (
                  <div
                    className={`mt-4 rounded-lg border px-3 py-2 text-xs ${
                      perLanguage ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-slate-200 bg-slate-50 text-slate-600'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <Languages className="mt-0.5 h-4 w-4 flex-shrink-0" />
                      <span>
                        {perLanguage ? (
                          <>
                            <strong>Visuels balises : un jeu par langue.</strong>{' '}
                            {docLangs.length > 0 &&
                              `Visuels disponibles en ${docLangs.join(', ')} (versions du document « Visuels balises »).`}
                            {missing.length > 0 && docLangs.length > 0 && ` Pas encore de visuels en ${missing.join(', ')}.`}{' '}
                            On installe sur le terrain les visuels de la langue de la partie ; Playground l'indique au
                            lancement.
                          </>
                        ) : (
                          <>
                            <strong>Visuels balises : les mêmes pour toutes les langues.</strong> Un seul jeu de visuels sert
                            pour toutes les langues.
                            {docLangs.length > 1 &&
                              ` Le document « Visuels balises » existe pourtant en ${docLangs.join(', ')} : décochez si chaque langue a ses propres visuels.`}
                          </>
                        )}
                      </span>
                    </div>
                    <label
                      className="mt-2 ml-6 inline-flex items-center gap-1.5 text-slate-700 cursor-pointer"
                      title="Coché (par défaut) : un seul jeu de visuels pour toutes les langues. Décoché : un jeu par langue, à ajouter en versions de langue du document « Visuels balises »."
                    >
                      <input
                        type="checkbox"
                        checked={!perLanguage}
                        disabled={visualsSaving}
                        onChange={(e) => void handleSetStationVisualsPerLanguage(!e.target.checked)}
                      />
                      Visuels balises : les mêmes pour toutes les langues
                      {visualsSaving && <span className="text-slate-400 animate-pulse">Enregistrement…</span>}
                    </label>
                  </div>
                );
              })()}
          </div>

          <div className="p-6">
            <div className="mb-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
              {displayImage && !imageError && (
                <div className="lg:col-span-1">
                  <h4 className="text-sm font-semibold text-slate-700 mb-2 flex items-center space-x-2">
                    <ImageIcon className="w-4 h-4" />
                    <span>{imageLabel}</span>
                  </h4>
                  <div className="rounded-lg overflow-hidden border border-slate-200 bg-slate-50">
                    <img
                      src={displayImage}
                      alt={imageLabel}
                      className="w-full h-auto object-contain"
                      onError={handleImageError}
                      loading="lazy"
                    />
                  </div>
                </div>
              )}
              <div className={displayImage && !imageError ? 'lg:col-span-2' : 'lg:col-span-3'}>
                <h4 className="text-sm font-semibold text-slate-700 mb-2">Description</h4>
                <p className="text-slate-600 whitespace-pre-wrap">{selectedScenario.description}</p>
              </div>
            </div>

            {selectedScenario.client_name && (
              <div className="mb-6">
                <h4 className="text-sm font-semibold text-slate-700 mb-2">Licencié</h4>
                <p className="text-slate-600">
                  {selectedScenario.client_name} ({selectedScenario.client_email})
                </p>
              </div>
            )}

            <div className="mb-6 border-t border-slate-200 pt-6">
              <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
                <h4 className="text-sm font-semibold text-slate-700 flex items-center space-x-2">
                  <File className="w-4 h-4" />
                  <span>Fichiers du scénario</span>
                </h4>
                {scenarioFiles.length > 0 && (
                  <button
                    onClick={handleDownloadZip}
                    disabled={zipDownloading}
                    className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                    title="Télécharger tous les fichiers en ZIP"
                  >
                    <FileArchive className="w-4 h-4" />
                    <span>{zipDownloading ? 'Préparation du ZIP…' : 'Tout télécharger (ZIP)'}</span>
                  </button>
                )}
              </div>

              {scenarioFiles.length > 0 ? (
                <div className="space-y-2">
                  {scenarioFiles.map((file) => {
                    const kind = getFileKind(file);
                    const typeLabel = getFileTypeLabel(file);
                    const thumb = kind === 'image' ? fileThumbnailUrl(file) : null;
                    const isVariant = file.parent_file_id != null;
                    // Admin-only: how many languages this document has been
                    // translated into, and how many in-document strings exist.
                    const translatedLangs = Object.keys(file.name_i18n ?? {}).filter(
                      (l) => (file.name_i18n?.[l] ?? '') !== '',
                    );
                    const textsCount = Number(file.texts_count ?? 0);
                    const hasTranslations = translatedLangs.length > 1 || textsCount > 0;
                    return (
                      <div
                        key={file.id}
                        className={`flex items-center justify-between p-3 bg-white border border-slate-200 rounded-lg hover:shadow-sm transition-all ${
                          isVariant ? 'ml-8' : ''
                        }`}
                      >
                        <div className="flex items-center space-x-3 flex-1 min-w-0">
                          {isVariant && (
                            <CornerDownRight className="w-4 h-4 text-slate-300 flex-shrink-0" />
                          )}
                          <div className="w-12 h-12 flex-shrink-0 rounded-md bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={file.name}
                                className="w-full h-full object-cover"
                                loading="lazy"
                                onError={(e) => {
                                  const img = e.currentTarget;
                                  img.style.display = 'none';
                                  img.parentElement?.setAttribute('data-fallback', 'true');
                                }}
                              />
                            ) : (
                              <FileTypeIcon kind={kind} className="w-6 h-6" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="text-sm font-medium text-slate-900 truncate">{file.name}</p>
                              {hasTranslations && (
                                <span
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-medium flex-shrink-0"
                                  title={
                                    `${textsCount} ${textsCount > 1 ? 'textes' : 'texte'} dans le document` +
                                    (translatedLangs.length > 1
                                      ? `, titre traduit en ${translatedLangs
                                          .filter((l) => l !== file.language)
                                          .join(', ')
                                          .toUpperCase()}`
                                      : '')
                                  }
                                >
                                  <Languages className="w-3 h-3" />
                                  {textsCount > 0 ? `${textsCount} ${textsCount > 1 ? 'textes' : 'texte'}` : 'traduit'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-500 flex items-center gap-2 mt-0.5">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold tracking-wide">
                                {typeLabel}
                              </span>
                              <select
                                value={file.language ?? ''}
                                onChange={(e) => handleSetFileLanguage(file.id, e.target.value)}
                                onClick={(e) => e.stopPropagation()}
                                title="Langue dans laquelle ce fichier est rédigé"
                                className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600 text-[11px] font-semibold uppercase"
                              >
                                <option value="">—</option>
                                {SUPPORTED_LANGS.map((l) => (
                                  <option key={l} value={l}>
                                    {l.toUpperCase()}
                                  </option>
                                ))}
                              </select>
                              <span>
                                {formatFileSize(file.file_size)} •{' '}
                                {new Date(file.created_at).toLocaleDateString('fr-FR')}
                              </span>
                              {!isVariant && requiredDocuments(selectedScenario?.game_type ?? '').length > 0 && (
                                <select
                                  value={file.doc_type ?? ''}
                                  onChange={(e) => handleSetFileDocType(file.id, e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Document requis auquel correspond ce fichier (checklist de la vue d'ensemble des scénarios)"
                                  className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600 text-[11px]"
                                >
                                  <option value="">
                                    Auto :{' '}
                                    {documentTypeLabel(
                                      selectedScenario?.game_type ?? '',
                                      detectDocumentType(selectedScenario?.game_type ?? '', file.name),
                                    )}
                                  </option>
                                  {requiredDocuments(selectedScenario?.game_type ?? '').map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.label}
                                    </option>
                                  ))}
                                  <option value={OTHER_DOC_TYPE}>Autre</option>
                                </select>
                              )}
                              {!isVariant && (
                                <label
                                  className="inline-flex items-center gap-1 cursor-pointer select-none"
                                  title="Ce document est identique dans toutes les langues : la vue d'ensemble des scénarios ne le compte pas comme restant à traduire"
                                >
                                  <input
                                    type="checkbox"
                                    checked={file.no_translation === true}
                                    onChange={(e) => handleSetFileNoTranslation(file.id, e.target.checked)}
                                  />
                                  Pas de traduction nécessaire
                                </label>
                              )}
                              {/* Only Mystery scenarios are played in Playground, GO and Spot. */}
                              {!isVariant && selectedScenario?.game_type === 'mystery' && (
                                <span
                                  className="inline-flex items-center gap-2"
                                  title="Applications concernées par ce fichier : les licenciés qui n'ont le scénario via aucune d'elles ne le voient pas"
                                >
                                  Applications :
                                  {FILE_APPS.map(({ id, label }) => {
                                    const current: FileApp[] = Array.isArray(file.apps)
                                      ? file.apps
                                      : FILE_APPS.map((a) => a.id);
                                    const checked = current.includes(id);
                                    return (
                                      <label key={id} className="inline-flex items-center gap-1 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          // The last ticked app can't be unticked.
                                          disabled={checked && current.length === 1}
                                          onChange={(e) =>
                                            handleSetFileApps(
                                              file.id,
                                              FILE_APPS.map((a) => a.id).filter((a) =>
                                                a === id ? e.target.checked : current.includes(a),
                                              ),
                                            )
                                          }
                                        />
                                        {label}
                                      </label>
                                    );
                                  })}
                                </span>
                              )}
                              {!isVariant && (
                                <select
                                  value={file.category ?? 'game'}
                                  onChange={(e) => handleSetFileCategory(file.id, e.target.value)}
                                  onClick={(e) => e.stopPropagation()}
                                  title="Rubrique sous laquelle les licenciés voient ce fichier sur la page du scénario (les kits et visuels apparaissent aussi dans leurs Ressources)"
                                  className="px-1 py-0.5 rounded border border-slate-200 bg-slate-50 text-slate-600 text-[11px]"
                                >
                                  {FILE_CATEGORIES.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.label}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          {!isVariant && (
                            <button
                              onClick={() => {
                                setVariantParent(file);
                                setUploadFileName(file.name);
                                // A file already picked becomes the first queued version.
                                setVariantFiles([]);
                                if (uploadFile) addVariantFiles([uploadFile]);
                                setUploadFile(null);
                                setUploadLanguage('');
                                setUploadLanguageFromName(false);
                              }}
                              className="p-2 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-lg transition-all"
                              title="Ajouter une version linguistique de ce fichier"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          )}
                          {canPreviewFile(file.mime_type, file.file_path, file.name) && (
                            <button
                              onClick={() => handleViewFile(file)}
                              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
                              title="Ouvrir sans télécharger"
                              aria-label="Ouvrir sans télécharger"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            onClick={() => handleDownloadFile(file)}
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all"
                            title="Télécharger le fichier"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteFile(file.id)}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-all"
                            title="Supprimer le fichier"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-sm text-slate-500 text-center py-4">Aucun fichier téléversé pour le moment</p>
              )}

              <form onSubmit={handleFileUpload} className="mt-6 bg-slate-50 p-4 rounded-lg">
                {variantParent && (
                  <div className="mb-4 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-sm text-blue-900 flex items-center justify-between gap-3">
                    <span>
                      Ajout de versions linguistiques de{' '}
                      <span className="font-medium">{variantParent.name}</span>. Vous pouvez
                      ajouter plusieurs fichiers à la fois ; chacun reprend le titre de
                      l&apos;original, les licenciés le voient donc sous le nom traduit.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVariantParent(null);
                        setUploadFileName('');
                        setVariantFiles([]);
                      }}
                      className="text-blue-700 hover:underline shrink-0"
                    >
                      Annuler
                    </button>
                  </div>
                )}
                <div
                  className={`border-2 border-dashed rounded-lg p-6 mb-4 transition-all ${
                    isDragging
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-slate-300 bg-white hover:border-slate-400'
                  }`}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                >
                  <div className="text-center">
                    <Upload className={`w-12 h-12 mx-auto mb-3 ${isDragging ? 'text-blue-500' : 'text-slate-400'}`} />
                    <p className="text-sm font-medium text-slate-700 mb-1">
                      {variantParent
                        ? variantFiles.length > 0
                          ? `${variantFiles.length} fichier${variantFiles.length > 1 ? 's' : ''} en attente - déposez-en d'autres pour les ajouter`
                          : 'Glissez-déposez les fichiers traduits ici (plusieurs à la fois)'
                        : uploadFile
                          ? uploadFile.name
                          : 'Glissez-déposez votre fichier ici'}
                    </p>
                    <p className="text-xs text-slate-500 mb-3">ou</p>
                    <label
                      htmlFor="file-upload"
                      className="inline-block px-4 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-all"
                    >
                      Parcourir
                    </label>
                    <input
                      id="file-upload"
                      type="file"
                      multiple={!!variantParent}
                      onChange={(e) => {
                        if (variantParent) {
                          if (e.target.files?.length) addVariantFiles(e.target.files);
                          // Clear so the same file can be picked again after removing it.
                          e.target.value = '';
                        } else {
                          handlePickUploadFile(e.target.files?.[0] || null);
                        }
                      }}
                      className="hidden"
                    />
                  </div>
                </div>

                {variantParent && variantFiles.length > 0 && (() => {
                  // Languages this document already has, to flag a second copy.
                  const existingLangs = new Set<string>(
                    scenarioFiles
                      .filter((f) => f.id === variantParent.id || f.parent_file_id === variantParent.id)
                      .map((f) => f.language)
                      .filter((l): l is string => !!l),
                  );
                  const langCounts = new Map<string, number>();
                  variantFiles.forEach((p) => {
                    if (p.lang) langCounts.set(p.lang, (langCounts.get(p.lang) ?? 0) + 1);
                  });
                  return (
                    <ul className="mb-4 divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                      {variantFiles.map((p) => {
                        const duplicate = !!p.lang && (langCounts.get(p.lang) ?? 0) > 1;
                        const exists = !!p.lang && existingLangs.has(p.lang);
                        return (
                          <li key={p.key} className="px-3 py-2">
                            <div className="flex items-center gap-3">
                              <span className="flex-1 min-w-0 truncate text-sm text-slate-800" title={p.file.name}>
                                {p.file.name}
                              </span>
                              <select
                                value={p.lang}
                                onChange={(e) =>
                                  setVariantFiles((cur) =>
                                    cur.map((x) =>
                                      x.key === p.key ? { ...x, lang: e.target.value, detected: false } : x,
                                    ),
                                  )
                                }
                                disabled={uploadLoading}
                                className={`w-48 px-2 py-1.5 border rounded-lg text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent ${
                                  !p.lang || duplicate ? 'border-red-400' : 'border-slate-300'
                                }`}
                              >
                                <option value="">Choisir une langue…</option>
                                {SUPPORTED_LANGS.map((l) => (
                                  <option key={l} value={l}>
                                    {LANGUAGES[l].nativeName} ({l.toUpperCase()})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => setVariantFiles((cur) => cur.filter((x) => x.key !== p.key))}
                                disabled={uploadLoading}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-all disabled:opacity-50"
                                title="Retirer de la liste"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                            {(p.detected || duplicate || exists || p.error) && (
                              <div className="mt-1 text-xs space-y-0.5">
                                {p.detected && p.lang && !duplicate && (
                                  <p className="text-blue-700">Langue détectée à partir du nom du fichier</p>
                                )}
                                {duplicate && (
                                  <p className="text-red-600">
                                    Plusieurs fichiers sont en {p.lang.toUpperCase()} : gardez-en un par langue
                                  </p>
                                )}
                                {exists && !duplicate && (
                                  <p className="text-amber-700">
                                    Ce document a déjà une version {p.lang.toUpperCase()} : celle-ci en ajoute une deuxième
                                  </p>
                                )}
                                {p.error && <p className="text-red-600">Échec du téléversement : {p.error}</p>}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  );
                })()}

                {!variantParent && (
                <div className="mb-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      Nom affiché du fichier
                    </label>
                    <input
                      type="text"
                      value={uploadFileName}
                      onChange={(e) => setUploadFileName(e.target.value)}
                      placeholder="Saisissez un nom pour ce fichier"
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">Langue</label>
                    <select
                      value={uploadLanguage}
                      onChange={(e) => {
                        setUploadLanguage(e.target.value);
                        setUploadLanguageFromName(false);
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    >
                      <option value="">Langue du scénario</option>
                      {SUPPORTED_LANGS.map((l) => (
                        <option key={l} value={l}>
                          {LANGUAGES[l].nativeName} ({l.toUpperCase()})
                        </option>
                      ))}
                    </select>
                    {uploadLanguageFromName && uploadLanguage && (
                      <p className="mt-1 text-xs text-blue-700">Détectée à partir du nom du fichier</p>
                    )}
                  </div>
                </div>
                )}

                <button
                  type="submit"
                  disabled={
                    uploadLoading ||
                    (variantParent
                      ? variantFiles.length === 0 ||
                        variantFiles.some((p) => !p.lang) ||
                        new Set(variantFiles.map((p) => p.lang)).size !== variantFiles.length
                      : !uploadFile)
                  }
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-all inline-flex items-center justify-center space-x-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Upload className="w-4 h-4" />
                  <span>
                    {uploadLoading
                      ? uploadProgress
                        ? `Téléversement ${uploadProgress.done + 1} / ${uploadProgress.total}…`
                        : 'Téléversement…'
                      : variantParent
                        ? variantFiles.length > 1
                          ? `Téléverser ${variantFiles.length} versions linguistiques`
                          : 'Téléverser la version linguistique'
                        : 'Téléverser le fichier'}
                  </span>
                </button>
              </form>
            </div>

            {parsedGameData && (
              <div className="mb-6">
                <h4 className="text-sm font-semibold text-slate-700 mb-2 flex items-center space-x-2">
                  <FileJson className="w-4 h-4" />
                  <span>Données du jeu (JSON)</span>
                </h4>
                <div className="bg-slate-900 text-slate-100 rounded-lg p-4 overflow-x-auto">
                  <pre className="text-xs font-mono whitespace-pre-wrap break-words">
                    {JSON.stringify(parsedGameData, null, 2)}
                  </pre>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => handleDelete(selectedScenario.id)}
                className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-all inline-flex items-center space-x-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Supprimer le scénario</span>
              </button>
            </div>
          </div>
        </div>

      </div>
    );
  }

  const matchesProvenance = (s: Scenario): boolean => {
    if (filter === 'all') return true;
    if (filter === 'products') return s.scenario_type === 'product' || s.client_id === null;
    if (filter === 'client-authored') return s.scenario_type === 'custom' || s.client_id !== null;
    if (filter === 'drafts') return (s.status || 'draft') === 'draft';
    if (filter === 'go') return isScenarioGo(s);
    if (filter === 'spot') return isScenarioSpot(s);
    // Otherwise `filter` is a game-type kind (e.g. 'mystery' | 'tagquest' | 'tracks').
    return s.game_type === filter;
  };

  // AND across the metadata categories, OR within each.
  const matchesMetadata = (s: Scenario): boolean => {
    if (bandFilters.size > 0) {
      const bands = getScenarioBands(s);
      if (!bands.some((b) => bandFilters.has(b))) return false;
    }
    if (difficultyFilters.size > 0) {
      const d = getScenarioDifficulty(s);
      if (d === null || !difficultyFilters.has(d)) return false;
    }
    if (universFilters.size > 0) {
      const tags = getScenarioUnivers(s).map((t) => t.toLowerCase());
      if (!tags.some((t) => universFilters.has(t))) return false;
    }
    return true;
  };

  const normalizeSearch = (v: string) =>
    v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const searchNeedle = normalizeSearch(searchQuery);
  const matchesSearch = (s: Scenario): boolean =>
    searchNeedle === '' ||
    normalizeSearch(s.title || '').includes(searchNeedle) ||
    normalizeSearch(s.uniqid || '').includes(searchNeedle);

  const filteredScenarios = scenarios.filter(
    (s) => matchesProvenance(s) && matchesMetadata(s) && matchesSearch(s),
  );

  // Apply the difficulty sort (when active) before grouping so both the grid
  // groups and the list view inherit the order.
  const byDifficulty = (a: Scenario, b: Scenario) => {
    const da = getScenarioDifficulty(a) ?? 0;
    const db = getScenarioDifficulty(b) ?? 0;
    return difficultySort === 'asc' ? da - db : db - da;
  };
  // Licensee-authored (custom) scenarios always go to the bottom of the page:
  // last group when grouping by scenario type, last within each game-type
  // group, last in the list view. Stable sort keeps the other orderings.
  const customLast = (a: Scenario, b: Scenario) =>
    Number(a.scenario_type === 'custom') - Number(b.scenario_type === 'custom');
  const orderedScenarios = [
    ...(difficultySort === 'none' ? filteredScenarios : [...filteredScenarios].sort(byDifficulty)),
  ].sort(customLast);

  const groupedScenarios = orderedScenarios.reduce((acc, scenario) => {
    const key =
      groupBy === 'game_type'
        ? scenario.game_type || 'Uncategorized'
        : scenario.scenario_type || 'Uncategorized';
    if (!acc[key]) {
      acc[key] = [];
    }
    acc[key].push(scenario);
    return acc;
  }, {} as Record<string, Scenario[]>);

  const scenarioTypes = Object.keys(groupedScenarios).sort(
    (a, b) => Number(a === 'custom') - Number(b === 'custom') || a.localeCompare(b),
  );

  const sortedListScenarios =
    difficultySort !== 'none'
      ? orderedScenarios
      : groupBy === 'game_type'
      ? [...filteredScenarios].sort((a, b) =>
          customLast(a, b) ||
          (a.game_type || '').localeCompare(b.game_type || '') ||
          a.title.localeCompare(b.title)
        )
      : orderedScenarios;

  const getScenarioThumbnail = (scenario: Scenario): string | null => {
    if (!scenario.uniqid) return null;

    let gameVisualUrl: string | null = null;
    let backgroundUrl: string | null = null;

    if (scenario.medias) {
      try {
        const medias = JSON.parse(scenario.medias);
        if (medias.images?.game_visual) {
          gameVisualUrl = medias.images.game_visual.startsWith('http')
            ? medias.images.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${medias.images.game_visual}`;
        }
        if (medias.images?.background_image) {
          backgroundUrl = medias.images.background_image.startsWith('http')
            ? medias.images.background_image
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${medias.images.background_image}`;
        }
      } catch (e) {
        console.error('Failed to parse medias', e);
      }
    }

    if (!gameVisualUrl && !backgroundUrl && scenario.data) {
      try {
        const gameData = JSON.parse(scenario.data);
        if (gameData.media?.images?.game_visual) {
          gameVisualUrl = gameData.media.images.game_visual.startsWith('http')
            ? gameData.media.images.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.media.images.game_visual}`;
        } else if (gameData.data?.game_meta?.game_visual) {
          gameVisualUrl = gameData.data.game_meta.game_visual.startsWith('http')
            ? gameData.data.game_meta.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.data.game_meta.game_visual}`;
        } else if (gameData.game_meta?.game_visual) {
          gameVisualUrl = gameData.game_meta.game_visual.startsWith('http')
            ? gameData.game_meta.game_visual
            : `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.game_meta.game_visual}`;
        } else if (gameData.game_visual) {
          gameVisualUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${gameData.game_visual}`;
        }

        if (!backgroundUrl && (gameData.media?.images?.background_image || gameData.data?.game_meta?.background_image || gameData.game_meta?.background_image || gameData.backgroundImage)) {
          backgroundUrl = gameData.media?.images?.background_image ||
                         gameData.data?.game_meta?.background_image ||
                         gameData.game_meta?.background_image ||
                         gameData.backgroundImage;
          if (backgroundUrl && !backgroundUrl.startsWith('http')) {
            backgroundUrl = `${MEDIA_BASE_URL}/media/${scenario.uniqid}/${backgroundUrl}`;
          }
        }
      } catch (e) {
        console.error('Failed to parse data', e);
      }
    }

    return gameVisualUrl || backgroundUrl;
  };

  const renderScenarioCard = (scenario: Scenario) => {
    const thumbnailUrl = getScenarioThumbnail(scenario);
    const bands = getScenarioBands(scenario);
    const difficulty = getScenarioDifficulty(scenario);
    const univers = getScenarioUnivers(scenario);
    const languages = getScenarioLanguages(scenario);

    return (
      <div
        key={scenario.id}
        className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden hover:shadow-md transition-all"
      >
        {thumbnailUrl && (
          <div className="relative w-full aspect-square bg-slate-100">
            <img
              src={thumbnailUrl}
              alt={scenario.title}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              loading="lazy"
            />
          </div>
        )}
        <div className="p-6">
          <div className="flex items-start justify-between mb-4">
            <div className="flex-1">
              <h3 className="text-lg font-bold text-slate-900 mb-2">{scenario.title}</h3>
              <p className="text-sm text-slate-600 line-clamp-2">{scenario.description}</p>
            </div>
          </div>

          {/* Identity line: game type, author, date, client - inline and wrapping,
              so a narrow card reflows instead of stacking one item per line. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 mb-3">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <GameTypeIcon type={scenario.game_type} className="w-4 h-4 flex-shrink-0" />
              <span className="font-medium capitalize truncate">{labelForGameType(scenario.game_type)}</span>
            </span>
            {scenario.creator_name && (
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <User className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">{scenario.creator_name}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-4 h-4 flex-shrink-0" />
              <span>{new Date(scenario.created_at).toLocaleDateString('fr-FR')}</span>
            </span>
            {scenario.client_name && (
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <User className="w-4 h-4 flex-shrink-0" />
                <span className="truncate">Licencié : {scenario.client_name}</span>
              </span>
            )}
          </div>

          {/* Catalog badges - ONE wrapping row, never a vertical column. */}
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {getGameVersion(scenario) && (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                <Tag className="w-3 h-3" />
                v{getGameVersion(scenario)}
              </span>
            )}
            {isScenarioGo(scenario) && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold text-emerald-700 bg-emerald-100">
                GO
              </span>
            )}
            {isScenarioSpot(scenario) && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold text-sky-700 bg-sky-100">
                SPOT
              </span>
            )}
            {bands.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold text-indigo-700 bg-indigo-50">
                <User className="w-3 h-3" />
                {bands.map((b) => getBandLabel(b)).join(' · ')}
              </span>
            )}
            {difficulty !== null && (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${getDifficultyBadgeClass(difficulty)}`}>
                <Gauge className="w-3 h-3" />
                {formatDifficultyStars(difficulty)}
              </span>
            )}
            {/* Authored languages, so the list shows them without opening details. */}
            {languages.map((code) => (
              <span
                key={code}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold text-cyan-700 bg-cyan-50"
              >
                <Globe className="w-3 h-3" />
                {formatLangCode(code)}
              </span>
            ))}
            {hasPerLanguageVisuals(scenario) && <StationVisualsBadge />}
            {univers.map((tag) => (
              <span key={tag} className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold text-violet-700 bg-violet-50">
                {tag}
              </span>
            ))}
            {scenario.status && (
              <span className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
                scenario.status === 'published'
                  ? 'bg-green-100 text-green-700'
                  : scenario.status === 'archived'
                  ? 'bg-slate-200 text-slate-600'
                  : 'bg-amber-100 text-amber-700'
              }`}>
                {STATUS_LABELS[scenario.status] ?? scenario.status}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => setSelectedScenario(scenario)}
              className="flex-1 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all inline-flex items-center justify-center space-x-2"
            >
              <Eye className="w-4 h-4" />
              <span>Voir le détail</span>
            </button>
            {scenario.uniqid && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/studio/scenarios/${scenario.uniqid}`);
                }}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 transition-all inline-flex items-center justify-center space-x-2"
                title="Modifier dans le Studio"
              >
                <Pencil className="w-4 h-4" />
                <span>Modifier</span>
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setDupSource(scenario);
              }}
              className="px-3 py-2 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 hover:text-slate-900 transition-all inline-flex items-center justify-center"
              title="Dupliquer"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderScenarioRow = (scenario: Scenario) => {
    const version = getGameVersion(scenario);
    return (
      <tr
        key={scenario.id}
        className="border-b border-slate-100 hover:bg-slate-50 transition-colors cursor-pointer group"
        onClick={() => setSelectedScenario(scenario)}
      >
        <td className="px-4 py-3">
          <div className="font-medium text-slate-900 group-hover:text-slate-700">{scenario.title}</div>
          {scenario.description && (
            <div className="text-xs text-slate-400 truncate max-w-xs mt-0.5">{scenario.description}</div>
          )}
          {hasPerLanguageVisuals(scenario) && (
            <div className="mt-1">
              <StationVisualsBadge />
            </div>
          )}
        </td>
        <td className="px-4 py-3">
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 capitalize">
            <GameTypeIcon type={scenario.game_type} className="w-4 h-4 text-slate-400" />
            {labelForGameType(scenario.game_type)}
          </span>
        </td>
        <td className="px-4 py-3">
          {scenario.scenario_type ? (
            <span className="px-2 py-0.5 rounded text-xs font-semibold text-slate-600 bg-slate-100 capitalize">
              {SCENARIO_TYPE_LABELS[scenario.scenario_type] ?? scenario.scenario_type}
            </span>
          ) : (
            <span className="text-slate-300 text-xs">-</span>
          )}
        </td>
        <td className="px-4 py-3">
          {(() => {
            const bands = getScenarioBands(scenario);
            return bands.length > 0 ? (
              <span className="px-2 py-0.5 rounded text-xs font-semibold text-indigo-700 bg-indigo-50">
                {bands.map((b) => getBandLabel(b)).join(' · ')}
              </span>
            ) : (
              <span className="text-slate-300 text-xs">-</span>
            );
          })()}
        </td>
        <td className="px-4 py-3">
          {(() => {
            const difficulty = getScenarioDifficulty(scenario);
            return difficulty !== null ? (
              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getDifficultyBadgeClass(difficulty)}`}>
                {formatDifficultyStars(difficulty)}
              </span>
            ) : (
              <span className="text-slate-300 text-xs">-</span>
            );
          })()}
        </td>
        <td className="px-4 py-3">
          {version ? (
            <span className="px-2 py-0.5 rounded text-xs font-semibold text-emerald-700 bg-emerald-50">
              v{version}
            </span>
          ) : (
            <span className="text-slate-300 text-xs">-</span>
          )}
        </td>
        <td className="px-4 py-3">
          {scenario.status ? (
            <span className={`px-2 py-0.5 rounded text-xs font-semibold capitalize ${
              scenario.status === 'published'
                ? 'bg-green-100 text-green-700'
                : scenario.status === 'archived'
                ? 'bg-slate-200 text-slate-600'
                : 'bg-amber-100 text-amber-700'
            }`}>
              {STATUS_LABELS[scenario.status] ?? scenario.status}
            </span>
          ) : (
            <span className="text-slate-300 text-xs">-</span>
          )}
        </td>
        <td className="px-4 py-3">
          {scenario.client_name ? (
            <span className="text-sm text-slate-600 truncate max-w-[140px] block">{scenario.client_name}</span>
          ) : (
            <span className="text-slate-300 text-xs">-</span>
          )}
        </td>
        <td className="px-4 py-3 text-sm text-slate-500 whitespace-nowrap">
          {new Date(scenario.created_at).toLocaleDateString('fr-FR')}
        </td>
        <td className="px-4 py-3">
          <div className="flex items-center gap-1">
            <button
              onClick={(e) => { e.stopPropagation(); setSelectedScenario(scenario); }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all"
              title="Voir le détail"
            >
              <Eye className="w-4 h-4" />
            </button>
            {scenario.uniqid && (
              <button
                onClick={(e) => { e.stopPropagation(); navigate(`/studio/scenarios/${scenario.uniqid}`); }}
                className="p-1.5 rounded-lg text-blue-500 hover:text-blue-700 hover:bg-blue-50 transition-all"
                title="Modifier dans le Studio"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); setDupSource(scenario); }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all"
              title="Dupliquer"
            >
              <Copy className="w-4 h-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <p className="text-slate-600">
            {filteredScenarios.length} {filteredScenarios.length <= 1 ? 'scénario' : 'scénarios'}
            {(filter !== 'all' || searchNeedle !== '') && ` (${scenarios.length} au total)`}
          </p>
          <HelpButton chapter="scenarios" className="text-slate-400 hover:text-slate-700" />
        </div>
        <ScenarioListControls
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          groupBy={groupBy}
          onGroupByChange={(v) => setGroupBy(v as 'scenario_type' | 'game_type')}
          groupOptions={[
            { value: 'scenario_type', label: 'Type de scénario' },
            { value: 'game_type', label: 'Type de jeu' },
          ]}
          extraActions={
            <>
              <button
                onClick={() => navigate('/studio/scenarios/new')}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors"
                title="Créer un nouveau scénario"
              >
                <Plus className="w-4 h-4" />
                Créer un scénario
              </button>
              <button
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                title="Importer un ancien ZIP Taghunter"
              >
                <FileArchive className="w-4 h-4" />
                Importer un ancien ZIP
              </button>
              <button
                onClick={() => setShowJsonImportModal(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                title="Importer un scénario Clash depuis un scenario.json (ou un ZIP avec les médias)"
              >
                <FileJson className="w-4 h-4" />
                Importer un JSON
              </button>
              <button
                onClick={() => setShowGameTypesModal(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                title="Activer ou désactiver des types de jeu"
              >
                <Gauge className="w-4 h-4" />
                Gérer les types de jeu
              </button>
              {onOpenOverview && (
                <button
                  onClick={onOpenOverview}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors"
                  title="Voir ce que contient chaque scénario et ce qu'il reste à faire"
                >
                  <ListChecks className="w-4 h-4" />
                  Vue d&apos;ensemble des scénarios
                </button>
              )}
            </>
          }
        />
      </div>

      <ImportLegacyZipModal
        open={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={() => {
          setShowImportModal(false);
          fetchScenarios();
        }}
      />

      <ImportScenarioJsonModal
        open={showJsonImportModal}
        onClose={() => setShowJsonImportModal(false)}
        onSuccess={() => {
          setShowJsonImportModal(false);
          fetchScenarios();
        }}
      />

      <ManageGameTypesModal
        open={showGameTypesModal}
        onClose={() => setShowGameTypesModal(false)}
        onChanged={fetchScenarios}
      />

      {duplicateModal}

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setSearchQuery(''); }}
            placeholder="Rechercher par nom…"
            className="w-56 pl-8 pr-7 py-1.5 text-sm rounded-full border border-slate-200 bg-white text-slate-700 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 [&::-webkit-search-cancel-button]:hidden"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              title="Effacer la recherche"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {([
          { key: 'all', label: 'Tous' },
          { key: 'products', label: 'Produits' },
          { key: 'client-authored', label: 'Créés par les licenciés' },
          { key: 'drafts', label: 'Brouillons' },
        ] as const).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
              filter === key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}

        {/* Tag Hunter GO filter - scenarios that exist in GO mode. */}
        {scenarios.some((s) => isScenarioGo(s)) && (
          <button
            type="button"
            onClick={() => setFilter('go')}
            className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
              filter === 'go'
                ? 'bg-emerald-600 text-white border-emerald-600'
                : 'bg-white text-emerald-700 border-emerald-200 hover:border-emerald-300'
            }`}
          >
            GO
          </button>
        )}

        {/* Tag Hunter Spot filter - scenarios marked "Adaptable à Spot". */}
        {scenarios.some((s) => isScenarioSpot(s)) && (
          <button
            type="button"
            onClick={() => setFilter('spot')}
            className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
              filter === 'spot'
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-white text-sky-700 border-sky-200 hover:border-sky-300'
            }`}
          >
            SPOT
          </button>
        )}

        {gameTypeFilters.length > 0 && (
          <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
        )}

        {gameTypeFilters.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-full border transition-colors ${
              filter === key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            <GameTypeIcon type={key} className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}

      </div>

      {/* Catalog metadata filters: age bands, difficulty stars, univers tags, and
          a difficulty sort toggle. AND across categories, OR within each. */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">Âge</span>
        {AUDIENCE_BANDS.map((b) => (
          <button
            key={b.value}
            type="button"
            onClick={() => toggleSetItem(setBandFilters, b.value)}
            className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
              bandFilters.has(b.value)
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {getBandLabel(b.value)}
          </button>
        ))}

        <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">Difficulté</span>
        {DIFFICULTY_LEVELS.map((level) => (
          <button
            key={level}
            type="button"
            onClick={() => toggleSetItem<number>(setDifficultyFilters, level)}
            title={`${level} / 5`}
            className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
              difficultyFilters.has(level)
                ? 'bg-amber-500 text-white border-amber-500'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {'★'.repeat(level)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setDifficultySort((s) => (s === 'none' ? 'asc' : s === 'asc' ? 'desc' : 'none'))}
          className={`inline-flex items-center gap-1 px-2.5 py-1 text-sm rounded-full border transition-colors ${
            difficultySort !== 'none'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
          }`}
          title="Trier par difficulté"
        >
          <Gauge className="w-3.5 h-3.5" />
          {difficultySort === 'asc' ? '↑' : difficultySort === 'desc' ? '↓' : 'Trier'}
        </button>

        {universPool.length > 0 && (
          <>
            <span className="mx-1 h-5 w-px bg-slate-200" aria-hidden="true" />
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wide mr-1">Univers</span>
            {universPool.map((tag) => {
              const key = tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleSetItem(setUniversFilters, key)}
                  className={`px-2.5 py-1 text-sm rounded-full border transition-colors ${
                    universFilters.has(key)
                      ? 'bg-violet-600 text-white border-violet-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </>
        )}

        {(bandFilters.size > 0 || difficultyFilters.size > 0 || universFilters.size > 0 || difficultySort !== 'none') && (
          <button
            type="button"
            onClick={() => {
              setBandFilters(new Set());
              setDifficultyFilters(new Set());
              setUniversFilters(new Set());
              setDifficultySort('none');
            }}
            className="ml-1 px-2.5 py-1 text-sm rounded-full border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            Effacer
          </button>
        )}
      </div>

      {filteredScenarios.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-12 text-center">
          <Film className="w-12 h-12 text-slate-400 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-900 mb-2">
            {scenarios.length === 0
              ? 'Aucun scénario pour le moment'
              : searchNeedle !== ''
                ? `Aucun scénario ne correspond à « ${searchQuery.trim()} »`
                : 'Aucun scénario ne correspond à ce filtre'}
          </h3>
          <p className="text-slate-600">
            {scenarios.length === 0
              ? 'Les scénarios apparaîtront ici une fois créés.'
              : 'Essayez un autre filtre ou revenez à « Tous ».'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="space-y-8">
          {scenarioTypes.map((type) => (
            <div key={type} className="space-y-4">
              <div className="flex items-center space-x-3">
                <div className="h-px flex-1 bg-slate-200"></div>
                <h3 className="text-lg font-bold text-slate-900 px-4 py-2 bg-slate-100 rounded-lg capitalize">
                  {labelForGameType(type)}
                </h3>
                <div className="h-px flex-1 bg-slate-200"></div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {groupedScenarios[type].map((scenario) => renderScenarioCard(scenario))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Titre</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type de jeu</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Type</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Public</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Difficulté</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Version</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Statut</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Licencié</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide">Créé le</th>
                  <th className="px-4 py-3 text-xs font-semibold text-slate-500 uppercase tracking-wide w-10"></th>
                </tr>
              </thead>
              <tbody>
                {sortedListScenarios.map((scenario) => renderScenarioRow(scenario))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
