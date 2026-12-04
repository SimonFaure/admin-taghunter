import type { Guide } from './types';

/** A warning: a `creationGuides:check.*` key and its values. */
export interface ImageWarning {
  key: string;
  values?: Record<string, string | number>;
}

const FORMAT_OF: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg' };

/** Any pixel above this opacity (out of 255) counts as opaque: ignores smoothed edges. */
const OPAQUE = 250;
const SAMPLE = 256;

function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('not a readable image'));
    img.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}

/** Share of see-through pixels (0-1), read on a reduced copy. */
function transparentShare(img: HTMLImageElement): number | null {
  const k = Math.min(1, SAMPLE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * k));
  const h = Math.max(1, Math.round(img.naturalHeight * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < OPAQUE) clear++;
  return clear / (w * h);
}

const formatRatio = (r: number) => (r >= 1 ? `${Number(r.toFixed(1))}:1` : `1:${Number((1 / r).toFixed(1))}`);

/**
 * Compares an image with its guide. Only ever returns warnings: the upload goes on either
 * way, and a file that can't be read here simply gets none.
 */
export async function checkImage(file: File, guide: Guide): Promise<ImageWarning[]> {
  const c = guide.check;
  const out: ImageWarning[] = [];
  const format = FORMAT_OF[file.type];
  const formats = c.formats.map((f) => f.toUpperCase()).join(' / ');
  if (!format || !c.formats.includes(format)) out.push({ key: 'format', values: { formats } });
  if (c.maxMB && file.size > c.maxMB * 1024 * 1024) {
    out.push({ key: 'heavy', values: { size: (file.size / 1024 / 1024).toFixed(1), max: c.maxMB } });
  }
  try {
    const img = await decode(file);
    const { naturalWidth: width, naturalHeight: height } = img;
    if (!width || !height) return out;
    const ratio = width / height;
    const [w, h] = guide.canvas;
    if ((c.ratioMin && ratio < c.ratioMin) || (c.ratioMax && ratio > c.ratioMax)) {
      out.push({
        key: `ratio.${c.effect ?? 'zones'}`,
        values: { width, height, ratio: formatRatio(ratio), expected: formatRatio(w / h), w, h },
      });
    }
    if (c.minWidth && width < c.minWidth) out.push({ key: 'small', values: { width, min: c.minWidth, w, h } });
    // A JPG never has transparency: the format warning already says what to do.
    if (c.alpha && !(c.alpha === 'required' && format === 'jpg')) {
      const share = transparentShare(img);
      if (share !== null && c.alpha === 'required' && share === 0) out.push({ key: 'opaque' });
      if (share !== null && c.alpha === 'none' && share > 0.001) out.push({ key: 'transparent' });
    }
  } catch (err) {
    console.warn('[creation-guides] image not checked', err);
  }
  return out;
}
