// D-063: what a licensee sees on its Ressources page. Rendered by the licensee
// page (MyResourcesView) and by the admin "Voir comme…" preview, which passes
// `preview` so hidden items are shown greyed out with the reason.
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Download, Eye, ExternalLink, FileText, FolderOpen, Image as ImageIcon, Link2, Lock, Megaphone, Search, Share2, Film,
} from 'lucide-react';
import { canPreviewFile } from '../../lib/filePreview';
import { GameTypeBadge } from '../client/GameTypeBadge';
import {
  currentToken, formatBytes, inViewerLanguage, resourceFileUrl, resourceZipUrl, sectionChildren, sectionName,
  type HiddenReason, type ResourceItem, type ResourceSection, type ResourcesView, type ScenarioKit,
} from '../../lib/resourcesApi';

const MEDIA_BASE_URL = import.meta.env.VITE_MEDIA_BASE_URL || '';

function coverUrl(cover: string | null, uniqid: string): string | null {
  if (!cover) return null;
  if (cover.startsWith('http')) return cover;
  if (cover.startsWith('/')) return `${MEDIA_BASE_URL}${cover}`;
  return `${MEDIA_BASE_URL}/media/${uniqid}/${cover}`;
}

function ItemIcon({ item }: { item: ResourceItem }) {
  const cls = 'w-4 h-4 text-slate-500';
  if (item.kind === 'link') return <Link2 className={cls} />;
  const m = (item.mime_type || '').toLowerCase();
  if (m.startsWith('image/')) return <ImageIcon className={cls} />;
  if (m.startsWith('video/')) return <Film className={cls} />;
  return <FileText className={cls} />;
}

/**
 * One resource: title, chips, description, then open / download. Also used by the
 * scenario page's "Ressources" block, which passes hideTies (it is that scenario).
 */
export function ResourceItemRow({ item, hideTies = false }: { item: ResourceItem; hideTies?: boolean }) {
  const { t } = useTranslation('resources');
  const token = currentToken();
  const hidden: HiddenReason = item.hidden_reason ?? null;
  const viewable = item.kind === 'file' && canPreviewFile(item.mime_type, item.original_name);
  const btn =
    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors';
  return (
    <li className={`flex items-center justify-between gap-3 px-4 py-3 bg-white ${hidden ? 'opacity-50' : 'hover:bg-slate-50'}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="p-2 bg-slate-100 rounded-lg flex-shrink-0">
          <ItemIcon item={item} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800 flex items-center gap-2 flex-wrap">
            <span className="truncate">{item.title}</span>
            {item.is_new && (
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-semibold uppercase tracking-wide">
                {t('isNew')}
              </span>
            )}
            {item.language && (
              <span
                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[11px] font-semibold uppercase"
                title={t('languageChip', { lang: item.language.toUpperCase() })}
              >
                {item.language}
              </span>
            )}
            {hidden && (
              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[11px] font-medium">
                {t(`hidden.${hidden}`)}
              </span>
            )}
          </p>
          {!hideTies && item.game_types.length > 0 && (
            <div className="mt-1 flex items-center gap-1 flex-wrap">
              {item.game_types.map((gt) => (
                <GameTypeBadge key={gt} type={gt} />
              ))}
            </div>
          )}
          {!hideTies && (item.scenarios ?? []).length > 0 && (
            <p className="text-xs text-amber-800 mt-0.5">
              {t('tiedScenarios', { list: (item.scenarios ?? []).map((sc) => sc.title).join(', ') })}
            </p>
          )}
          {item.description && <p className="text-xs text-slate-500 mt-0.5">{item.description}</p>}
          {item.kind === 'file' && item.file_size > 0 && (
            <p className="text-xs text-slate-400 mt-0.5">{formatBytes(item.file_size)}</p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        {item.kind === 'link' && item.url ? (
          <a href={item.url} target="_blank" rel="noopener noreferrer" className={`${btn} bg-slate-900 text-white hover:bg-slate-700`}>
            <ExternalLink className="w-4 h-4" />
            {t('openLink')}
          </a>
        ) : (
          <>
            {viewable && (
              <a
                href={resourceFileUrl(item.id, token, true)}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                title={t('preview')}
                aria-label={t('preview')}
              >
                <Eye className="w-4 h-4" />
              </a>
            )}
            <a href={resourceFileUrl(item.id, token)} className={`${btn} bg-slate-900 text-white hover:bg-slate-700`}>
              <Download className="w-4 h-4" />
              {t('download')}
            </a>
          </>
        )}
      </div>
    </li>
  );
}

function ScenarioKitRow({ kit, preview }: { kit: ScenarioKit; preview: boolean }) {
  const { t } = useTranslation('resources');
  const img = coverUrl(kit.cover, kit.uniqid);
  const chips = (['communication', 'social'] as const).filter((c) => (kit.counts[c] ?? 0) > 0);
  const chipIcon = { communication: Megaphone, social: Share2 } as const;
  return (
    <li className={`flex items-center gap-3 px-4 py-3 bg-white ${kit.hidden_reason ? 'opacity-50' : ''}`}>
      <div className="w-14 h-10 rounded-md bg-slate-100 overflow-hidden flex-shrink-0">
        {img && (
          <img
            src={img}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-800 truncate">{kit.title}</p>
        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
          {kit.hidden_reason && (
            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[11px] font-medium">
              {t(`hidden.${kit.hidden_reason}`)}
            </span>
          )}
          {chips.map((c) => {
            const Icon = chipIcon[c];
            const label = `${t(`category.${c}`)} · ${kit.counts[c]}`;
            const cls =
              'inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium';
            return preview ? (
              <span key={c} className={cls}>
                <Icon className="w-3 h-3" />
                {label}
              </span>
            ) : (
              <Link key={c} to={`/my/scenarios/${kit.uniqid}#files-${c}`} className={`${cls} hover:bg-indigo-100`}>
                <Icon className="w-3 h-3" />
                {label}
              </Link>
            );
          })}
        </div>
      </div>
    </li>
  );
}

