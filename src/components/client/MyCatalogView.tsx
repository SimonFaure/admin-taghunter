import { useTranslation } from 'react-i18next';
import { LayoutGrid } from 'lucide-react';
import { ScenarioCatalogView } from '../ScenarioCatalogView';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';

// Client-portal page for the product catalog (the "Scenarios TH" sheet). Same
// grid the admin gets, in client mode: the whole product line - including
// scenarios this licensee has not bought - with the ones already in their
// account marked and clickable. D-052: a GO/SPOT-only licensee sees only the
// scenarios it holds. The grid itself lives in ScenarioCatalogView.
export function MyCatalogView() {
  const { t } = useTranslation('catalog');
  const { user } = useAuth();
  const heldOnly = getAppAccess(user).scenariosGoOnly;

  return (
    <div className="space-y-4">
      <div className="print:hidden">
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <LayoutGrid size={22} /> {t('title')}
        </h1>
        <p className="text-sm text-slate-500 mt-1">{t(heldOnly ? 'subtitleHeldOnly' : 'subtitle')}</p>
      </div>
      <ScenarioCatalogView audience="client" />
    </div>
  );
}
