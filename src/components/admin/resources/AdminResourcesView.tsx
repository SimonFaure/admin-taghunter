// D-063 Ressources (admin): sections of files and links for the licensees,
// replacing the licensee Dropbox. Private files are managed on each licensee's
// page (ClientPrivateResourcesCard). Memory: project_licensee_resources_d063.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Eye, FolderPlus, GripVertical, Link2, Loader2, Pencil,
  Trash2, X,
} from 'lucide-react';
import { clientApi } from '../../../lib/clientApi';
import type { Client } from '../../../types/client';
import {
  PRODUCT_LABEL, adminErrorText, isTied, resourcesApi, sectionChildren, sectionDescendants, sectionOptions,
  type ResourceItem, type ResourceProduct, type ResourceSection, type ResourceTies, type ResourcesView,
} from '../../../lib/resourcesApi';
import { ResourceViewer } from '../../resources/ResourceViewer';
import { AdminItemList, ItemEditorModal, LanguageSelect, ProductChecks, TiesPicker, UploadBatch } from './adminResourceParts';

function SectionModal({
  section,
  parentId: initialParent,
  sections,
  onClose,
  onSaved,
}: {
  section: ResourceSection | null;
  /** For a new section: the section it goes in (null = top level). */
  parentId: number | null;
  sections: ResourceSection[];
  onClose: () => void;
  onSaved: (s: ResourceSection) => void;
}) {
  const [name, setName] = useState(section?.name ?? '');
  const [parentId, setParentId] = useState<number | null>(section ? section.parent_id : initialParent);
  // A section cannot go inside itself or inside one of its own sub-sections.
  const parentChoices = useMemo(() => {
    const banned = section ? sectionDescendants(sections, section.id).add(section.id) : new Set<number>();
    return sectionOptions(sections).filter(({ section: s }) => !banned.has(s.id));
  }, [section, sections]);
  const [en, setEn] = useState(section?.name_i18n.en ?? '');
  const [es, setEs] = useState(section?.name_i18n.es ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-sm';

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { section: saved } = await resourcesApi.saveSection({ id: section?.id, name, name_i18n: { en, es }, parent_id: parentId });
      onSaved(saved);
    } catch (e) {
      setError(adminErrorText(e instanceof Error ? e.message : String(e)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {section ? 'Modifier la rubrique' : parentId !== null ? 'Nouvelle sous-rubrique' : 'Nouvelle rubrique'}
          </h3>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Nom (français)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Fonds d'écran" className={field} autoFocus />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Nom en anglais (facultatif)</span>
          <input value={en} onChange={(e) => setEn(e.target.value)} placeholder="Wallpapers" className={field} />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Nom en espagnol (facultatif)</span>
          <input value={es} onChange={(e) => setEs(e.target.value)} placeholder="Fondos de pantalla" className={field} />
        </label>
        <p className="text-xs text-slate-500">Sans traduction, les licenciés anglais et espagnols voient le nom français.</p>
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Rubrique parente</span>
          <select
            value={parentId ?? ''}
            onChange={(e) => setParentId(e.target.value === '' ? null : Number(e.target.value))}
            className={field}
          >
            <option value="">Aucune (rubrique principale)</option>
            {parentChoices.map(({ section: s, label }) => (
              <option key={s.id} value={s.id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100">
            Annuler
          </button>
          <button
            onClick={() => void save()}
            disabled={saving || !name.trim()}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Products of the file most recently added to the section: the batch default. */
function lastProducts(section: ResourceSection): ResourceProduct[] {
  const newest = [...section.items].sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0];
  return newest?.products ?? [];
}

export function AdminResourcesView() {
  const [sections, setSections] = useState<ResourceSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sectionModal, setSectionModal] = useState<{ section: ResourceSection | null; parentId: number | null } | null>(null);
  const [itemModal, setItemModal] = useState<{ item: ResourceItem | null; sectionId: number } | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  // Sections are collapsed by default; these are the open ones (this visit only).
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  // Bulk edit: the ticked items, and the values to apply to them.
  const [selected, setSelected] = useState<Set<number>>(() => new Set());
  const [bulkProducts, setBulkProducts] = useState<ResourceProduct[]>([]);
  const [bulkLanguage, setBulkLanguage] = useState('');
  const [bulkSection, setBulkSection] = useState<number | ''>('');
  const [bulkBusy, setBulkBusy] = useState(false);
  // "Types de jeu et scénarios…" dialog of the bulk bar.
  const [bulkTies, setBulkTies] = useState<ResourceTies | null>(null);

  // "Voir comme…"
  const [clients, setClients] = useState<Client[]>([]);
  const [previewId, setPreviewId] = useState<number | ''>('');
  const [preview, setPreview] = useState<ResourcesView | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setSections((await resourcesApi.adminList()).sections);
    } catch (e) {
      setError(adminErrorText(e instanceof Error ? e.message : String(e)));
    }
  }, []);

  useEffect(() => {
    void load();
    void clientApi.getClients().then((r) => setClients((r.data ?? []).slice().sort((a, b) => (a.name || '').localeCompare(b.name || ''))));
  }, [load]);

  useEffect(() => {
    if (previewId === '') {
      setPreview(null);
      return;
    }
    let alive = true;
    setPreviewLoading(true);
    resourcesApi
      .previewAs(previewId)
      .then((v) => alive && setPreview(v))
      .catch((e) => alive && setError(adminErrorText(e instanceof Error ? e.message : String(e))))
      .finally(() => alive && setPreviewLoading(false));
    return () => {
      alive = false;
    };
  }, [previewId]);

  const patchSection = (id: number, fn: (s: ResourceSection) => ResourceSection) =>
    setSections((all) => (all ? all.map((s) => (s.id === id ? fn(s) : s)) : all));

  const upsertItems = (items: ResourceItem[]) =>
    setSections((all) => {
      if (!all) return all;
      // Remove them everywhere (they may have moved section), then add each to its section.
      const ids = new Set(items.map((i) => i.id));
      return all.map((s) => {
        const mine = items.filter((i) => i.section_id === s.id);
        const kept = s.items.filter((i) => !ids.has(i.id));
        return mine.length || kept.length !== s.items.length
          ? { ...s, items: [...kept, ...mine].sort((a, b) => a.title.localeCompare(b.title, 'fr')) }
          : s;
      });
    });
  const upsertItem = (item: ResourceItem) => upsertItems([item]);

  const toggleOpen = (id: number) =>
    setOpen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  /** Open a section and every section above it. */
  const reveal = (id: number | null, all: ResourceSection[]) =>
    setOpen((o) => {
      const n = new Set(o);
      for (let cur = id, guard = 0; cur !== null && guard < 100; guard++) {
        n.add(cur);
        cur = all.find((x) => x.id === cur)?.parent_id ?? null;
      }
      return n;
    });

  const select = (ids: number[], on: boolean) =>
    setSelected((cur) => {
      const n = new Set(cur);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  /** Runs a bulk change; false (after an alert) when it failed. */
  const runBulk = async (fn: () => Promise<void>): Promise<boolean> => {
    setBulkBusy(true);
    try {
      await fn();
      return true;
    } catch (e) {
      alert(adminErrorText(e instanceof Error ? e.message : String(e)));
      return false;
    } finally {
      setBulkBusy(false);
    }
  };
  const bulkApply = (change: { products?: ResourceProduct[]; language?: string | null; section_id?: number } & Partial<ResourceTies>) =>
    runBulk(async () => {
      const { items } = await resourcesApi.bulkUpdate({ ids: [...selected], ...change });
      upsertItems(items);
      if (change.section_id !== undefined && sections) reveal(change.section_id, sections);
    });
  const bulkDelete = () => {
    const n = selected.size;
    if (!confirm(`Supprimer ${n > 1 ? `les ${n} éléments sélectionnés` : "l'élément sélectionné"} ? Les licenciés ne les verront plus.`)) return;
    void runBulk(async () => {
      const ids = new Set(selected);
      await resourcesApi.bulkDelete([...ids]);
      setSections((all) => (all ? all.map((s) => ({ ...s, items: s.items.filter((i) => !ids.has(i.id)) })) : all));
      setSelected(new Set());
    });
  };

  const removeSection = async (s: ResourceSection) => {
    if (!confirm(`Supprimer la rubrique « ${s.name} » ?`)) return;
    try {
      await resourcesApi.deleteSection(s.id);
      setSections((all) => (all ? all.filter((x) => x.id !== s.id) : all));
    } catch (e) {
      alert(adminErrorText(e instanceof Error ? e.message : String(e)));
    }
  };

  const children = useMemo(() => sectionChildren(sections ?? []), [sections]);
  const parentOf = (id: number) => sections?.find((s) => s.id === id)?.parent_id ?? null;
  // Drag reorders the sections that share a parent; it does not move a section into another one.
  const canDropOn = (targetId: number) => dragId !== null && dragId !== targetId && parentOf(dragId) === parentOf(targetId);

  const dropOn = async (targetId: number) => {
    if (!sections || dragId === null || !canDropOn(targetId)) return;
    const siblings = children.get(parentOf(targetId)) ?? [];
    const order = siblings.map((s) => s.id).filter((id) => id !== dragId);
    order.splice(order.indexOf(targetId), 0, dragId);
    const previous = sections;
    setSections(sections.map((s) => (order.includes(s.id) ? { ...s, sort_order: order.indexOf(s.id) + 1 } : s)));
    setDragId(null);
    try {
      await resourcesApi.reorderSections(order);
    } catch (e) {
      setSections(previous);
      alert(adminErrorText(e instanceof Error ? e.message : String(e)));
    }
  };

  // One section with its files, then its sub-sections inside it (any depth).
  const renderSection = (s: ResourceSection, depth: number): JSX.Element => {
    const subs = children.get(s.id) ?? [];
    const locked = s.items.length > 0 || subs.length > 0;
    const isOpen = open.has(s.id);
    const Chevron = isOpen ? ChevronDown : ChevronRight;
    const dropTarget = canDropOn(s.id);
    const box =
      depth === 0
        ? `bg-white border rounded-xl p-4 space-y-3 ${dropTarget ? 'border-indigo-300' : 'border-slate-200'}`
        : `border-l-2 pl-4 pt-2 space-y-3 ${dropTarget ? 'border-indigo-300' : 'border-slate-200'}`;
    const picked = s.items.filter((i) => selected.has(i.id)).length;
    return (
      <section
        key={s.id}
        onDragOver={(e) => {
          e.stopPropagation();
          if (dropTarget) e.preventDefault();
        }}
        onDrop={(e) => {
          e.stopPropagation();
          void dropOn(s.id);
        }}
        className={box}
      >
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <span
              draggable
              onDragStart={(e) => {
                e.stopPropagation();
                setDragId(s.id);
              }}
              onDragEnd={() => setDragId(null)}
              className="cursor-grab text-slate-400 hover:text-slate-700"
              title="Glisser pour réordonner"
            >
              <GripVertical className="w-4 h-4" />
            </span>
            <button
              onClick={() => toggleOpen(s.id)}
              className="inline-flex items-center gap-1 text-left hover:text-indigo-700"
              aria-expanded={isOpen}
              title={isOpen ? 'Replier' : 'Déplier'}
            >
              <Chevron className="w-4 h-4 text-slate-400" />
              <h3 className={depth === 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-800'}>{s.name}</h3>
            </button>
            {(s.name_i18n.en || s.name_i18n.es) && (
              <span className="text-xs text-slate-400">
                {[s.name_i18n.en && `EN : ${s.name_i18n.en}`, s.name_i18n.es && `ES : ${s.name_i18n.es}`].filter(Boolean).join(' · ')}
              </span>
            )}
            <span className="text-xs text-slate-400">
              ({s.items.length}
              {subs.length > 0 ? ` · ${subs.length} sous-rubrique${subs.length > 1 ? 's' : ''}` : ''})
            </span>
            {picked > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-[11px] font-medium">
                {picked} sélectionné{picked > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setSectionModal({ section: null, parentId: s.id })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
              title="Ajouter une sous-rubrique dans cette rubrique"
            >
              <FolderPlus className="w-4 h-4" />
              Sous-rubrique
            </button>
            <button
              onClick={() => setItemModal({ item: null, sectionId: s.id })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
            >
              <Link2 className="w-4 h-4" />
              Ajouter un lien
            </button>
            <button
              onClick={() => setSectionModal({ section: s, parentId: s.parent_id })}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              title="Renommer ou déplacer"
            >
              <Pencil className="w-4 h-4" />
            </button>
            <button
              onClick={() => void removeSection(s)}
              disabled={locked}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
              title={
                s.items.length > 0
                  ? 'Videz la rubrique avant de la supprimer'
                  : subs.length > 0
                    ? 'Déplacez ou supprimez ses sous-rubriques avant de la supprimer'
                    : 'Supprimer la rubrique'
              }
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
        {isOpen && (
          <>
            <UploadBatch target={{ section_id: s.id }} defaultProducts={lastProducts(s)} onUploaded={upsertItem} />
            <AdminItemList
              items={s.items}
              onEdit={(item) => setItemModal({ item, sectionId: s.id })}
              onChanged={upsertItem}
              onDeleted={(id) => {
                patchSection(s.id, (x) => ({ ...x, items: x.items.filter((i) => i.id !== id) }));
                select([id], false);
              }}
              selected={selected}
              onSelect={select}
            />
            {subs.map((sub) => renderSection(sub, depth + 1))}
          </>
        )}
      </section>
    );
  };

  const previewClient = useMemo(() => clients.find((c) => c.id === previewId), [clients, previewId]);
  const totalItems = sections?.reduce((n, s) => n + s.items.length, 0) ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <p className="text-slate-600 max-w-3xl text-sm">
            Fichiers et liens que les licenciés retrouvent dans « Mes ressources » (remplace la Dropbox licenciés).
            Chaque fichier porte ses produits : Tag Hunter, GO, SPOT. Un licencié le voit s'il a l'un de ces produits,
            activé et avec une facturation dans le délai de grâce. Sans produit coché, le fichier est pour tous les
            licenciés qui ont au moins un produit actif. Les kits de communication par scénario se
            déposent sur la page du scénario (rubrique du fichier), les fichiers personnalisés sur la fiche du licencié.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-slate-500" />
          <select
            value={previewId}
            onChange={(e) => setPreviewId(e.target.value === '' ? '' : Number(e.target.value))}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">Voir comme… (choisir un licencié)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || c.email}
                {c.company ? ` (${c.company})` : ''}
              </option>
            ))}
          </select>
          {previewId === '' && (
            <button
              onClick={() => setSectionModal({ section: null, parentId: null })}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-700"
            >
              <FolderPlus className="w-4 h-4" />
              Nouvelle rubrique
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-lg flex items-center gap-2 text-sm">
          <AlertCircle className="w-5 h-5" />
          {error}
        </div>
      )}

      {previewId !== '' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3">
            <div className="text-sm text-indigo-900">
              <strong>Aperçu :</strong> ce que voit {previewClient?.name || 'ce licencié'} dans « Mes ressources ». Les
              éléments grisés lui sont cachés, avec la raison.
              {preview && (
                <span className="ml-2 inline-flex gap-1.5 flex-wrap align-middle">
                  {(Object.keys(PRODUCT_LABEL) as ResourceProduct[]).map((p) => {
                    const st = preview.products[p];
                    const cls = st.active
                      ? 'bg-emerald-100 text-emerald-800'
                      : st.reason === 'billing'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-500';
                    const txt = st.active ? 'actif' : st.reason === 'billing' ? 'facturation en retard' : 'non activé';
                    return (
                      <span key={p} className={`px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
                        {PRODUCT_LABEL[p]} : {txt}
                      </span>
                    );
                  })}
                  <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-white text-slate-600">
                    langue : {preview.language.toUpperCase()}
                  </span>
                </span>
              )}
            </div>
            <button onClick={() => setPreviewId('')} className="text-sm text-indigo-700 underline">
              Quitter l'aperçu
            </button>
          </div>
          {previewLoading || !preview ? (
            <div className="flex items-center gap-2 text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
            </div>
          ) : (
            <ResourceViewer view={preview} preview />
          )}
        </div>
      ) : !sections ? (
        !error && (
          <div className="flex items-center gap-2 text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin" /> Chargement…
          </div>
        )
      ) : sections.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500">
          Aucune rubrique. Créez-en une (par exemple « Fonds d'écran »), puis déposez-y les fichiers.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-slate-500">
              {sections.length} rubrique{sections.length > 1 ? 's' : ''}, {totalItems} élément{totalItems > 1 ? 's' : ''}.
              Cliquez sur une rubrique pour la déplier. Glissez-la par sa poignée pour changer l'ordre parmi celles du
              même niveau. Cochez des fichiers pour les modifier ensemble.
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setOpen(new Set(sections.map((s) => s.id)))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
              >
                <ChevronsUpDown className="w-3.5 h-3.5" />
                Tout déplier
              </button>
              <button
                onClick={() => setOpen(new Set())}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs text-slate-600 hover:bg-slate-100"
              >
                <ChevronsDownUp className="w-3.5 h-3.5" />
                Tout replier
              </button>
            </div>
          </div>
          {selected.size > 0 && (
            <div className="sticky top-0 z-20 bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-3 space-y-2 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <strong className="text-sm text-indigo-900">
                  {selected.size} élément{selected.size > 1 ? 's' : ''} sélectionné{selected.size > 1 ? 's' : ''}
                </strong>
                <div className="flex items-center gap-2">
                  {bulkBusy && <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />}
                  <button onClick={() => setSelected(new Set())} className="text-sm text-indigo-700 underline">
                    Désélectionner
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-x-6 gap-y-2 flex-wrap text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="font-medium text-slate-700">Produits :</span>
                  <ProductChecks value={bulkProducts} onChange={setBulkProducts} />
                  <button
                    disabled={bulkBusy}
                    onClick={() => void bulkApply({ products: bulkProducts })}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Appliquer
                  </button>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="font-medium text-slate-700">Langue :</span>
                  <LanguageSelect value={bulkLanguage} onChange={setBulkLanguage} />
                  <button
                    disabled={bulkBusy}
                    onClick={() => void bulkApply({ language: bulkLanguage || null })}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Appliquer
                  </button>
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="font-medium text-slate-700">Déplacer vers :</span>
                  <select
                    value={bulkSection}
                    onChange={(e) => setBulkSection(e.target.value === '' ? '' : Number(e.target.value))}
                    className="px-2 py-1.5 border border-slate-300 rounded-lg text-sm max-w-xs"
                  >
                    <option value="">Choisir une rubrique…</option>
                    {sectionOptions(sections).map(({ section: o, label }) => (
                      <option key={o.id} value={o.id}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <button
                    disabled={bulkBusy || bulkSection === ''}
                    onClick={() => bulkSection !== '' && void bulkApply({ section_id: bulkSection })}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Déplacer
                  </button>
                </span>
                <button
                  disabled={bulkBusy}
                  onClick={() => setBulkTies({ game_types: [], scenario_ids: [] })}
                  className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  title="Lier à des types de jeu ou à des scénarios (Tag Hunter seul)"
                >
                  Types de jeu et scénarios…
                </button>
                <button
                  disabled={bulkBusy}
                  onClick={bulkDelete}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" />
                  Supprimer
                </button>
              </div>
            </div>
          )}
          {(children.get(null) ?? []).map((s) => renderSection(s, 0))}
        </div>
      )}

      {sectionModal && (
        <SectionModal
          section={sectionModal.section}
          parentId={sectionModal.parentId}
          sections={sections ?? []}
          onClose={() => setSectionModal(null)}
          onSaved={(saved) => {
            const all = sections ?? [];
            const exists = all.some((s) => s.id === saved.id);
            const next = exists ? all.map((s) => (s.id === saved.id ? { ...s, ...saved, items: s.items } : s)) : [...all, { ...saved, items: [] }];
            setSections(next);
            // Show where it now is: its parents open, and a new section open too.
            reveal(exists ? saved.parent_id : saved.id, next);
            setSectionModal(null);
          }}
        />
      )}
      {bulkTies && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setBulkTies(null)}>
          <div className="bg-white rounded-xl shadow-xl w-full max-w-lg p-6 space-y-4 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                Types de jeu et scénarios de {selected.size} élément{selected.size > 1 ? 's' : ''}
              </h3>
              <button onClick={() => setBulkTies(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <TiesPicker value={bulkTies} onChange={setBulkTies} />
            <p className="text-xs text-slate-500">
              Remplace les liaisons des éléments sélectionnés.{' '}
              {isTied(bulkTies) ? 'Leurs produits passent à Tag Hunter seul.' : 'Sans rien choisir, leurs liaisons sont retirées (produits inchangés).'}
            </p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setBulkTies(null)} className="px-4 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-100">
                Annuler
              </button>
              <button
                disabled={bulkBusy}
                onClick={() => {
                  const t = bulkTies;
                  void bulkApply(isTied(t) ? { ...t, products: ['playground'] } : t).then((ok) => ok && setBulkTies(null));
                }}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Appliquer
              </button>
            </div>
          </div>
        </div>
      )}
      {itemModal && (
        <ItemEditorModal
          item={itemModal.item}
          target={{ section_id: itemModal.sectionId }}
          sections={sections ?? []}
          onClose={() => setItemModal(null)}
          onSaved={(item) => {
            upsertItem(item);
            setItemModal(null);
          }}
        />
      )}
    </div>
  );
}
