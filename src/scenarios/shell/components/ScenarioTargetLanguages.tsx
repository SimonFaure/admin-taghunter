/**
 * "Available in" - the languages an admin-owned scenario is meant to exist in,
 * plus the "cover contains text" tick and (D-049, tagquest/mystery/clash) the
 * manual "station visuals: the same for every language" tick. Admin only;
 * renders nothing for a licensee's own scenario.
 *
 * The target languages cap validation: a language outside them can never be
 * released to licensees, and unticking a released one withdraws it (after a
 * confirmation). Ticking one releases nothing - it still has to be validated
 * in Admin > Translations. Both settings also drive the Scenario overview's
 * checklist.
 *
 * Saved IMMEDIATELY through their own endpoints, not by the scenario Save:
 * they live outside `scenarios.data`, so no playground re-downloads the
 * scenario because of them.
 */

import { useEffect, useState } from 'react';
import { CLIENT_LANGS, LANGUAGES, SUPPORTED_LANGS, type Lang } from '../../../i18n/languages';
import { authFetch } from '../../../lib/authFetch';
import { useScenarioEditor } from '../useScenarioEditor';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

/** D-049 station visuals state (backend/utils/StationVisuals.php fromFiles). */
interface StationVisualsState {
  per_language: boolean;
  languages: string[];
  /** Languages the "Visuels balises" document exists in (2+), whatever the setting. */
  document_languages: string[];
  /** Set by hand to "the same for every language". */
  shared_forced: boolean;
}

interface Meta {
  gated: boolean;
  default_language: string;
  target_languages: string[];
  validated_languages: string[];
  cover_has_text: boolean;
  /** Null for a game type without a "Visuels balises" document. */
  station_visuals?: StationVisualsState | null;
}

interface Props {
  /** Tells the shell which languages are still released (drives the draft badges). */
  onValidatedChange: (validated: string[]) => void;
}

