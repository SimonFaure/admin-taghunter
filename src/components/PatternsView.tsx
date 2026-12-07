import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Package, Search, Filter, Download, Eye, Trash2, Pencil, Plus, ChevronLeft, ChevronDown, Calendar, User, X, FileJson, Upload } from 'lucide-react';
import { authFetch } from '../lib/authFetch';
import { useAuth } from '../auth/AuthContext';
import { GameTypeIcon } from './icons/GameTypeIcons';
import { PatternImport } from '../creator-ported/components/PatternImport';
import { PatternCorrespondence } from './PatternCorrespondence';
import { HelpButton } from '../help';
import { displayGameType } from '../lib/gameTypeLabel';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/backend/api';

interface Pattern {
  id: number;
  pattern_uniqid?: string | null;
  name: string;
  description: string;
  game_type: string;
  mode?: string | null;
  answer_count?: number | null;
  version?: string | null;
  pattern_data: string;
  is_default: boolean;
  owner_type: string;
  owner_id: number | null;
  created_by_email: string;
  created_at: string;
  updated_at: string;
  status?: string | null;
}

const STATUS_OPTIONS = ['draft', 'published', 'archived'];
const STATUS_LABELS: Record<string, string> = { draft: 'Brouillon', published: 'Publié', archived: 'Archivé' };
const OWNER_LABELS: Record<string, string> = { admin: 'Admin', client: 'Licencié' };

function statusStyle(status: string | null | undefined) {
  const s = status || 'draft';
  if (s === 'published') return 'bg-green-100 text-green-700 border-green-200';
  if (s === 'archived') return 'bg-slate-200 text-slate-600 border-slate-300';
  return 'bg-amber-100 text-amber-700 border-amber-200';
}

function statusFocus(status: string | null | undefined) {
  const s = status || 'draft';
  if (s === 'published') return 'focus:ring-green-400';
  if (s === 'archived') return 'focus:ring-slate-400';
  return 'focus:ring-amber-400';
}

