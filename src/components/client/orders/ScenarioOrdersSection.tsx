import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, ImageOff, Package, Plus, ShoppingCart } from 'lucide-react';
import { ordersApi } from '../../../lib/ordersApi';
import { clampQty, formatMoney, mediaUrl, pickText, piecesStep } from '../../../lib/ordersFormat';
import { lineKey, loadBasket, offersFor, saveBasket } from '../../../lib/ordersBasket';
import type { OrderKind, OrderLineScenario, OrderPiecesChoice, OrderProduct } from '../../../types/orders';
import { PiecesChoice } from './PiecesPicker';

// Scenario details page (/my/scenarios/:uniqid), "Matériel pour ce scénario":
// the products the admin ticked "Visible sur la page du scénario" that fit this
// scenario (server: orders.php?action=scenario_products filters by the apps the
// scenario is playable in for this licensee - Playground / GO / Spot - and by
// the product's game types). "Ajouter" puts the item in the same basket as the
// Commandes pages, with this scenario already chosen; the licensee sends the
// request from there. Renders nothing when ordering is off or nothing fits.
// variant "purchase": the GO/Spot-only catalogue page of a scenario NOT bought
// yet (/my/catalog/:uniqid); the server then returns the kits (unowned_page).
// Memory: project_studio_commandes_equipment_orders.

const KIND_PATH: Record<OrderKind, string> = { sale: '/my/orders/equipment', rent: '/my/orders/rental' };

/** Lines in each saved basket (all scenarios), for the "view my request" links. */
function basketCounts(): Record<OrderKind, number> {
  return {
    sale: Object.values(loadBasket('sale').qty).filter((q) => q > 0).length,
    rent: Object.values(loadBasket('rent').qty).filter((q) => q > 0).length,
  };
}

export function ScenarioOrdersSection({ uniqid, variant }: { uniqid: string; variant?: 'purchase' }) {
  const { t, i18n } = useTranslation('orders');
  const lang = i18n.language;
  const [products, setProducts] = useState<OrderProduct[]>([]);
  const [scenario, setScenario] = useState<OrderLineScenario | null>(null);
  const [counts, setCounts] = useState(basketCounts);

  useEffect(() => {
    let cancelled = false;
    setProducts([]);
    setScenario(null);
    ordersApi.scenarioProducts(uniqid)
      .then((r) => {
        if (cancelled || !r.scenario) return;
        setScenario({ id: r.scenario.id, title: r.scenario.title, type: r.scenario.type });
        setProducts(r.products);
      })
      .catch(() => {
        // Ordering off for this licensee (orders_disabled), admin viewer, network: no section.
      });
    return () => {
      cancelled = true;
    };
  }, [uniqid]);

  const sorted = useMemo(
    () => [...products].sort((a, b) => a.sort_order - b.sort_order || pickText(a.name_i18n, lang).localeCompare(pickText(b.name_i18n, lang))),
    [products, lang],
  );

  if (!scenario || sorted.length === 0) return null;

  const add = (kind: OrderKind, key: string, step: number) => {
    const b = loadBasket(kind);
    const q = clampQty((b.qty[key] ?? 0) + step, step);
    saveBasket(kind, { ...b, qty: { ...b.qty, [key]: q } });
    setCounts(basketCounts());
  };

  return (
    <div className="mt-8">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <ShoppingCart className="w-4 h-4" />
            {t(variant === 'purchase' ? 'scenarioPage.buyTitle' : 'scenarioPage.title')}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">{t(variant === 'purchase' ? 'scenarioPage.buySubtitle' : 'scenarioPage.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {(['sale', 'rent'] as const).filter((k) => counts[k] > 0).map((k) => (
            <Link
              key={k}
              to={KIND_PATH[k]}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm hover:bg-slate-700"
            >
              {t(k === 'sale' ? 'scenarioPage.viewSale' : 'scenarioPage.viewRent', { count: counts[k] })}
              <ArrowRight className="w-4 h-4" />
            </Link>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {sorted.map((p) => (
          <ScenarioProductCard key={p.id} product={p} scenario={scenario} lang={lang} onAdd={add} />
        ))}
      </div>
    </div>
  );
}