export function ScenarioTargetLanguages({ onValidatedChange }: Props) {
  const editor = useScenarioEditor();
  const { uniqid, isAdmin } = editor;
  const [meta, setMeta] = useState<Meta | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    if (!isAdmin || !uniqid) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch(
          `${API_BASE_URL}/scenario_overview.php?action=meta&uniqid=${encodeURIComponent(uniqid)}`,
          { credentials: 'include' },
        );
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) setMeta(json);
      } catch {
        /* the control simply stays hidden */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uniqid, isAdmin]);

  if (!isAdmin || !meta || !meta.gated) return null;

  const post = async (endpoint: string, body: Record<string, unknown>) => {
    const res = await authFetch(`${API_BASE_URL}/${endpoint}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uniqid, ...body }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error || `Échec de la requête (${res.status})`);
    return json;
  };

  const own = meta.default_language;
  const targets = meta.target_languages;

  const toggleLang = async (lang: Lang) => {
    const removing = targets.includes(lang);
    if (removing && meta.validated_languages.includes(lang)) {
      const name = LANGUAGES[lang].nativeName;
      const ok = window.confirm(
        `La langue ${name} est publiée pour les licenciés. La retirer la dépublie : les licenciés perdent la version ${name} à leur prochaine synchronisation, et les licenciés de langue ${name} perdent ce scénario de leur catalogue.\n\nRetirer la langue ${name} ?`,
      );
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const next = removing ? targets.filter((l) => l !== lang) : [...targets, lang];
      const json = await post('scenario_translations.php?action=set_target_languages', { langs: next });
      setMeta({ ...meta, target_languages: json.target_languages, validated_languages: json.validated_languages });
      onValidatedChange(json.validated_languages);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleCoverText = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const json = await post('scenario_overview.php?action=set_cover_has_text', { cover_has_text: value });
      setMeta({ ...meta, cover_has_text: json.cover_has_text === true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggleVisualsShared = async (value: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const json = await post('scenario_overview.php?action=set_station_visuals_shared', { station_visuals_shared: value });
      setMeta({ ...meta, station_visuals: json.station_visuals ?? null });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const visuals = meta.station_visuals ?? null;
  const visualsDocLangs = (visuals?.document_languages ?? []).map((l) => l.toUpperCase()).join(', ');

  const choices = showAll
    ? SUPPORTED_LANGS
    : SUPPORTED_LANGS.filter((l) => CLIENT_LANGS.includes(l) || targets.includes(l));
  const others = targets.filter((l) => l !== own);
  const ownName = LANGUAGES[own as Lang]?.nativeName ?? own;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
        <span className="text-xs font-semibold text-gray-700">Disponible en</span>
        {choices.map((lang) => {
          const isOwn = lang === own;
          const released = meta.validated_languages.includes(lang);
          return (
            <label
              key={lang}
              className={`inline-flex items-center gap-1.5 text-sm ${isOwn ? 'text-gray-400' : 'text-gray-700 cursor-pointer'}`}
              title={
                isOwn
                  ? 'Langue d\'origine du scénario - toujours disponible'
                  : targets.includes(lang)
                    ? released
                      ? 'Langue cible, publiée pour les licenciés'
                      : 'Langue cible, pas encore publiée (à valider dans Admin > Traductions)'
                    : 'Pas une langue cible : ne pourra jamais être publiée pour les licenciés'
              }
            >
              <input
                type="checkbox"
                checked={isOwn || targets.includes(lang)}
                disabled={isOwn || busy}
                onChange={() => void toggleLang(lang)}
              />
              {LANGUAGES[lang].nativeName}
            </label>
          );
        })}
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-xs text-blue-600 hover:text-blue-700">
          {showAll ? 'Moins de langues' : 'Plus de langues'}
        </button>
      </div>

      <p className="mt-1.5 text-xs text-gray-500">
        {others.length === 0
          ? `Disponible en ${ownName} uniquement : les licenciés d'une autre langue ne reçoivent jamais ce scénario.`
          : `Une langue cible parvient aux licenciés une fois validée dans Admin > Traductions. Enregistré immédiatement.`}
      </p>

      <label
        className="mt-2 inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer"
        title="Si coché, la vue d'ensemble des scénarios attend une version de la couverture pour chaque langue cible"
      >
        <input
          type="checkbox"
          checked={meta.cover_has_text}
          disabled={busy}
          onChange={(e) => void toggleCoverText(e.target.checked)}
        />
        Le visuel de couverture contient du texte (une version par langue cible est nécessaire)
      </label>

      {/* D-049: station visuals per language or one set for all. */}
      {visuals && (
        <div className="mt-2">
          <p className={`text-xs ${visuals.per_language ? 'text-amber-800' : 'text-gray-500'}`}>
            {visuals.per_language ? (
              <>
                <strong>Visuels balises : un jeu par langue</strong> ({visualsDocLangs}), car le document « Visuels
                balises » existe en plusieurs langues.
              </>
            ) : visuals.shared_forced ? (
              <>
                <strong>Visuels balises : les mêmes pour toutes les langues</strong> (réglé manuellement
                {visualsDocLangs ? `, même si le document « Visuels balises » existe en ${visualsDocLangs}` : ''}).
              </>
            ) : (
              <>
                <strong>Visuels balises : les mêmes pour toutes les langues.</strong> Automatique : le document « Visuels
                balises » n'existe que dans une langue.
              </>
            )}
          </p>
          <label
            className="mt-1 inline-flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer"
            title="Coché : un seul jeu de visuels pour toutes les langues, même si le document « Visuels balises » a des versions dans d'autres langues. Décoché : automatique, selon les langues de ce document."
          >
            <input
              type="checkbox"
              checked={visuals.shared_forced}
              disabled={busy}
              onChange={(e) => void toggleVisualsShared(e.target.checked)}
            />
            Visuels balises : les mêmes pour toutes les langues (réglage manuel)
          </label>
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
