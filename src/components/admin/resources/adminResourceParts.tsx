// D-063 Ressources, admin building blocks (French only, like the rest of the
// admin): item list, edit / link dialog, multi-file upload with progress.
// Used by AdminResourcesView (general sections) and ClientPrivateResourcesCard.
import { useRef, useState } from 'react';
import {
  Download, Eye, ExternalLink, FileText, Link2, Loader2, Pencil, RefreshCw, Trash2, Upload, X,
} from 'lucide-react';
import { canPreviewFile } from '../../../lib/filePreview';
import {
  PRODUCT_LABEL, RESOURCE_LANGS, RESOURCE_PRODUCTS, adminErrorText, currentToken, formatBytes, resourceFileUrl, resourcesApi,
  sectionOptions, uploadResource, type ResourceItem, type ResourceProduct, type ResourceSection,
} from '../../../lib/resourcesApi';

export function ProductChecks({
  value,
  onChange,
}: {
  value: ResourceProduct[];
  onChange: (v: ResourceProduct[]) => void;
}) {
  return (
    <div className="flex items-center gap-3 flex-wrap">
      {RESOURCE_PRODUCTS.map(({ id, label }) => {
        const checked = value.includes(id);
        return (
          <label key={id} className="inline-flex items-center gap-1.5 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) =>
                onChange(RESOURCE_PRODUCTS.map((p) => p.id).filter((p) => (p === id ? e.target.checked : value.includes(p))))
              }
            />
            {label}
          </label>
        );
      })}
      {value.length === 0 && <span className="text-xs text-slate-500">aucun coché : tous les licenciés</span>}
    </div>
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
            ...(isPrivate ? {} : { products }),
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
            ...(isPrivate ? {} : { products, section_id: sectionId }),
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
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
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
            <ProductChecks value={products} onChange={setProducts} />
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
                {sectionOptions(sections).map(({ section: s, depth }) => (
                  <option key={s.id} value={s.id}>
                    {'\u00a0\u00a0\u00a0'.repeat(depth)}
                    {depth > 0 ? '└ ' : ''}
                    {s.name}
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
    if (!isPrivate) fields.products = products.join(',');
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
            <ProductChecks value={products} onChange={setProducts} />
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span className="text-slate-600 font-medium">Langue :</span>
          <LanguageSelect value={language} onChange={setLanguage} />
        </span>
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
}: {
  items: ResourceItem[];
  onEdit: (item: ResourceItem) => void;
  onChanged: (item: ResourceItem) => void;
  onDeleted: (id: number) => void;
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
        {items.map((it) => (
          <li key={it.id} className="flex items-center justify-between gap-3 px-3 py-2 bg-white">
            <div className="flex items-center gap-2.5 min-w-0">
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
