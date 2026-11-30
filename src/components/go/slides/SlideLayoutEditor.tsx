import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_SLIDE_LAYOUT, type SlideBox, type SlideLayout } from './SlideRenderer';

/**
 * Placement of a slide's text and image: drag / resize on the preview
 * (`SlideLayoutOverlay`, laid over the real SlideRenderer) or exact values
 * (`SlideLayoutFields`). Both edit the same `SlideLayout`, in % of the slide.
 *
 * The bounds (inside the slide, at least MIN_SIZE) mirror go.php's
 * normalizeSlideLayout(), so what is saved is what was placed.
 */

export type SlideLayer = 'text' | 'image';

const MIN_SIZE = 5;
/** A dragged edge or centre closer than this (in %) to a guide sticks to it. */
const SNAP = 1.5;
const GUIDES = [0, 50, 100];

const LAYER_COLORS: Record<SlideLayer, string> = { text: '#0ea5e9', image: '#10b981' };

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const round = (v: number) => Math.round(v * 10) / 10;

/** The guide `v` should stick to, or `v` itself. */
function snap(v: number): number {
  const guide = GUIDES.find((g) => Math.abs(g - v) <= SNAP);
  return guide ?? v;
}

/** Move along one axis: snap the start, the centre or the end, then stay inside. */
function moveAxis(start: number, size: number): number {
  let pos = start;
  for (const offset of [0, size / 2, size]) {
    const snapped = snap(start + offset);
    if (snapped !== start + offset) {
      pos = snapped - offset;
      break;
    }
  }
  return round(clamp(pos, 0, 100 - size));
}

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';

const HANDLES: { id: Handle; left: string; top: string; cursor: string }[] = [
  { id: 'nw', left: '0%', top: '0%', cursor: 'nwse-resize' },
  { id: 'n', left: '50%', top: '0%', cursor: 'ns-resize' },
  { id: 'ne', left: '100%', top: '0%', cursor: 'nesw-resize' },
  { id: 'e', left: '100%', top: '50%', cursor: 'ew-resize' },
  { id: 'se', left: '100%', top: '100%', cursor: 'nwse-resize' },
  { id: 's', left: '50%', top: '100%', cursor: 'ns-resize' },
  { id: 'sw', left: '0%', top: '100%', cursor: 'nesw-resize' },
  { id: 'w', left: '0%', top: '50%', cursor: 'ew-resize' },
];

/** Drag the edges named by `handle`; the opposite edges stay where they are. */
function resizeBox(box: SlideBox, handle: Handle, dx: number, dy: number): SlideBox {
  let left = box.x;
  let top = box.y;
  let right = box.x + box.w;
  let bottom = box.y + box.h;
  if (handle.includes('w')) left = clamp(snap(left + dx), 0, right - MIN_SIZE);
  if (handle.includes('e')) right = clamp(snap(right + dx), left + MIN_SIZE, 100);
  if (handle.includes('n')) top = clamp(snap(top + dy), 0, bottom - MIN_SIZE);
  if (handle.includes('s')) bottom = clamp(snap(bottom + dy), top + MIN_SIZE, 100);
  return { x: round(left), y: round(top), w: round(right - left), h: round(bottom - top) };
}

interface OverlayProps {
  layout: SlideLayout;
  onChange: (layout: SlideLayout) => void;
  active: SlideLayer;
  /** No image on the slide = no image box to place. */
  hasImage: boolean;
  /** The SlideRenderer being edited. */
  children: ReactNode;
}

/**
 * Wraps the preview and draws the active layer's box over it. Only the active
 * layer reacts to the pointer: both boxes cover the whole slide by default, so
 * clicking could never tell them apart. The Text / Image switch does.
 */
