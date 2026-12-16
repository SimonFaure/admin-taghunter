/**
 * "Open without downloading" for scenario files (eye button next to Download,
 * admin + licensee scenario pages).
 *
 * Only types a browser shows by itself get the button: opening a .docx or
 * .xlsx in a tab would just download it again.
 */

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  // Text is shown as plain text (text/csv, application/json etc. would download).
  txt: 'text/plain;charset=utf-8',
  md: 'text/plain;charset=utf-8',
  log: 'text/plain;charset=utf-8',
  csv: 'text/plain;charset=utf-8',
  json: 'text/plain;charset=utf-8',
  vtt: 'text/plain;charset=utf-8',
  srt: 'text/plain;charset=utf-8',
};

function extOf(name: string | null | undefined): string {
  const m = (name ?? '').match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/);
  return m ? m[1].toLowerCase() : '';
}

/**
 * The MIME type to open the file as, or null when a browser can't display it.
 * The extension wins over the stored MIME type: uploads are sometimes stored
 * as application/octet-stream.
 */
export function previewMimeType(mime: string | null | undefined, ...names: (string | null | undefined)[]): string | null {
  for (const n of names) {
    const byExt = EXT_MIME[extOf(n)];
    if (byExt) return byExt;
  }
  const m = (mime ?? '').toLowerCase();
  if (m === 'application/pdf' || m.startsWith('image/') || m.startsWith('video/') || m.startsWith('audio/')) return m;
  if (m.startsWith('text/') || m.includes('json')) return 'text/plain;charset=utf-8';
  return null;
}

export function canPreviewFile(mime: string | null | undefined, ...names: (string | null | undefined)[]): boolean {
  return previewMimeType(mime, ...names) !== null;
}

/**
 * Open a file that needs an authenticated fetch in a new tab.
 *
 * The tab is opened synchronously (inside the click) so popup blockers let it
 * through, then pointed at a blob URL once the bytes arrive. `load` returns the
 * response; on failure the tab is closed and the error message is returned.
 */
export async function openFileInNewTab(
  load: () => Promise<Response>,
  mimeType: string,
  fallbackError: string,
): Promise<string | null> {
  const win = window.open('', '_blank');
  if (win) {
    try {
      win.document.title = '…';
      win.document.body.style.cssText = 'font-family:system-ui,sans-serif;color:#64748b;padding:2rem';
      win.document.body.textContent = '…';
    } catch {
      /* ignore: cosmetic only */
    }
  }
  try {
    const response = await load();
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      win?.close();
      return (err && typeof err.error === 'string' && err.error) || fallbackError;
    }
    const raw = await response.blob();
    const blob = new Blob([raw], { type: mimeType });
    const url = URL.createObjectURL(blob);
    if (win) {
      win.location.href = url;
    } else {
      // Popup blocked anyway: open in this tab's place as a last resort.
      window.open(url, '_blank');
    }
    // The viewer keeps its own copy once loaded; free the blob later.
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    return null;
  } catch {
    win?.close();
    return fallbackError;
  }
}
