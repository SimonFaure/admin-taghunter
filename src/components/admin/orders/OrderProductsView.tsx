import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, ImageOff, ImagePlus, Mail, Pencil, Plus, Save, Trash2, Users, X } from 'lucide-react';
import { ordersApi, OrdersApiError, type OrdersAccessSettings } from '../../../lib/ordersApi';
import { OrdersAccessModal } from './OrdersAccessModal';
import { centsToInput, formatMoney, mediaUrl, parseEuros, pickText } from '../../../lib/ordersFormat';
import type { I18nText, OrderApp, OrderCategory, OrderGameType, OrderImage, OrderLang, OrderProduct } from '../../../types/orders';
import { OrderMarkdown } from '../../orders/OrderMarkdown';
import { StockNotice } from './StockNotice';

// Admin > Commandes > Produits: catalogue, categories and notification emails.
// Memory: project_studio_commandes_equipment_orders.

const LANGS: OrderLang[] = ['fr', 'en', 'es'];
const APPS: { id: OrderApp; label: string }[] = [
  { id: 'playground', label: 'Playground' },
  { id: 'go', label: 'GO' },
  { id: 'spot', label: 'Spot' },
];
const emptyI18n = (): I18nText => ({ fr: null, en: null, es: null });

/** "12,00 €", or "4,00 € – 7,00 €" across variants; "-" when nothing is priced. */
function priceRange(p: OrderProduct, f: 'sale_price_cents' | 'rent_price_cents_per_day') {
  const prices = (p.variants.length ? p.variants.map((v) => v[f]) : [p[f]]).filter((x): x is number => x != null);
  if (!prices.length) return <span className="text-rose-500">pas de prix</span>;
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? formatMoney(lo, 'fr') : `${formatMoney(lo, 'fr')} – ${formatMoney(hi, 'fr')}`;
}

/** " (jeu : 25,00 €)" when a full-set price is typed in (product without variants). */
function setPriceNote(p: OrderProduct): string {
  if (!p.set_size || p.variants.length) return '';
  const parts = [
    p.sale_enabled && p.sale_set_price_cents != null ? formatMoney(p.sale_set_price_cents, 'fr') : null,
    p.rent_enabled && p.rent_set_price_cents_per_day != null ? `${formatMoney(p.rent_set_price_cents_per_day, 'fr')}/jour` : null,
  ].filter(Boolean);
  return parts.length ? ` (jeu : ${parts.join(' · ')})` : '';
}

type VariantDraft = {
  key: string; id?: number; label: I18nText; sku: string; sale: string; rent: string;
  /** Full-set prices (product with set_size); empty = set size × the piece price. */
  saleSet: string; rentSet: string; image: OrderImage | null;
};
const inputCls = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm';

