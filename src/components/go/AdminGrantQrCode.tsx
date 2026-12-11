/**
 * Admin licensee page: the player QR code of one GO / Spot grant - the very
 * same code the licensee sees on its own "QR codes" page (same URL: client +
 * scenario), so support can show, project or send it without logging in as
 * the licensee. Admin side = hardcoded French (project_studio_admin_french).
 */

import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Copy, Check, Download, Maximize2, X } from 'lucide-react';
import { GO_BASE_URL, SPOT_BASE_URL, playerUrl, type GoApp } from '../../lib/goRanking';

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

interface Props {
  clientId: string;
  /** The licensee's name: every score from this QR lands on ITS board (D-056). */
  clientName: string;
  scenarioId: string | number;
  scenarioTitle: string;
  app: GoApp;
}

export function AdminGrantQrCode({ clientId, clientName, scenarioId, scenarioTitle, app }: Props) {
  const url = playerUrl(app === 'spot' ? SPOT_BASE_URL : GO_BASE_URL, clientId, scenarioId);
  const svgId = `admin-qr-${app}-${clientId}-${scenarioId}`;
  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const accent = app === 'spot' ? 'text-sky-600' : 'text-emerald-600';

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  // Same file as the licensee's download: a bare QR (it goes into their own
  // poster layouts), the account + scenario in the file name.
  const download = () => {
    const svg = document.getElementById(svgId);
    if (!(svg instanceof SVGSVGElement)) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    const account = clientName ? `${slug(clientName)}-` : '';
    a.download = `tgh-${app}-${account}${slug(scenarioTitle || String(scenarioId))}.svg`;
    a.click();
    URL.revokeObjectURL(href);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard refused: the link is shown under the QR anyway */
    }
  };

  const btn =
    'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50';

  return (
    <div className="flex w-40 shrink-0 flex-col items-center">
      <div className="rounded-lg border border-slate-200 bg-white p-1.5">
        <QRCodeSVG id={svgId} value={url} size={128} level="M" marginSize={2} />
      </div>
      <p className="mt-1 w-full break-all text-center text-[10px] leading-tight text-slate-400">{url}</p>
      <div className="mt-2 grid w-full grid-cols-3 gap-1">
        <button type="button" onClick={() => setFullscreen(true)} title="Plein écran" aria-label="Plein écran" className={btn}>
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={download} title="Télécharger le SVG" aria-label="Télécharger le SVG" className={btn}>
          <Download className="h-3.5 w-3.5" />
        </button>
        <button type="button" onClick={copy} title="Copier le lien" aria-label="Copier le lien" className={btn}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>

      {fullscreen && (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-white p-6"
          onClick={() => setFullscreen(false)}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFullscreen(false);
            }}
            title="Quitter le plein écran"
            aria-label="Quitter le plein écran"
            className="absolute right-4 top-4 rounded-full bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
          >
            <X className="h-6 w-6" />
          </button>
          <h2 className="mb-1 text-center text-2xl font-bold text-slate-900">{scenarioTitle}</h2>
          <p className={`text-sm font-semibold uppercase tracking-wide ${accent} ${clientName ? 'mb-1' : 'mb-6'}`}>
            {app === 'spot' ? 'Tag Hunter SPOT' : 'Tag Hunter GO'}
          </p>
          {clientName && <p className="mb-6 text-sm text-slate-500">{clientName}</p>}
          <QRCodeSVG value={url} level="M" marginSize={2} className="h-[min(70vh,70vw)] w-[min(70vh,70vw)]" />
        </div>
      )}
    </div>
  );
}
