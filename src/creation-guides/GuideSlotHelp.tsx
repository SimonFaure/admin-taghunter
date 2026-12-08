import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, BookOpen, ExternalLink, X } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { checkImage, type ImageWarning } from './checkImage';
import { findGuide, useGuides } from './data';
import { Bullets, GuideDownloads, GuideKey, GuideTable, LevelBadge, Picture, Rich, useSpecLine } from './parts';
import { canSeeGuide } from './release';
import type { Guide } from './types';

/** Rules shown in the side panel; the full guide lists them all. */
const PANEL_RULES = 5;

/**
 * Everything an upload field needs from the guides: the visible guide of its slot (null
 * when there is none), and the warnings of the last uploaded image.
 */
export function useSlotGuide(gameType: string, slotKey: string, isAdmin: boolean) {
  const { data } = useGuides();
  const found = findGuide(data, gameType, slotKey);
  const guide = found && canSeeGuide(found, isAdmin) ? found : null;
  const [warnings, setWarnings] = useState<ImageWarning[]>([]);
  // A slow check must not overwrite the result of a newer file.
  const run = useRef(0);
  const clear = () => {
    run.current++;
    setWarnings([]);
  };
  /** Never throws and never delays the upload. */
  const check = (file: File) => {
    clear();
    if (!guide) return;
    const id = run.current;
    void checkImage(file, guide)
      .then((w) => {
        if (run.current === id) setWarnings(w);
      })
      .catch((err) => console.warn('[creation-guides] image not checked', err));
  };
  return { guide, warnings, check, clear };
}

/** "1500 × 300 px · transparent PNG · View guide", always visible under a slot's name. */
export function GuideLine({ guide, gameType }: { guide: Guide | null; gameType: string }) {
  const { t } = useTranslation('creationGuides');
  const specLine = useSpecLine();
  const [open, setOpen] = useState(false);
  if (!guide) return null;
  return (
    <>
      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-gray-600">
        <span>{specLine(guide)}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 rounded font-medium text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
        >
          <BookOpen className="h-3 w-3" aria-hidden="true" />
          {t('open')}
        </button>
      </div>
      {open && <GuidePanel guide={guide} gameType={gameType} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Warnings about the image just uploaded. They never block anything. */
export function GuideWarnings({ warnings }: { warnings: ImageWarning[] }) {
  const { t } = useTranslation('creationGuides');
  if (warnings.length === 0) return null;
  return (
    <div role="status" className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
      <div className="flex items-center gap-1.5 font-semibold">
        <AlertTriangle className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
        {t('check.title')}
      </div>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {warnings.map((w) => (
          <li key={w.key}>{t(`check.${w.key}`, w.values ?? {})}</li>
        ))}
      </ul>
    </div>
  );
}

function GuidePanel({ guide, gameType, onClose }: { guide: Guide; gameType: string; onClose: () => void }) {
  const { t, i18n } = useTranslation('creationGuides');
  const { data } = useGuides();
  const { userType } = useAuth();
  const specLine = useSpecLine();
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Keyboard: focus moves in, stays inside, Escape closes, then goes back to the button.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const items = panelRef.current.querySelectorAll<HTMLElement>('a[href], button');
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  const scope = guide.gameType === 'common' ? 'common' : gameType;
  const h3 = 'mb-2 text-sm font-bold text-th-ink';

  // Portaled: the editor has its own stacking contexts. React events still bubble to the
  // upload field, which handles drops, so they are stopped here.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-slate-900/40 text-left"
      onClick={onClose}
      onDragEnter={(e) => e.stopPropagation()}
      onDragOver={(e) => e.stopPropagation()}
      onDrop={(e) => e.stopPropagation()}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-xl flex-col bg-white font-th-body text-sm text-th-ink2 shadow-2xl"
      >
        <div className="flex items-start gap-3 border-b border-th-border px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id={titleId} className="text-lg font-bold text-th-ink">{guide.title}</h2>
              <LevelBadge level={guide.level} />
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {specLine(guide)} · {guide.ref} · v{guide.version}
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-accent-light"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {data && userType !== 'admin' && data.lang !== i18n.language.split('-')[0] && <p className="text-th-muted">{t('frenchOnly')}</p>}
          {guide.short ? (
            <>
              <div className="flex flex-wrap items-center gap-4">
                {guide.pics.map((p) => (
                  <Picture key={p.src} img={p} alt="" />
                ))}
              </div>
              <GuideTable rows={[[t('guide.size'), guide.size], [t('guide.shown'), guide.shown], [t('guide.tip'), guide.tip]]} />
            </>
          ) : (
            <>
              <Picture img={guide.hero} alt={guide.title} className="w-full" />
              <section>
                <h3 className={h3}>{t('guide.key')}</h3>
                <GuideKey guide={guide} />
                <p className="mt-2 text-xs text-slate-500">{t('guide.units')}</p>
              </section>
              <section>
                <h3 className={h3}>{t('guide.rules')}</h3>
                <Bullets items={guide.rules.slice(0, PANEL_RULES)} />
              </section>
              <section>
                <h3 className={h3}>{t('guide.after')}</h3>
                <Bullets items={guide.after} ordered />
                <p className="mt-3 border-l-4 border-amber-400 bg-amber-50 px-3 py-2">
                  <strong>{t('guide.test')}</strong> · <Rich text={guide.test} />
                </p>
              </section>
              <section>
                <h3 className={h3}>{t('guide.downloads')}</h3>
                <GuideDownloads guide={guide} />
              </section>
            </>
          )}
        </div>

        <div className="border-t border-th-border px-5 py-3">
          {/* New tab: unsaved work in the editor stays open. */}
          <a
            href={`/studio/guides/${scope}/${guide.ref}`}
            target="_blank"
            rel="noopener"
            className="inline-flex min-h-[40px] items-center gap-2 rounded font-semibold text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300"
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('openFull')} <span className="font-normal text-slate-500">{t('newTab')}</span>
          </a>
        </div>
      </div>
    </div>,
    document.body,
  );
}