export function OrderProductsView() {
  const [products, setProducts] = useState<OrderProduct[]>([]);
  const [categories, setCategories] = useState<OrderCategory[]>([]);
  const [gameTypes, setGameTypes] = useState<OrderGameType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<OrderProduct | 'new' | null>(null);
  const [access, setAccess] = useState<OrdersAccessSettings | null>(null);
  const [accessOpen, setAccessOpen] = useState(false);

  useEffect(() => {
    ordersApi.access().then((r) => setAccess({ all: r.all, client_ids: r.client_ids })).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await ordersApi.adminProducts();
      setProducts(r.products);
      setCategories(r.categories);
      setGameTypes(r.game_types);
      setError(null);
    } catch (e) {
      setError(e instanceof OrdersApiError && e.message === 'orders_unavailable'
        ? 'Tables des commandes absentes : exécutez backend/database/add_orders_equipment.sql.'
        : 'Impossible de charger les produits.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const catName = (id: number | null) => (id == null ? '-' : pickText(categories.find((c) => c.id === id)?.name_i18n, 'fr') || '-');

  const typeName = (code: string) => gameTypes.find((g) => g.code === code)?.name ?? code;

  const sorted = useMemo(
    () => [...products].sort((a, b) => a.sort_order - b.sort_order || pickText(a.name_i18n, 'fr').localeCompare(pickText(b.name_i18n, 'fr'))),
    [products],
  );

  const toggleVisible = async (p: OrderProduct) => {
    const saved = await ordersApi.productSave({ ...p, visible: !p.visible });
    setProducts((list) => list.map((x) => (x.id === saved.id ? saved : x)));
  };

  const remove = async (p: OrderProduct) => {
    if (!window.confirm(`Supprimer « ${pickText(p.name_i18n, 'fr')} » ? Les demandes passées conservent leur copie du nom et du prix.`)) return;
    await ordersApi.productDelete(p.id);
    setProducts((list) => list.filter((x) => x.id !== p.id));
  };

  if (loading) return <div className="flex justify-center py-16"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-slate-900" /></div>;
  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800">{error}</div>;

  return (
    <div className="space-y-6">
      <StockNotice />

      <div className="bg-white rounded-xl border border-slate-200">
        <div className="flex items-center justify-between p-4 border-b border-slate-200">
          <div>
            <h3 className="font-semibold text-slate-900">Produits</h3>
            <p className="text-xs text-slate-500">Prix en EUR HT. Un licencié voit un produit si l&apos;une de ses applis cochées est activée pour lui (aucune cochée = tout le monde).</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setAccessOpen(true)}
              title="Choisir les licenciés autorisés à commander"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
            >
              <Users className="w-4 h-4" />Accès licenciés
              {access && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${access.all ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {access.all ? 'Tous' : `${access.client_ids.length} seulement`}
                </span>
              )}
            </button>
            <button type="button" onClick={() => setEditing('new')} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-slate-900 text-white text-sm">
              <Plus className="w-4 h-4" />Nouveau produit
            </button>
          </div>
        </div>
        {sorted.length === 0 ? (
          <p className="p-8 text-center text-slate-500 text-sm">Aucun produit pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-2 font-medium" />
                  <th className="px-4 py-2 font-medium">Nom</th>
                  <th className="px-4 py-2 font-medium">Catégorie</th>
                  <th className="px-4 py-2 font-medium text-right">Vente</th>
                  <th className="px-4 py-2 font-medium text-right">Location / jour</th>
                  <th className="px-4 py-2 font-medium">Applis</th>
                  <th className="px-4 py-2 font-medium text-right">Ordre</th>
                  <th className="px-4 py-2 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((p) => (
                  <tr key={p.id} className={p.visible ? '' : 'opacity-50'}>
                    <td className="px-4 py-2">
                      <div className="w-12 h-12 rounded bg-slate-100 overflow-hidden flex items-center justify-center">
                        {p.images[0] ? <img src={mediaUrl(p.images[0].url)} alt="" className="w-full h-full object-cover" /> : <ImageOff className="w-4 h-4 text-slate-400" />}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <button type="button" onClick={() => setEditing(p)} className="font-medium text-slate-900 hover:underline text-left">{pickText(p.name_i18n, 'fr')}</button>
                      {p.sku && <span className="block text-xs text-slate-400">{p.sku}</span>}
                      <span className="block text-xs text-slate-400">
                        {LANGS.filter((l) => p.name_i18n[l]).map((l) => l.toUpperCase()).join(' · ')}
                        {p.variants.length > 0 && ` · ${p.variants.length} ${p.variants.length > 1 ? 'variantes' : 'variante'}`}
                        {p.scenario_choice && ` · demande le scénario${p.scenario_types.length ? ` (${p.scenario_types.map(typeName).join(', ')} uniquement)` : ''}`}
                        {p.set_size && ` · jeu de ${p.set_size} ou au détail${setPriceNote(p)}`}
                        {p.scenario_page && ' · page du scénario'}
                        {p.unowned_page && ' · scénarios non achetés'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-slate-600">{catName(p.category_id)}</td>
                    <td className="px-4 py-2 text-right">{p.sale_enabled ? priceRange(p, 'sale_price_cents') : <span className="text-slate-300">-</span>}</td>
                    <td className="px-4 py-2 text-right">{p.rent_enabled ? priceRange(p, 'rent_price_cents_per_day') : <span className="text-slate-300">-</span>}</td>
                    <td className="px-4 py-2">
                      {p.apps.length === 0 ? <span className="text-xs text-slate-500">Toutes</span> : (
                        <div className="flex flex-wrap gap-1">
                          {p.apps.map((a) => <span key={a} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{APPS.find((x) => x.id === a)?.label}</span>)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right text-slate-600">{p.sort_order}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-end gap-2 text-slate-500">
                        <button type="button" title={p.visible ? 'Visible - cliquez pour masquer' : 'Masqué - cliquez pour afficher'} onClick={() => void toggleVisible(p)} className="hover:text-slate-900">
                          {p.visible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                        <button type="button" title="Modifier" onClick={() => setEditing(p)} className="hover:text-slate-900"><Pencil className="w-4 h-4" /></button>
                        <button type="button" title="Supprimer" onClick={() => void remove(p)} className="hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        <CategoriesCard categories={categories} onChange={setCategories} />
        <NotifyEmailsCard />
      </div>

      {accessOpen && (
        <OrdersAccessModal
          onClose={() => setAccessOpen(false)}
          onSaved={(s) => {
            setAccess(s);
            setAccessOpen(false);
          }}
        />
      )}

      {editing && (
        <ProductEditor
          product={editing === 'new' ? null : editing}
          categories={categories}
          gameTypes={gameTypes}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setProducts((list) => (list.some((x) => x.id === saved.id) ? list.map((x) => (x.id === saved.id ? saved : x)) : [...list, saved]));
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function LangTabs({ value, onChange, filled }: { value: OrderLang; onChange: (l: OrderLang) => void; filled: (l: OrderLang) => boolean }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
      {LANGS.map((l) => (
        <button key={l} type="button" onClick={() => onChange(l)}
          className={`px-3 py-1.5 text-xs font-medium ${value === l ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
          {l.toUpperCase()}{l === 'fr' ? ' *' : ''}{filled(l) ? '' : ' ·'}
        </button>
      ))}
    </div>
  );
}

function ProductEditor({ product, categories, gameTypes, onClose, onSaved }: {
  product: OrderProduct | null; categories: OrderCategory[]; gameTypes: OrderGameType[]; onClose: () => void; onSaved: (p: OrderProduct) => void;
}) {
  const [lang, setLang] = useState<OrderLang>('fr');
  const [name, setName] = useState<I18nText>(product?.name_i18n ?? emptyI18n());
  const [saleDesc, setSaleDesc] = useState<I18nText>(product?.sale_description_i18n ?? emptyI18n());
  const [rentDesc, setRentDesc] = useState<I18nText>(product?.rent_description_i18n ?? emptyI18n());
  const [sku, setSku] = useState(product?.sku ?? '');
  const [categoryId, setCategoryId] = useState<string>(product?.category_id ? String(product.category_id) : '');
  const [sortOrder, setSortOrder] = useState(String(product?.sort_order ?? 0));
  const [saleEnabled, setSaleEnabled] = useState(product?.sale_enabled ?? true);
  const [scenarioChoice, setScenarioChoice] = useState(product?.scenario_choice ?? false);
  const [scenarioTypes, setScenarioTypes] = useState<string[]>(product?.scenario_types ?? []);
  const [setSize, setSetSize] = useState(product?.set_size ? String(product.set_size) : '');
  const [scenarioPage, setScenarioPage] = useState(product?.scenario_page ?? false);
  const [unownedPage, setUnownedPage] = useState(product?.unowned_page ?? false);
  const [salePrice, setSalePrice] = useState(centsToInput(product?.sale_price_cents));
  const [rentEnabled, setRentEnabled] = useState(product?.rent_enabled ?? false);
  const [rentPrice, setRentPrice] = useState(centsToInput(product?.rent_price_cents_per_day));
  const [saleSetPrice, setSaleSetPrice] = useState(centsToInput(product?.sale_set_price_cents));
  const [rentSetPrice, setRentSetPrice] = useState(centsToInput(product?.rent_set_price_cents_per_day));
  const [apps, setApps] = useState<OrderApp[]>(product?.apps ?? []);
  const [visible, setVisible] = useState(product?.visible ?? true);
  const [images, setImages] = useState(product?.images ?? []);
  const [variants, setVariants] = useState<VariantDraft[]>(() => (product?.variants ?? []).map((v) => ({
    key: `v${v.id}`, id: v.id, label: v.label_i18n, sku: v.sku ?? '', sale: centsToInput(v.sale_price_cents), rent: centsToInput(v.rent_price_cents_per_day),
    saleSet: centsToInput(v.sale_set_price_cents), rentSet: centsToInput(v.rent_set_price_cents_per_day), image: v.image,
  })));
  // Full set on (2..200 pieces): the editor asks for the piece price AND the full-set price.
  const setOn = /^\d+$/.test(setSize.trim()) && Number(setSize) >= 2 && Number(setSize) <= 200;
  /** Placeholder of a full-set price field: N × the piece price, used when left empty. */
  const setDefault = (piece: string) => {
    const c = parseEuros(piece);
    return c == null ? '' : centsToInput(c * Number(setSize));
  };
  const [uploading, setUploading] = useState(false);
  const editVariant = (key: string, patch: Partial<VariantDraft>) => setVariants((list) => list.map((v) => (v.key === key ? { ...v, ...patch } : v)));
  const moveVariant = (i: number, d: -1 | 1) => setVariants((list) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const uploadVariantImage = async (key: string, files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setErr(null);
    try {
      editVariant(key, { image: await ordersApi.productUpload(files[0]) });
    } catch (e) {
      setErr(e instanceof OrdersApiError ? `Échec du téléversement : ${e.message}` : 'Échec du téléversement.');
    } finally {
      setUploading(false);
    }
  };
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const setI18n = (setter: React.Dispatch<React.SetStateAction<I18nText>>) => (v: string) => setter((m) => ({ ...m, [lang]: v === '' ? null : v }));

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setErr(null);
    try {
      for (const f of Array.from(files)) {
        const r = await ordersApi.productUpload(f);
        setImages((list) => [...list, r]);
      }
    } catch (e) {
      setErr(e instanceof OrdersApiError ? `Échec du téléversement : ${e.message}` : 'Échec du téléversement.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const move = (i: number, d: -1 | 1) => setImages((list) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return list;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  const save = async () => {
    setErr(null);
    const sp = parseEuros(salePrice);
    const rp = parseEuros(rentPrice);
    if (!name.fr?.trim()) return setErr('Le nom en français est obligatoire.');
    if (!saleEnabled && !rentEnabled) return setErr('Activez « En vente » et/ou « En location ».');
    const setN = setSize.trim() === '' ? null : Number(setSize);
    if (setN != null && (!Number.isInteger(setN) || setN < 2 || setN > 200)) return setErr('Le jeu complet doit compter entre 2 et 200 pièces (vide = désactivé).');
    // Full-set prices: empty = N × the piece price; only kept while the full set is on.
    const badSet = (s: string) => setN != null && s.trim() !== '' && parseEuros(s) == null;
    if ([saleSetPrice, rentSetPrice, ...variants.flatMap((v) => [v.saleSet, v.rentSet])].some(badSet)) {
      return setErr('Prix du jeu complet invalide (vide = nombre de pièces × prix à la pièce).');
    }
    const setCents = (s: string) => (setN != null ? parseEuros(s) : null);
    const vars = variants.map((v, i) => ({
      id: v.id, label_i18n: v.label, sku: v.sku.trim() || null, image: v.image, sort_order: i,
      sale_price_cents: parseEuros(v.sale), rent_price_cents_per_day: parseEuros(v.rent),
      sale_set_price_cents: setCents(v.saleSet), rent_set_price_cents_per_day: setCents(v.rentSet),
    }));
    if (vars.length) {
      if (vars.some((v) => !v.label_i18n.fr?.trim())) return setErr('Chaque variante doit avoir un libellé en français.');
      if (saleEnabled && !vars.some((v) => v.sale_price_cents != null)) return setErr('Indiquez un prix de vente pour au moins une variante.');
      if (rentEnabled && !vars.some((v) => v.rent_price_cents_per_day != null)) return setErr('Indiquez un prix de location pour au moins une variante.');
    } else {
      if (saleEnabled && sp == null) return setErr('Saisissez un prix de vente.');
      if (rentEnabled && rp == null) return setErr('Saisissez un prix de location par jour.');
    }
    setSaving(true);
    try {
      const saved = await ordersApi.productSave({
        ...(product ? { id: product.id } : {}),
        name_i18n: name, sale_description_i18n: saleDesc, rent_description_i18n: rentDesc,
        sku: sku.trim() || null, category_id: categoryId ? Number(categoryId) : null, sort_order: Number(sortOrder) || 0,
        scenario_choice: scenarioChoice, scenario_types: scenarioTypes, set_size: setN, scenario_page: scenarioPage, unowned_page: unownedPage,
        sale_enabled: saleEnabled, sale_price_cents: vars.length ? null : sp, rent_enabled: rentEnabled, rent_price_cents_per_day: vars.length ? null : rp,
        sale_set_price_cents: vars.length ? null : setCents(saleSetPrice), rent_set_price_cents_per_day: vars.length ? null : setCents(rentSetPrice),
        apps, visible, images, variants: vars,
      });
      onSaved(saved);
    } catch (e) {
      setErr(e instanceof OrdersApiError ? `Échec de l'enregistrement : ${e.message} ${Object.entries(e.errors).map(([k, v]) => `${k}: ${v}`).join(', ')}` : "Échec de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const descBox = (label: string, value: I18nText, setter: React.Dispatch<React.SetStateAction<I18nText>>) => (
    <label className="block text-sm text-slate-700">
      {label} ({lang.toUpperCase()})
      {preview ? (
        <div className="mt-1 min-h-[7rem] rounded-lg border border-slate-200 bg-slate-50 p-3">
          <OrderMarkdown source={value[lang] ?? ''} />
        </div>
      ) : (
        <textarea value={value[lang] ?? ''} onChange={(e) => setI18n(setter)(e.target.value)} rows={5} maxLength={8000}
          placeholder={lang !== 'fr' && value.fr ? 'Vide = le texte français est affiché' : 'Markdown : **gras**, - liste, [lien](https://…)'} className={`mt-1 ${inputCls} font-mono`} />
      )}
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-slate-200">
          <h3 className="text-lg font-semibold text-slate-900">{product ? 'Modifier le produit' : 'Nouveau produit'}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="p-5 space-y-6 overflow-y-auto">
          <div className="grid md:grid-cols-4 gap-3">
            <label className="text-sm text-slate-700">SKU / référence
              <input value={sku} onChange={(e) => setSku(e.target.value)} maxLength={60} className={`mt-1 ${inputCls}`} />
            </label>
            <label className="text-sm text-slate-700">Catégorie
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={`mt-1 ${inputCls}`}>
                <option value="">- Aucune -</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{pickText(c.name_i18n, 'fr')}</option>)}
              </select>
            </label>
            <label className="text-sm text-slate-700">Ordre (plus petit en premier)
              <input type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={`mt-1 ${inputCls}`} />
            </label>
            <label className="text-sm text-slate-700 flex items-center gap-2 md:mt-6">
              <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Visible par les licenciés
            </label>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-700 mb-2">Restreindre aux applis <span className="font-normal text-slate-500">(aucune cochée = tous les licenciés)</span></p>
            <div className="flex gap-4">
              {APPS.map((a) => (
                <label key={a.id} className="text-sm text-slate-700 flex items-center gap-2">
                  <input type="checkbox" checked={apps.includes(a.id)} onChange={(e) => setApps((list) => (e.target.checked ? [...list, a.id] : list.filter((x) => x !== a.id)))} />
                  {a.label}
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={scenarioPage} onChange={(e) => setScenarioPage(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="font-medium">Visible sur la page du scénario</span>
                <span className="block text-xs text-slate-500">
                  Le licencié peut aussi commander l&apos;article depuis la page de détails de ses scénarios (rubrique « Matériel pour ce scénario »), pour ce scénario. Seulement si le scénario est jouable dans une des applis cochées ci-dessus (ex. un article GO n&apos;apparaît que sur les scénarios que le licencié joue en GO), et du bon type de jeu si « Demander le scénario » en limite les types.
                </span>
              </span>
            </label>
          </div>

          <div>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={unownedPage}
                onChange={(e) => {
                  setUnownedPage(e.target.checked);
                  // A kit always says which scenario it is for.
                  if (e.target.checked) setScenarioChoice(true);
                }}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">Proposé sur les scénarios non achetés</span> <span className="text-slate-500">(GO / Spot)</span>
                <span className="block text-xs text-slate-500">
                  Pour les kits complets (« Kit complet GO », « Kit complet Spot »). Un licencié sans Playground voit dans son Catalogue les scénarios qu&apos;il n&apos;a pas encore achetés ; sur leur page, il peut commander cet article pour ce scénario. Cochez l&apos;appli GO ou Spot ci-dessus : l&apos;article n&apos;apparaît que sur les scénarios adaptables à cette appli. Le scénario est alors toujours demandé.
                </span>
              </span>
            </label>
          </div>

          <div>
            <label className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={scenarioChoice} disabled={unownedPage} onChange={(e) => setScenarioChoice(e.target.checked)} className="mt-0.5" />
              <span>
                <span className="font-medium">Demander le scénario</span> <span className="text-slate-500">(vente et location)</span>
                <span className="block text-xs text-slate-500">
                  Le licencié doit indiquer pour quel scénario est l&apos;article (un seul par ligne de commande ; pour un autre scénario, il ajoute l&apos;article une nouvelle fois) : depuis sa propre liste, ou en saisie libre. Pour les cartes PVC, livrets, chaussettes, plaques de jeu…
                </span>
              </span>
            </label>
            {scenarioChoice && (
              <div className="mt-3 ml-6">
                <p className="text-sm font-medium text-slate-700 mb-2">
                  Uniquement les scénarios de ces types de jeu <span className="font-normal text-slate-500">(aucun coché = tous les types)</span>
                </p>
                <div className="flex flex-wrap gap-4">
                  {gameTypes.map((g) => (
                    <label key={g.code} className="text-sm text-slate-700 flex items-center gap-2">
                      <input type="checkbox" checked={scenarioTypes.includes(g.code)}
                        onChange={(e) => setScenarioTypes((list) => (e.target.checked ? [...list, g.code] : list.filter((x) => x !== g.code)))} />
                      {g.name}
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <span className="font-medium">Jeu complet ou au détail</span>
              <span className="text-slate-500">: un jeu complet compte</span>
              <input type="number" min={2} max={200} value={setSize} onChange={(e) => setSetSize(e.target.value)} placeholder="-" className={`w-20 ${inputCls}`} />
              <span className="text-slate-500">pièces</span>
            </label>
            <span className="block text-xs text-slate-500 mt-1">
              Vide = désactivé. Rempli (ex. 12 pour les cartes PVC, 24 pour les plaques de jeu) : le licencié commande le jeu complet, ou des pièces au détail en cochant les numéros de visuels voulus (1 à 12). Vous saisissez alors deux prix : le prix à la pièce (au détail) et le prix du jeu complet (vide = nombre de pièces × prix à la pièce).
            </span>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <LangTabs value={lang} onChange={setLang} filled={(l) => !!name[l]} />
              <label className="text-xs text-slate-600 flex items-center gap-1">
                <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} />Aperçu des descriptions
              </label>
            </div>
            <label className="block text-sm text-slate-700">Nom ({lang.toUpperCase()}){lang === 'fr' ? ' *' : ''}
              <input value={name[lang] ?? ''} onChange={(e) => setI18n(setName)(e.target.value)} maxLength={190}
                placeholder={lang !== 'fr' && name.fr ? name.fr : ''} className={`mt-1 ${inputCls}`} />
            </label>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className={`rounded-lg border p-4 space-y-3 ${saleEnabled ? 'border-slate-300' : 'border-slate-200 bg-slate-50'}`}>
              <label className="flex items-center gap-2 font-medium text-slate-900">
                <input type="checkbox" checked={saleEnabled} onChange={(e) => setSaleEnabled(e.target.checked)} />
                En vente <span className="text-xs font-normal text-slate-500">(Matériel supplémentaire & back up)</span>
              </label>
              {variants.length ? (
                <p className="text-xs text-slate-500">Les prix de vente sont définis par variante ci-dessous.</p>
              ) : (
                <div className={setOn ? 'grid grid-cols-2 gap-3' : ''}>
                  <label className="block text-sm text-slate-700">{setOn ? 'Prix à la pièce HT (€)' : 'Prix HT (€)'}
                    <input value={salePrice} onChange={(e) => setSalePrice(e.target.value)} inputMode="decimal" disabled={!saleEnabled} className={`mt-1 ${inputCls}`} />
                  </label>
                  {setOn && (
                    <label className="block text-sm text-slate-700">Prix du jeu complet HT (€)
                      <input value={saleSetPrice} onChange={(e) => setSaleSetPrice(e.target.value)} inputMode="decimal" disabled={!saleEnabled}
                        placeholder={setDefault(salePrice)} className={`mt-1 ${inputCls}`} />
                    </label>
                  )}
                </div>
              )}
              {descBox('Description vente', saleDesc, setSaleDesc)}
            </div>
            <div className={`rounded-lg border p-4 space-y-3 ${rentEnabled ? 'border-slate-300' : 'border-slate-200 bg-slate-50'}`}>
              <label className="flex items-center gap-2 font-medium text-slate-900">
                <input type="checkbox" checked={rentEnabled} onChange={(e) => setRentEnabled(e.target.checked)} />
                En location <span className="text-xs font-normal text-slate-500">(Location de matériel)</span>
              </label>
              {variants.length ? (
                <p className="text-xs text-slate-500">Les prix de location sont définis par variante ci-dessous.</p>
              ) : (
                <div className={setOn ? 'grid grid-cols-2 gap-3' : ''}>
                  <label className="block text-sm text-slate-700">{setOn ? 'Prix à la pièce par jour HT (€)' : 'Prix par jour HT (€)'}
                    <input value={rentPrice} onChange={(e) => setRentPrice(e.target.value)} inputMode="decimal" disabled={!rentEnabled} className={`mt-1 ${inputCls}`} />
                  </label>
                  {setOn && (
                    <label className="block text-sm text-slate-700">Prix du jeu complet par jour HT (€)
                      <input value={rentSetPrice} onChange={(e) => setRentSetPrice(e.target.value)} inputMode="decimal" disabled={!rentEnabled}
                        placeholder={setDefault(rentPrice)} className={`mt-1 ${inputCls}`} />
                    </label>
                  )}
                </div>
              )}
              {descBox('Description location', rentDesc, setRentDesc)}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <div>
                <p className="text-sm font-medium text-slate-700">Variantes <span className="font-normal text-slate-500">(facultatif, ex. 100 / 250 livrets, sans / avec balise)</span></p>
                <p className="text-xs text-slate-500">Prix vide = cette variante n&apos;est pas proposée à la vente / à la location. Les libellés suivent l&apos;onglet de langue ci-dessus ({lang.toUpperCase()}).</p>
              </div>
              <button type="button" onClick={() => setVariants((list) => [...list, {
                key: `n${Date.now()}`, label: emptyI18n(), sku: '', image: null,
                sale: list.length ? '' : salePrice, rent: list.length ? '' : rentPrice,
                saleSet: list.length ? '' : saleSetPrice, rentSet: list.length ? '' : rentSetPrice,
              }])}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm shrink-0">
                <Plus className="w-4 h-4" />Ajouter une variante
              </button>
            </div>
            {variants.length > 0 && (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Libellé ({lang.toUpperCase()}){lang === 'fr' ? ' *' : ''}</th>
                    <th className="py-1 pr-2 font-medium w-28">SKU</th>
                    <th className="py-1 pr-2 font-medium w-24">{setOn ? 'Vente € / pièce' : 'Vente €'}</th>
                    {setOn && <th className="py-1 pr-2 font-medium w-24">Vente € / jeu</th>}
                    <th className="py-1 pr-2 font-medium w-24">{setOn ? 'Loc. €/jour / pièce' : 'Loc. €/jour'}</th>
                    {setOn && <th className="py-1 pr-2 font-medium w-24">Loc. €/jour / jeu</th>}
                    <th className="py-1 pr-2 font-medium w-28">Photo</th>
                    <th className="py-1 w-20" />
                  </tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => (
                    <tr key={v.key} className="align-top">
                      <td className="py-1 pr-2">
                        <input value={v.label[lang] ?? ''} placeholder={lang !== 'fr' ? (v.label.fr ?? '') : ''}
                          onChange={(e) => editVariant(v.key, { label: { ...v.label, [lang]: e.target.value || null } })} className={inputCls} />
                      </td>
                      <td className="py-1 pr-2"><input value={v.sku} placeholder={sku} onChange={(e) => editVariant(v.key, { sku: e.target.value })} maxLength={60} className={inputCls} /></td>
                      <td className="py-1 pr-2"><input value={v.sale} inputMode="decimal" disabled={!saleEnabled} onChange={(e) => editVariant(v.key, { sale: e.target.value })} className={inputCls} /></td>
                      {setOn && (
                        <td className="py-1 pr-2"><input value={v.saleSet} inputMode="decimal" disabled={!saleEnabled} placeholder={setDefault(v.sale)} onChange={(e) => editVariant(v.key, { saleSet: e.target.value })} className={inputCls} /></td>
                      )}
                      <td className="py-1 pr-2"><input value={v.rent} inputMode="decimal" disabled={!rentEnabled} onChange={(e) => editVariant(v.key, { rent: e.target.value })} className={inputCls} /></td>
                      {setOn && (
                        <td className="py-1 pr-2"><input value={v.rentSet} inputMode="decimal" disabled={!rentEnabled} placeholder={setDefault(v.rent)} onChange={(e) => editVariant(v.key, { rentSet: e.target.value })} className={inputCls} /></td>
                      )}
                      <td className="py-1 pr-2">
                        <div className="flex items-center gap-1">
                          {v.image ? (
                            <>
                              <img src={mediaUrl(v.image.url)} alt="" className="w-9 h-9 rounded object-cover border border-slate-200" />
                              <button type="button" title="Retirer la photo" onClick={() => editVariant(v.key, { image: null })} className="text-slate-400 hover:text-rose-600"><X className="w-4 h-4" /></button>
                            </>
                          ) : (
                            <label className="inline-flex items-center gap-1 text-xs text-slate-600 cursor-pointer hover:text-slate-900">
                              <ImagePlus className="w-4 h-4" />Ajouter
                              <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void uploadVariantImage(v.key, e.target.files)} />
                            </label>
                          )}
                        </div>
                      </td>
                      <td className="py-1">
                        <div className="flex items-center gap-1 text-slate-500 pt-1.5">
                          <button type="button" disabled={i === 0} onClick={() => moveVariant(i, -1)} className="disabled:opacity-30"><ArrowLeft className="w-4 h-4 rotate-90" /></button>
                          <button type="button" disabled={i === variants.length - 1} onClick={() => moveVariant(i, 1)} className="disabled:opacity-30"><ArrowRight className="w-4 h-4 rotate-90" /></button>
                          <button type="button" onClick={() => setVariants((list) => list.filter((x) => x.key !== v.key))} className="hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-slate-700">Photos <span className="font-normal text-slate-500">(première = couverture ; PNG/JPEG/WebP, 8 Mo max.)</span></p>
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm disabled:opacity-50">
                <ImagePlus className="w-4 h-4" />{uploading ? 'Téléversement…' : 'Ajouter des photos'}
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => void upload(e.target.files)} />
            </div>
            {images.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune photo.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {images.map((im, i) => (
                  <div key={im.file} className={`relative w-28 rounded-lg border overflow-hidden ${i === 0 ? 'border-slate-900' : 'border-slate-200'}`}>
                    <img src={mediaUrl(im.url)} alt="" className="w-28 h-24 object-cover" />
                    <div className="flex items-center justify-between px-1 py-0.5 bg-white text-slate-500">
                      <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowLeft className="w-4 h-4" /></button>
                      <button type="button" onClick={() => setImages((l) => l.filter((_, k) => k !== i))} className="hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
                      <button type="button" disabled={i === images.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowRight className="w-4 h-4" /></button>
                    </div>
                    {i === 0 && <span className="absolute top-1 left-1 rounded bg-slate-900 text-white text-[10px] px-1">Couverture</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
          {err && <p className="text-sm text-rose-600">{err}</p>}
        </div>
        <div className="flex justify-end gap-2 p-5 border-t border-slate-200">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Annuler</button>
          <button type="button" disabled={saving || uploading} onClick={() => void save()} className="inline-flex items-center gap-1 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-50">
            <Save className="w-4 h-4" />{saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </div>
    </div>
  );
}

function CategoriesCard({ categories, onChange }: { categories: OrderCategory[]; onChange: (c: OrderCategory[]) => void }) {
  const [editing, setEditing] = useState<{ id?: number; name: I18nText; sort_order: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    if (!editing) return;
    if (!editing.name.fr?.trim()) return setErr('Le nom en français est obligatoire.');
    try {
      const saved = await ordersApi.categorySave({ id: editing.id, name_i18n: editing.name, sort_order: Number(editing.sort_order) || 0 });
      onChange(categories.some((c) => c.id === saved.id) ? categories.map((c) => (c.id === saved.id ? saved : c)) : [...categories, saved]);
      setEditing(null);
      setErr(null);
    } catch {
      setErr("Échec de l'enregistrement.");
    }
  };

  const remove = async (c: OrderCategory) => {
    if (!window.confirm(`Supprimer la catégorie « ${pickText(c.name_i18n, 'fr')} » ? Ses produits passent en « sans catégorie ».`)) return;
    await ordersApi.categoryDelete(c.id);
    onChange(categories.filter((x) => x.id !== c.id));
  };

  const sorted = [...categories].sort((a, b) => a.sort_order - b.sort_order || pickText(a.name_i18n, 'fr').localeCompare(pickText(b.name_i18n, 'fr')));

  return (
    <div className="bg-white rounded-xl border border-slate-200">
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <div>
          <h3 className="font-semibold text-slate-900">Catégories</h3>
          <p className="text-xs text-slate-500">Sections des deux pages licencié. Les sections vides sont masquées.</p>
        </div>
        <button type="button" onClick={() => setEditing({ name: emptyI18n(), sort_order: '0' })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm">
          <Plus className="w-4 h-4" />Ajouter
        </button>
      </div>
      <ul className="divide-y divide-slate-100">
        {sorted.length === 0 && !editing && <li className="p-4 text-sm text-slate-500">Aucune catégorie.</li>}
        {sorted.map((c) => (
          <li key={c.id} className="flex items-center justify-between px-4 py-2 text-sm">
            <span>
              <span className="text-slate-400 mr-2">{c.sort_order}</span>
              {pickText(c.name_i18n, 'fr')}
              <span className="text-xs text-slate-400 ml-2">{LANGS.filter((l) => c.name_i18n[l]).map((l) => l.toUpperCase()).join(' · ')}</span>
            </span>
            <span className="flex gap-2 text-slate-500">
              <button type="button" onClick={() => setEditing({ id: c.id, name: c.name_i18n, sort_order: String(c.sort_order) })} className="hover:text-slate-900"><Pencil className="w-4 h-4" /></button>
              <button type="button" onClick={() => void remove(c)} className="hover:text-rose-600"><Trash2 className="w-4 h-4" /></button>
            </span>
          </li>
        ))}
      </ul>
      {editing && (
        <div className="border-t border-slate-200 p-4 space-y-2">
          <div className="grid grid-cols-4 gap-2">
            {LANGS.map((l) => (
              <input key={l} value={editing.name[l] ?? ''} placeholder={`Nom ${l.toUpperCase()}${l === 'fr' ? ' *' : ''}`}
                onChange={(e) => setEditing({ ...editing, name: { ...editing.name, [l]: e.target.value || null } })} className={inputCls} />
            ))}
            <input type="number" value={editing.sort_order} title="Ordre" onChange={(e) => setEditing({ ...editing, sort_order: e.target.value })} className={inputCls} />
          </div>
          {err && <p className="text-sm text-rose-600">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setEditing(null); setErr(null); }} className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm">Annuler</button>
            <button type="button" onClick={() => void save()} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm">Enregistrer</button>
          </div>
        </div>
      )}
    </div>
  );
}

function NotifyEmailsCard() {
  const [text, setText] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    ordersApi.settings().then((list) => setText(list.join('\n'))).catch(() => setErr('Chargement impossible.'));
  }, []);

  const save = async () => {
    setState('saving');
    setErr(null);
    try {
      const list = await ordersApi.settingsSave(text.split(/[\s,;]+/).filter(Boolean));
      setText(list.join('\n'));
      setState('saved');
    } catch (e) {
      setState('error');
      setErr(e instanceof OrdersApiError && e.errors.notify_emails === 'required' ? 'Au moins une adresse est obligatoire.' : 'Adresse invalide dans la liste.');
    }
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200">
      <div className="p-4 border-b border-slate-200">
        <h3 className="font-semibold text-slate-900 flex items-center gap-2"><Mail className="w-4 h-4" />E-mails de notification</h3>
        <p className="text-xs text-slate-500">Qui reçoit un e-mail pour chaque demande nouvelle ou annulée. Une adresse par ligne.</p>
      </div>
      <div className="p-4 space-y-2">
        <textarea value={text} onChange={(e) => { setText(e.target.value); setState('idle'); }} rows={4} className={`${inputCls} font-mono`} />
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <div className="flex items-center justify-end gap-3">
          {state === 'saved' && <span className="text-sm text-emerald-700">Enregistré</span>}
          <button type="button" disabled={state === 'saving'} onClick={() => void save()} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-50">Enregistrer</button>
        </div>
      </div>
    </div>
  );
}
