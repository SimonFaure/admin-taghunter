import { useCallback, useEffect, useRef, useState } from 'react';
import { X, Upload, FileArchive, CheckCircle, AlertCircle, AlertTriangle, Loader2 } from 'lucide-react';
import { authFetch } from '../lib/authFetch';
import { scenarioImportApi, ImportResult } from '../lib/api';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';
const MAX_BYTES = 200 * 1024 * 1024;

interface Client {
  id: number;
  email: string;
  name?: string | null;
}

interface ImportLegacyZipModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type Ownership = 'product' | 'client';

export function ImportLegacyZipModal({ open, onClose, onSuccess }: ImportLegacyZipModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [ownership, setOwnership] = useState<Ownership>('product');
  const [clientId, setClientId] = useState<number | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setOwnership('product');
    setClientId(null);
    setClientsLoaded(false);
    setSubmitting(false);
    setResult(null);
    setError(null);
  }, [open]);

  // clientsLoading must NOT be a dependency: setting it re-ran the effect, whose
  // cleanup cancelled the in-flight fetch and left the select on "Loading…" forever.
  useEffect(() => {
    if (!open || ownership !== 'client' || clientsLoaded) return;
    let cancelled = false;
    setClientsLoading(true);
    (async () => {
      try {
        const r = await authFetch(`${API_BASE_URL}/clients.php?action=list`);
        const body = await r.json();
        if (cancelled) return;
        if (!r.ok) throw new Error(body?.error || `HTTP ${r.status}`);
        setClients((body?.data as Client[]) || []);
        setClientsLoaded(true);
      } catch {
        if (!cancelled) setError('Impossible de charger les licenciés');
      } finally {
        if (!cancelled) setClientsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, ownership, clientsLoaded]);

  const validateAndSetFile = (f: File) => {
    setError(null);
    const ext = f.name.split('.').pop()?.toLowerCase();
    if (ext !== 'zip') {
      setError('Seuls les fichiers .zip sont acceptés');
      return;
    }
    if (f.size > MAX_BYTES) {
      setError("Le ZIP dépasse 200 Mo. Augmentez upload_max_filesize / post_max_size, ou découpez l'export.");
      return;
    }
    setFile(f);
  };

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) validateAndSetFile(dropped);
  }, []);

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) validateAndSetFile(picked);
  };

  const canSubmit =
    !!file && !submitting && (ownership === 'product' || (ownership === 'client' && !!clientId));

  const handleImport = async () => {
    if (!file) return;
    setSubmitting(true);
    setError(null);
    setResult(null);
    try {
      const res = await scenarioImportApi.importZip(file, ownership, ownership === 'client' ? clientId : null);
      if (res.error) {
        setError(res.error);
      } else if (res.data) {
        setResult(res.data);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec de l'import");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDone = () => {
    onSuccess();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={submitting ? undefined : onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center">
              <FileArchive className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Importer un ZIP Taghunter (ancien format)</h2>
              <p className="text-xs text-slate-500">Réservé aux administrateurs. Importe chaque ligne <code>type=game</code> du ZIP.</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={submitting}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {submitting && (
            <div className="flex flex-col items-center justify-center py-16">
              <Loader2 className="w-12 h-12 text-slate-700 animate-spin mb-4" />
              <p className="font-semibold text-slate-900">Import en cours…</p>
              <p className="text-sm text-slate-500 mt-1 text-center">
                Cela peut prendre quelques minutes pour les gros ZIP.<br />
                Ne fermez pas cet onglet.
              </p>
            </div>
          )}

          {!submitting && !result && (
            <>
              {error && (
                <div className="mb-4 flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <p className="text-sm">{error}</p>
                </div>
              )}

              <div
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`relative cursor-pointer border-2 border-dashed rounded-2xl p-8 text-center transition-all ${
                  dragActive ? 'border-slate-900 bg-slate-50' : 'border-slate-300 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed"
                  onChange={handleFileInput}
                  className="hidden"
                />
                <Upload className={`w-10 h-10 mx-auto mb-2 transition-colors ${dragActive ? 'text-slate-700' : 'text-slate-300'}`} />
                {file ? (
                  <div>
                    <div className="flex items-center justify-center gap-2 mb-1">
                      <FileArchive className="w-4 h-4 text-slate-600" />
                      <p className="font-semibold text-slate-900 break-all">{file.name}</p>
                    </div>
                    <p className="text-sm text-slate-500">
                      {(file.size / 1024 / 1024).toFixed(2)} Mo · Cliquez pour changer
                    </p>
                  </div>
                ) : (
                  <div>
                    <p className="font-semibold text-slate-700 mb-1">Déposez le ZIP ici</p>
                    <p className="text-sm text-slate-400">ou cliquez pour parcourir · 200 Mo max</p>
                  </div>
                )}
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2">Propriétaire</p>
                <div className="space-y-2">
                  <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
                    <input
                      type="radio"
                      name="ownership"
                      value="product"
                      checked={ownership === 'product'}
                      onChange={() => setOwnership('product')}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-sm font-medium text-slate-900">Importer dans la bibliothèque produit</p>
                      <p className="text-xs text-slate-500">Tous les jeux deviennent des scénarios produit Taghunter, sans licencié propriétaire.</p>
                    </div>
                  </label>
                  <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
                    <input
                      type="radio"
                      name="ownership"
                      value="client"
                      checked={ownership === 'client'}
                      onChange={() => setOwnership('client')}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <p className="text-sm font-medium text-slate-900">Attribuer à un licencié</p>
                      <p className="text-xs text-slate-500 mb-2">Tous les jeux sont enregistrés comme scénarios personnalisés de ce licencié.</p>
                      {ownership === 'client' && (
                        <select
                          value={clientId ?? ''}
                          onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : null)}
                          disabled={clientsLoading}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
                        >
                          <option value="">{clientsLoading ? 'Chargement des licenciés…' : 'Choisir un licencié…'}</option>
                          {clients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name || c.email} ({c.email})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </label>
                </div>
              </div>

              <div className="mt-5 p-4 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
                <p>
                  <strong>Format :</strong> <code>main_export_file.csv</code> + <code>games/{'{slug}'}/csv/*.csv</code> + <code>games/{'{slug}'}/media/*</code>.
                </p>
                <p><strong>Types de jeu :</strong> Mystery et Quest (les lignes survival sont ignorées).</p>
                <p><strong>Conflits :</strong> les scénarios dont l'<code>uniqid</code> existe déjà sont ignorés - supprimez-les d'abord pour les réimporter.</p>
              </div>
            </>
          )}

          {!submitting && result && (
            <div>
              <div className="flex items-center gap-3 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mb-4">
                <CheckCircle className="w-5 h-5 text-slate-700" />
                <div className="flex-1">
                  <p className="font-semibold text-slate-900">Import terminé</p>
                  <p className="text-xs text-slate-500">
                    {result.summary.created} créé(s) · {result.summary.skipped} ignoré(s) · {result.summary.failed} en échec · {result.summary.total} au total
                  </p>
                </div>
              </div>

              {result.created.length > 0 && (
                <ResultSection title="Créés" tone="success">
                  {result.created.map((row) => (
                    <li key={row.id} className="flex items-baseline justify-between gap-3">
                      <span className="font-medium text-slate-800 truncate">{row.title || row.slug}</span>
                      <span className="text-xs text-slate-500 whitespace-nowrap">
                        {row.game_type} · {row.media_count} {row.media_count > 1 ? 'médias' : 'média'}
                      </span>
                    </li>
                  ))}
                </ResultSection>
              )}
              {result.skipped.length > 0 && (
                <ResultSection title="Ignorés" tone="warn">
                  {result.skipped.map((row, i) => (
                    <li key={`${row.slug}-${i}`} className="flex items-baseline justify-between gap-3">
                      <span className="text-slate-800 truncate">{row.slug}</span>
                      <span className="text-xs text-slate-500 whitespace-nowrap">{row.reason}</span>
                    </li>
                  ))}
                </ResultSection>
              )}
              {result.failed.length > 0 && (
                <ResultSection title="En échec" tone="error">
                  {result.failed.map((row, i) => (
                    <li key={`${row.slug}-${i}`}>
                      <p className="font-medium text-slate-800">{row.slug}</p>
                      <p className="text-xs text-red-600 break-all">{row.error}</p>
                    </li>
                  ))}
                </ResultSection>
              )}
            </div>
          )}
        </div>

        {!submitting && (
          <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-slate-200 bg-slate-50">
            {!result ? (
              <>
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-white"
                >
                  Annuler
                </button>
                <button
                  onClick={handleImport}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Upload className="w-4 h-4" />
                  Importer
                </button>
              </>
            ) : (
              <button
                onClick={handleDone}
                className="px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-700"
              >
                Terminé
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function ResultSection({
  title,
  tone,
  children,
}: {
  title: string;
  tone: 'success' | 'warn' | 'error';
  children: React.ReactNode;
}) {
  const toneClasses = {
    success: 'border-green-200 bg-green-50',
    warn: 'border-amber-200 bg-amber-50',
    error: 'border-red-200 bg-red-50',
  }[tone];
  const Icon = tone === 'success' ? CheckCircle : tone === 'warn' ? AlertTriangle : AlertCircle;
  const iconClass = tone === 'success' ? 'text-green-600' : tone === 'warn' ? 'text-amber-600' : 'text-red-600';
  return (
    <div className={`mb-3 border rounded-xl ${toneClasses}`}>
      <div className="flex items-center gap-2 px-4 py-2 border-b border-current/10">
        <Icon className={`w-4 h-4 ${iconClass}`} />
        <p className="text-sm font-semibold text-slate-800">{title}</p>
      </div>
      <ul className="px-4 py-2 text-sm space-y-1.5">{children}</ul>
    </div>
  );
}
