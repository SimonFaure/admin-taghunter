/**
 * Tracks type-specific media slots - image + sound fields that exist ONLY on
 * tracks scenarios. Concatenated with `commonMediaSlots` to form the full
 * manifest passed to the adapter.
 *
 * Note: `background_image` / `game_visual` / `scenario_video` already live in
 * `commonMediaSlots` and are NOT redeclared here.
 *
 * Design plan: C:\Users\faure\.claude\plans\tracks-game-type-design.md
 */

import type { MediaSlot } from '../../types';
import { gameVisualLangFields, scenarioVideoSubtitleFields } from '../../shell/commonMediaSlots';

export const tracksMediaSlots: readonly MediaSlot[] = [
  // Map background
  { key: 'map_image', kind: 'image', required: 'error', scope: 'type', label: 'Map image', labelKey: 'tracks_map_image' },

  // HUD frame backgrounds (positions/sizes live in scenarios.scenario_layout).
  // Three frames only - the tracks HUD draws team name / timer / score.
  // (`time_background_image` was a legacy duplicate of the timer frame that the
  // runtime never drew; dropped 2026-09-04, retours point 43.)
  { key: 'team_name_background_image', kind: 'image', required: 'warning', scope: 'type', label: 'Team name frame', labelKey: 'tracks_team_name_background_image' },
  { key: 'timer_background_image', kind: 'image', required: 'warning', scope: 'type', label: 'Timer frame', labelKey: 'tracks_timer_background_image' },
  { key: 'score_background_image', kind: 'image', required: 'warning', scope: 'type', label: 'Score frame', labelKey: 'tracks_score_background_image' },

  // Feedback cue images - shown full-screen at scoring time (legacy maximus)
  { key: 'wrong_order_image', kind: 'image', required: false, scope: 'type', label: 'Wrong order image', labelKey: 'tracks_wrong_order_image' },
  { key: 'missing_checkpoint_image', kind: 'image', required: false, scope: 'type', label: 'Missing checkpoint image', labelKey: 'tracks_missing_checkpoint_image' },

  // Common checkpoint icon (used when checkpoints_unique_image=true)
  { key: 'checkpoints_unique_image_id', kind: 'image', required: false, scope: 'type', label: 'Common checkpoint icon', labelKey: 'tracks_checkpoints_unique_image_id' },

  // Per-scan sounds
  { key: 'checkpoint_success', kind: 'sound', required: false, scope: 'type', label: 'Checkpoint success sound', labelKey: 'tracks_checkpoint_success' },
  { key: 'checkpoint_error', kind: 'sound', required: false, scope: 'type', label: 'Checkpoint error sound', labelKey: 'tracks_checkpoint_error' },
  { key: 'checkpoint_no_answer', kind: 'sound', required: false, scope: 'type', label: 'Checkpoint no-answer sound', labelKey: 'tracks_checkpoint_no_answer' },

  // No rank rewards: the top 1 / top 3 / top 10 image + sound slots were
  // dropped 2026-12-08 (see TRACKS_DROPPED_MEDIA_FIELDS below).
] as const;

/**
 * Legacy rank-reward fields (top 1 / top 3 / top 10, image + sound). Track no
 * longer uses them (2026-12-08): not editable, not published in `medias`, not
 * shipped in ZIPs, and stripped from `game_data` on save, so an old scenario
 * (often imported from maximus with an applause already loaded) loses them
 * the next time it is saved. The Playground ignores them in any case.
 */
export const TRACKS_DROPPED_MEDIA_FIELDS = [
  'top_1_image',
  'top_3_image',
  'top_10_image',
  'top_1_sound',
  'top_3_sound',
  'top_10_sound',
] as const;

/**
 * Tracks' top-level "general" image fields - written to `medias.images`.
 * Per-checkpoint images live inside `gameMeta.checkpoints[].image` and are
 * enumerated separately by the adapter.
 */
export const tracksImageFields = [
  'background_image',
  'game_visual',
  ...gameVisualLangFields,
  'map_image',
  'team_name_background_image',
  'timer_background_image',
  'score_background_image',
  'wrong_order_image',
  'missing_checkpoint_image',
  'checkpoints_unique_image_id',
] as const;

export const tracksSoundFields = [
  'checkpoint_success',
  'checkpoint_error',
  'checkpoint_no_answer',
  'final_image_sound',
  ...scenarioVideoSubtitleFields,
];
