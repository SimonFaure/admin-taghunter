/**
 * Admin Translations page - a shell over two panels.
 *
 *  - In-game text : player-facing strings SHARED across scenarios, stored as
 *                   versioned blobs in `default_config` and synced to devices.
 *  - Scenarios    : the text authored INTO one scenario (and its files), stored
 *                   as `Localized<string>` maps in `scenarios.data.game_meta`.
 *  - Video subtitles : the `.vtt` tracks of each scenario's intro video, stored
 *                   as media files referenced from `scenarios.medias.sounds`.
 *
 * They are separate tabs because they are separate stores with separate
 * lifecycles, not two views of one thing.
 *
 * Reached as a tab inside the admin Dashboard (`Dashboard.tsx` menu item
 * `translations`); there is no dedicated route.
 */

import { useState } from 'react';
import IngameTextPanel from './translations/IngameTextPanel';
import ScenarioTranslationsPanel from './translations/ScenarioTranslationsPanel';
import VideoSubtitlesPanel from './translations/VideoSubtitlesPanel';

type Tab = 'ingame' | 'scenarios' | 'subtitles';

const TABS: { id: Tab; label: string }[] = [
  { id: 'ingame', label: 'Textes en jeu' },
  { id: 'scenarios', label: 'Scénarios' },
  { id: 'subtitles', label: 'Sous-titres vidéo' },
];

export default function AdminTranslationsView({
  initialScenarioUniqid,
}: {
  /** Open the Scenarios tab on this scenario (editor / details shortcuts). */
  initialScenarioUniqid?: string;
} = {}) {
  const [tab, setTab] = useState<Tab>(initialScenarioUniqid ? 'scenarios' : 'ingame');

  return (
    <div>
      <div className="flex gap-1 px-6 pt-4 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-sm border-b-2 -mb-px ${
              t.id === tab
                ? 'border-blue-600 text-blue-700 font-medium'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'ingame' && <IngameTextPanel />}
      {tab === 'scenarios' && <ScenarioTranslationsPanel initialUniqid={initialScenarioUniqid} />}
      {tab === 'subtitles' && <VideoSubtitlesPanel />}
    </div>
  );
}