export function SlideLayoutOverlay({ layout, onChange, active, hasImage, children }: OverlayProps) {
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<
    { handle: Handle | null; startX: number; startY: number; box: SlideBox } | null
  >(null);

  const layer: SlideLayer = active === 'image' && hasImage ? 'image' : 'text';
  const box = layout[layer];
  const color = LAYER_COLORS[layer];

  const begin = (e: ReactPointerEvent<HTMLElement>, handle: Handle | null) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { handle, startX: e.clientX, startY: e.clientY, box };
  };

  const move = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    const rect = frame.current?.getBoundingClientRect();
    if (!d || !rect || !rect.width || !rect.height) return;
    e.stopPropagation();
    const dx = ((e.clientX - d.startX) / rect.width) * 100;
    const dy = ((e.clientY - d.startY) / rect.height) * 100;
    const next = d.handle
      ? resizeBox(d.box, d.handle, dx, dy)
      : { ...d.box, x: moveAxis(d.box.x + dx, d.box.w), y: moveAxis(d.box.y + dy, d.box.h) };
    onChange({ ...layout, [layer]: next });
  };

  const stop = (e: ReactPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    drag.current = null;
  };

  const handlers = (handle: Handle | null) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => begin(e, handle),
    onPointerMove: move,
    onPointerUp: stop,
    onPointerCancel: stop,
  });

  return (
    <div ref={frame} className="relative select-none">
      {children}
      <div
        {...handlers(null)}
        style={{
          position: 'absolute',
          left: `${box.x}%`,
          top: `${box.y}%`,
          width: `${box.w}%`,
          height: `${box.h}%`,
          outline: `2px dashed ${color}`,
          outlineOffset: -1,
          cursor: 'move',
          touchAction: 'none',
        }}
      >
        {HANDLES.map((h) => (
          <span
            key={h.id}
            {...handlers(h.id)}
            style={{
              position: 'absolute',
              left: h.left,
              top: h.top,
              width: 12,
              height: 12,
              marginLeft: -6,
              marginTop: -6,
              borderRadius: 3,
              background: '#fff',
              border: `2px solid ${color}`,
              cursor: h.cursor,
              touchAction: 'none',
            }}
          />
        ))}
      </div>
    </div>
  );
}

const PRESETS: { id: 'full' | 'top' | 'bottom' | 'center'; box: SlideBox }[] = [
  { id: 'full', box: { x: 0, y: 0, w: 100, h: 100 } },
  { id: 'top', box: { x: 0, y: 0, w: 100, h: 50 } },
  { id: 'center', box: { x: 10, y: 25, w: 80, h: 50 } },
  { id: 'bottom', box: { x: 0, y: 50, w: 100, h: 50 } },
];

interface FieldsProps {
  layout: SlideLayout;
  onChange: (layout: SlideLayout) => void;
  layer: SlideLayer;
}

/** Presets + exact values for one layer, plus the crop focus for the image. */
export function SlideLayoutFields({ layout, onChange, layer }: FieldsProps) {
  const { t } = useTranslation();
  const box = layout[layer];
  // What is being typed, shown as typed until the field is left: otherwise the
  // "1" of "15" would turn into the minimum size mid-keystroke.
  const [typing, setTyping] = useState<{ key: keyof SlideBox; raw: string } | null>(null);

  const setBox = (next: SlideBox) => onChange({ ...layout, [layer]: next });

  // Position gives way to the size, and the size to the slide's edge, so a
  // typed value can never push the box out.
  const setValue = (key: keyof SlideBox, raw: string) => {
    const v = Number(raw);
    if (raw === '' || !Number.isFinite(v)) return;
    const next = { ...box };
    if (key === 'w' || key === 'h') {
      next[key] = round(clamp(v, MIN_SIZE, 100));
      const pos = key === 'w' ? 'x' : 'y';
      next[pos] = round(clamp(next[pos], 0, 100 - next[key]));
    } else {
      next[key] = round(clamp(v, 0, 100 - next[key === 'x' ? 'w' : 'h']));
    }
    setBox(next);
  };

  const reset = () =>
    onChange({
      ...layout,
      [layer]: DEFAULT_SLIDE_LAYOUT[layer],
      ...(layer === 'image' ? { focus: DEFAULT_SLIDE_LAYOUT.focus } : {}),
    });

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setBox(p.box)}
            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
          >
            {t(`goViews:instructions.preset_${p.id}`)}
          </button>
        ))}
        <button
          type="button"
          onClick={reset}
          title={t('goViews:instructions.resetLayout')}
          aria-label={t('goViews:instructions.resetLayout')}
          className="rounded-md border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-50"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {(['x', 'y', 'w', 'h'] as const).map((key) => (
          <label key={key} className="block">
            <span className="text-xs text-slate-500">{t(`goViews:instructions.box_${key}`)}</span>
            <input
              type="number"
              min={key === 'w' || key === 'h' ? MIN_SIZE : 0}
              max={100}
              step={1}
              value={typing?.key === key ? typing.raw : box[key]}
              onChange={(e) => {
                setTyping({ key, raw: e.target.value });
                setValue(key, e.target.value);
              }}
              onBlur={() => setTyping(null)}
              className="mt-0.5 w-full rounded-lg border border-slate-300 px-1.5 py-1 text-sm focus:border-slate-900 focus:outline-none"
            />
          </label>
        ))}
      </div>

      {layer === 'image' && (
        <div className="grid grid-cols-2 gap-2">
          {(['x', 'y'] as const).map((axis) => (
            <label key={axis} className="block">
              <span className="text-xs text-slate-500">
                {t(`goViews:instructions.focus_${axis}`, { value: layout.focus[axis] })}
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={layout.focus[axis]}
                onChange={(e) =>
                  onChange({
                    ...layout,
                    focus: { ...layout.focus, [axis]: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
