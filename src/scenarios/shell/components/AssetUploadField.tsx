/**
 * Slot-driven asset upload field - image OR sound, declared by a MediaSlot.
 * Replaces the hardcoded per-field upload JSX in MysteryConfig/TagquestConfig.
 *
 * Slice 2A: presentational scaffold. The hosting shell wires up uploadAsset()
 * via context; actual transport implementation lands in Slice 2B.
 *
 * Plan: C:\Users\faure\.claude\plans\wiggly-baking-spring.md (Stage 2 section)
 */

import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, Trash2, Image as ImageIcon, Music, Film } from 'lucide-react';
import type { MediaSlot } from '../../types';
import { useScenarioEditor } from '../useScenarioEditor';
import { GuideLine, GuideWarnings, useSlotGuide } from '../../../creation-guides/GuideSlotHelp';

interface AssetUploadFieldProps {
  slot: MediaSlot;
  value: string;
  onChange: (filename: string) => void;
  /**
   * Optional client-side validator run before upload. Return a non-null
   * string to reject the file with that error message; return null to allow.
   */
  validate?: (file: File) => Promise<string | null> | string | null;
  /**
   * Visual size of the image/video preview. `sm` = 80px (compact grid),
   * `md` = 160px (default sidebar usage), `lg` = 256px (per-row editors
   * like enigmas / overscores where the preview is the focal point).
   */
  previewSize?: 'sm' | 'md' | 'lg';
  /**
   * Replaces the built-in image/audio/video preview when a file is set (e.g.
   * the scenario video, which plays with its subtitle tracks).
   */
  renderPreview?: (value: string) => ReactNode;
}

const PREVIEW_HEIGHT_CLASS = {
  sm: 'max-h-20',
  md: 'max-h-40',
  lg: 'max-h-64',
} as const;

function fileMatchesAccept(file: File, accept: string): boolean {
  if (!accept) return true;
  const tokens = accept.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return tokens.some((tok) => {
    if (tok.startsWith('.')) return name.endsWith(tok);
    if (tok.endsWith('/*')) return type.startsWith(tok.slice(0, -1));
    return type === tok;
  });
}

export function AssetUploadField({ slot, value, onChange, validate, previewSize = 'sm', renderPreview }: AssetUploadFieldProps) {
  const editor = useScenarioEditor();
  const { t } = useTranslation('editorShared');
  const { guide, warnings, check, clear } = useSlotGuide(editor.gameType, slot.key, editor.isAdmin);
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);

  const accept =
    slot.acceptMime?.join(',') ??
    (slot.kind === 'image'
      ? 'image/*'
      : slot.kind === 'sound'
        ? 'audio/*'
        : slot.kind === 'video'
          ? 'video/*'
          : '');

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    setDropError(null);
    if (validate) {
      const err = await validate(file);
      if (err) {
        setDropError(err);
        return;
      }
    }
    setUploading(true);
    clear();
    try {
      const previous = value;
      const filename = await editor.uploadAsset(slot.key, file);
      onChange(filename);
      // Creation guide checks: warnings only, after a successful upload.
      if (slot.kind === 'image') check(file);
      // Queue the replaced file for cleanup (unlinked after the next save).
      if (previous && previous !== filename) editor.deleteAsset(previous);
    } catch (err) {
      console.error('[AssetUploadField] upload failed', { slot: slot.key, err });
    } finally {
      setUploading(false);
    }
  }

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) setDragActive(true);
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = uploading ? 'none' : 'copy';
    if (!uploading && !dragActive) setDragActive(true);
  };
  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (uploading) return;
    setDropError(null);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (!fileMatchesAccept(file, accept)) {
      setDropError(t('fileTypeNotAccepted', { kind: slot.kind === 'image' ? t('kind.image') : slot.kind === 'sound' ? t('kind.audio') : slot.kind === 'video' ? t('kind.video') : t('kind.asset') }));
      return;
    }
    handleFile(file);
  };

  const Icon = slot.kind === 'sound' ? Music : slot.kind === 'video' ? Film : ImageIcon;

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`border rounded-lg p-3 bg-white transition-colors ${
        dragActive
          ? 'border-blue-500 bg-blue-50 ring-2 ring-blue-200'
          : 'border-gray-200'
      }`}
    >
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-sm font-medium text-gray-900 flex items-center gap-1.5">
            <Icon className="w-4 h-4 text-gray-400" />
            {t('mediaSlots:' + (slot.labelKey ?? slot.key), { defaultValue: slot.label })}
            {slot.required === 'error' && <span className="text-red-500" title={t('required')}>*</span>}
          </div>
          <GuideLine guide={guide} gameType={editor.gameType} />
          {value && <div className="text-xs text-gray-500 mt-0.5 truncate">{value}</div>}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="text-xs px-2 py-1 bg-blue-50 text-blue-700 rounded hover:bg-blue-100 disabled:opacity-50 inline-flex items-center gap-1"
          >
            <Upload className="w-3 h-3" />
            {uploading ? '...' : value ? t('replace') : t('upload')}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => {
                // Queue the cleared file for cleanup (unlinked after the next save).
                if (value) editor.deleteAsset(value);
                clear();
                onChange('');
              }}
              className="text-xs px-2 py-1 bg-red-50 text-red-700 rounded hover:bg-red-100 inline-flex items-center gap-1"
              aria-label={t('clear')}
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
      {renderPreview && value && renderPreview(value)}
      {!renderPreview && slot.kind === 'image' && value && (
        <img
          src={editor.getMediaUrl(value)}
          alt={t('mediaSlots:' + (slot.labelKey ?? slot.key), { defaultValue: slot.label })}
          className={`${PREVIEW_HEIGHT_CLASS[previewSize]} rounded border border-gray-100`}
          onError={(e) => ((e.currentTarget as HTMLImageElement).style.display = 'none')}
        />
      )}
      {!renderPreview && slot.kind === 'sound' && value && (
        <audio src={editor.getMediaUrl(value)} controls className="w-full h-8" />
      )}
      {!renderPreview && slot.kind === 'video' && value && (
        <video
          src={editor.getMediaUrl(value)}
          controls
          className={`w-full ${PREVIEW_HEIGHT_CLASS[previewSize]} rounded border border-gray-100`}
        />
      )}
      {!value && (
        <div className="text-[11px] text-gray-400 italic mt-1">
          {t('dragDropHint', { kind: slot.kind === 'image' ? t('kind.image') : slot.kind === 'sound' ? t('kind.sound') : slot.kind === 'video' ? t('kind.video') : t('kind.file') })}
        </div>
      )}
      {dropError && (
        <div className="text-[11px] text-red-600 mt-1">{dropError}</div>
      )}
      <GuideWarnings warnings={warnings} />
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}