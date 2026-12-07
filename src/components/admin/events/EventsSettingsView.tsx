import { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { eventsAdminApi, PaymentsApiError } from '../../../lib/paymentsApi';
import type { EventsPlatformSettings } from '../../../types/payments';

// Admin -> Events -> Settings: platform-wide defaults for online ticketing.
// Per-licensee switch + commission override live on the licensee page.

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400';
const card = 'bg-white rounded-xl border border-slate-200 p-6';

const ISSUER_FIELDS: [string, string][] = [
  ['legal_name', 'Raison sociale'], ['legal_form', 'Forme juridique'], ['capital', 'Capital social'],
  ['siret', 'SIRET'], ['rcs', 'RCS'], ['vat_number', 'Numéro de TVA'],
  ['address_line1', 'Adresse'], ['address_line2', "Complément d'adresse"], ['postal_code', 'Code postal'],
  ['city', 'Ville'], ['country', 'Pays'], ['email', 'E-mail'], ['phone', 'Téléphone'],
  ['iban', 'IBAN'], ['bic', 'BIC'],
];

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      {ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-slate-400" />}
      <span className={ok ? 'text-slate-800' : 'text-slate-500'}>{label}</span>
    </div>
  );
}

export function EventsSettingsView() {
  const [s, setS] = useState<EventsPlatformSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [pct, setPct] = useState('');
  const [fixed, setFixed] = useState('');

  const apply = (d: EventsPlatformSettings) => {
    setS(d);
    setPct(String(d.commission_bp_default / 100));
    setFixed(String(d.commission_fixed_cents_default / 100));
  };

  useEffect(() => {
    eventsAdminApi.settings().then(apply).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  if (error) return <p className="text-red-600">{error === 'events_unavailable' ? 'Migration des événements (add_events_p1_payments.sql) non appliquée.' : error}</p>;
  if (!s) return <div className="flex items-center gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" />Chargement…</div>;

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      apply(await eventsAdminApi.saveSettings({
        commission_bp_default: Math.round(parseFloat(pct.replace(',', '.') || '0') * 100),
        commission_fixed_cents_default: Math.round(parseFloat(fixed.replace(',', '.') || '0') * 100),
        platform_terms_version: s.platform_terms_version,
        platform_terms_url: s.platform_terms_url,
        publish_requires_payment_setup: s.publish_requires_payment_setup,
        invoice_series_prefix: s.invoice_series_prefix,
        invoice_issuer: s.invoice_issuer,
      }));
      setMsg('Enregistré.');
    } catch (e) {
      setMsg(e instanceof PaymentsApiError && e.errors ? Object.values(e.errors).join(', ') : "Échec de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const issuer = (s.invoice_issuer ?? {}) as Record<string, string>;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900 mb-3">Configuration</h3>
        <div className="space-y-2">
          <Check ok={s.stripe_configured} label={s.stripe_configured ? `Clés Stripe définies (mode ${s.stripe_live ? 'LIVE' : 'test'})` : 'Clés Stripe absentes de backend/config/payments.php'} />
          <Check ok={s.mailjet_configured} label={s.mailjet_configured ? 'Clés Mailjet définies' : 'Clés Mailjet absentes de backend/config/payments.php'} />
        </div>
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900">Commission par défaut</h3>
        <p className="text-sm text-slate-600 mb-3">Frais de réservation ajoutés à chaque commande et payés par l&apos;acheteur (TVA incluse). S&apos;applique aux licenciés sans taux personnalisé.</p>
        <div className="flex items-center gap-2 text-sm">
          <input className={`${inputCls} w-24`} value={pct} onChange={(e) => setPct(e.target.value)} /> % +
          <input className={`${inputCls} w-24`} value={fixed} onChange={(e) => setFixed(e.target.value)} /> € par billet payant
        </div>
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900">Publication</h3>
        <label className="mt-2 flex items-start gap-3 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5" checked={!!s.publish_requires_payment_setup}
            onChange={(e) => setS({ ...s, publish_requires_payment_setup: e.target.checked })} />
          <span>
            <span className="font-medium text-slate-900">Exiger la page Paiements avant publication</span>
            <span className="block text-slate-600">Si activé, un licencié doit renseigner ses informations légales, accepter les conditions de la plateforme et (pour les billets payants) connecter Stripe avant de pouvoir publier un événement. Si désactivé, les événements se publient sans cela ; les acheteurs qui choisissent des billets payants sont informés que le paiement en ligne est indisponible tant que Stripe n&apos;est pas connecté.</span>
          </span>
        </label>
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900">Conditions de la plateforme</h3>
        <p className="text-sm text-slate-600 mb-3">Les licenciés doivent accepter cette version avant de connecter Stripe. Augmenter la version demande à tous de les accepter à nouveau.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="block text-sm font-medium text-slate-700 mb-1">Version</span>
            <input className={inputCls} value={s.platform_terms_version} onChange={(e) => setS({ ...s, platform_terms_version: e.target.value })} />
          </label>
          <label className="block sm:col-span-2">
            <span className="block text-sm font-medium text-slate-700 mb-1">URL du document</span>
            <input className={inputCls} value={s.platform_terms_url} placeholder="https://…" onChange={(e) => setS({ ...s, platform_terms_url: e.target.value })} />
          </label>
        </div>
      </div>

      <div className={card}>
        <h3 className="text-lg font-semibold text-slate-900">Factures de commission</h3>
        <p className="text-sm text-slate-600 mb-3">Identité de Taghunter imprimée sur les factures de commission mensuelles (phase 3).</p>
        <label className="block mb-4 max-w-xs">
          <span className="block text-sm font-medium text-slate-700 mb-1">Préfixe des numéros de facture</span>
          <input className={inputCls} value={s.invoice_series_prefix} onChange={(e) => setS({ ...s, invoice_series_prefix: e.target.value })} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          {ISSUER_FIELDS.map(([key, label]) => (
            <label key={key} className="block">
              <span className="block text-sm font-medium text-slate-700 mb-1">{label}</span>
              <input className={inputCls} value={issuer[key] ?? ''}
                onChange={(e) => setS({ ...s, invoice_issuer: { ...issuer, [key]: e.target.value } })} />
            </label>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-medium hover:bg-slate-800 disabled:opacity-50" onClick={save} disabled={saving}>
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}Enregistrer les paramètres
        </button>
        {msg && <span className="text-sm text-slate-600">{msg}</span>}
      </div>
    </div>
  );
}
