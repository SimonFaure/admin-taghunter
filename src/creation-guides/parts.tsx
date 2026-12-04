import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Download, FileText, Layers, Package, PenTool, X } from 'lucide-react';
import type { FullGuide, Guide, GuideImage, GuideLevel, GuideScope } from './types';

/** Text from the guides: only **bold** is supported. */
export function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part))}
    </>
  );
}

export function Picture({ img, alt, className = '' }: { img: GuideImage; alt: string; className?: string }) {
  return <img src={img.src} width={img.w} height={img.h} alt={alt} loading="lazy" className={`h-auto max-w-full ${className}`} />;
}

const LEVEL_STYLE: Record<GuideLevel, string> = {
  required: 'bg-th-accent-soft text-th-accent',
  recommended: 'bg-amber-50 text-amber-800',
  optional: 'bg-slate-100 text-slate-600',
};

export function LevelBadge({ level }: { level: GuideLevel }) {
  const { t } = useTranslation('creationGuides');
  return (
    <span className={`inline-flex flex-none whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${LEVEL_STYLE[level]}`}>
      {t(`level.${level}`)}
    </span>
  );
}

// Product names, the same in every language ("Quest", not the licensee badge's "Tagquest").
export const SCOPE_NAME: Partial<Record<GuideScope, string>> = { mystery: 'Mystery', tagquest: 'Quest', tracks: 'Track', clash: 'Clash' };
export const SCOPE_BG: Record<GuideScope, string> = {
  common: 'bg-[#8f1d2c]',
  mystery: 'bg-th-mystery',
  tagquest: 'bg-th-tagquest',
  tracks: 'bg-th-tracks',
  clash: 'bg-th-clash',
};

/** Focus colours per game type (full class names, so Tailwind keeps them). */
export const SCOPE_OUTLINE: Record<GuideScope, string> = {
  common: 'focus-visible:outline-[#8f1d2c]',
  mystery: 'focus-visible:outline-th-mystery',
  tagquest: 'focus-visible:outline-th-tagquest',
  tracks: 'focus-visible:outline-th-tracks',
  clash: 'focus-visible:outline-th-clash',
};
export const SCOPE_RING: Record<GuideScope, string> = {
  common: 'ring-[#8f1d2c]',
  mystery: 'ring-th-mystery',
  tagquest: 'ring-th-tagquest',
  tracks: 'ring-th-tracks',
  clash: 'ring-th-clash',
};

/** "1500 × 300 px · PNG transparent": the line shown under an upload slot. */
export function useSpecLine(): (guide: Guide) => string {
  const { t } = useTranslation('creationGuides');
  return (guide) =>
    guide.line ??
    `${guide.canvas[0]} × ${guide.canvas[1]} px · ${t(guide.check.alpha === 'required' ? 'format.pngAlpha' : 'format.opaque')}`;
}

export function GuideKey({ guide }: { guide: FullGuide }) {
  return (
    <ul className="space-y-2">
      {guide.key.map((k) => (
        <li key={k.n} className="flex gap-2.5">
          <span
            className="mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: k.color }}
          >
            {k.n}
          </span>
          <span>
            <strong>
              {k.title}
              {k.measure ? ` (${k.measure})` : ''}.
            </strong>{' '}
            <Rich text={k.text} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Bullets({ items, ordered }: { items: string[]; ordered?: boolean }) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <List className={`${ordered ? 'list-decimal' : 'list-disc'} space-y-1.5 pl-5`}>
      {items.map((item) => (
        <li key={item}>
          <Rich text={item} />
        </li>
      ))}
    </List>
  );
}

export function GuideTable({ head, rows }: { head?: string[]; rows: (string | number)[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        {head && (
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="border border-slate-200 bg-slate-50 px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={`border border-slate-200 px-3 py-2 align-top ${!head && j === 0 ? 'w-36 bg-slate-50 font-semibold' : ''}`}>
                  <Rich text={String(cell)} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function FileLink({ href, icon, primary, children }: { href: string; icon: ReactNode; primary?: boolean; children: ReactNode }) {
  return (
    <a
      href={href}
      download
      className={`inline-flex min-h-[40px] items-center gap-2 rounded-th-sm px-3.5 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-accent-light ${
        primary ? 'bg-th-accent text-white hover:bg-[#b8232d]' : 'border border-th-border-strong bg-white text-th-ink hover:bg-slate-50'
      }`}
    >
      {icon}
      {children}
    </a>
  );
}

const ICON = 'h-4 w-4 flex-none';

export function GuideDownloads({ guide }: { guide: FullGuide }) {
  const { t } = useTranslation('creationGuides');
  const { kit, pdf, gabarits, calques } = guide.files;
  // "MYS-BONUS-6-v1.svg" → "6": tells the formats apart when there are several.
  const format = (url: string, all: string[]) => (all.length > 1 ? ` · ${/-(\d+)-v\d+\.\w+$/.exec(url)?.[1] ?? ''}` : '');
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <FileLink href={kit} primary icon={<Package className={ICON} aria-hidden="true" />}>{t('guide.kit')}</FileLink>
        <FileLink href={pdf} icon={<FileText className={ICON} aria-hidden="true" />}>{t('guide.pdf')}</FileLink>
        {gabarits.map((f) => (
          <FileLink key={f} href={f} icon={<PenTool className={ICON} aria-hidden="true" />}>{t('guide.gabarit') + format(f, gabarits)}</FileLink>
        ))}
        {calques.map((f) => (
          <FileLink key={f} href={f} icon={<Layers className={ICON} aria-hidden="true" />}>{t('guide.calque') + format(f, calques)}</FileLink>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">{t('guide.kitHint')}</p>
    </div>
  );
}

export function GuideExamples({ guide }: { guide: FullGuide }) {
  const { t } = useTranslation('creationGuides');
  return (
    <div className="space-y-5">
      {guide.examples.map((group, gi) => (
        <div key={gi}>
          {group.title && <h3 className="mb-2 text-sm font-semibold text-slate-700">{group.title}</h3>}
          <div className={`grid grid-cols-2 gap-3 ${group.items.length > 3 ? 'sm:grid-cols-4' : group.items.length === 3 ? 'md:grid-cols-3' : ''}`}>
            {group.items.map((item, i) => (
              <figure
                key={i}
                className={item.ok === null ? '' : `rounded-th-sm border-2 p-2.5 ${item.ok ? 'border-emerald-600' : 'border-red-600'}`}
              >
                {item.ok !== null && (
                  <div className={`mb-2 flex items-center gap-1.5 text-sm font-bold ${item.ok ? 'text-emerald-700' : 'text-red-700'}`}>
                    {item.ok ? <Check className="h-4 w-4" aria-hidden="true" /> : <X className="h-4 w-4" aria-hidden="true" />}
                    {t(item.ok ? 'guide.good' : 'guide.bad')}
                  </div>
                )}
                <Picture img={item.img} alt="" className="w-full rounded" />
                <figcaption className="mt-1.5 text-xs text-slate-600">{item.text}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export const DownloadIcon = () => <Download className={ICON} aria-hidden="true" />;
export const KitIcon = () => <Package className={ICON} aria-hidden="true" />;
