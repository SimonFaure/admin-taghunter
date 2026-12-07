/**
 * Enigmas section - per-enigma editor.
 *
 * Layout: two columns inside each card. Left column = stacked text inputs
 * (number, question, good points, wrong points). Right column = image
 * upload field for the good-answer image. Each takes 50% of the width.
 *
 * Plan: C:\Users\faure\.claude\plans\wiggly-baking-spring.md (Stage 2 section)
 */

import { Plus, Trash2, MapPin, RefreshCw, Star, AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useScenarioEditor } from '../../../shell/useScenarioEditor';
import { CollapsibleSection } from '../../../shell/components/CollapsibleSection';
import { useGoEditor } from '../../../shell/components/GoEditorContext';
import { AssetUploadField } from '../../../shell/components/AssetUploadField';
import { getLocalized, setLocalized } from '../../../i18n/getLocalized';
import type { Lang } from '../../../i18n/types';
import type { Enigma } from '../../../../types/scenario-data';
import type { MediaSlot } from '../../../types';
import { MYSTERY_MAX_ENIGMAS } from '../adapter';
import { normalizeWrongAnswerPoints } from '../wrongAnswerPoints';
import { useMysteryPatternStations, type SlotStation } from '../useMysteryPatternStations';

// GO short codes are typed by players on a phone, by hand, in any weather - so
// the alphabet excludes the easily-confused characters (I, L, O, 0, 1) and the
// code is short (3 chars). Codes must be unique within a scenario.
const GO_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generateShortCode(taken: Set<string>): string {
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < 3; i++) {
      code += GO_CODE_ALPHABET[Math.floor(Math.random() * GO_CODE_ALPHABET.length)];
    }
    if (!taken.has(code)) return code;
  }
  return '';
}

function normalizeShortCode(raw: string): string {
  return raw
    .toUpperCase()
    .split('')
    .filter((ch) => GO_CODE_ALPHABET.includes(ch))
    .join('')
    .slice(0, 6);
}

/**
 * Shows the station/balise a given answer image is mapped to by the default
 * pattern, as a coloured badge (green = good answer, red = wrong answer) so the
 * number stands out under each image (TACHES D-043).
 */
function StationHint({ station, tone }: { station?: SlotStation; tone: 'good' | 'wrong' }) {
  const { t } = useTranslation();
  if (!station || station.stationId == null) return null;
  const toneCls =
    tone === 'good'
      ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
      : 'bg-rose-50 border-rose-300 text-rose-800';
  return (
    <span className={`mt-2 inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm ${toneCls}`}>
      <MapPin className="w-4 h-4 flex-shrink-0" />
      <span className="font-bold whitespace-nowrap">
        {t('editorMystery:enigmas.stationBadge', { number: station.stationId })}
      </span>
      {station.stationName && <span className="truncate opacity-80">· {station.stationName}</span>}
    </span>
  );
}

function emptyEnigma(): Enigma {
  return {
    number: '',
    // Stage 3: text is `Localized<string>`. New enigmas start with empty map.
    text: {},
    good_answer_image: '',
    wrong_answer_image: '',
    good_answer_points: '',
    wrong_answer_points: '',
  };
}

