import { useTranslation } from 'react-i18next';
import { copyrightYears } from '../lib/copyright';

// D-059: the legal pages are static files in public/legal, in French (the
// reference version), English and Spanish; each page links to the other two.
// false until public/legal/ is deployed (texts awaiting Coralie's validation,
// 2026-12-18): no link before then.
export const LEGAL_PAGES_LIVE = false;

const LEGAL_PAGES: Record<'fr' | 'en' | 'es', { notice: string; privacy: string }> = {
  fr: { notice: '/legal/mentions-legales.html', privacy: '/legal/confidentialite.html' },
  en: { notice: '/legal/legal-notice.html', privacy: '/legal/privacy.html' },
  es: { notice: '/legal/aviso-legal.html', privacy: '/legal/privacidad.html' },
};

/** The legal pages in the given UI language; English for any other language. */
export function legalPages(lang: string | undefined) {
  const base = (lang ?? '').slice(0, 2).toLowerCase();
  return base === 'fr' || base === 'es' ? LEGAL_PAGES[base] : LEGAL_PAGES.en;
}

// "© 2026 Ludiom. Tous droits réservés." + legal links - login page and sidebar footers.
export function CopyrightNotice({ className = '' }: { className?: string }) {
  const { t, i18n } = useTranslation('footer');
  const pages = legalPages(i18n.resolvedLanguage ?? i18n.language);
  return (
    <div className={`text-[11px] leading-snug ${className}`}>
      <p className="m-0">{t('copyright', { years: copyrightYears() })}</p>
      {LEGAL_PAGES_LIVE && <p className="m-0 mt-0.5">
        <a href={pages.notice} target="_blank" rel="noopener" className="underline-offset-2 hover:underline">
          {t('legalNotice')}
        </a>
        {' · '}
        <a href={pages.privacy} target="_blank" rel="noopener" className="underline-offset-2 hover:underline">
          {t('privacy')}
        </a>
      </p>}
    </div>
  );
}
