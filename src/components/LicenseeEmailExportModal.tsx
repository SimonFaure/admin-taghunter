import { useMemo, useState } from 'react';
import { X, Copy, Check, FileSpreadsheet, FileText } from 'lucide-react';
import type { Client } from '../types/client';
import { LANGUAGES, isLang } from '../i18n/languages';
import {
  APP_STATUS_LABELS,
  APP_STATUS_ORDER,
  AppStatusKey,
  compareVersions,
  licenseeAppStatuses,
  LicenseeAppStatuses,
} from '../lib/licenseeAppStatus';

// Admin Licenciés → "Exporter les e-mails": filter the licensee list by the
// table's columns (app statuses, language, highest device version…) and a few
// other fields, then copy the addresses or download a CSV / Excel file.
// Front-only: works on the list the page already loaded.

interface Props {
  clients: Client[];
  searchTerm: string;
  onClose: () => void;
}

type AppKey = keyof LicenseeAppStatuses;
type VersionMode = 'any' | 'has' | 'none' | 'lt' | 'gte';
type Presence = 'any' | 'with' | 'without';
type Separator = 'comma' | 'semicolon' | 'newline';

const APPS: { key: AppKey; label: string }[] = [
  { key: 'playground', label: 'Playground' },
  { key: 'go', label: 'Go' },
  { key: 'spot', label: 'Spot' },
];

const SEPARATORS: Record<Separator, { label: string; value: string }> = {
  comma: { label: 'Virgule (Gmail)', value: ', ' },
  semicolon: { label: 'Point-virgule (Outlook)', value: '; ' },
  newline: { label: 'Une par ligne', value: '\n' },
};

const languageLabel = (code?: string) => {
  const c = code || 'fr';
  return isLang(c) ? LANGUAGES[c].nativeName : c.toUpperCase();
};

interface Row {
  client: Client;
  statuses: LicenseeAppStatuses;
}

interface ColumnDef {
  key: string;
  label: string;
  get: (r: Row) => string;
  width: number;
}

const COLUMNS: ColumnDef[] = [
  { key: 'email', label: 'E-mail', get: (r) => r.client.email.trim(), width: 34 },
  { key: 'name', label: 'Nom', get: (r) => r.client.name || '', width: 24 },
  { key: 'company', label: 'Société', get: (r) => r.client.company || '', width: 28 },
  { key: 'phone', label: 'Téléphone', get: (r) => r.client.phone || '', width: 18 },
  { key: 'language', label: 'Langue', get: (r) => languageLabel(r.client.language), width: 12 },
  { key: 'playground', label: 'Playground', get: (r) => APP_STATUS_LABELS[r.statuses.playground], width: 12 },
  { key: 'version', label: 'Version max.', get: (r) => r.client.highest_device_version || '', width: 12 },
  { key: 'go', label: 'Go', get: (r) => APP_STATUS_LABELS[r.statuses.go], width: 12 },
  { key: 'spot', label: 'Spot', get: (r) => APP_STATUS_LABELS[r.statuses.spot], width: 12 },
  { key: 'license_type', label: 'Licence', get: (r) => r.client.license_type || '', width: 10 },
  { key: 'channel', label: 'Canal', get: (r) => r.client.update_channel || 'stable', width: 10 },
  { key: 'created_at', label: 'Créé le', get: (r) => (r.client.created_at || '').slice(0, 10), width: 12 },
];

const DEFAULT_COLUMNS = ['email', 'name', 'company', 'language'];

const allStatuses = () => new Set<AppStatusKey>(APP_STATUS_ORDER);

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
        on ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-500 border-slate-300 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  );
}

