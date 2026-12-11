// Commandes (equipment sale + rental order requests). Backend: backend/api/orders.php.

export type OrderLang = 'fr' | 'en' | 'es';
export type I18nText = Record<OrderLang, string | null>;
export type OrderKind = 'sale' | 'rent';
export type OrderApp = 'playground' | 'go' | 'spot';
export type OrderStatus = 'new' | 'confirmed' | 'shipped' | 'done' | 'cancelled';
export type OrderMode = 'post' | 'in_person';

export interface OrderImage {
  file: string;
  url: string; // relative "/media/orders/<file>"
}

export interface OrderCategory {
  id: number;
  name_i18n: I18nText;
  sort_order: number;
}

/** A priced option of a product; null price = not offered in that mode. */
export interface OrderVariant {
  id: number;
  label_i18n: I18nText;
  sku: string | null;
  sale_price_cents: number | null;
  rent_price_cents_per_day: number | null;
  /** Full-set prices (product with set_size); null = set_size × the piece price. */
  sale_set_price_cents: number | null;
  rent_set_price_cents_per_day: number | null;
  image: OrderImage | null;
  sort_order: number;
}

/** A scenario a purchase or rental is for. id and type are null when the title was typed in. */
export interface OrderLineScenario {
  id: number | null;
  title: string;
  type: string | null; // game type name, e.g. "Mystery"
}

/** One of the licensee's own scenarios, as offered by the picker. */
export interface OrderScenarioOption extends OrderLineScenario {
  type_code: string | null; // game_types.code, e.g. "mystery"
  /**
   * GO/Spot-only account: a scenario NOT bought yet, which only a kit
   * (product with unowned_page) can name; `apps` = the apps it can be bought for.
   */
  purchasable?: boolean;
  apps?: OrderApp[];
}

/** Full set or single pieces, as chosen in the basket (products with set_size). */
export type OrderPiecesChoice = { mode: 'set' } | { mode: 'pieces'; visuals: number[] };

/**
 * Snapshot on a request line. Full set with unit "set": quantity = sets, at the set
 * price. Otherwise quantity is in pieces (older full-set lines: sets × size; visuals:
 * copies × visuals), at the piece price.
 */
export type OrderLinePieces = { mode: 'set'; size: number; unit?: 'set' } | { mode: 'pieces'; visuals: number[] };

export interface OrderGameType {
  code: string;
  name: string;
}

export interface OrderProduct {
  id: number;
  sku: string | null;
  category_id: number | null;
  name_i18n: I18nText;
  sale_enabled: boolean;
  sale_price_cents: number | null;
  sale_description_i18n: I18nText;
  rent_enabled: boolean;
  rent_price_cents_per_day: number | null;
  rent_description_i18n: I18nText;
  /** The sale and rental pages ask which scenario(s) the item is for. */
  scenario_choice: boolean;
  /** Game type codes those scenarios are limited to; empty = every type. */
  scenario_types: string[];
  /** Names of scenario_types (licensee catalogue only). */
  scenario_type_names?: string[];
  /**
   * D-033: pieces in a full set (e.g. 12 PVC cards, 24 game plates). The licensee
   * orders the full set or single pieces by visual number (1..set_size). Null = normal.
   */
  set_size: number | null;
  /**
   * Price of one full set (product without variants; else per variant). Null =
   * set_size × the piece price (sale_price_cents / rent_price_cents_per_day).
   */
  sale_set_price_cents: number | null;
  rent_set_price_cents_per_day: number | null;
  /** Also offered on the licensee's scenario details page ("Matériel pour ce scénario"). */
  scenario_page: boolean;
  /**
   * Offered on a scenario the licensee has NOT bought (GO/Spot-only catalogue page),
   * e.g. "Kit complet GO". Always asks for the scenario (scenario_choice).
   */
  unowned_page: boolean;
  apps: OrderApp[];
  images: OrderImage[];
  visible?: boolean; // admin only
  sort_order: number;
  /** When non-empty, prices come from the variants (product prices unused). */
  variants: OrderVariant[];
}

export interface OrderContact {
  company: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
}

/** Delivery prefill from the account: shipping address, else main address. */
export interface OrderProfile extends OrderContact {
  source: 'shipping' | 'main' | 'none';
}

export interface OrderBilling {
  company: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
  country: string | null;
}

export interface OrderRequestLine {
  id: number;
  product_id: number | null;
  variant_id: number | null;
  sku: string | null;
  name: string;
  display_name: string;
  /** Snapshot taken when the request was sent; empty when the product didn't ask. */
  scenarios: OrderLineScenario[];
  /** Full set / visual numbers (products with set_size); null otherwise. */
  pieces: OrderLinePieces | null;
  unit_price_cents: number;
  quantity: number;
  total_cents: number;
}

export interface OrderRequestEvent {
  id: number;
  type: 'created' | 'status' | 'edited';
  status: OrderStatus | null;
  note: string | null;
  actor: 'client' | 'admin';
  created_at: string;
}

export interface OrderRequestSummary {
  id: number;
  number: string;
  kind: OrderKind;
  status: OrderStatus;
  client_id: number;
  client_name: string | null;
  rent_start: string | null;
  rent_end: string | null;
  days: number;
  line_count: number;
  total_cents: number;
  created_at: string;
  updated_at: string;
}

export interface OrderRequestDetail extends OrderRequestSummary, OrderContact {
  lines: OrderRequestLine[];
  pickup_mode: OrderMode | null;
  return_mode: OrderMode | null;
  message: string | null;
  language: OrderLang;
  events: OrderRequestEvent[];
  /** The licensee's main address when the request was sent (null on older requests). */
  billing: OrderBilling | null;
}

export interface OrderSubmitInput extends OrderContact {
  kind: OrderKind;
  lang: string;
  lines: { product_id: number; variant_id?: number; quantity: number; scenarios?: ({ id: number } | { title: string })[]; pieces?: OrderPiecesChoice }[];
  rent_start?: string;
  rent_end?: string;
  pickup_mode?: OrderMode;
  return_mode?: OrderMode;
  message?: string;
}

export interface AdminLineInput {
  id?: number;
  product_id?: number | null;
  sku: string | null;
  name: string;
  unit_price_cents: number;
  quantity: number;
}