function formatDate(dateString: string | null) {
  if (!dateString) return 'N/D';
  return new Date(dateString).toLocaleDateString('fr-FR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function PatternsView() {
  const navigate = useNavigate();
  const { userType } = useAuth();
  const [patterns, setPatterns] = useState<Pattern[]>([]);
  const [filteredPatterns, setFilteredPatterns] = useState<Pattern[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGameType, setSelectedGameType] = useState<string>('all');
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'admin' | 'client'>('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'playground' | 'go'>('all');
  const [gameTypes, setGameTypes] = useState<string[]>([]);

  const [selectedPattern, setSelectedPattern] = useState<Pattern | null>(null);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingPattern, setEditingPattern] = useState<Pattern | null>(null);

  const [statusUpdating, setStatusUpdating] = useState<number | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [defaultUpdating, setDefaultUpdating] = useState<number | null>(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    game_type: '',
    pattern_data: '',
    is_default: false,
    // Tag Hunter GO: only meaningful for mystery patterns. A GO pattern maps
    // letters→answer images (edited in the GO pattern editor, not here).
    goMode: false,
    answerCount: 2 as 2 | 4,
  });

  useEffect(() => {
    fetchPatterns();
  }, []);

  useEffect(() => {
    filterPatterns();
  }, [patterns, searchTerm, selectedGameType, ownerFilter, modeFilter]);

  const fetchPatterns = async () => {
    try {
      setLoading(true);
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=list`,
        { credentials: 'include' }
      );
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Impossible de charger les modèles');
      }
      const patternsData: Pattern[] = result.data || [];
      setPatterns(patternsData);
      const types = Array.from(new Set(patternsData.map((p) => p.game_type))) as string[];
      setGameTypes(types.sort());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les modèles');
    } finally {
      setLoading(false);
    }
  };

  const filterPatterns = () => {
    let filtered = patterns;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.game_type.toLowerCase().includes(q) ||
          p.created_by_email?.toLowerCase().includes(q)
      );
    }
    if (selectedGameType !== 'all') {
      filtered = filtered.filter((p) => p.game_type === selectedGameType);
    }
    if (modeFilter !== 'all') {
      filtered = filtered.filter((p) =>
        modeFilter === 'go' ? p.mode === 'go' : (p.mode ?? 'playground') !== 'go',
      );
    }
    if (ownerFilter !== 'all') {
      filtered = filtered.filter((p) => (p.owner_type || '').toLowerCase() === ownerFilter);
    }
    setFilteredPatterns(filtered);
  };

  const handleStatusChange = async (pattern: Pattern, newStatus: string) => {
    if (newStatus === (pattern.status || 'draft')) return;
    setStatusUpdating(pattern.id);
    setStatusError(null);
    try {
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=update_status`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: pattern.id, status: newStatus }),
        }
      );
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Impossible de mettre à jour le statut');
      }
      const updated = result.data ?? { ...pattern, status: newStatus };
      setPatterns((prev) => prev.map((p) => (p.id === pattern.id ? updated : p)));
      if (selectedPattern?.id === pattern.id) setSelectedPattern(updated);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Impossible de mettre à jour le statut');
    } finally {
      setStatusUpdating(null);
    }
  };

  const handleDefaultChange = async (pattern: Pattern, newValue: boolean) => {
    if (!!pattern.is_default === newValue) return;
    setDefaultUpdating(pattern.id);
    setError('');
    try {
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=update&id=${pattern.id}`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: pattern.id, is_default: newValue }),
        }
      );
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Impossible de modifier le réglage « par défaut »');
      }
      const updated = result.data ?? { ...pattern, is_default: newValue };
      setPatterns((prev) => prev.map((p) => (p.id === pattern.id ? updated : p)));
      if (selectedPattern?.id === pattern.id) setSelectedPattern(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de modifier le réglage « par défaut »');
    } finally {
      setDefaultUpdating(null);
    }
  };

  const handleDownload = (pattern: Pattern) => {
    const dataStr = JSON.stringify(JSON.parse(pattern.pattern_data), null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${pattern.name.replace(/\s+/g, '_')}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (patternId: number) => {
    if (!confirm('Voulez-vous vraiment supprimer ce modèle ?')) return;
    try {
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=delete&id=${patternId}`,
        { method: 'DELETE', credentials: 'include' }
      );
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Impossible de supprimer le modèle');
      }
      setPatterns((prev) => prev.filter((p) => p.id !== patternId));
      if (selectedPattern?.id === patternId) setSelectedPattern(null);
      setSuccess('Modèle supprimé');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer le modèle');
    }
  };

  const openEdit = (pattern: Pattern) => {
    setEditingPattern(pattern);
    setFormData({
      name: pattern.name,
      description: pattern.description || '',
      game_type: pattern.game_type,
      pattern_data: JSON.stringify(JSON.parse(pattern.pattern_data), null, 2),
      is_default: pattern.is_default,
      goMode: pattern.mode === 'go',
      answerCount: pattern.answer_count === 4 ? 4 : 2,
    });
    setShowEditModal(true);
  };

  const resetForm = () => {
    setShowCreateModal(false);
    setShowEditModal(false);
    setEditingPattern(null);
    setFormData({ name: '', description: '', game_type: '', pattern_data: '', is_default: false, goMode: false, answerCount: 2 });
    setError('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const patternUniqid = Math.random().toString(36).slice(2, 11) + Date.now().toString(36);
      const patternSlug = formData.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 64) || patternUniqid;
      const isGo = formData.game_type === 'mystery' && formData.goMode;
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=create`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formData.name,
            description: formData.description,
            game_type: formData.game_type,
            pattern_data: '[]',
            is_default: formData.is_default,
            pattern_uniqid: patternUniqid,
            pattern_slug: patternSlug,
            ...(isGo ? { mode: 'go', answer_count: formData.answerCount } : {}),
          }),
        }
      );
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || 'Impossible de créer le modèle');
      setPatterns((prev) => [result.data, ...prev]);
      resetForm();
      // GO patterns are built in the dedicated letter-grid editor - jump straight in.
      if (isGo) {
        navigate(`/studio/patterns/${result.data?.pattern_uniqid ?? patternUniqid}`);
        return;
      }
      setSuccess('Modèle créé');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer le modèle');
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!editingPattern) return;
    try {
      const patternJson = JSON.parse(formData.pattern_data);
      const response = await authFetch(
        `${API_BASE_URL}/patterns.php?action=update&id=${editingPattern.id}`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: editingPattern.id,
            name: formData.name,
            description: formData.description,
            game_type: formData.game_type,
            pattern_data: patternJson,
            is_default: formData.is_default,
          }),
        }
      );
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || 'Impossible de mettre à jour le modèle');
      const updated = result.data;
      setPatterns((prev) => prev.map((p) => (p.id === editingPattern.id ? updated : p)));
      if (selectedPattern?.id === editingPattern.id) setSelectedPattern(updated);
      resetForm();
      setSuccess('Modèle mis à jour');
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre à jour le modèle');
    }
  };

  if (selectedPattern) {
    return (
      <div>
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <button
              onClick={() => setSelectedPattern(null)}
              className="flex items-center space-x-2 text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ChevronLeft className="w-5 h-5" />
              <span className="font-medium">Retour aux modèles</span>
            </button>
            <div className="h-6 w-px bg-slate-300" />
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{selectedPattern.name}</h3>
              <p className="text-sm text-slate-500">{selectedPattern.game_type} · v{selectedPattern.version || '1.0'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleDownload(selectedPattern)}
              className="flex items-center gap-2 px-3 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm"
            >
              <Download className="w-4 h-4" />
              <span>Télécharger</span>
            </button>
            <button
              onClick={() => navigate(`/studio/patterns/${selectedPattern.pattern_uniqid}`)}
              disabled={!selectedPattern.pattern_uniqid}
              className="flex items-center gap-2 px-3 py-2 bg-blue-50 text-blue-600 rounded-lg hover:bg-blue-100 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              title={selectedPattern.pattern_uniqid ? 'Modifier dans le Studio' : 'pattern_uniqid manquant pour ce modèle'}
            >
              <Pencil className="w-4 h-4" />
              <span>Modifier</span>
            </button>
            <button
              onClick={() => handleDelete(selectedPattern.id)}
              className="flex items-center gap-2 px-3 py-2 bg-red-50 text-red-600 rounded-lg hover:bg-red-100 transition-colors text-sm"
            >
              <Trash2 className="w-4 h-4" />
              <span>Supprimer</span>
            </button>
          </div>
        </div>

        {(error || success) && (
          <div className={`mb-4 px-4 py-3 rounded-lg border text-sm ${error ? 'bg-red-50 border-red-200 text-red-700' : 'bg-green-50 border-green-200 text-green-700'}`}>
            {error || success}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 space-y-4">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
              <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-4">Détails</h4>
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm">
                  <GameTypeIcon type={selectedPattern.game_type} className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-500">Type de jeu :</span>
                  <span className="font-medium text-slate-900 capitalize">{displayGameType(selectedPattern.game_type)}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Package className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-500">Version :</span>
                  <span className="font-medium text-slate-900 font-mono">v{selectedPattern.version || '1.0'}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <User className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-500">Propriétaire :</span>
                  <span className="font-medium text-slate-900 capitalize">{OWNER_LABELS[selectedPattern.owner_type] ?? selectedPattern.owner_type}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="text-slate-500">Créé le :</span>
                  <span className="font-medium text-slate-900">{formatDate(selectedPattern.created_at)}</span>
                </div>
                <div className="flex items-start gap-2 text-sm">
                  <User className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span className="text-slate-500 shrink-0">Par :</span>
                  <span className="font-medium text-slate-900 break-all">{selectedPattern.created_by_email}</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center gap-2 mb-2">
                  {selectedPattern.is_default ? (
                    <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded font-medium">Par défaut</span>
                  ) : (
                    <span className="text-xs px-2 py-1 bg-slate-100 text-slate-600 rounded font-medium">Personnalisé</span>
                  )}
                  <span className="text-xs px-2 py-1 bg-slate-100 text-slate-600 rounded capitalize">{OWNER_LABELS[selectedPattern.owner_type] ?? selectedPattern.owner_type}</span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <p className="text-sm font-medium text-slate-700 mb-2">Statut</p>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <select
                      value={selectedPattern.status || 'draft'}
                      onChange={(e) => handleStatusChange(selectedPattern, e.target.value)}
                      disabled={statusUpdating === selectedPattern.id}
                      className={`appearance-none pl-2 pr-6 py-1 rounded text-xs font-semibold capitalize border cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed ${statusStyle(selectedPattern.status)} ${statusFocus(selectedPattern.status)}`}
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
                      ))}
                    </select>
                    <ChevronDown className="w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                  </div>
                  {statusUpdating === selectedPattern.id && (
                    <span className="text-xs text-slate-400 animate-pulse">Enregistrement…</span>
                  )}
                </div>
                {statusError && <p className="text-xs text-red-500 mt-1">{statusError}</p>}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!!selectedPattern.is_default}
                    onChange={(e) => handleDefaultChange(selectedPattern, e.target.checked)}
                    disabled={defaultUpdating === selectedPattern.id}
                    className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900 disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <span className="text-sm font-medium text-slate-700">
                    Modèle par défaut (disponible pour tous les utilisateurs)
                  </span>
                  {defaultUpdating === selectedPattern.id && (
                    <span className="text-xs text-slate-400 animate-pulse ml-1">Enregistrement…</span>
                  )}
                </label>
              </div>
            </div>

            {selectedPattern.description && (
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <h4 className="text-sm font-semibold text-slate-500 uppercase tracking-wider mb-2">Description</h4>
                <p className="text-sm text-slate-700 leading-relaxed">{selectedPattern.description}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-2">
            <PatternCorrespondence
              patternId={selectedPattern.id}
              gameType={selectedPattern.game_type}
              patternData={selectedPattern.pattern_data}
            />
          </div>
        </div>

        {(showCreateModal || showEditModal) && renderFormModal()}
      </div>
    );
  }

  function renderFormModal() {
    return (
      <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col">
          <div className="flex items-center justify-between p-6 border-b border-slate-200">
            <h3 className="text-xl font-bold text-slate-900">
              {showCreateModal ? 'Créer un modèle' : 'Modifier le modèle'}
            </h3>
            <button onClick={resetForm} className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
              <X className="w-5 h-5 text-slate-400" />
            </button>
          </div>

          {error && (
            <div className="mx-6 mt-4 px-4 py-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
              {error}
            </div>
          )}

          <form
            onSubmit={showCreateModal ? handleCreate : handleUpdate}
            className="flex-1 overflow-auto p-6 space-y-4"
          >
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nom du modèle *</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 text-sm"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Type de jeu *</label>
              <select
                value={formData.game_type}
                onChange={(e) => setFormData({ ...formData, game_type: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 text-sm bg-white"
                required
              >
                <option value="" disabled>Choisir un type de jeu…</option>
                <option value="tagquest">Quest</option>
                <option value="mystery">Mystery</option>
                <option value="tracks">Track</option>
              </select>
            </div>

            {showCreateModal && formData.game_type === 'mystery' && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.goMode}
                    onChange={(e) => setFormData({ ...formData, goMode: e.target.checked })}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span className="text-sm font-medium text-emerald-800">Modèle Tag Hunter GO</span>
                </label>
                {formData.goMode && (
                  <div className="mt-3">
                    <span className="block text-xs text-slate-600 mb-1.5">Options de réponse</span>
                    <div className="flex gap-2">
                      {([2, 4] as const).map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setFormData({ ...formData, answerCount: n })}
                          className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition ${
                            formData.answerCount === n
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          {n === 2 ? '2 - A / B' : '4 - A / B / C / D'}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      Vous construirez ensuite la grille lettre→réponse. Le nombre de réponses doit correspondre à celui du scénario.
                    </p>
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 text-sm"
                rows={3}
              />
            </div>

            {showEditModal && (
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Données du modèle (JSON) *</label>
                <textarea
                  value={formData.pattern_data}
                  onChange={(e) => setFormData({ ...formData, pattern_data: e.target.value })}
                  className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 font-mono text-xs"
                  rows={12}
                  placeholder='{"key": "value"}'
                  required
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="is_default"
                checked={formData.is_default}
                onChange={(e) => setFormData({ ...formData, is_default: e.target.checked })}
                className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-900"
              />
              <label htmlFor="is_default" className="text-sm font-medium text-slate-700">
                Modèle par défaut (disponible pour tous les utilisateurs)
              </label>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={resetForm}
                className="px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm"
              >
                {showCreateModal ? 'Créer' : 'Mettre à jour'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg text-sm">
          {success}
        </div>
      )}

      <div className="mb-6">
        <div className="flex items-center gap-2 mb-4">
          <p className="text-slate-600">Gérez et consultez tous les modèles de jeu</p>
          <HelpButton chapter="patterns" className="text-slate-400 hover:text-slate-700" />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Rechercher par nom, type ou créateur…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-10 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500 focus:border-transparent text-sm"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="relative">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <select
              value={selectedGameType}
              onChange={(e) => setSelectedGameType(e.target.value)}
              className="pl-9 pr-8 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500 appearance-none bg-white text-sm"
            >
              <option value="all">Tous les types de jeu</option>
              {gameTypes.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          <select
            value={modeFilter}
            onChange={(e) => setModeFilter(e.target.value as 'all' | 'playground' | 'go')}
            className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-500 bg-white text-sm"
          >
            <option value="all">Tous les modes</option>
            <option value="playground">Playground</option>
            <option value="go">GO</option>
          </select>

          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Importer</span>
          </button>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-2 px-4 py-2 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors text-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Créer un modèle</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap mb-4">
        {([
          { key: 'all' as const, label: 'Tous' },
          { key: 'admin' as const, label: 'Admin' },
          { key: 'client' as const, label: 'Créés par les licenciés' },
        ]).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => setOwnerFilter(key)}
            className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
              ownerFilter === key
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-slate-900" />
        </div>
      ) : filteredPatterns.length === 0 ? (
        <div className="bg-white p-12 rounded-xl shadow-sm border border-slate-200 text-center">
          <Package className="w-16 h-16 text-slate-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-slate-900 mb-2">
            {searchTerm || selectedGameType !== 'all' ? 'Aucun résultat' : 'Aucun modèle pour le moment'}
          </h3>
          <p className="text-slate-600">
            {searchTerm || selectedGameType !== 'all'
              ? 'Modifiez votre recherche ou vos filtres'
              : 'Créez votre premier modèle pour commencer'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Modèle</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Type de jeu</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Propriétaire</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Créé par</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Mis à jour le</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Statut</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-200">
                {filteredPatterns.map((pattern) => (
                  <tr key={pattern.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 bg-slate-100 rounded-full flex items-center justify-center shrink-0">
                          <Package className="w-5 h-5 text-slate-600" />
                        </div>
                        <div>
                          <p className="text-sm font-medium text-slate-900">{pattern.name}</p>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-xs px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded font-medium font-mono">v{pattern.version || '1.0'}</span>
                            {pattern.is_default ? (
                              <span className="text-xs px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded font-medium">Par défaut</span>
                            ) : (
                              <span className="text-xs px-1.5 py-0.5 bg-slate-100 text-slate-600 rounded font-medium">Personnalisé</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-sm text-slate-900 capitalize">
                        <GameTypeIcon type={pattern.game_type} className="w-4 h-4 text-slate-400" />
                        {pattern.game_type}
                      </span>
                      {pattern.mode === 'go' && (
                        <span className="ml-1.5 inline-flex items-center text-xs px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded font-semibold">
                          GO{pattern.answer_count ? ` · ${pattern.answer_count === 4 ? 'A/B/C/D' : 'A/B'}` : ''}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm text-slate-900 capitalize">{OWNER_LABELS[pattern.owner_type] ?? pattern.owner_type}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="text-sm text-slate-600">{pattern.created_by_email || '-'}</span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center space-x-2">
                        <Calendar className="w-4 h-4 text-slate-400" />
                        <span className="text-sm text-slate-900">{formatDate(pattern.updated_at)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="relative">
                          <select
                            value={pattern.status || 'draft'}
                            onChange={(e) => handleStatusChange(pattern, e.target.value)}
                            disabled={statusUpdating === pattern.id}
                            className={`appearance-none pl-2 pr-6 py-1 rounded text-xs font-semibold capitalize border cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-60 disabled:cursor-not-allowed ${statusStyle(pattern.status)} ${statusFocus(pattern.status)}`}
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>{STATUS_LABELS[s] ?? s}</option>
                            ))}
                          </select>
                          <ChevronDown className="w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none opacity-60" />
                        </div>
                        {statusUpdating === pattern.id && (
                          <span className="text-xs text-slate-400 animate-pulse">Enregistrement…</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedPattern(pattern)}
                          className="inline-flex items-center gap-1 text-sm font-medium text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Voir</span>
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          onClick={() => handleDownload(pattern)}
                          className="text-slate-500 hover:text-slate-700 transition-colors"
                          title="Télécharger le JSON"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => navigate(`/studio/patterns/${pattern.pattern_uniqid}`)}
                          disabled={!pattern.pattern_uniqid}
                          className="text-blue-500 hover:text-blue-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          title={pattern.pattern_uniqid ? 'Modifier dans le Studio' : 'pattern_uniqid manquant pour ce modèle'}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {userType === 'admin' && (
                          <button
                            onClick={() => openEdit(pattern)}
                            className="text-slate-400 hover:text-slate-700 transition-colors"
                            title="Modifier le JSON brut (admin)"
                          >
                            <FileJson className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(pattern.id)}
                          className="text-red-500 hover:text-red-700 transition-colors"
                          title="Supprimer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {statusError && (
        <div className="mt-3 text-sm text-red-600">{statusError}</div>
      )}

      {(showCreateModal || showEditModal) && renderFormModal()}

      {showImportModal && (
        <PatternImport
          onClose={() => setShowImportModal(false)}
          onSuccess={() => {
            setShowImportModal(false);
            fetchPatterns();
          }}
        />
      )}
    </div>
  );
}
