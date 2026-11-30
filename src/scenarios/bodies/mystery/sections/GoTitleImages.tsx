/**
 * The scenario title on the GO / Spot player's start screen, per language: an
 * uploaded image, or (no image) the title as text in the scenario font.
 *
 * One row per scenario language. The files are ordinary image-bucket assets
 * (`go_title_image_<lang>`, see mediaSlots), persisted in `medias.images` on the
 * next save and shipped by go.php as `title_images`.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScenarioEditor } from '../../../shell/useScenarioEditor';
import { resolveFontFamily } from '../../../../fonts/resolveFontFamily';
import { LANGUAGES, type Lang } from '../../../../i18n/languages';
import { goTitleImageKey } from '../mediaSlots';

/** The title text a phone shows for `lang` (same fallback order as the app). */
function titleText(title: unknown, lang: string, defaultLang: string): string {
  if (typeof title === 'string') return title;
  if (!title || typeof title !== 'object') return '';
  const map = title as Record<string, string | undefined>;
  return map[lang] || map[defaultLang] || Object.values(map).find(Boolean) || '';
}

export function GoTitleImages() {
  const { t } = useTranslation();
  const editor = useScenarioEditor();
  const meta = editor.gameMeta as Record<string, unknown>;

  const [busyLang, setBusyLang] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileFor = (lang: string) => String(meta[goTitleImageKey(lang)] ?? '');
  const setFile = (lang: string, filename: string) =>
    editor.setGameMeta(
      (m) => ({ ...(m as Record<string, unknown>), [goTitleImageKey(lang)]: filename }) as typeof m,
    );

  async function upload(lang: string, file: File) {
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError(t('editorMystery:goSpot.titleNotImage'));
      return;
    }
    const previous = fileFor(lang);
    setBusyLang(lang);
    try {
      const filename = await editor.uploadAsset(goTitleImageKey(lang), file);
      setFile(lang, filename);
      // Queue the replaced file for cleanup (unlinked after the next save).
      if (previous && previous !== filename) editor.deleteAsset(previous);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('editorMystery:goSpot.titleUploadFailed'));
    } finally {
      setBusyLang(null);
    }
  }

  function remove(lang: string) {
    const previous = fileFor(lang);
    if (previous) editor.deleteAsset(previous);
    setFile(lang, '');
  }

  const fontFamily = resolveFontFamily(typeof meta.font === 'string' ? meta.font : '');

  return (
    <div className="mt-4 border-t border-gray-200 pt-4">
      <div className="text-sm font-medium text-gray-800">{t('editorMystery:goSpot.titleLabel')}</div>
      <p className="mt-1 text-xs text-gray-500">{t('editorMystery:goSpot.titleHint')}</p>
      {error && <div className="mt-2 text-xs text-red-600">{error}</div>}

      <div className="mt-2 space-y-2">
        {editor.availableLanguages.map((lang) => {
          const file = fileFor(lang);
          const busy = busyLang !== null;
          return (
            <div key={lang} className="flex items-center gap-3 rounded-lg border border-gray-200 p-2 text-sm">
              <span className="w-24 shrink-0 text-gray-700">
                {LANGUAGES[lang as Lang]?.nativeName ?? lang}
              </span>
              {/* Dark, like the start screen it will sit on. */}
              <div className="flex h-16 min-w-0 flex-1 items-center justify-center overflow-hidden rounded bg-slate-900 px-3">
                {file ? (
                  <img
                    src={editor.getMediaUrl(file)}
                    alt={titleText(meta.title, lang, editor.defaultLanguage)}
                    className="max-h-14 max-w-full object-contain"
                  />
                ) : (
                  <span
                    className="truncate text-xl text-slate-200"
                    style={fontFamily ? { fontFamily } : undefined}
                  >
                    {titleText(meta.title, lang, editor.defaultLanguage)}
                  </span>
                )}
              </div>
              {!file && (
                <span className="shrink-0 text-xs text-gray-400">
                  {t('editorMystery:goSpot.titleAsText')}
                </span>
              )}
              <label
                className={`shrink-0 rounded bg-blue-50 px-2 py-1 text-xs text-blue-700 focus-within:ring-2 focus-within:ring-blue-400 ${
                  busy ? 'opacity-50' : 'cursor-pointer hover:bg-blue-100'
                }`}
              >
                {busyLang === lang
                  ? '...'
                  : t(file ? 'editorMystery:goSpot.titleReplace' : 'editorMystery:goSpot.titleUpload')}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) void upload(lang, f);
                  }}
                />
              </label>
              {file && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove(lang)}
                  className="shrink-0 rounded bg-red-50 px-2 py-1 text-xs text-red-700 hover:bg-red-100 disabled:opacity-50"
                >
                  {t('editorMystery:goSpot.titleRemove')}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
