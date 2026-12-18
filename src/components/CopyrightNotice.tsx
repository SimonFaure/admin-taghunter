import { useTranslation } from 'react-i18next';
import { copyrightYears } from '../lib/copyright';

// D-059: the legal pages are static files in public/legal (French only).
// false until public/legal/{mentions-legales,confidentialite}.html are deployed
// (texts awaiting Coralie's validation, 2026-12-18): no link before then.
export const LEGAL_PAGES_LIVE = false;
export const LEGAL_NOTICE_URL = '/legal/mentions-legales.html';
export const PRIVACY_URL = '/legal/confidentialite.html';

// "© 2026 Ludiom. Tous droits réservés." + legal links - login page and sidebar footers.
export function CopyrightNotice({ className = '' }: { className?: string }) {
  const { t } = useTranslation('footer');
  return (
    <div className={`text-[11px] leading-snug ${className}`}>
      <p className="m-0">{t('copyright', { years: copyrightYears() })}</p>
      {LEGAL_PAGES_LIVE && <p className="m-0 mt-0.5">
        <a href={LEGAL_NOTICE_URL} target="_blank" rel="noopener" className="underline-offset-2 hover:underline">
          {t('legalNotice')}
        </a>
        {' · '}
        <a href={PRIVACY_URL} target="_blank" rel="noopener" className="underline-offset-2 hover:underline">
          {t('privacy')}
        </a>
      </p>}
    </div>
  );
}
