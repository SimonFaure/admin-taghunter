import { useTranslation } from 'react-i18next';
import { copyrightYears } from '../lib/copyright';

// "© 2026 Ludiom. Tous droits réservés." - login page and sidebar footers.
export function CopyrightNotice({ className = '' }: { className?: string }) {
  const { t } = useTranslation('footer');
  return <p className={`text-[11px] leading-snug ${className}`}>{t('copyright', { years: copyrightYears() })}</p>;
}
