import { useTranslation } from 'react-i18next';
import { NAMED_RANGES, type RangeKey } from '../../lib/goRanking';

// The time-window selector of every licensee ranking: GO / Spot
// (GoSessionsView) and Playground (PlaygroundPeriodRanking).

interface RankingRangePickerProps {
  range: RangeKey;
  onRange: (range: RangeKey) => void;
  /** datetime-local values, in the viewer's time. */
  customFrom: string;
  customTo: string;
  onCustomFrom: (value: string) => void;
  onCustomTo: (value: string) => void;
}

const RANGES: RangeKey[] = [...NAMED_RANGES, 'custom'];

/** The range buttons. */
export function RankingRangeButtons({ range, onRange }: Pick<RankingRangePickerProps, 'range' | 'onRange'>) {
  const { t } = useTranslation('client');
  return (
    <div className="flex flex-wrap items-center gap-2">
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          onClick={() => onRange(r)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            range === r ? 'bg-emerald-600 text-white' : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
          }`}
        >
          {t(`goSessions.range_${r}`)}
        </button>
      ))}
    </div>
  );
}

/** The From / To fields of the custom range. */
export function RankingCustomRange({
  customFrom,
  customTo,
  onCustomFrom,
  onCustomTo,
}: Pick<RankingRangePickerProps, 'customFrom' | 'customTo' | 'onCustomFrom' | 'onCustomTo'>) {
  const { t } = useTranslation('client');
  const field = (label: string, value: string, onChange: (value: string) => void) => (
    <label className="text-xs text-slate-600">
      <span className="mb-1 block font-medium">{label}</span>
      <input
        type="datetime-local"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
      />
    </label>
  );
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
      {field(t('goSessions.from'), customFrom, onCustomFrom)}
      {field(t('goSessions.to'), customTo, onCustomTo)}
    </div>
  );
}

/** Buttons, then the From / To fields when "Custom" is picked. */
export function RankingRangePicker(props: RankingRangePickerProps) {
  return (
    <>
      <RankingRangeButtons range={props.range} onRange={props.onRange} />
      {props.range === 'custom' && <RankingCustomRange {...props} />}
    </>
  );
}
