// D-063 Ressources (licensee files that replace the licensee Dropbox).
// Backend: backend/api/resources.php. Memory: project_licensee_resources_d063.
import { authFetch } from './authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const URL_BASE = `${API_BASE_URL}/resources.php`;

export type ResourceProduct = 'playground' | 'go' | 'spot';
export const RESOURCE_PRODUCTS: { id: ResourceProduct; label: string }[] = [
  { id: 'playground', label: 'Tag Hunter' },
  { id: 'go', label: 'GO' },
  { id: 'spot', label: 'SPOT' },
];

export const PRODUCT_LABEL: Record<ResourceProduct, string> = { playground: 'Tag Hunter', go: 'GO', spot: 'SPOT' };

/** Languages a resource can be tagged with (empty = every language). */
export const RESOURCE_LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt', 'nl', 'pl', 'ru', 'ja', 'zh', 'ar'] as const;

export type HiddenReason = 'product' | 'billing' | null;

/** Game types an item can be tied to (Tag Hunter only), in display order. */
export const RESOURCE_GAME_TYPES = ['mystery', 'tagquest', 'tracks', 'clash'] as const;

/** A scenario an item is tied to. */
export interface TiedScenario {
  id: number;
  uniqid: string;
  title: string;
  game_type: string;
}

/** An official scenario offered by the admin "tied to" picker. */
export interface ScenarioChoice extends TiedScenario {
  published: boolean;
}

/** What ties a general item to scenarios: its game types and its scenarios (Tag Hunter only). */
export interface ResourceTies {
  game_types: string[];
  scenario_ids: number[];
}

/** True when the item is tied to at least one game type or scenario. */
export const isTied = (t: ResourceTies) => t.game_types.length > 0 || t.scenario_ids.length > 0;
export const tiesOf = (item: { game_types?: string[]; scenarios?: TiedScenario[] } | null): ResourceTies => ({
  game_types: item?.game_types ?? [],
  scenario_ids: (item?.scenarios ?? []).map((s) => s.id),
});

export interface ResourceItem {
  id: number;
  kind: 'file' | 'link';
  title: string;
  description: string | null;
  url: string | null;
  original_name: string | null;
  file_size: number;
  mime_type: string | null;
  language: string | null;
  /** Tied game types (Tag Hunter only): listed on the page of every scenario of these types. */
  game_types: string[];
  /** Tied scenarios (Tag Hunter only); absent on private items. */
  scenarios?: TiedScenario[];
  is_new: boolean;
  updated_at: string;
  // admin only
  section_id?: number | null;
  client_id?: number | null;
  products?: ResourceProduct[];
  created_at?: string;
  // admin preview only
  hidden_reason?: HiddenReason;
}

export interface ResourceSection {
  id: number;
  /** The section it sits in; null = top-level section. */
  parent_id: number | null;
  name: string;
  name_i18n: { en?: string; es?: string };
  sort_order: number;
  items: ResourceItem[];
}

export type ScenarioFileCategory = 'game' | 'communication' | 'social';

export interface ScenarioKit {
  id: number;
  uniqid: string;
  title: string;
  game_type: string;
  cover: string | null;
  counts: Partial<Record<ScenarioFileCategory, number>>;
  hidden_reason: HiddenReason;
}

export interface ProductState {
  enabled: boolean;
  billing_ok: boolean;
  active: boolean;
  reason: 'off' | 'billing' | null;
}

export interface ResourcesView {
  language: string;
  products: Record<ResourceProduct, ProductState>;
  private: ResourceItem[];
  sections: ResourceSection[];
  scenarios: ScenarioKit[];
}

async function json<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body && (body as { error?: string }).error) || `HTTP ${res.status}`);
  return body as T;
}

