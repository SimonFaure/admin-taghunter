import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Film, Search, X } from 'lucide-react';
import { scenarioFits, scenarioLabel } from '../../../lib/ordersFormat';
import type { OrderLineScenario, OrderProduct, OrderScenarioOption } from '../../../types/orders';

// Which scenario a purchase or rental is for (products with scenario_choice):
// ONE scenario per basket line (D-033 follow-up 08/12: several per line made the
// order unclear). Pick it in the licensee's own list, or type another title.
// Another scenario = add the product again. Used on the product card, in the
// product popup and on the basket lines.
// A product limited to some game types only lists the scenarios of those types.
// Server side: backend/utils/OrdersScenarios.php (MAX_TITLE below mirrors it).

const MAX_TITLE = 120;
const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function ScenarioPicker({ product, scenarios, value, onChange, invalid = false }: {
  product: OrderProduct; scenarios: OrderScenarioOption[]; value: OrderLineScenario[]; onChange: (v: OrderLineScenario[]) => void; invalid?: boolean;
}) {
  const { t } = useTranslation('orders');
  const [open, setOpen] = useState(false);
  const options = useMemo(() => scenarios.filter((s) => scenarioFits(product, s)), [scenarios, product]);
  return (
    <div className="text-xs text-slate-600">
      <span className="block">{t('scenario.label')}</span>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`mt-1 w-full flex items-start gap-2 rounded-lg border px-2 py-1.5 text-left text-sm hover:bg-slate-50 ${invalid ? 'border-rose-400' : 'border-slate-300'}`}
      >
        <Film className="w-4 h-4 mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
        {value.length ? (
          <span className="min-w-0 break-words text-slate-900">{value.map(scenarioLabel).join(', ')}</span>
        ) : (
          <span className="text-slate-500">{t('scenario.choose')}</span>
        )}
      </button>
      {invalid && <span className="mt-1 block text-rose-600">{t('scenario.required')}</span>}
      {open && (
        <PickerDialog
          options={options}
          typeNames={product.scenario_type_names ?? []}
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

function PickerDialog({ options, typeNames, value, onClose, onConfirm }: {
  options: OrderScenarioOption[]; typeNames: string[]; value: OrderLineScenario[]; onClose: () => void; onConfirm: (v: OrderLineScenario[]) => void;
}) {
  const { t } = useTranslation('orders');
  // Either a listed scenario (id) or a typed title (other), never both.
  const [id, setId] = useState<number | null>(() => (value.length === 1 && value[0].id != null ? value[0].id : null));
  const [other, setOther] = useState(() => (value.length === 1 && value[0].id == null ? value[0].title : ''));
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const shown = useMemo(() => {
    const q = norm(query.trim());
    return q ? options.filter((s) => norm(scenarioLabel(s)).includes(q)) : options;
  }, [options, query]);

  const otherTitle = other.trim();
  const listed = id != null ? options.find((s) => s.id === id) : undefined;
  const ok = !!listed || !!otherTitle;
  const confirm = () => onConfirm(listed ? [listed] : [{ id: null, title: otherTitle, type: null }]);

  // Portal: the basket is sticky (its own stacking context) and cards clip their overflow.
  // React still bubbles clicks to the product popup, whose backdrop click closes it.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4 font-th-body text-th-ink"
      onClick={(e) => e.stopPropagation()}
    >
      <div role="dialog" aria-modal="true" aria-label={t('scenario.title')} className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 p-5 border-b border-slate-200">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">{t('scenario.title')}</h3>
            {typeNames.length > 0 && (
              <p className="mt-1 text-sm text-slate-700">{t('scenario.onlyTypes', { types: typeNames.join(', ') })}</p>
            )}
            <p className="mt-1 text-xs text-slate-500">{t('scenario.hint')}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t('scenario.cancel')} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col gap-3 p-5">
          {options.length > 0 && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('scenario.search')}
                  aria-label={t('scenario.search')}
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <ul className="flex-1 min-h-[8rem] overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {shown.length === 0 && <li className="p-4 text-center text-sm text-slate-500">{t('scenario.noMatch')}</li>}
                {shown.map((s) => (
                  <li key={s.id}>
                    <label className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="radio"
                        name="order-scenario"
                        checked={id === s.id}
                        onChange={() => {
                          setId(s.id as number);
                          setOther('');
                        }}
                      />
                      <span className="flex-1 min-w-0 break-words text-sm text-slate-900">{s.title}</span>
                      {s.type && <span className="shrink-0 text-xs text-slate-500">{s.type}</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
          <label className="block text-sm text-slate-700">
            {t('scenario.other')}
            <input
              value={other}
              onChange={(e) => {
                setOther(e.target.value);
                if (e.target.value.trim()) setId(null);
              }}
              maxLength={MAX_TITLE}
              placeholder={t('scenario.otherPlaceholder')}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 p-5 border-t border-slate-200">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">{t('scenario.cancel')}</button>
          <button type="button" disabled={!ok} onClick={confirm} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm disabled:opacity-40">
            {t('scenario.confirm')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
