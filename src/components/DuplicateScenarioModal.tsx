import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Copy, CheckCircle, AlertCircle, Loader2, Pencil } from 'lucide-react';
import { authFetch } from '../lib/authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

interface Client {
  id: number;
  email: string;
  name?: string | null;
}

export interface DuplicateSource {
  id: number;
  title: string;
  client_id: number | null;
}

interface DuplicatedScenario {
  id: number;
  uniqid: string;
  title: string;
  client_id: number | null;
  scenario_type: string;
  status: string;
}

type Ownership = 'product' | 'client';

/**
 * Admin-only: copy a scenario (row, media folder, files, GO/Spot briefing
 * slides) under a new name, as a draft, optionally owned by a licensee.
 * Backend: scenarios.php?action=duplicate (utils/ScenarioDuplicate.php).
 */
export function DuplicateScenarioModal({
  source,
  onClose,
  onDuplicated,
}: {
  /** The scenario to copy; null = closed. */
  source: DuplicateSource | null;
  onClose: () => void;
  /** Called once the copy exists (refresh the list). */
  onDuplicated: (copy: DuplicatedScenario) => void;
}) {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [ownership, setOwnership] = useState<Ownership>('product');
  const [clientId, setClientId] = useState<number | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientsLoading, setClientsLoading] = useState(false);
  const [clientsLoaded, setClientsLoaded] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DuplicatedScenario | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  // Reset on every open. The owner defaults to the source's owner.
  useEffect(() => {
    if (!source) return;
    setTitle(`${source.title} (copie)`);
    setOwnership(source.client_id ? 'client' : 'product');
    setClientId(source.client_id ?? null);
    setSubmitting(false);
    setError(null);
    setResult(null);
    setTimeout(() => titleRef.current?.select(), 0);
  }, [source]);

  // clientsLoading must NOT be a dependency (see ImportLegacyZipModal).
  useEffect(() => {
    if (!source || ownership !== 'client' || clientsLoaded) return;
    let cancelled = false;
    setClientsLoading(true);
    (async () => {
      try {
        const r = await authFetch(`${API_BASE_URL}/clients.php?action=list`);
        const body = await r.json();
        if (cancelled) return;
        if (!r.ok) throw new Error(body?.error || `HTTP ${r.status}`);
        const list = ((body?.data as Client[]) || []).slice();
        list.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
        setClients(list);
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
  }, [source, ownership, clientsLoaded]);

  if (!source) return null;

  const canSubmit =
    !submitting && title.trim() !== '' && (ownership === 'product' || !!clientId);

  const handleDuplicate = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const r = await authFetch(`${API_BASE_URL}/scenarios.php?action=duplicate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: source.id,
          title: title.trim(),
          client_id: ownership === 'client' ? clientId : null,
        }),
      });
      const body = await r.json().catch(() => null);
      if (!r.ok || !body?.scenario) throw new Error(body?.error || `HTTP ${r.status}`);
      setResult(body.scenario);
      onDuplicated(body.scenario);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de dupliquer le scénario');
    } finally {
      setSubmitting(false);
    }
  };

  const ownerName =
    result?.client_id != null
      ? (() => {
          const c = clients.find((x) => x.id === result.client_id);
          return c ? c.name || c.email : `licencié n°${result.client_id}`;
        })()
      : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={submitting ? undefined : onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-900 flex items-center justify-center flex-shrink-0">
              <Copy className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900">Dupliquer le scénario</h2>
              <p className="text-xs text-slate-500 truncate">Copie de « {source.title} », créée en brouillon.</p>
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
            <div className="flex flex-col items-center justify-center py-12">
              <Loader2 className="w-10 h-10 text-slate-700 animate-spin mb-3" />
              <p className="font-semibold text-slate-900">Copie du scénario et des médias…</p>
            </div>
          )}

          {!submitting && !result && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleDuplicate();
              }}
            >
              {error && (
                <div className="mb-4 flex items-start gap-3 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3">
                  <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
                  <p className="text-sm font-medium">{error}</p>
                </div>
              )}

              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2" htmlFor="dup-title">
                Nouveau nom
              </label>
              <input
                id="dup-title"
                ref={titleRef}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={255}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
              />

              <p className="mt-5 text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2">Propriétaire</p>
              <div className="space-y-2">
                <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
                  <input
                    type="radio"
                    name="dup-ownership"
                    checked={ownership === 'product'}
                    onChange={() => setOwnership('product')}
                    className="mt-0.5"
                  />
                  <div>
                    <p className="text-sm font-medium text-slate-900">Produit Taghunter</p>
                    <p className="text-xs text-slate-500">Aucun licencié propriétaire.</p>
                  </div>
                </label>
                <label className="flex items-start gap-3 p-3 border border-slate-200 rounded-xl cursor-pointer hover:bg-slate-50">
                  <input
                    type="radio"
                    name="dup-ownership"
                    checked={ownership === 'client'}
                    onChange={() => setOwnership('client')}
                    className="mt-0.5"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-slate-900">Attribuer à un licencié</p>
                    <p className="text-xs text-slate-500 mb-2">Enregistré comme scénario personnalisé de ce licencié.</p>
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

              <p className="mt-5 text-xs text-slate-500">
                Tout est copié : réglages, médias, fichiers et diapositives de briefing GO/Spot. Les parties
                jouées, les classements et les accès des licenciés ne le sont pas. Les titres dans les autres
                langues sont effacés et devront être retraduits.
              </p>
              {/* Lets Enter submit the form. */}
              <button type="submit" className="hidden" />
            </form>
          )}

          {!submitting && result && (
            <div className="flex items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3">
              <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-slate-900 truncate">{result.title}</p>
                <p className="text-xs text-slate-500">
                  Créé en brouillon · {ownerName ? `appartient à ${ownerName}` : 'Produit Taghunter'}
                </p>
              </div>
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
                  onClick={handleDuplicate}
                  disabled={!canSubmit}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Copy className="w-4 h-4" />
                  Dupliquer
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onClose}
                  className="px-4 py-2 text-sm rounded-lg border border-slate-200 text-slate-700 hover:bg-white"
                >
                  Terminé
                </button>
                <button
                  onClick={() => {
                    onClose();
                    navigate(`/studio/scenarios/${result.uniqid}`);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-700"
                >
                  <Pencil className="w-4 h-4" />
                  Ouvrir dans l&apos;éditeur
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
