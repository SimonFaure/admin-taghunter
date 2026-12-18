// D-063 Ressources, admin building blocks (French only, like the rest of the
// admin): item list, edit / link dialog, multi-file upload with progress.
// Used by AdminResourcesView (general sections) and ClientPrivateResourcesCard.
import { useEffect, useRef, useState } from 'react';
import {
  Download, Eye, ExternalLink, FileText, Link2, Loader2, Pencil, RefreshCw, Trash2, Upload, X,
} from 'lucide-react';
import { canPreviewFile } from '../../../lib/filePreview';
import {
  PRODUCT_LABEL, RESOURCE_GAME_TYPES, RESOURCE_LANGS, RESOURCE_PRODUCTS, adminErrorText, currentToken, formatBytes,
  isTied, resourceFileUrl, resourcesApi, sectionOptions, tiesOf, uploadResource, type ResourceItem, type ResourceProduct,
  type ResourceSection, type ResourceTies, type ScenarioChoice,
} from '../../../lib/resourcesApi';
import { gameTypeLabel } from '../../client/home/gameTypeStyle';

export function ProductChecks({
  value,
  onChange,
  disabled = false,
}: {
  value: ResourceProduct[];
  onChange: (v: ResourceProduct[]) => void;
  /** Locked to Tag Hunter: the item is tied to game types or scenarios. */
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      {RESOURCE_PRODUCTS.map(({ id, label }) => {
        const checked = value.includes(id);
        return (
          <label key={id} className={`inline-flex items-center gap-1.5 text-sm select-none ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
            <input
              type="checkbox"
              disabled={disabled}
              checked={checked}
              onChange={(e) =>
                onChange(RESOURCE_PRODUCTS.map((p) => p.id).filter((p) => (p === id ? e.target.checked : value.includes(p))))
              }
            />
            {label}
          </label>
        );
      })}
      {disabled ? (
        <span className="text-xs text-slate-500">lié à un type de jeu ou à des scénarios : Tag Hunter seul</span>
      ) : (
        value.length === 0 && <span className="text-xs text-slate-500">aucun coché : tous les licenciés</span>
      )}
    </div>
  );
}

// The official scenarios, loaded once per page for every picker.
let choicesPromise: Promise<ScenarioChoice[]> | null = null;
function useScenarioChoices(): ScenarioChoice[] | null {
  const [list, setList] = useState<ScenarioChoice[] | null>(null);
  useEffect(() => {
    let alive = true;
    if (!choicesPromise) {
      choicesPromise = resourcesApi.scenarioChoices().then((r) => r.scenarios);
      choicesPromise.catch(() => {
        choicesPromise = null;
      });
    }
    choicesPromise.then((l) => alive && setList(l)).catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

export function GameTypeChecks({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <span className="inline-flex items-center gap-3 flex-wrap">
      {RESOURCE_GAME_TYPES.map((gt) => (
        <label key={gt} className="inline-flex items-center gap-1.5 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={value.includes(gt)}
            onChange={(e) => onChange(RESOURCE_GAME_TYPES.filter((g) => (g === gt ? e.target.checked : value.includes(g))))}
          />
          {gameTypeLabel(gt)}
        </label>
      ))}
    </span>
  );
}

/**
 * Ties a general item to game types and/or scenarios (Tag Hunter only): it is
 * then also listed on the page of every matching scenario.
 */
export function TiesPicker({ value, onChange }: { value: ResourceTies; onChange: (v: ResourceTies) => void }) {
  const choices = useScenarioChoices();
  const [query, setQuery] = useState('');
  const byId = new Map((choices ?? []).map((c) => [c.id, c]));
  const q = query.trim().toLowerCase();
  const matches = q
    ? (choices ?? [])
        .filter((c) => !value.scenario_ids.includes(c.id))
        .filter((c) => c.title.toLowerCase().includes(q) || gameTypeLabel(c.game_type).toLowerCase().includes(q))
        .slice(0, 8)
    : [];
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="font-medium text-slate-700">Types de jeu</span>
        <GameTypeChecks value={value.game_types} onChange={(game_types) => onChange({ ...value, game_types })} />
      </div>
      <div>
        <span className="font-medium text-slate-700">Scénarios</span>
        {value.scenario_ids.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1.5">
            {value.scenario_ids.map((id) => {
              const c = byId.get(id);
              return (
                <span key={id} className="inline-flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full bg-amber-50 text-amber-800 text-xs">
                  {c ? `${gameTypeLabel(c.game_type)} · ${c.title}` : `Scénario ${id}`}
                  <button
                    onClick={() => onChange({ ...value, scenario_ids: value.scenario_ids.filter((x) => x !== id) })}
                    className="p-0.5 rounded-full hover:bg-amber-100"
                    title="Retirer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={choices ? 'Rechercher un scénario à ajouter…' : 'Chargement des scénarios…'}
          className="mt-1.5 w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
        />
        {matches.length > 0 && (
          <ul className="mt-1 border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-52 overflow-y-auto">
            {matches.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => {
                    onChange({ ...value, scenario_ids: [...value.scenario_ids, c.id] });
                    setQuery('');
                  }}
                  className="w-full text-left px-3 py-1.5 hover:bg-slate-50"
                >
                  <span className="text-slate-500">{gameTypeLabel(c.game_type)} · </span>
                  {c.title}
                  {!c.published && <span className="text-slate-400"> (non publié)</span>}
                </button>
              </li>
            ))}
          </ul>
        )}
        {q && choices && matches.length === 0 && <p className="mt-1 text-xs text-slate-400">Aucun scénario ne correspond.</p>}
      </div>
      <p className="text-xs text-slate-500">
        Le fichier reste dans sa rubrique et apparaît aussi sur la page de chaque scénario de ces types de jeu et de ces
        scénarios. Réservé à Tag Hunter.
      </p>
    </div>
  );
}

/** Admin list chips: the item's game types and scenarios. */
export function TiesChips({ item }: { item: ResourceItem }) {
  const scenarios = item.scenarios ?? [];
  return (
    <>
      {item.game_types.map((gt) => (
        <span key={gt} className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[11px] font-medium">
          {gameTypeLabel(gt)}
        </span>
      ))}
      {scenarios.length > 0 && (
        <span
          className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[11px] font-medium"
          title={scenarios.map((s) => s.title).join('\n')}
        >
          {scenarios.length === 1 ? scenarios[0].title : `${scenarios.length} scénarios`}
        </span>
      )}
    </>
  );
}

export function LanguageSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm">
      <option value="">Toutes les langues</option>
      {RESOURCE_LANGS.map((l) => (
        <option key={l} value={l}>
          {l.toUpperCase()}
        </option>
      ))}
    </select>
  );
}

/** Edit an item, or create a link (item = null, kind link). */
export function ItemEditorModal({
  item,
  target,
  sections,
  onClose,
  onSaved,
}: {
  item: ResourceItem | null;
  /** Where a NEW link goes. */
  target: { section_id?: number; client_id?: number };
  /** General items only: move to another section. */
  sections?: ResourceSection[];
  onClose: () => void;
  onSaved: (item: ResourceItem) => void;
}) {
  const isPrivate = item ? item.client_id != null : target.client_id != null;
  const isLink = item ? item.kind === 'link' : true;
  const [title, setTitle] = useState(item?.title ?? '');
  const [description, setDescription] = useState(item?.description ?? '');
  const [url, setUrl] = useState(item?.url ?? '');
  const [products, setProducts] = useState<ResourceProduct[]>(item?.products ?? []);
  const [language, setLanguage] = useState(item?.language ?? '');
  const [sectionId, setSectionId] = useState<number | undefined>(item?.section_id ?? target.section_id);
  const [ties, setTies] = useState<ResourceTies>(() => tiesOf(item));
  // Tied to a game type or scenarios: Tag Hunter only.
  const tied = !isPrivate && isTied(ties);
  const sentProducts: ResourceProduct[] = tied ? ['playground'] : products;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      let saved: ResourceItem;
      if (isLink) {
        saved = (
          await resourcesApi.saveLink({
            id: item?.id,
            ...(item ? {} : target),
            title,
            description: description || null,
            url,
            ...(isPrivate ? {} : { products: sentProducts, ...ties }),
            language: language || null,
          })
        ).item;
        if (item && !isPrivate && sectionId && sectionId !== item.section_id) {
          saved = (await resourcesApi.updateItem({ id: saved.id, section_id: sectionId })).item;
        }
      } else {
        saved = (
          await resourcesApi.updateItem({
            id: item!.id,
            title,
            description: description || null,
            language: language || null,
            ...(isPrivate ? {} : { products: sentProducts, section_id: sectionId, ...ties }),
          })
        ).item;
      }
      onSaved(saved);
    } catch (e) {
      setError(adminErrorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  };

  const field = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm';
  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {item ? (isLink ? 'Modifier le lien' : 'Modifier le fichier') : 'Ajouter un lien'}
          </h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Titre</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Description (une ligne, facultatif)</span>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} className={field} />
        </label>
        {isLink && (
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Adresse du lien</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtu.be/…" className={field} />
          </label>
        )}
        {!isPrivate && (
          <div className="text-sm space-y-1.5">
            <span className="font-medium text-slate-700">Produits</span>
            <ProductChecks value={sentProducts} onChange={setProducts} disabled={tied} />
          </div>
        )}
        {!isPrivate && (
          <div className="rounded-lg border border-slate-200 p-3">
            <TiesPicker value={ties} onChange={setTies} />
          </div>
        )}
        <div className="flex items-center gap-4 flex-wrap text-sm">
          <label className="inline-flex items-center gap-2">
            <span className="font-medium text-slate-700">Langue</span>
            <LanguageSelect value={language} onChange={setLanguage} />
          </label>
          {!isPrivate && item && sections && sections.length > 1 && (
            <label className="inline-flex items-center gap-2">
              <span className="font-medium text-slate-700">Rubrique</span>
              <select
                value={sectionId}
                onChange={(e) => setSectionId(Number(e.target.value))}
                className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm"
              >
                {sectionOptions(sections).map(({ section: s, label }) => (
                  <option key={s.id} value={s.id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100">
            Annuler
          </button>
          <button
            onClick={() => void save()}
            disabled={saving || !title.trim() || (isLink && !url.trim())}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface QueuedUpload {
  key: string;
  name: string;
  loaded: number;
  total: number;
  status: 'waiting' | 'sending' | 'done' | 'error';
  error?: string;
}

/**
 * Drop zone + batch settings (products, language) + one progress bar per file.
 * Files go one after the other; each finished one is handed to `onUploaded`.
 */
export function UploadBatch({
  target,
  defaultProducts,
  onUploaded,
}: {
  target: { section_id?: number; client_id?: number };
  defaultProducts?: ResourceProduct[];
  onUploaded: (item: ResourceItem) => void;
}) {
  const isPrivate = target.client_id != null;
  const [products, setProducts] = useState<ResourceProduct[]>(defaultProducts ?? []);
  const [language, setLanguage] = useState('');
  // Game types for the batch (Tag Hunter only); scenarios are set per file or in bulk.
  const [gameTypes, setGameTypes] = useState<string[]>([]);
  const tied = !isPrivate && gameTypes.length > 0;
  const sentProducts: ResourceProduct[] = tied ? ['playground'] : products;
  const [queue, setQueue] = useState<QueuedUpload[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const busy = queue.some((q) => q.status === 'waiting' || q.status === 'sending');
  const inputRef = useRef<HTMLInputElement>(null);

  const start = async (files: File[]) => {
    if (files.length === 0) return;
    const batch = files.map((f, i) => ({
      key: `${Date.now()}-${i}-${f.name}`,
      name: f.name,
      loaded: 0,
      total: f.size,
      status: 'waiting' as const,
    }));
    setQueue((q) => [...q.filter((x) => x.status !== 'done'), ...batch]);
    const fields: Record<string, string> = {};
    if (target.section_id) fields.section_id = String(target.section_id);
    if (target.client_id) fields.client_id = String(target.client_id);
    if (!isPrivate) fields.products = sentProducts.join(',');
    if (tied) fields.game_types = gameTypes.join(',');
    if (language) fields.language = language;
    for (let i = 0; i < files.length; i++) {
      const key = batch[i].key;
      const patch = (p: Partial<QueuedUpload>) => setQueue((q) => q.map((x) => (x.key === key ? { ...x, ...p } : x)));
      patch({ status: 'sending' });
      try {
        const item = await uploadResource(fields, files[i], (loaded, total) => patch({ loaded, total })).promise;
        patch({ status: 'done', loaded: files[i].size });
        onUploaded(item);
      } catch (e) {
        patch({ status: 'error', error: adminErrorText(e instanceof Error ? e.message : String(e)) });
      }
    }
  };

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (!busy) void start(Array.from(e.dataTransfer.files));
        }}
        className={`rounded-lg border-2 border-dashed px-4 py-3 text-sm flex items-center gap-3 flex-wrap ${
          dragOver ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-slate-50'
        }`}
      >
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-700 disabled:opacity-50"
        >
          <Upload className="w-4 h-4" />
          Ajouter des fichiers
        </button>
        <span className="text-slate-500">ou glissez-les ici.</span>
        {!isPrivate && (
          <span className="inline-flex items-center gap-2">
            <span className="text-slate-600 font-medium">Produits :</span>
            <ProductChecks value={sentProducts} onChange={setProducts} disabled={tied} />
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span className="text-slate-600 font-medium">Langue :</span>
          <LanguageSelect value={language} onChange={setLanguage} />
        </span>
        {!isPrivate && (
          <span className="inline-flex items-center gap-2" title="Le fichier apparaît aussi sur la page de chaque scénario de ces types de jeu (Tag Hunter seul)">
            <span className="text-slate-600 font-medium">Types de jeu :</span>
            <GameTypeChecks value={gameTypes} onChange={setGameTypes} />
          </span>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            void start(files);
          }}
        />
      </div>
      {queue.length > 0 && (
        <ul className="space-y-1">
          {queue.map((q) => {
            const pct = q.total ? Math.round((q.loaded / q.total) * 100) : 0;
            return (
              <li key={q.key} className="text-xs flex items-center gap-2">
                <span className="w-56 truncate text-slate-700">{q.name}</span>
                <span className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <span
                    className={`block h-full ${q.status === 'error' ? 'bg-rose-400' : q.status === 'done' ? 'bg-emerald-500' : 'bg-indigo-500'}`}
                    style={{ width: `${q.status === 'done' ? 100 : pct}%` }}
                  />
                </span>
                <span className="w-40 text-right text-slate-500">
                  {q.status === 'error'
                    ? q.error
                    : q.status === 'done'
                      ? 'Envoyé'
                      : q.status === 'waiting'
                        ? 'En attente'
                        : `${pct} %`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** The items of a section (or a private space) with their admin actions. */
export function AdminItemList({
  items,
  onEdit,
  onChanged,
  onDeleted,
  selected,
  onSelect,
}: {
  items: ResourceItem[];
  onEdit: (item: ResourceItem) => void;
  onChanged: (item: ResourceItem) => void;
  onDeleted: (id: number) => void;
  /** Bulk selection (admin Ressources page); without it, no checkboxes. */
  selected?: Set<number>;
  onSelect?: (ids: number[], on: boolean) => void;
}) {
  const token = currentToken();
  const [replacing, setReplacing] = useState<number | null>(null);
  const [replacePct, setReplacePct] = useState(0);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<number | null>(null);

  if (items.length === 0) return <p className="text-sm text-slate-400 px-1 py-2">Aucun fichier.</p>;

  const remove = async (item: ResourceItem) => {
    if (!confirm(`Supprimer « ${item.title} » ? Les licenciés ne le verront plus.`)) return;
    try {
      await resourcesApi.deleteItem(item.id);
      onDeleted(item.id);
    } catch (e) {
      alert(adminErrorText(e instanceof Error ? e.message : String(e)));
    }
  };

  const replace = async (file: File) => {
    const id = replaceTarget.current;
    if (!id) return;
    setReplacing(id);
    setReplacePct(0);
    try {
      const item = await uploadResource({ id: String(id) }, file, (l, t) => setReplacePct(t ? Math.round((l / t) * 100) : 0), 'replace').promise;
      onChanged(item);
    } catch (e) {
      alert(adminErrorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setReplacing(null);
    }
  };

  const iconBtn = 'p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100';
  return (
    <>
      <input
        ref={replaceInput}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void replace(f);
        }}
      />
      <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
        {selected && onSelect && items.length > 1 && (
          <li className="px-3 py-1.5 bg-slate-50">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={items.every((it) => selected.has(it.id))}
                onChange={(e) => onSelect(items.map((it) => it.id), e.target.checked)}
              />
              Tout cocher ({items.length})
            </label>
          </li>
        )}
        {items.map((it) => (
          <li key={it.id} className={`flex items-center justify-between gap-3 px-3 py-2 ${selected?.has(it.id) ? 'bg-indigo-50' : 'bg-white'}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              {selected && onSelect && (
                <input
                  type="checkbox"
                  checked={selected.has(it.id)}
                  onChange={(e) => onSelect([it.id], e.target.checked)}
                  aria-label={`Sélectionner « ${it.title} »`}
                  className="flex-shrink-0"
                />
              )}
              {it.kind === 'link' ? <Link2 className="w-4 h-4 text-slate-400 flex-shrink-0" /> : <FileText className="w-4 h-4 text-slate-400 flex-shrink-0" />}
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-800 flex items-center gap-1.5 flex-wrap">
                  <span className="truncate">{it.title}</span>
                  {it.is_new && <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-semibold uppercase">Nouveau</span>}
                  {it.section_id != null && (it.products ?? []).length === 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">Tous les licenciés</span>
                  )}
                  {(it.products ?? []).map((p) => (
                    <span key={p} className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[11px] font-medium">
                      {PRODUCT_LABEL[p]}
                    </span>
                  ))}
                  <TiesChips item={it} />
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px] font-semibold uppercase">
                    {it.language || 'toutes langues'}
                  </span>
                </p>
                <p className="text-xs text-slate-400 truncate">
                  {it.description ? `${it.description} · ` : ''}
                  {it.kind === 'link' ? it.url : `${it.original_name ?? ''} · ${formatBytes(it.file_size)}`}
                  {replacing === it.id ? ` · remplacement ${replacePct} %` : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-0.5 flex-shrink-0">
              {it.kind === 'link' && it.url ? (
                <a href={it.url} target="_blank" rel="noopener noreferrer" className={iconBtn} title="Ouvrir le lien">
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <>
                  {canPreviewFile(it.mime_type, it.original_name) && (
                    <a href={resourceFileUrl(it.id, token, true)} target="_blank" rel="noopener noreferrer" className={iconBtn} title="Ouvrir sans télécharger">
                      <Eye className="w-4 h-4" />
                    </a>
                  )}
                  <a href={resourceFileUrl(it.id, token)} className={iconBtn} title="Télécharger">
                    <Download className="w-4 h-4" />
                  </a>
                  <button
                    onClick={() => {
                      replaceTarget.current = it.id;
                      replaceInput.current?.click();
                    }}
                    disabled={replacing !== null}
                    className={iconBtn}
                    title="Remplacer le fichier (garde le titre, les produits et la langue ; repasse en « Nouveau »)"
                  >
                    {replacing === it.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  </button>
                </>
              )}
              <button onClick={() => onEdit(it)} className={iconBtn} title="Modifier">
                <Pencil className="w-4 h-4" />
              </button>
              <button onClick={() => void remove(it)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Supprimer">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
