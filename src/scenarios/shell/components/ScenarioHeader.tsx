/**
 * Shell header - back button, scenario title, game-type badge.
 *
 * Plan: C:\Users\faure\.claude\plans\wiggly-baking-spring.md (Stage 2 section)
 */

import { ArrowLeft, Eye, Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useScenarioEditor } from '../useScenarioEditor';
import { getLocalized } from '../../i18n/getLocalized';
import type { Lang } from '../../i18n/types';
import { HelpButton } from '../../../help';

export function ScenarioHeader() {
  const { t } = useTranslation('editor');
  const editor = useScenarioEditor();
  const meta = editor.gameMeta as Record<string, unknown>;
  const title = getLocalized(
    meta.title as never,
    editor.currentLanguage as Lang,
    editor.defaultLanguage as Lang,
  );
  // Details / Translations leave the editor: don't drop unsaved edits silently.
  const leave = (go: () => void) => {
    if (editor.isDirty && !window.confirm(t('header.leaveUnsaved'))) return;
    go();
  };
  return (
    <div className="flex items-center justify-between bg-white border-b border-gray-200 px-6 py-4">
      <div className="flex items-center gap-3">
        <button
          onClick={editor.onBack}
          className="p-2 hover:bg-gray-100 rounded-lg transition-colors"
          aria-label={t('header.back')}
        >
          <ArrowLeft className="w-5 h-5 text-gray-600" />
        </button>
        <div>
          <div className="text-xs uppercase tracking-wide text-gray-500">{editor.adapter.label}</div>
          <h1 className="text-lg font-semibold text-gray-900">
            {title || <span className="text-gray-400">{t('header.untitled')}</span>}
          </h1>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {editor.onOpenDetails && (
          <button
            type="button"
            onClick={() => leave(editor.onOpenDetails!)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 hover:bg-gray-50"
          >
            <Eye className="w-4 h-4" />
            {t('header.details')}
          </button>
        )}
        {editor.isAdmin && editor.onOpenTranslations && (
          <button
            type="button"
            onClick={() => leave(editor.onOpenTranslations!)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-sm text-gray-700 hover:bg-gray-50"
          >
            <Languages className="w-4 h-4" />
            {t('header.translations')}
          </button>
        )}
        <HelpButton chapter="scenario-editor" label={t('header.help')} className="text-slate-500 hover:text-slate-800" />
        {editor.isDirty && (
          <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-full border border-amber-200">
            {t('header.unsavedChanges')}
          </span>
        )}
      </div>
    </div>
  );
}