function ScenarioProductCard({ product: p, scenario, lang, onAdd }: {
  product: OrderProduct; scenario: OrderLineScenario; lang: string; onAdd: (kind: OrderKind, key: string, step: number) => void;
}) {
  const { t } = useTranslation('orders');
  // Sale first; a product also (or only) for rent offers the other mode.
  const kinds = (['sale', 'rent'] as const).filter((k) => offersFor(p, k).length > 0);
  const [kind, setKind] = useState<OrderKind>(kinds[0] ?? 'sale');
  const offers = offersFor(p, kind);
  const [variantId, setVariantId] = useState<number | null>(null);
  const offer = offers.find((o) => (o.variant?.id ?? null) === variantId) ?? offers[0];
  const [pieces, setPieces] = useState<OrderPiecesChoice>({ mode: 'set' });
  const [piecesMissing, setPiecesMissing] = useState(false);
  const [added, setAdded] = useState(false);
  if (!offer) return null;

  const piecesOk = !p.set_size || pieces.mode === 'set' || pieces.visuals.length > 0;
  const linePieces = p.set_size && piecesOk ? pieces : null;
  const key = lineKey(p.id, offer.variant?.id ?? null, p.scenario_choice ? [scenario] : [], linePieces);
  const cover = offer.variant?.image ?? p.images[0];
  const price = formatMoney(offer.price, lang);

  const add = () => {
    setPiecesMissing(!piecesOk);
    if (!piecesOk) return;
    onAdd(kind, key, piecesStep(linePieces, p.set_size));
    setAdded(true);
  };

  return (
    <div className="h-full flex flex-col rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="aspect-[4/3] bg-slate-100 flex items-center justify-center overflow-hidden">
        {cover ? (
          <img src={mediaUrl(cover.url)} alt="" className="w-full h-full object-contain" loading="lazy" />
        ) : (
          <span className="flex flex-col items-center text-slate-400 text-xs gap-1"><ImageOff className="w-6 h-6" />{t('noPhoto')}</span>
        )}
      </div>
      <div className="flex-1 flex flex-col p-3 gap-2">
        <Link to={`${KIND_PATH[kind]}?product=${p.id}`} className="font-semibold text-sm text-slate-900 hover:underline">
          {pickText(p.name_i18n, lang)}
        </Link>
        {kinds.length > 1 && (
          <div className="inline-flex self-start rounded-lg border border-slate-300 overflow-hidden text-xs">
            {kinds.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setVariantId(null);
                  setAdded(false);
                }}
                className={`inline-flex items-center gap-1 px-2 py-1 ${kind === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
              >
                {k === 'sale' ? <Package className="w-3 h-3" /> : <CalendarDays className="w-3 h-3" />}
                {t(k === 'sale' ? 'scenarioPage.buy' : 'scenarioPage.rent')}
              </button>
            ))}
          </div>
        )}
        <p className="text-sm font-semibold text-slate-900">{kind === 'rent' ? t('pricePerDay', { price }) : t('priceHt', { price })}</p>
        {offer.variant && (
          <select
            value={offer.variant.id}
            onChange={(e) => {
              setVariantId(Number(e.target.value));
              setAdded(false);
            }}
            aria-label={t('variant')}
            className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm text-slate-900"
          >
            {offers.map((o) => (
              <option key={o.variant!.id} value={o.variant!.id}>
                {pickText(o.variant!.label_i18n, lang)} · {formatMoney(o.price, lang)}{kind === 'rent' ? t('requests.perDay') : ''}
              </option>
            ))}
          </select>
        )}
        {p.set_size && (
          <PiecesChoice
            setSize={p.set_size}
            price={offer.price}
            setPrice={offer.setPrice ?? offer.price * p.set_size}
            lang={lang}
            value={pieces}
            onChange={(v) => {
              setPieces(v);
              setPiecesMissing(false);
              setAdded(false);
            }}
            invalid={piecesMissing}
          />
        )}
        <div className="mt-auto pt-1 flex items-center justify-between gap-2">
          {added ? <span className="text-xs text-emerald-700">{t('scenarioPage.added')}</span> : <span />}
          <button type="button" onClick={add} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm hover:bg-slate-800">
            <Plus className="w-4 h-4" />{t('add')}
          </button>
        </div>
      </div>
    </div>
  );
}
