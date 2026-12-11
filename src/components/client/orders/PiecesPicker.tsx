import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Layers, X } from 'lucide-react';
import { formatMoney } from '../../../lib/ordersFormat';
import type { OrderLinePieces, OrderPiecesChoice } from '../../../types/orders';

// D-033: products sold as a full set or by the piece (order_products.set_size),
// e.g. 12 PVC cards or 24 magnetic game plates. "Jeu complet" puts the whole set
// in the basket (×12); "Au détail" asks for the visual numbers (1..set_size),
// one piece each. Quantities are always in pieces. Server side:
// Orders::resolvePieces(). Used inline on the product card / popup
// (PiecesChoice) and on the basket lines (PiecesLineButton + dialog).

type TFn = (k: string, o?: Record<string, unknown>) => string;

/**
 * "Jeu complet (12 pièces)" / "Au détail : visuels n° 3, 7 (×2 chacun)". qty is in
 * pieces, except on a request line with unit "set" (quantity = sets).
 */
export function piecesSummary(t: TFn, pieces: OrderPiecesChoice | OrderLinePieces, qty: number, setSize: number): string {
  if (pieces.mode === 'set') {
    const n = 'size' in pieces ? pieces.size : setSize;
    const sets = 'unit' in pieces && pieces.unit === 'set' ? qty : Math.floor(qty / n);
    return t('pieces.summarySet', { count: Math.max(1, sets), n });
  }
  const copies = Math.floor(qty / Math.max(1, pieces.visuals.length));
  return t('pieces.summaryVisuals', { count: pieces.visuals.length, list: pieces.visuals.join(', ') })
    + (copies > 1 ? ` ${t('pieces.each', { count: copies })}` : '');
}

/**
 * Radio "full set / single pieces" + the visual-number grid. `value` may hold no visual yet.
 * price = one piece, setPrice = the full set (not always setSize × price).
 */
export function PiecesChoice({ setSize, price, setPrice, lang, value, onChange, invalid = false }: {
  setSize: number; price: number; setPrice: number; lang: string; value: OrderPiecesChoice; onChange: (v: OrderPiecesChoice) => void; invalid?: boolean;
}) {
  const { t } = useTranslation('orders');
  const name = useId();
  const visuals = value.mode === 'pieces' ? value.visuals : [];
  const toggle = (n: number) => onChange({
    mode: 'pieces',
    visuals: visuals.includes(n) ? visuals.filter((x) => x !== n) : [...visuals, n].sort((a, b) => a - b),
  });
  return (
    <div className="text-xs text-slate-600 space-y-1">
      <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
        <input type="radio" name={name} checked={value.mode === 'set'} onChange={() => onChange({ mode: 'set' })} />
        {t('pieces.set', { n: setSize, price: formatMoney(setPrice, lang) })}
      </label>
      <label className="flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
        <input type="radio" name={name} checked={value.mode === 'pieces'} onChange={() => value.mode !== 'pieces' && onChange({ mode: 'pieces', visuals: [] })} />
        {t('pieces.single', { price: formatMoney(price, lang) })}
      </label>
      {value.mode === 'pieces' && (
        <div className="pl-5 pt-1">
          <span className="block">{t('pieces.visualsLabel')}</span>
          <span className="block text-slate-500">{t('pieces.visualsHint', { n: setSize })}</span>
          <div className={`mt-1 grid grid-cols-8 gap-1 rounded-lg p-1 ${invalid ? 'ring-1 ring-rose-400' : ''}`}>
            {Array.from({ length: setSize }, (_, i) => i + 1).map((n) => {
              const on = visuals.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(n)}
                  className={`h-7 rounded border text-xs font-medium ${on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}
                >
                  {n}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {invalid && <span className="block text-rose-600">{t('pieces.required')}</span>}
    </div>
  );
}

/** Basket line: the choice as text; a click opens a dialog to change it. `value` null = not chosen yet. */
export function PiecesLineButton({ setSize, price, setPrice, lang, qty, value, onChange }: {
  setSize: number; price: number; setPrice: number; lang: string; qty: number; value: OrderPiecesChoice | null; onChange: (v: OrderPiecesChoice) => void;
}) {
  const { t } = useTranslation('orders');
  const [open, setOpen] = useState(false);
  return (
    <div className="text-xs text-slate-600">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`w-full flex items-start gap-2 rounded-lg border px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${value ? 'border-slate-300' : 'border-rose-400'}`}
      >
        <Layers className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
        <span className={`min-w-0 break-words ${value ? 'text-slate-900' : 'text-slate-500'}`}>
          {value ? piecesSummary(t, value, qty, setSize) : t('pieces.required')}
        </span>
      </button>
      {open && (
        <PiecesDialog
          setSize={setSize}
          price={price}
          setPrice={setPrice}
          lang={lang}
          value={value}
          onClose={() => setOpen(false)}
          onConfirm={(v) => {
            setOpen(false);
            onChange(v);
          }}
        />
      )}
    </div>
  );
}

function PiecesDialog({ setSize, price, setPrice, lang, value, onClose, onConfirm }: {
  setSize: number; price: number; setPrice: number; lang: string; value: OrderPiecesChoice | null; onClose: () => void; onConfirm: (v: OrderPiecesChoice) => void;
}) {
  const { t } = useTranslation('orders');
  const [draft, setDraft] = useState<OrderPiecesChoice>(value ?? { mode: 'set' });
  const ok = draft.mode === 'set' || draft.visuals.length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Portal: the basket is sticky (its own stacking context), like ScenarioPicker.
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4 font-th-body text-th-ink" onClick={(e) => e.stopPropagation()}>
      <div role="dialog" aria-modal="true" aria-label={t('pieces.visualsLabel')} className="bg-white rounded-xl max-w-md w-full">
        <div className="flex justify-end p-3 pb-0">
          <button type="button" onClick={onClose} aria-label={t('scenario.cancel')} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-5 pb-5">
          <PiecesChoice setSize={setSize} price={price} setPrice={setPrice} lang={lang} value={draft} onChange={setDraft} />
        </div>
        <div className="flex justify-end gap-2 p-5 border-t border-slate-200">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">{t('scenario.cancel')}</button>
          <button type="button" disabled={!ok} onClick={() => onConfirm(draft)} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-40">
            {t('scenario.confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
