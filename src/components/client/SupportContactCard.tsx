import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LifeBuoy, Mail, Phone, Smartphone } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';
import { authFetch } from '../../lib/authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const DEFAULT_EMAIL = 'support@taghunter.fr';

interface SupportInfo {
  email: string;
  phone: string;
}

// Fetched once per page load; the e-mail and phone are edited by an admin in
// Dev > Paramètres (platform_settings.php).
let cached: Promise<SupportInfo> | null = null;
function loadSupport(): Promise<SupportInfo> {
  cached ??= authFetch(`${API_BASE_URL}/platform_settings.php?action=support`)
    .then((r) => (r.ok ? r.json() : null))
    .then((body) => ({
      email: (body?.data?.email as string) || DEFAULT_EMAIL,
      phone: (body?.data?.phone as string) || '',
    }))
    .catch(() => {
      cached = null;
      return { email: DEFAULT_EMAIL, phone: '' };
    });
  return cached;
}

// D-060: "Contact et support" block, on the licensee home and the Aide page.
// The GO/SPOT advice only shows to licensees that have GO or SPOT.
export function SupportContactCard({ className = '' }: { className?: string }) {
  const { t } = useTranslation('support');
  const { user } = useAuth();
  const access = getAppAccess(user);
  const [info, setInfo] = useState<SupportInfo>({ email: DEFAULT_EMAIL, phone: '' });

  useEffect(() => {
    let cancelled = false;
    void loadSupport().then((i) => {
      if (!cancelled) setInfo(i);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const telHref = `tel:${info.phone.replace(/[^0-9+]/g, '')}`;

  return (
    <section
      aria-labelledby="support-contact-title"
      className={`rounded-th-xl border border-th-border bg-white px-6 py-5 ${className}`}
    >
      <h2 id="support-contact-title" className="m-0 mb-4 flex items-center gap-2 font-th-display text-lg font-semibold">
        <LifeBuoy className="h-5 w-5 text-th-accent" aria-hidden="true" />
        {t('title')}
      </h2>
      <div className="grid gap-5 sm:grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
        <div className="flex gap-3">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-th-sm bg-[#EEF0FF] text-[#4C3FD1]">
            <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="min-w-0 text-sm">
            <div className="font-semibold text-th-ink">{t('emailLabel')}</div>
            <a href={`mailto:${info.email}`} className="break-all font-medium text-[#4C3FD1] hover:underline">
              {info.email}
            </a>
            <p className="m-0 mt-0.5 text-th-muted">{t('emailHours')}</p>
          </div>
        </div>

        {info.phone && (
          <div className="flex gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-th-sm bg-[#FDECEE] text-[#B42330]">
              <Phone className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 text-sm">
              <div className="font-semibold text-th-ink">{t('phoneLabel')}</div>
              <a href={telHref} className="font-medium text-[#B42330] hover:underline">
                {info.phone}
              </a>
              <p className="m-0 mt-0.5 text-th-muted">{t('phoneWhen')}</p>
            </div>
          </div>
        )}

        {(access.go || access.spot) && (
          <div className="flex gap-3">
            <span className="flex h-10 w-10 flex-none items-center justify-center rounded-th-sm bg-[#E7F6EE] text-[#187A43]">
              <Smartphone className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0 text-sm">
              <div className="font-semibold text-th-ink">{t('goSpotLabel')}</div>
              <p className="m-0 mt-0.5 text-th-muted">{t('goSpotTip')}</p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
