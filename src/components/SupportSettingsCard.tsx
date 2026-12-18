import { useEffect, useState } from 'react';
import { LifeBuoy, Loader2, CheckCircle, AlertCircle } from 'lucide-react';
import { authFetch } from '../lib/authFetch';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

// D-060: the e-mail and phone shown in the licensees' "Contact et support"
// block (home + Aide). Empty phone = no phone line.
export function SupportSettingsCard() {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    authFetch(`${API_BASE_URL}/platform_settings.php?action=support`)
      .then((r) => r.json())
      .then((body) => {
        setEmail(body?.data?.email ?? '');
        setPhone(body?.data?.phone ?? '');
      })
      .catch(() => setStatus({ ok: false, message: 'Chargement impossible.' }))
      .finally(() => setLoading(false));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const res = await authFetch(`${API_BASE_URL}/platform_settings.php?action=support_save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone }),
      });
      const body = await res.json().catch(() => ({}));
      setStatus(res.ok ? { ok: true, message: 'Enregistré.' } : { ok: false, message: body.error || `HTTP ${res.status}` });
    } catch {
      setStatus({ ok: false, message: 'Connexion au serveur impossible.' });
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 disabled:bg-slate-50';

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
      <div className="flex items-center space-x-3 mb-6">
        <div className="p-3 bg-rose-100 rounded-lg">
          <LifeBuoy className="w-6 h-6 text-rose-600" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-900">Contact et support</h3>
          <p className="text-sm text-slate-600">
            Affiché aux licenciés sur l'accueil du Studio et sur la page Aide (horaires : lundi-vendredi, 9h-18h).
          </p>
        </div>
      </div>

      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="block text-sm font-medium text-slate-700 mb-1">E-mail du support</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            placeholder="support@taghunter.fr"
            className={inputCls}
          />
        </label>
        <label className="block">
          <span className="block text-sm font-medium text-slate-700 mb-1">Téléphone d'urgence</span>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={loading}
            placeholder="+33 6 12 34 56 78"
            className={inputCls}
          />
          <span className="block text-xs text-slate-500 mt-1">
            Présenté comme « uniquement pour une panne qui bloque une partie en cours ». Vide = ligne masquée.
          </span>
        </label>
        <div className="sm:col-span-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={loading || saving}
            className="flex items-center gap-2 px-5 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all disabled:opacity-50"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Enregistrer
          </button>
          {status && (
            <span className={`flex items-center gap-1.5 text-sm ${status.ok ? 'text-green-700' : 'text-red-700'}`}>
              {status.ok ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
              {status.message}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