function toggle<T>(set: Set<T>, value: T): Set<T> {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

const selectCls =
  'px-2 py-1.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-900';

export function LicenseeEmailExportModal({ clients, searchTerm, onClose }: Props) {
  const rows = useMemo<Row[]>(
    () => clients.map((client) => ({ client, statuses: licenseeAppStatuses(client) })),
    [clients],
  );

  const languageCodes = useMemo(
    () => Array.from(new Set(clients.map((c) => c.language || 'fr'))).sort(),
    [clients],
  );
  const channels = useMemo(
    () => Array.from(new Set(clients.map((c) => c.update_channel || 'stable'))).sort(),
    [clients],
  );

  const [appStatuses, setAppStatuses] = useState<Record<AppKey, Set<AppStatusKey>>>({
    playground: allStatuses(),
    go: allStatuses(),
    spot: allStatuses(),
  });
  const [appCombine, setAppCombine] = useState<'and' | 'or'>('and');
  const [languages, setLanguages] = useState<Set<string>>(() => new Set(languageCodes));
  const [licenseTypes, setLicenseTypes] = useState<Set<string>>(() => new Set(['access', 'premium']));
  const [channelSet, setChannelSet] = useState<Set<string>>(() => new Set(channels));
  const [versionMode, setVersionMode] = useState<VersionMode>('any');
  const [versionValue, setVersionValue] = useState('');
  const [company, setCompany] = useState<Presence>('any');
  const [phone, setPhone] = useState<Presence>('any');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [excludeStatsExcluded, setExcludeStatsExcluded] = useState(false);
  // Licensees flagged "Exclure de l'export des e-mails" on their page.
  const [includeExportExcluded, setIncludeExportExcluded] = useState(false);
  const [applySearch, setApplySearch] = useState(searchTerm.trim() !== '');
  // Licensees unticked by hand in the result list. Kept across filter changes,
  // so one unticked earlier stays unticked if it comes back.
  const [unchecked, setUnchecked] = useState<Set<string>>(() => new Set());
  const exportExcludedCount = useMemo(() => clients.filter((c) => c.email_export_excluded).length, [clients]);

  const [separator, setSeparator] = useState<Separator>('comma');
  const [columns, setColumns] = useState<Set<string>>(() => new Set(DEFAULT_COLUMNS));
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const version = versionValue.trim();
    return rows.filter(({ client: c, statuses }) => {
      if (!c.email?.trim()) return false;

      // App status columns. A group with every status ticked matches anything.
      const appMatches = APPS.map((a) => appStatuses[a.key].has(statuses[a.key]));
      if (appCombine === 'and') {
        if (!appMatches.every(Boolean)) return false;
      } else {
        // OU: only the narrowed groups count; nothing narrowed ⇒ no constraint.
        const narrowed = APPS.map((a, i) => ({ narrowed: appStatuses[a.key].size < APP_STATUS_ORDER.length, ok: appMatches[i] }))
          .filter((x) => x.narrowed);
        if (narrowed.length > 0 && !narrowed.some((x) => x.ok)) return false;
      }

      if (!languages.has(c.language || 'fr')) return false;
      if (c.license_type && !licenseTypes.has(c.license_type)) return false;
      if (!channelSet.has(c.update_channel || 'stable')) return false;

      const v = c.highest_device_version || '';
      if (versionMode === 'has' && !v) return false;
      if (versionMode === 'none' && v) return false;
      if ((versionMode === 'lt' || versionMode === 'gte') && version) {
        if (!v) return false;
        const cmp = compareVersions(v, version);
        if (versionMode === 'lt' && cmp >= 0) return false;
        if (versionMode === 'gte' && cmp < 0) return false;
      }

      if (company === 'with' && !c.company?.trim()) return false;
      if (company === 'without' && c.company?.trim()) return false;
      if (phone === 'with' && !c.phone?.trim()) return false;
      if (phone === 'without' && c.phone?.trim()) return false;

      const created = (c.created_at || '').slice(0, 10);
      if (createdFrom && (!created || created < createdFrom)) return false;
      if (createdTo && (!created || created > createdTo)) return false;

      if (excludeStatsExcluded && c.stats_excluded_global) return false;
      if (!includeExportExcluded && c.email_export_excluded) return false;

      if (applySearch && term) {
        const hit =
          c.email.toLowerCase().includes(term) ||
          !!c.name?.toLowerCase().includes(term) ||
          !!c.company?.toLowerCase().includes(term);
        if (!hit) return false;
      }
      return true;
    });
  }, [rows, appStatuses, appCombine, languages, licenseTypes, channelSet, versionMode, versionValue, company, phone,
    createdFrom, createdTo, excludeStatsExcluded, includeExportExcluded, applySearch, searchTerm]);

  // One row per address (two licensees can share an e-mail).
  const uniqueRows = useMemo(() => {
    const seen = new Set<string>();
    return filtered.filter((r) => {
      const key = r.client.email.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [filtered]);

  // What actually gets copied / downloaded: the matching rows still ticked.
  const selectedRows = useMemo(() => uniqueRows.filter((r) => !unchecked.has(r.client.id)), [uniqueRows, unchecked]);
  const emailText = selectedRows.map((r) => r.client.email.trim()).join(SEPARATORS[separator].value);
  const setAllShown = (checked: boolean) => {
    const next = new Set(unchecked);
    uniqueRows.forEach((r) => (checked ? next.delete(r.client.id) : next.add(r.client.id)));
    setUnchecked(next);
  };
  const chosenColumns = COLUMNS.filter((col) => col.key === 'email' || columns.has(col.key));
  const fileName = `licencies-emails-${new Date().toISOString().slice(0, 10)}`;

  const resetFilters = () => {
    setAppStatuses({ playground: allStatuses(), go: allStatuses(), spot: allStatuses() });
    setAppCombine('and');
    setLanguages(new Set(languageCodes));
    setLicenseTypes(new Set(['access', 'premium']));
    setChannelSet(new Set(channels));
    setVersionMode('any');
    setVersionValue('');
    setCompany('any');
    setPhone('any');
    setCreatedFrom('');
    setCreatedTo('');
    setExcludeStatsExcluded(false);
    setIncludeExportExcluded(false);
    setApplySearch(false);
    setUnchecked(new Set());
  };

  const copyEmails = async () => {
    try {
      await navigator.clipboard.writeText(emailText);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = emailText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportCsv = () => {
    // Semicolon + BOM: opens straight into columns in French Excel.
    const esc = (s: string) => (/[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const lines = [
      chosenColumns.map((col) => esc(col.label)).join(';'),
      ...selectedRows.map((r) => chosenColumns.map((col) => esc(col.get(r))).join(';')),
    ];
    downloadBlob(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${fileName}.csv`);
  };

  const exportXlsx = async () => {
    const XLSX = await import('xlsx');
    const aoa = [chosenColumns.map((col) => col.label), ...selectedRows.map((r) => chosenColumns.map((col) => col.get(r)))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = chosenColumns.map((col) => ({ wch: col.width }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Licenciés');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    downloadBlob(
      new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `${fileName}.xlsx`,
    );
  };

  const empty = selectedRows.length === 0;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50" onClick={onClose}>
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-4xl m-4 max-h-[calc(100vh-2rem)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-5 border-b border-slate-200">
          <h3 className="text-lg font-bold text-slate-900">Exporter les e-mails des licenciés</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors" aria-label="Fermer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto grid md:grid-cols-2 gap-6 p-5">
          {/* Filters */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">Filtres</h4>
              <button type="button" onClick={resetFilters} className="text-xs text-slate-500 hover:text-slate-900 underline">
                Tout réinitialiser
              </button>
            </div>

            {APPS.map((app) => (
              <div key={app.key}>
                <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">{app.label}</div>
                <div className="flex flex-wrap gap-1.5">
                  {APP_STATUS_ORDER.map((s) => (
                    <Chip
                      key={s}
                      on={appStatuses[app.key].has(s)}
                      onClick={() => setAppStatuses({ ...appStatuses, [app.key]: toggle(appStatuses[app.key], s) })}
                    >
                      {APP_STATUS_LABELS[s]}
                    </Chip>
                  ))}
                </div>
              </div>
            ))}
            <label className="flex items-center gap-2 text-sm text-slate-700">
              Entre Playground / Go / Spot :
              <select value={appCombine} onChange={(e) => setAppCombine(e.target.value as 'and' | 'or')} className={selectCls}>
                <option value="and">toutes les conditions (ET)</option>
                <option value="or">au moins une (OU)</option>
              </select>
            </label>
            {appCombine === 'or' && (
              <p className="text-xs text-slate-500 -mt-2">
                En OU, seules les applications dont vous avez décoché un statut comptent. Ex. : Go « Actif » seul + Spot « Actif » seul
                ⇒ les licenciés actifs sur Go ou sur Spot.
              </p>
            )}

            <div>
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Langue</div>
              <div className="flex flex-wrap gap-1.5">
                {languageCodes.map((code) => (
                  <Chip key={code} on={languages.has(code)} onClick={() => setLanguages(toggle(languages, code))}>
                    {languageLabel(code)}
                  </Chip>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-6">
              <div>
                <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Licence Playground</div>
                <div className="flex flex-wrap gap-1.5">
                  {['access', 'premium'].map((t) => (
                    <Chip key={t} on={licenseTypes.has(t)} onClick={() => setLicenseTypes(toggle(licenseTypes, t))}>
                      {t}
                    </Chip>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Canal de mise à jour</div>
                <div className="flex flex-wrap gap-1.5">
                  {channels.map((ch) => (
                    <Chip key={ch} on={channelSet.has(ch)} onClick={() => setChannelSet(toggle(channelSet, ch))}>
                      {ch}
                    </Chip>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Version max.</div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={versionMode} onChange={(e) => setVersionMode(e.target.value as VersionMode)} className={selectCls}>
                  <option value="any">Toutes</option>
                  <option value="has">Renseignée</option>
                  <option value="none">Aucune (jamais connecté)</option>
                  <option value="lt">Inférieure à…</option>
                  <option value="gte">Supérieure ou égale à…</option>
                </select>
                {(versionMode === 'lt' || versionMode === 'gte') && (
                  <input
                    type="text"
                    value={versionValue}
                    onChange={(e) => setVersionValue(e.target.value)}
                    placeholder="1.1.180"
                    className={`${selectCls} w-28 font-mono`}
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="text-sm text-slate-700">
                <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Société</span>
                <select value={company} onChange={(e) => setCompany(e.target.value as Presence)} className={selectCls}>
                  <option value="any">Toutes</option>
                  <option value="with">Renseignée</option>
                  <option value="without">Non renseignée</option>
                </select>
              </label>
              <label className="text-sm text-slate-700">
                <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Téléphone</span>
                <select value={phone} onChange={(e) => setPhone(e.target.value as Presence)} className={selectCls}>
                  <option value="any">Tous</option>
                  <option value="with">Renseigné</option>
                  <option value="without">Non renseigné</option>
                </select>
              </label>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Licencié créé</div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                du <input type="date" value={createdFrom} onChange={(e) => setCreatedFrom(e.target.value)} className={selectCls} />
                au <input type="date" value={createdTo} onChange={(e) => setCreatedTo(e.target.value)} className={selectCls} />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={excludeStatsExcluded}
                  onChange={(e) => setExcludeStatsExcluded(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Exclure les licenciés exclus des statistiques globales (comptes de test)
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={includeExportExcluded}
                  onChange={(e) => setIncludeExportExcluded(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Inclure les licenciés exclus de l'export ({exportExcludedCount})
              </label>
              {searchTerm.trim() !== '' && (
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={applySearch}
                    onChange={(e) => setApplySearch(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Appliquer la recherche « {searchTerm.trim()} »
                </label>
              )}
            </div>
          </div>

          {/* Result */}
          <div className="space-y-4 md:border-l md:border-slate-200 md:pl-6">
            <div className="flex items-baseline justify-between">
              <h4 className="text-sm font-semibold text-slate-900">Résultat</h4>
              <span className="text-sm text-slate-600">
                <strong className="text-slate-900">{selectedRows.length}</strong> e-mail{selectedRows.length > 1 ? 's' : ''} sélectionné
                {selectedRows.length > 1 ? 's' : ''} sur {uniqueRows.length}
                {filtered.length !== uniqueRows.length && ` (${filtered.length - uniqueRows.length} doublon(s) retiré(s))`}
              </span>
            </div>

            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-xs">
                <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={uniqueRows.length > 0 && selectedRows.length === uniqueRows.length}
                    ref={(el) => {
                      if (el) el.indeterminate = selectedRows.length > 0 && selectedRows.length < uniqueRows.length;
                    }}
                    onChange={(e) => setAllShown(e.target.checked)}
                    disabled={uniqueRows.length === 0}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Tout cocher / décocher
                </label>
                <span className="text-slate-500">{clients.length} licenciés au total</span>
              </div>
              <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                {uniqueRows.length === 0 ? (
                  <li className="px-3 py-6 text-center text-sm text-slate-500">Aucun licencié ne correspond aux filtres.</li>
                ) : (
                  uniqueRows.map(({ client: c }) => {
                    const on = !unchecked.has(c.id);
                    return (
                      <li key={c.id}>
                        <label className={`flex items-start gap-2 px-3 py-1.5 cursor-pointer hover:bg-slate-50 ${on ? '' : 'opacity-50'}`}>
                          <input
                            type="checkbox"
                            checked={on}
                            onChange={() => setUnchecked(toggle(unchecked, c.id))}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300"
                          />
                          <span className="min-w-0">
                            <span className="block text-sm text-slate-900 truncate">
                              {c.name || '-'}
                              {c.company && <span className="text-slate-500"> · {c.company}</span>}
                            </span>
                            <span className="block text-xs font-mono text-slate-500 truncate">{c.email}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select value={separator} onChange={(e) => setSeparator(e.target.value as Separator)} className={selectCls}>
                {(Object.keys(SEPARATORS) as Separator[]).map((k) => (
                  <option key={k} value={k}>{SEPARATORS[k].label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void copyEmails()}
                disabled={empty}
                className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 text-white rounded-lg text-sm hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copié' : 'Copier les e-mails'}
              </button>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Colonnes du fichier</div>
              <div className="flex flex-wrap gap-1.5 mb-3">
                {COLUMNS.map((col) => (
                  <Chip
                    key={col.key}
                    on={col.key === 'email' || columns.has(col.key)}
                    onClick={() => col.key !== 'email' && setColumns(toggle(columns, col.key))}
                  >
                    {col.label}
                  </Chip>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={exportCsv}
                  disabled={empty}
                  className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-sm hover:bg-slate-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileText className="w-4 h-4" /> Télécharger CSV
                </button>
                <button
                  type="button"
                  onClick={() => void exportXlsx()}
                  disabled={empty}
                  className="flex items-center gap-2 px-3 py-1.5 border border-slate-300 text-slate-700 rounded-lg text-sm hover:bg-slate-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileSpreadsheet className="w-4 h-4" /> Télécharger Excel
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
