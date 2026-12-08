import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronRight, EyeOff, Images, Loader2 } from 'lucide-react';
import { getAppAccess } from '../auth/appAccess';
import { useAuth } from '../auth/AuthContext';
import { authFetch } from '../lib/authFetch';
import { GUIDE_LANG_NAMES, generatedLangs, setAdminGuideLang, useGuideLang, useGuides } from './data';
import {
  Bullets, DownloadIcon, FileLink, GuideDownloads, GuideExamples, GuideKey, GuideTable, KitIcon, LevelBadge, Picture, Rich,
  SCOPE_BG, SCOPE_NAME, SCOPE_OUTLINE, SCOPE_RING, useSpecLine,
} from './parts';
import { canSeeGuide, canSeeLang, canSeeScope } from './release';
import type { FullGuide, Guide, GuideData, GuideGameType, GuideScope, GuideTypeData } from './types';
import './guides.css';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const GAME_TYPES: GuideGameType[] = ['mystery', 'tagquest', 'tracks', 'clash'];

/**
 * The game types this account can use, the same list as "Nouveau scénario". Admins get all
 * of them. `null` while loading; if the list can't be read, all types (as that page does).
 */
function useAvailableTypes(isAdmin: boolean): string[] | null {
  const [types, setTypes] = useState<string[] | null>(isAdmin ? GAME_TYPES : null);
  useEffect(() => {
    if (isAdmin) {
      setTypes(GAME_TYPES);
      return;
    }
    let cancelled = false;
    void (async () => {
      let codes: string[] = GAME_TYPES;
      try {
        const res = await authFetch(`${API_BASE_URL}/game_types.php?action=list`);
        if (res.ok) {
          const json = await res.json();
          const listed = (json.game_types || []).map((g: { code: string }) => g.code);
          if (listed.length) codes = listed;
        }
      } catch {
        /* keep every type */
      }
      if (!cancelled) setTypes(codes);
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);
  return types;
}

/** `/studio/guides/…`, the address the editor and the admin menu open, for both roles. */
export function StudioGuidesRoute() {
  const { t } = useTranslation('creationGuides');
  const { userType } = useAuth();
  return (
    <div className="min-h-screen bg-th-bg px-4 py-6 text-th-ink sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to={userType === 'admin' ? '/admin' : '/my/home'} className="mb-5 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-th-muted hover:text-th-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('backToStudio')}
        </Link>
        <GuidesPage base="/studio/guides" />
      </div>
    </div>
  );
}

/** Home → game type → guide. `base` is where the page is mounted. */
export function GuidesPage({ base }: { base: string }) {
  const { t, i18n } = useTranslation('creationGuides');
  const { user, userType } = useAuth();
  const isAdmin = userType === 'admin';
  const { type, ref } = useParams();
  const { data, loading } = useGuides();
  const available = useAvailableTypes(isAdmin);

  // Each page starts at the top.
  useEffect(() => window.scrollTo(0, 0), [type, ref]);

  if (loading || !available) {
    return (
      <div className="flex justify-center py-20 text-th-muted" role="status">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  const access = getAppAccess(user);
  const hasScenarios = isAdmin || access.playground || access.go || access.spot;
  // Types with content, that this account has, and that are open to it.
  const types = data && hasScenarios ? GAME_TYPES.filter((g) => data.types[g] && available.includes(g) && canSeeScope(g, isAdmin)) : [];
  const commons = data && hasScenarios ? Object.values(data.guides).filter((g) => g.gameType === 'common' && canSeeGuide(g, isAdmin)) : [];
  if (!data || (types.length === 0 && commons.length === 0)) return <Message text={t('unavailable')} />;

  const scope = type as GuideScope | undefined;
  const gameType = types.find((g) => g === scope);
  const guide = ref ? data.guides[ref] : undefined;
  const scopeOk = scope === 'common' || gameType !== undefined;
  const guideOk = guide && !guide.short && canSeeGuide(guide, isAdmin) &&
    (scope === 'common' ? guide.gameType === 'common' : gameType !== undefined && guide.appliesTo.includes(gameType));

  let content: ReactNode;
  if (!scope) content = <Home base={base} types={types} commons={commons} data={data} />;
  else if (!scopeOk) content = <Message text={t('notFound')} />;
  else if (ref && guide?.short && gameType) content = <TypePage base={base} data={data} gameType={gameType} type={data.types[gameType]!} focus={ref} />;
  else if (ref) content = guideOk ? <GuideArticle guide={guide as FullGuide} /> : <Message text={t('notFound')} />;
  else if (gameType) content = <TypePage base={base} data={data} gameType={gameType} type={data.types[gameType]!} />;
  else content = <GuideList base={base} scope="common" guides={commons} title={t('scope.common')} />;

  const scopeName = scope ? SCOPE_NAME[scope] ?? t('scope.common') : '';
  const closed = isAdmin && !canSeeScope(scope && scopeOk ? scope : 'common', false);
  return (
    <div className="font-th-body">
      {scope && (
        <nav aria-label={t('title')} className="mb-4 flex flex-wrap items-center gap-1.5 text-sm text-th-muted">
          <Link to={base} className="rounded py-1 hover:text-th-ink hover:underline">{t('home')}</Link>
          {scopeOk && (
            <>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              {ref ? <Link to={`${base}/${scope}`} className="rounded py-1 hover:text-th-ink hover:underline">{scopeName}</Link> : <span aria-current="page">{scopeName}</span>}
            </>
          )}
          {ref && guideOk && (
            <>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span aria-current="page">{guide!.title}</span>
            </>
          )}
        </nav>
      )}
      {closed && (
        <p className="mb-4 flex items-center gap-2 rounded-th-sm border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <EyeOff className="h-4 w-4 flex-none" aria-hidden="true" />
          {t('adminOnly')}
        </p>
      )}
      {isAdmin ? <AdminLangMenu /> : data.lang !== i18n.language.split('-')[0] && <p className="mb-4 text-sm text-th-muted">{t('frenchOnly')}</p>}
      {content}
    </div>
  );
}

/**
 * Admins: the guides in every generated language, to check a translation before it is
 * opened to licensees (release.ts).
 */
function AdminLangMenu() {
  const { t } = useTranslation('creationGuides');
  const lang = useGuideLang();
  const langs = generatedLangs();
  if (langs.length < 2) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-th-muted" id="guide-lang-label">{t('lang.label')}</span>
      <div role="group" aria-labelledby="guide-lang-label" className="inline-flex overflow-hidden rounded-th-sm border border-th-border bg-white">
        {langs.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={l === lang}
            onClick={() => setAdminGuideLang(l)}
            className={`min-h-[36px] px-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-th-accent-light ${l === lang ? 'bg-th-ink text-white' : 'text-th-ink2 hover:bg-slate-100'}`}
          >
            {GUIDE_LANG_NAMES[l]}
          </button>
        ))}
      </div>
      {!canSeeLang(lang) && (
        <span className="flex items-center gap-1.5 text-amber-900">
          <EyeOff className="h-4 w-4 flex-none" aria-hidden="true" />
          {t('lang.adminOnly')}
        </span>
      )}
    </div>
  );
}

function Message({ text }: { text: string }) {
  return <p className="rounded-th-card border border-th-border bg-white p-10 text-center text-th-muted">{text}</p>;
}

function Title({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-th-display text-2xl font-bold text-th-ink">{children}</h1>
      {sub && <p className="mt-1 text-th-muted">{sub}</p>}
    </div>
  );
}

const card = 'rounded-th-card border border-th-border bg-white';
const cardLink = `${card} block overflow-hidden transition-shadow hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-th-accent-light`;

function Home({ base, types, commons, data }: { base: string; types: GuideGameType[]; commons: Guide[]; data: GuideData }) {
  const { t } = useTranslation('creationGuides');
  return (
    <>
      <Title sub={t('subtitle')}>{t('title')}</Title>
      <div className="grid gap-4 sm:grid-cols-2">
        {types.map((g) => (
          <Link key={g} to={`${base}/${g}`} className={cardLink}>
            <img src={data.types[g]!.screen.img.src} alt="" className="block aspect-video w-full object-cover" />
            <div className="p-4">
              <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase text-white ${SCOPE_BG[g]}`}>{SCOPE_NAME[g]}</span>
              <p className="mt-2 text-sm text-th-muted">{t('scope.typeHint')}</p>
            </div>
          </Link>
        ))}
        {commons.length > 0 && (
          <Link to={`${base}/common`} className={cardLink}>
            <div className="flex aspect-video w-full items-center justify-center bg-th-hero text-white/40">
              <Images className="h-14 w-14" aria-hidden="true" />
            </div>
            <div className="p-4">
              <span className={`inline-block rounded-full px-3 py-1 text-xs font-bold uppercase text-white ${SCOPE_BG.common}`}>{t('scope.common')}</span>
              <p className="mt-2 text-sm text-th-muted">{t('scope.commonHint')}</p>
            </div>
          </Link>
        )}
      </div>
    </>
  );
}

function GuideList({ base, scope, guides, title }: { base: string; scope: GuideScope; guides: Guide[]; title: string }) {
  const specLine = useSpecLine();
  const full = guides.filter((g): g is FullGuide => !g.short);
  return (
    <section>
      {scope === 'common' ? <Title>{title}</Title> : <h2 className="mb-3 font-th-display text-xl font-bold">{title}</h2>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {full.map((g) => (
          <Link key={g.ref} to={`${base}/${scope}/${g.ref}`} className={cardLink}>
            <div className="flex h-32 items-center justify-center bg-slate-50 p-3">
              <img src={g.hero.src} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            </div>
            <div className="p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-th-ink">{g.title}</span>
                <LevelBadge level={g.level} />
              </div>
              <p className="mt-1 text-xs text-th-muted">{specLine(g)}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function TypePage({ base, data, gameType, type, focus }: { base: string; data: GuideData; gameType: GuideGameType; type: GuideTypeData; focus?: string }) {
  const { t } = useTranslation('creationGuides');
  const navigate = useNavigate();
  const guides = type.order.map((r) => data.guides[r]).filter(Boolean);
  const shorts = guides.filter((g) => g.short);

  // A short guide has no page of its own: its link opens this page on it.
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' });
  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => scrollTo(`guide-${focus}`), 50);
    return () => window.clearTimeout(timer);
  }, [focus]);

  const openGuide = (ref: string) => {
    if (data.guides[ref]?.short) scrollTo(`guide-${ref}`);
    else navigate(`${base}/${gameType}/${ref}`);
  };
  // Links inside the chapters: "ref:MYS-SCORE" opens a guide.
  const onChapterClick = (e: MouseEvent<HTMLDivElement>) => {
    const href = (e.target as HTMLElement).closest('a')?.getAttribute('href');
    if (!href?.startsWith('ref:')) return;
    e.preventDefault();
    openGuide(href.slice(4));
  };

  return (
    <div className="space-y-10">
      <div>
        <Title sub={t('version', { version: type.version })}>
          <span className={`mr-3 inline-block rounded-full px-3 py-1 align-middle text-sm font-bold uppercase text-white ${SCOPE_BG[gameType]}`}>{SCOPE_NAME[gameType]}</span>
          {t('title')}
        </Title>
        <div className="flex flex-wrap gap-2">
          <FileLink href={type.guidePdf} primary icon={<DownloadIcon />}>{t('type.guidePdf')}</FileLink>
          <FileLink href={type.kit} icon={<KitIcon />}>{t('type.kit')}</FileLink>
        </div>
      </div>

      <section>
        <h2 className="font-th-display text-xl font-bold">{t('type.screen')}</h2>
        <p className="mb-3 mt-1 text-sm text-th-muted">{t('type.screenHint')}</p>
        <div className={`${card} relative overflow-hidden`}>
          <Picture img={type.screen.img} alt="" className="block w-full" />
          {type.screen.areas.map(({ ref, box: [left, top, width, height] }, i) => (
            <button
              key={i}
              type="button"
              title={data.guides[ref]?.title}
              aria-label={data.guides[ref]?.title}
              onClick={() => openGuide(ref)}
              className={`absolute rounded-lg border-2 border-transparent hover:border-white hover:bg-white/20 focus-visible:border-white focus-visible:bg-white/20 focus-visible:outline focus-visible:outline-2 ${SCOPE_OUTLINE[gameType]}`}
              style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}
            />
          ))}
        </div>
      </section>

      <section className={`${card} p-5 sm:p-8`}>
        <h2 className="mb-4 font-th-display text-xl font-bold">{t('type.steps')}</h2>
        <nav aria-label={t('type.contents')} className="mb-6 columns-1 gap-8 text-sm sm:columns-2">
          {type.chapters.map((c) => (
            <div key={c.id} className="mb-3 break-inside-avoid">
              <a href={`#chapter-${c.id}`} onClick={(e) => { e.preventDefault(); scrollTo(`chapter-${c.id}`); }} className="font-semibold text-th-ink hover:underline">{c.title}</a>
              <ul className="mt-1 space-y-1 pl-3">
                {c.heads.map((h) => (
                  <li key={h.id}>
                    <a
                      href={`#${h.id}`}
                      onClick={(e) => { e.preventDefault(); scrollTo(h.id); }}
                      className="text-blue-700 hover:underline"
                      dangerouslySetInnerHTML={{ __html: h.text }}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        {/* Our own text, turned into HTML by the guide build: never user content. */}
        <div onClick={onChapterClick}>
          {type.chapters.map((c) => (
            <article key={c.id} id={`chapter-${c.id}`} className="guide-chapter scroll-mt-4">
              <h2 className="guide-chapter-title">{c.title}</h2>
              <div dangerouslySetInnerHTML={{ __html: c.html }} />
            </article>
          ))}
        </div>
      </section>

      <GuideList base={base} scope={gameType} guides={guides} title={t('type.images')} />

      {shorts.length > 0 && (
        <section className="grid gap-3">
          {shorts.map((g) => g.short && (
            <div key={g.ref} id={`guide-${g.ref}`} className={`${card} scroll-mt-4 p-4 text-sm text-th-ink2 ${focus === g.ref ? `ring-2 ${SCOPE_RING[gameType]}` : ''}`}>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-th-ink">{g.title}</h3>
                <LevelBadge level={g.level} />
                <span className="text-xs text-th-muted">{g.ref} · v{g.version}</span>
              </div>
              <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex flex-none items-center gap-2 sm:w-56">
                  {g.pics.map((p) => <img key={p.src} src={p.src} alt="" loading="lazy" className="h-auto w-24" />)}
                </div>
                <div className="min-w-0 flex-1">
                  <GuideTable rows={[[t('guide.slot'), g.slotPath], [t('guide.size'), g.size], [t('guide.shown'), g.shown], [t('guide.tip'), g.tip]]} />
                </div>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${card} p-5 sm:p-6`}>
      <h2 className="mb-3 font-th-display text-lg font-bold text-th-ink">{title}</h2>
      {children}
    </section>
  );
}

/** One full guide, always in the same order as its PDF. */
function GuideArticle({ guide: g }: { guide: FullGuide }) {
  const { t } = useTranslation('creationGuides');
  return (
    <article className="space-y-4 text-sm leading-relaxed text-th-ink2">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-th-display text-2xl font-bold text-th-ink">{g.title}</h1>
          <LevelBadge level={g.level} />
        </div>
        <p className="mt-1 text-th-muted">{g.ref} · v{g.version}</p>
        <p className="mt-1"><strong>{t('guide.slot')}</strong> · {g.slotPath}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <Section title={t('guide.where')}>
          {g.whereImg && <Picture img={g.whereImg} alt="" className="mb-3 w-full rounded" />}
          <p>{g.where}</p>
        </Section>
        <Section title={t('guide.specs')}>
          <GuideTable rows={g.specs} />
        </Section>
      </div>

      <Section title={t('guide.key')}>
        <div className="mb-4 flex justify-center">
          <Picture img={g.hero} alt={g.title} className="max-h-[36rem] w-auto" />
        </div>
        <GuideKey guide={g} />
        <p className="mt-3 text-th-muted">{g.free} {t('guide.units')}</p>
      </Section>

      <Section title={t('guide.rules')}><Bullets items={g.rules} /></Section>
      {g.variants && <Section title={t('guide.variants')}><GuideTable head={g.variants.head} rows={g.variants.rows} /></Section>}
      <Section title={t('guide.examples')}><GuideExamples guide={g} /></Section>
      {g.real && (
        <Section title={g.real.title ?? t('guide.real')}>
          <div className={`flex flex-col gap-4 ${g.real.img.w > 600 ? '' : 'md:flex-row md:items-center'}`}>
            <Picture img={g.real.img} alt="" className={`rounded ${g.real.img.w > 600 ? 'w-full' : 'md:w-72'}`} />
            <Bullets items={g.real.points} />
          </div>
        </Section>
      )}
      <Section title={t('guide.after')}>
        <Bullets items={g.after} ordered />
        {g.placement && (
          <div className="mt-4">
            <h3 className="mb-2 font-semibold text-th-ink">{g.placement.title}</h3>
            <GuideTable head={g.placement.head} rows={g.placement.rows} />
          </div>
        )}
        <p className="mt-4 border-l-4 border-amber-400 bg-amber-50 px-3 py-2">
          <strong>{t('guide.test')}</strong> · <Rich text={g.test} />
        </p>
      </Section>
      <Section title={t('guide.downloads')}><GuideDownloads guide={g} /></Section>
    </article>
  );
}
