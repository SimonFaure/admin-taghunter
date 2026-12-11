// Commandes basket, shared by the sale/rental pages (OrdersCatalogView) and the
// scenario details page ("Matériel pour ce scénario"): both write the same
// localStorage basket, which the Commandes page sends.
// Memory: project_studio_commandes_equipment_orders.
import { piecesSig } from './ordersFormat';
import type { OrderKind, OrderLineScenario, OrderPiecesChoice, OrderProduct, OrderVariant } from '../types/orders';

// Basket lines are keyed "productId:variantId" (variant 0 = product without variants),
// plus ":<scenarios>" when the product asks for them: sorted ids, then a typed-in
// title as "~<encoded>", e.g. "40:12:5" or "40:12:~Mon%20jeu". One scenario per line
// (since 08/12): 10 cards for A and 5 for B are two lines. An older key listing
// several scenarios loses them and asks again.
// Older baskets keyed by product id alone still parse as variant 0.
// D-033: products with set_size add ":set" or ":v3.7" (full set / visual numbers),
// e.g. "28:0:5:set" or "28:0::v3.7". Quantities are in pieces (×12 for a set of 12).
export type Basket = { qty: Record<string, number>; start: string; end: string };
export const EMPTY_BASKET: Basket = { qty: {}, start: '', end: '' };
const storageKey = (kind: OrderKind) => `th_orders_basket_${kind}`;

export const lineKey = (productId: number, variantId: number | null, scenarios: OrderLineScenario[] = [], pieces: OrderPiecesChoice | null = null) => {
  const ids = scenarios.flatMap((s) => (s.id != null ? [s.id] : [])).sort((a, b) => a - b);
  const typed = scenarios.filter((s) => s.id == null).map((s) => `~${encodeURIComponent(s.title)}`);
  const sig = [...ids, ...typed].join(',');
  const pc = piecesSig(pieces);
  return `${productId}:${variantId ?? 0}${sig || pc ? `:${sig}` : ''}${pc ? `:${pc}` : ''}`;
};

export const parseKey = (k: string) => {
  const [p, v, sig = '', pc = ''] = k.split(':');
  return { productId: Number(p), variantId: Number(v) || null, sig, pc };
};

export function loadBasket(kind: OrderKind): Basket {
  try {
    const raw = localStorage.getItem(storageKey(kind));
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v === 'object' && v.qty) return { ...EMPTY_BASKET, ...v };
  } catch {
    /* storage unavailable */
  }
  return EMPTY_BASKET;
}

export function saveBasket(kind: OrderKind, b: Basket) {
  try {
    localStorage.setItem(storageKey(kind), JSON.stringify(b));
  } catch {
    /* storage unavailable */
  }
}

export const priceField = (kind: OrderKind): 'rent_price_cents_per_day' | 'sale_price_cents' => (kind === 'rent' ? 'rent_price_cents_per_day' : 'sale_price_cents');

const setPriceField = (kind: OrderKind): 'rent_set_price_cents_per_day' | 'sale_set_price_cents' => (kind === 'rent' ? 'rent_set_price_cents_per_day' : 'sale_set_price_cents');

/**
 * What can be ordered for this kind: the priced variants, or the product itself.
 * price = one piece / one item; setPrice = one full set (products with set_size:
 * the set price typed in, else set_size × price; server: Orders::setPrice), else null.
 */
export type Offer = { variant: OrderVariant | null; price: number; setPrice: number | null };
export function offersFor(p: OrderProduct, kind: OrderKind): Offer[] {
  const f = priceField(kind);
  const sf = setPriceField(kind);
  if (!(kind === 'rent' ? p.rent_enabled : p.sale_enabled)) return [];
  const offer = (variant: OrderVariant | null, price: number, own: number | null | undefined): Offer => ({
    variant, price, setPrice: p.set_size ? own ?? price * p.set_size : null,
  });
  if (p.variants.length) return p.variants.filter((v) => v[f] != null).map((v) => offer(v, v[f] as number, v[sf]));
  return p[f] != null ? [offer(null, p[f] as number, p[sf])] : [];
}

/**
 * Amount of a basket line (per day for a rental). qty is in pieces: a full set
 * line costs qty / set_size sets at the set price, anything else qty × price.
 */
export function lineAmount(p: OrderProduct, offer: Offer, pieces: OrderPiecesChoice | null, qty: number): number {
  if (pieces?.mode === 'set' && p.set_size && offer.setPrice != null) return Math.floor(qty / p.set_size) * offer.setPrice;
  return qty * offer.price;
}

export function fromPrice(offers: Offer[]): { price: number; from: boolean } | null {
  if (!offers.length) return null;
  const prices = offers.map((o) => o.price);
  const min = Math.min(...prices);
  return { price: min, from: prices.some((x) => x !== min) };
}