export function EnigmasSection() {
  const { t } = useTranslation();
  const editor = useScenarioEditor();
  const { adaptableGo, adaptableSpot, answerCount } = useGoEditor();
  // The answer count is common to GO and Spot, so the extra wrong-answer images
  // a 4-option scenario needs must show for either adaptation.
  const fourAnswers = (adaptableGo || adaptableSpot) && answerCount === 4;
  const lang = editor.currentLanguage as Lang;
  const defaultLang = editor.defaultLanguage as Lang;
  const enigmas = ((editor.gameMeta as Record<string, unknown>).enigmas ?? []) as Enigma[];
  const patternUniqid =
    ((editor.gameMeta as Record<string, unknown>).scenario_default_pattern as
      | string
      | null
      | undefined) ?? null;
  const patternStations = useMysteryPatternStations(patternUniqid);

  function setEnigmas(next: Enigma[]) {
    editor.setGameMeta((m) => ({ ...(m as Record<string, unknown>), enigmas: next }) as typeof m);
  }

  const atCap = enigmas.length >= MYSTERY_MAX_ENIGMAS;
  const overCap = enigmas.length > MYSTERY_MAX_ENIGMAS;

  function addEnigma() {
    if (atCap) return;
    setEnigmas([...enigmas, { ...emptyEnigma(), number: String(enigmas.length + 1) }]);
  }

  function removeEnigma(idx: number) {
    setEnigmas(enigmas.filter((_, i) => i !== idx));
  }

  function updateEnigma(idx: number, patch: Partial<Enigma>) {
    setEnigmas(enigmas.map((e, i) => (i === idx ? { ...e, ...patch } : e)));
  }

  // Codes currently in use across the scenario - used to keep generated codes
  // unique. Recomputed cheaply on each render.
  function takenCodes(exceptIdx?: number): Set<string> {
    const s = new Set<string>();
    enigmas.forEach((e, i) => {
      if (i !== exceptIdx && e.short_code) s.add(e.short_code);
    });
    return s;
  }

  function regenerateCode(idx: number) {
    updateEnigma(idx, { short_code: generateShortCode(takenCodes(idx)) });
  }

  function generateAllMissingCodes() {
    const taken = takenCodes();
    setEnigmas(
      enigmas.map((e) => {
        if (e.short_code) return e;
        const code = generateShortCode(taken);
        if (code) taken.add(code);
        return { ...e, short_code: code };
      }),
    );
  }

  return (
    <CollapsibleSection
      title={t('editorMystery:enigmas.title')}
      goRelevance="kept"
      headerExtra={
        <div className="flex items-center gap-2">
          {adaptableGo && (
            <button
              onClick={generateAllMissingCodes}
              className="text-xs px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> {t('editorMystery:enigmas.generateMissingCodes')}
            </button>
          )}
          <button
            onClick={addEnigma}
            disabled={atCap}
            title={
              atCap
                ? t('editorMystery:enigmas.maxEnigmasTitle', { max: MYSTERY_MAX_ENIGMAS })
                : t('editorMystery:enigmas.addEnigmaTitle')
            }
            className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 inline-flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-3 h-3" /> {t('editorMystery:enigmas.addEnigma')}
          </button>
        </div>
      }
    >
      {overCap && (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <span>
            {t('editorMystery:enigmas.overCapWarning', {
              count: enigmas.length - MYSTERY_MAX_ENIGMAS,
              total: enigmas.length,
              max: MYSTERY_MAX_ENIGMAS,
            })}
          </span>
        </div>
      )}
      {enigmas.length === 0 ? (
        <p className="text-sm text-gray-500">{t('editorMystery:enigmas.empty')}</p>
      ) : (
        <div className="space-y-4">
          {enigmas.map((e, i) => {
            const imageSlot: MediaSlot = {
              key: `enigma_${i}_good_answer_image`,
              kind: 'image',
              required: false,
              scope: 'type',
              label: t('editorMystery:enigmas.goodAnswerImage'),
            };
            const wrongImageSlot: MediaSlot = {
              key: `enigma_${i}_wrong_answer_image`,
              kind: 'image',
              required: false,
              scope: 'type',
              label: t('editorMystery:enigmas.wrongAnswerImage'),
            };
            // Pattern rows are keyed by item_index, matched at runtime against
            // the enigma's `number`; fall back to position (1-based) when blank.
            const enigmaKey = Number(e.number) || i + 1;
            const stations = patternStations[enigmaKey];
            return (
              <div key={i} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-gray-900">
                    {t('editorMystery:enigmas.enigmaLabel', { number: e.number || i + 1 })}
                  </h3>
                  <button
                    onClick={() => removeEnigma(i)}
                    className="p-1.5 hover:bg-red-50 rounded text-red-500"
                    aria-label={t('editorMystery:enigmas.removeEnigma')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Left: stacked inputs */}
                  <div className="space-y-3">
                    <label className="block">
                      <span className="text-xs font-medium text-gray-700 mb-1 block">{t('editorMystery:enigmas.number')}</span>
                      <input
                        value={e.number}
                        onChange={(ev) => updateEnigma(i, { number: ev.target.value })}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white"
                      />
                    </label>

                    {adaptableGo && (
                      <label className="block">
                        <span className="text-xs font-medium text-gray-700 mb-1 block">
                          {t('editorMystery:enigmas.goShortCode')}
                        </span>
                        <div className="flex gap-2">
                          <input
                            value={e.short_code ?? ''}
                            onChange={(ev) =>
                              updateEnigma(i, { short_code: normalizeShortCode(ev.target.value) })
                            }
                            placeholder={t('editorMystery:enigmas.shortCodePlaceholder')}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white font-mono uppercase tracking-widest"
                          />
                          <button
                            type="button"
                            onClick={() => regenerateCode(i)}
                            title={t('editorMystery:enigmas.generateUniqueCode')}
                            className="px-2 py-1.5 border border-gray-300 rounded-md text-gray-600 hover:bg-gray-100"
                          >
                            <RefreshCw className="w-4 h-4" />
                          </button>
                        </div>
                      </label>
                    )}

                    <label className="block">
                      <span className="text-xs font-medium text-gray-700 mb-1 block">
                        {t('editorMystery:enigmas.questionText', { lang })}
                      </span>
                      <input
                        value={getLocalized(e.text as never, lang, defaultLang)}
                        onChange={(ev) =>
                          updateEnigma(i, {
                            text: setLocalized(e.text as never, lang, ev.target.value, defaultLang),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white"
                      />
                    </label>

                    {/* Spot: the question shown above the answer tiles. Spot has
                        no physical panneau to carry it, so without this the
                        player only sees a generic prompt. */}
                    {adaptableSpot && (
                      <label className="block">
                        <span className="text-xs font-medium text-gray-700 mb-1 block">
                          {t('editorMystery:enigmas.spotQuestion', { lang })}
                        </span>
                        <input
                          value={getLocalized(e.spot_question as never, lang, defaultLang)}
                          onChange={(ev) =>
                            updateEnigma(i, {
                              spot_question: setLocalized(
                                e.spot_question as never,
                                lang,
                                ev.target.value,
                                defaultLang,
                              ),
                            })
                          }
                          placeholder={t('editorMystery:enigmas.spotQuestionPlaceholder')}
                          className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white"
                        />
                      </label>
                    )}

                    {/* Spot: 1..3 stars, shown to the player under the enigma
                        title and used to break the final recap down. */}
                    {adaptableSpot && (
                      <div>
                        <span className="text-xs font-medium text-gray-700 mb-1 block">
                          {t('editorMystery:enigmas.difficulty')}
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3].map((star) => {
                            const current = Number(e.difficulty ?? 0);
                            return (
                              <button
                                key={star}
                                type="button"
                                // Tapping the active level clears it back to "not set".
                                onClick={() =>
                                  updateEnigma(i, { difficulty: current === star ? undefined : star })
                                }
                                title={t('editorMystery:enigmas.difficultyStar', { count: star })}
                                className="p-0.5"
                              >
                                <Star
                                  className={`w-5 h-5 ${
                                    star <= current ? 'fill-amber-400 text-amber-400' : 'text-gray-300'
                                  }`}
                                />
                              </button>
                            );
                          })}
                          {!Number(e.difficulty ?? 0) && (
                            <span className="ml-1 text-xs text-gray-400">
                              {t('editorMystery:enigmas.difficultyUnset')}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <label className="block">
                      <span className="text-xs font-medium text-gray-700 mb-1 block">
                        {t('editorMystery:enigmas.goodAnswerPoints')}
                      </span>
                      <input
                        value={e.good_answer_points}
                        onChange={(ev) => updateEnigma(i, { good_answer_points: ev.target.value })}
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white"
                      />
                    </label>

                    <label className="block">
                      <span className="text-xs font-medium text-gray-700 mb-1 block">
                        {t('editorMystery:enigmas.wrongAnswerPoints')}
                      </span>
                      {/* Signed like the maluses: the minus is part of what the
                          author types (and is put back for them when they type a
                          bare number), so the field reads the way it scores. */}
                      <input
                        value={e.wrong_answer_points}
                        inputMode="numeric"
                        placeholder="0"
                        onChange={(ev) =>
                          updateEnigma(i, {
                            wrong_answer_points: normalizeWrongAnswerPoints(ev.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm bg-white"
                      />
                      <span className="mt-1 block text-[11px] text-gray-500">
                        {t('editorMystery:enigmas.wrongAnswerPointsHint')}
                      </span>
                    </label>
                  </div>

                  {/* Right: good + wrong answer image uploads */}
                  <div className="space-y-3">
                    <div>
                      <AssetUploadField
                        slot={imageSlot}
                        value={e.good_answer_image ?? ''}
                        onChange={(filename) => updateEnigma(i, { good_answer_image: filename })}
                        previewSize="lg"
                      />
                      <StationHint station={stations?.good_answer_station} tone="good" />
                    </div>
                    <div>
                      <AssetUploadField
                        slot={wrongImageSlot}
                        value={e.wrong_answer_image ?? ''}
                        onChange={(filename) => updateEnigma(i, { wrong_answer_image: filename })}
                        previewSize="lg"
                      />
                      <StationHint station={stations?.wrong_answer_station} tone="wrong" />
                    </div>
                    {fourAnswers && (
                      <>
                        <AssetUploadField
                          slot={{
                            key: `enigma_${i}_wrong_answer_image_2`,
                            kind: 'image',
                            required: false,
                            scope: 'type',
                            label: t('editorMystery:enigmas.wrongAnswerImage2'),
                          }}
                          value={e.wrong_answer_image_2 ?? ''}
                          onChange={(filename) => updateEnigma(i, { wrong_answer_image_2: filename })}
                          previewSize="lg"
                        />
                        <AssetUploadField
                          slot={{
                            key: `enigma_${i}_wrong_answer_image_3`,
                            kind: 'image',
                            required: false,
                            scope: 'type',
                            label: t('editorMystery:enigmas.wrongAnswerImage3'),
                          }}
                          value={e.wrong_answer_image_3 ?? ''}
                          onChange={(filename) => updateEnigma(i, { wrong_answer_image_3: filename })}
                          previewSize="lg"
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </CollapsibleSection>
  );
}