const post = (action: string, body: unknown) =>
  authFetch(`${URL_BASE}?action=${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export const resourcesApi = {
  list: async () => json<ResourcesView>(await authFetch(`${URL_BASE}?action=list`)),
  previewAs: async (clientId: number) =>
    json<ResourcesView>(await authFetch(`${URL_BASE}?action=preview_as&client_id=${clientId}`)),
  adminList: async () => json<{ sections: ResourceSection[] }>(await authFetch(`${URL_BASE}?action=admin_list`)),
  privateList: async (clientId: number) =>
    json<{ items: ResourceItem[] }>(await authFetch(`${URL_BASE}?action=private_list&client_id=${clientId}`)),
  saveSection: async (s: { id?: number; name: string; name_i18n: { en?: string; es?: string }; parent_id?: number | null }) =>
    json<{ section: ResourceSection }>(await post('section_save', s)),
  deleteSection: async (id: number) => json<{ success: true }>(await post('section_delete', { id })),
  reorderSections: async (ids: number[]) => json<{ success: true }>(await post('section_reorder', { ids })),
  saveLink: async (l: {
    id?: number;
    section_id?: number;
    client_id?: number;
    title: string;
    description?: string | null;
    url: string;
    products?: ResourceProduct[];
    language?: string | null;
  } & Partial<ResourceTies>) => json<{ item: ResourceItem }>(await post('link_save', l)),
  updateItem: async (u: {
    id: number;
    title?: string;
    description?: string | null;
    products?: ResourceProduct[];
    language?: string | null;
    section_id?: number;
  } & Partial<ResourceTies>) => json<{ item: ResourceItem }>(await post('item_update', u)),
  /**
   * The general items shown on a scenario's page (tied to it or to its game
   * type), each with its section_id, and their sections plus those above them.
   */
  forScenario: async (uniqid: string) =>
    json<{ items: ResourceItem[]; sections: Omit<ResourceSection, 'items'>[] }>(await authFetch(`${URL_BASE}?action=scenario&uniqid=${encodeURIComponent(uniqid)}`)),
  scenarioChoices: async () => json<{ scenarios: ScenarioChoice[] }>(await authFetch(`${URL_BASE}?action=scenario_choices`)),
  deleteItem: async (id: number) => json<{ success: true }>(await post('item_delete', { id })),
  /** Several general items at once (all or nothing); only the fields given change. */
  bulkUpdate: async (
    u: { ids: number[]; products?: ResourceProduct[]; language?: string | null; section_id?: number } & Partial<ResourceTies>,
  ) =>
    json<{ items: ResourceItem[] }>(await post('item_bulk_update', u)),
  bulkDelete: async (ids: number[]) => json<{ success: true; deleted: number }>(await post('item_bulk_delete', { ids })),
};

/** The token authFetch sends (admin and licensee alike). */
export function currentToken(): string | null {
  try {
    return localStorage.getItem('auth_token');
  } catch {
    return null;
  }
}

/** A plain link that streams the file (the API also reads ?token=). */
export function resourceFileUrl(id: number, token: string | null, inline = false): string {
  const p = new URLSearchParams({ action: 'download', id: String(id) });
  if (inline) p.set('inline', '1');
  if (token) p.set('token', token);
  return `${URL_BASE}?${p.toString()}`;
}

export function resourceZipUrl(sectionId: number, token: string | null, lang: string, allLanguages: boolean): string {
  const p = new URLSearchParams({ action: 'zip', section_id: String(sectionId) });
  if (allLanguages) p.set('all_languages', '1');
  else p.set('lang', lang);
  if (token) p.set('token', token);
  return `${URL_BASE}?${p.toString()}`;
}

/** Section name in the UI language (EN/ES when set, French otherwise). */
export function sectionName(s: Pick<ResourceSection, 'name' | 'name_i18n'>, lang: string): string {
  const l = lang.slice(0, 2) as 'en' | 'es';
  return (s.name_i18n && s.name_i18n[l]) || s.name;
}

type SectionNode = Pick<ResourceSection, 'id' | 'parent_id'> & { sort_order?: number };

/** Sub-sections by parent id (null = top level), siblings in sort_order (then id) order. */
export function sectionChildren<S extends SectionNode>(sections: S[]): Map<number | null, S[]> {
  const ids = new Set(sections.map((s) => s.id));
  const out = new Map<number | null, S[]>();
  for (const s of sections) {
    // A section whose parent is not in the list shows at the top level.
    const key = s.parent_id !== null && ids.has(s.parent_id) ? s.parent_id : null;
    out.set(key, [...(out.get(key) ?? []), s]);
  }
  for (const list of out.values()) list.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id);
  return out;
}

/**
 * The sections in tree order, for selects. `label` is the full path
 * ("Communication › Photos"), readable in the open list and once chosen.
 */
export function sectionOptions<S extends SectionNode & { name: string }>(
  sections: S[],
): { section: S; depth: number; label: string }[] {
  const children = sectionChildren(sections);
  const out: { section: S; depth: number; label: string }[] = [];
  const seen = new Set<number>();
  const walk = (parent: number | null, depth: number, prefix: string) => {
    for (const s of children.get(parent) ?? []) {
      if (seen.has(s.id)) continue;
      seen.add(s.id);
      const label = prefix + s.name;
      out.push({ section: s, depth, label });
      walk(s.id, depth + 1, `${label} › `);
    }
  };
  walk(null, 0, '');
  return out;
}

/** The ids of a section's sub-sections at every depth (not the section itself). */
export function sectionDescendants<S extends SectionNode>(sections: S[], id: number): Set<number> {
  const children = sectionChildren(sections);
  const out = new Set<number>();
  const stack = [...(children.get(id) ?? [])];
  while (stack.length) {
    const s = stack.pop()!;
    if (out.has(s.id)) continue;
    out.add(s.id);
    stack.push(...(children.get(s.id) ?? []));
  }
  return out;
}

/** Shown to this viewer by default: no language, or the viewer's language. */
export function inViewerLanguage(item: Pick<ResourceItem, 'language'>, lang: string): boolean {
  return !item.language || item.language === lang.slice(0, 2);
}

export function formatBytes(n: number): string {
  if (!n) return '';
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace('.0', '')} Mo`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} Go`;
}

/**
 * Upload one file with progress (fetch cannot report it). Resolves with the
 * created/replaced item; rejects with the API error code.
 */
export function uploadResource(
  fields: Record<string, string>,
  file: File,
  onProgress: (loaded: number, total: number) => void,
  action: 'upload' | 'replace' = 'upload',
): { promise: Promise<ResourceItem>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<ResourceItem>((resolve, reject) => {
    xhr.open('POST', `${URL_BASE}?action=${action}`);
    let token = '';
    try {
      token = localStorage.getItem('auth_token') || '';
    } catch {
      /* no storage */
    }
    if (token) xhr.setRequestHeader('X-Auth-Token', token);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      let body: { item?: ResourceItem; error?: string } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page (e.g. 413 from the server) */
      }
      if (xhr.status >= 200 && xhr.status < 300 && body.item) resolve(body.item);
      else reject(new Error(body.error || (xhr.status === 413 ? 'file_too_large' : `HTTP ${xhr.status}`)));
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.onabort = () => reject(new Error('abort'));
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    fd.append('file', file);
    xhr.send(fd);
  });
  return { promise, abort: () => xhr.abort() };
}

/** French text for an API error code (admin screens are French only). */
export function adminErrorText(code: string): string {
  const map: Record<string, string> = {
    invalid_products: 'Produit inconnu.',
    invalid_ids: 'Sélection invalide (500 éléments au plus).',
    links_need_tag_hunter: 'Un élément lié à un type de jeu ou à des scénarios est réservé à Tag Hunter : cochez Tag Hunter seul.',
    invalid_game_types: 'Type de jeu inconnu.',
    invalid_links: 'Liaison invalide.',
    scenario_not_found: "Un des scénarios n'existe plus. Rechargez la page.",
    not_general: 'La sélection contient un fichier personnalisé : il ne peut pas être modifié ici.',
    nothing_to_update: 'Rien à modifier.',
    not_found: "Un des éléments n'existe plus. Rechargez la page.",
    file_too_large: 'Fichier trop volumineux (512 Mo maximum).',
    file_type_refused: 'Ce type de fichier est refusé.',
    invalid_url: 'Adresse du lien invalide.',
    title_required: 'Le titre est obligatoire.',
    name_required: 'Le nom est obligatoire.',
    section_not_empty: "La rubrique n'est pas vide : déplacez ou supprimez d'abord ses fichiers.",
    section_has_children: "La rubrique contient des sous-rubriques : déplacez-les ou supprimez-les d'abord.",
    parent_loop: 'Une rubrique ne peut pas être placée dans elle-même ni dans une de ses sous-rubriques.',
    parent_not_found: "La rubrique parente n'existe plus. Rechargez la page.",
    resources_unavailable: 'Ressources indisponibles : la migration de la base de données n’a pas encore été passée.',
    network: 'Erreur réseau.',
    abort: 'Envoi annulé.',
  };
  return map[code] || code;
}
