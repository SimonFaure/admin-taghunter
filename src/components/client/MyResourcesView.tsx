// D-063 Ressources: the licensee's files (replaces the licensee Dropbox).
// Memory: project_licensee_resources_d063.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertCircle, BookOpen, Download, Loader2 } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { getAppAccess } from '../../auth/appAccess';
import { GUIDES_OPEN } from '../../creation-guides/release';
import { HelpButton } from '../../help';
import { resourcesApi, type ResourcesView } from '../../lib/resourcesApi';
import { ResourceViewer } from '../resources/ResourceViewer';

export function MyResourcesView() {
  const { t } = useTranslation('resources');
  const { user } = useAuth();
  const access = useMemo(() => getAppAccess(user), [user]);
  const [view, setView] = useState<ResourcesView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setView(await resourcesApi.list());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const card =
    'flex items-center gap-3 px-4 py-3 bg-white border border-slate-200 rounded-xl hover:border-slate-300 hover:shadow-sm transition-all';

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{t('title')}</h2>
          <p className="text-slate-600 mt-1">{t('description')}</p>
        </div>
        <HelpButton chapter="resources" className="text-slate-400 hover:text-slate-700" />
      </div>

      {/* Tag Hunter classique: the existing download pages stay where they are. */}
      {access.playground && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link to="/my/tutorial-downloads" className={card}>
            <Download className="w-5 h-5 text-slate-500" />
            <span className="text-sm font-medium text-slate-800">{t('alsoTutorials')}</span>
          </Link>
          {GUIDES_OPEN && (
            <Link to="/my/guides" className={card}>
              <BookOpen className="w-5 h-5 text-slate-500" />
              <span className="text-sm font-medium text-slate-800">{t('alsoGuides')}</span>
            </Link>
          )}
        </div>
      )}

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          <span>{t('error')}</span>
          <button onClick={() => void load()} className="ml-auto text-sm underline">
            {t('retry')}
          </button>
        </div>
      )}

      {!view && !error && (
        <div className="flex items-center gap-2 text-slate-500 py-8">
          <Loader2 className="w-5 h-5 animate-spin" />
          {t('loading')}
        </div>
      )}

      {view && <ResourceViewer view={view} />}
    </div>
  );
}