export function ResourceViewer({ view, preview = false }: { view: ResourcesView; preview?: boolean }) {
  const { t, i18n } = useTranslation('resources');
  const lang = i18n.language.slice(0, 2);
  const [allLanguages, setAllLanguages] = useState(false);
  const [query, setQuery] = useState('');
  const token = currentToken();

  const keep = (it: ResourceItem) => allLanguages || inViewerLanguage(it, lang);
  const otherLangCount = useMemo(
    () =>
      [...view.private, ...view.sections.flatMap((s) => s.items)].filter((it) => !inViewerLanguage(it, lang)).length,
    [view, lang],
  );
  const privateItems = view.private.filter(keep);
  // Sections are a flat list with parent_id: nest them, and keep a section only
  // when it or one of its sub-sections still has an item in the chosen languages.
  const children = sectionChildren(view.sections.map((s) => ({ ...s, items: s.items.filter(keep) })));
  const totals = new Map<number, { items: number; files: number }>();
  const count = (s: ResourceSection): { items: number; files: number } => {
    const own = {
      items: s.items.length,
      files: s.items.filter((it) => it.kind === 'file' && !it.hidden_reason).length,
    };
    for (const sub of children.get(s.id) ?? []) {
      const c = count(sub);
      own.items += c.items;
      own.files += c.files;
    }
    totals.set(s.id, own);
    return own;
  };
  const sections = (children.get(null) ?? []).filter((s) => count(s).items > 0);
  const subsOf = (id: number) => (children.get(id) ?? []).filter((s) => (totals.get(s.id)?.items ?? 0) > 0);
  const q = query.trim().toLowerCase();
  const kits = view.scenarios.filter((k) => !q || k.title.toLowerCase().includes(q));

  const zipLink = (s: ResourceSection) => {
    const files = totals.get(s.id)?.files ?? 0;
    if (files < 2 || preview) return null;
    return (
      <a
        href={resourceZipUrl(s.id, token, lang, allLanguages)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
      >
        <Download className="w-4 h-4" />
        {t('downloadAll', { count: files })}
      </a>
    );
  };

  // A section's header and items, then its sub-sections (any depth), indented.
  const renderSection = (s: ResourceSection, depth: number): JSX.Element => {
    const indent = { paddingLeft: depth * 20 };
    return (
      <div key={s.id} className={depth > 0 ? 'border-t border-slate-200' : ''}>
        <div
          className={`px-4 flex items-center justify-between gap-3 flex-wrap ${
            depth === 0 ? 'py-3' : 'py-2 bg-slate-50'
          } ${s.items.length > 0 ? 'border-b border-slate-200' : ''}`}
        >
          <h3
            style={indent}
            className={`flex items-center gap-2 ${depth === 0 ? 'font-semibold text-slate-900' : 'text-sm font-semibold text-slate-800'}`}
          >
            <FolderOpen className={`${depth === 0 ? 'w-4 h-4' : 'w-3.5 h-3.5'} text-slate-500`} />
            {sectionName(s, i18n.language)}
          </h3>
          {zipLink(s)}
        </div>
        {s.items.length > 0 && (
          <ul className="divide-y divide-slate-100" style={indent}>
            {s.items.map((it) => (
              <ResourceItemRow key={it.id} item={it} />
            ))}
          </ul>
        )}
        {subsOf(s.id).map((sub) => renderSection(sub, depth + 1))}
      </div>
    );
  };

  const nothing = privateItems.length === 0 && sections.length === 0 && view.scenarios.length === 0;

  return (
    <div className="space-y-6">
      {otherLangCount > 0 && (
        <label className="inline-flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
          <input type="checkbox" checked={allLanguages} onChange={(e) => setAllLanguages(e.target.checked)} />
          {t('otherLanguages', { count: otherLangCount })}
        </label>
      )}

      {nothing && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FolderOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500">{t('empty')}</p>
        </div>
      )}

      {privateItems.length > 0 && (
        <section className="bg-white border border-amber-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-amber-50 border-b border-amber-200">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-600" />
              {t('privateTitle')}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">{t('privateHint')}</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {privateItems.map((it) => (
              <ResourceItemRow key={it.id} item={it} />
            ))}
          </ul>
        </section>
      )}

      {sections.map((s) => (
        <section key={s.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {renderSection(s, 0)}
        </section>
      ))}

      {view.scenarios.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-slate-500" />
                {t('byScenario')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">{t('byScenarioHint')}</p>
            </div>
            {view.scenarios.length > 5 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('searchScenario')}
                  className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-sm"
                />
              </div>
            )}
          </div>
          {kits.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500 text-center">{t('noScenarioMatch')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {kits.map((k) => (
                <ScenarioKitRow key={k.id} kit={k} preview={preview} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
