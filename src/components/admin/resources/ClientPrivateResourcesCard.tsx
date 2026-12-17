// D-063: files made for ONE licensee (custom booklets, banners with its logo,
// presentation file with its insert). Shown read-only at the top of its
// "Mes ressources" page, never cut while the account exists.
import { useCallback, useEffect, useState } from 'react';
import { Link2, Lock } from 'lucide-react';
import { adminErrorText, resourcesApi, type ResourceItem } from '../../../lib/resourcesApi';
import { AdminItemList, ItemEditorModal, UploadBatch } from './adminResourceParts';

export function ClientPrivateResourcesCard({ clientId }: { clientId: number }) {
  const [items, setItems] = useState<ResourceItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ item: ResourceItem | null } | null>(null);

  const load = useCallback(async () => {
    try {
      setItems((await resourcesApi.privateList(clientId)).items);
    } catch (e) {
      setError(adminErrorText(e instanceof Error ? e.message : String(e)));
    }
  }, [clientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const upsert = (item: ResourceItem) =>
    setItems((all) =>
      [...(all ?? []).filter((i) => i.id !== item.id), item].sort((a, b) => a.title.localeCompare(b.title, 'fr')),
    );

  return (
    <div className="mt-6 bg-white rounded-xl border border-slate-200 p-6 space-y-3">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-600" />
            Ressources privées
          </h3>
          <p className="text-sm text-slate-500 mt-0.5">
            Fichiers faits pour ce licencié seul (livrets, bâches à son logo, dossier de présentation avec son encart).
            Il les voit en haut de « Mes ressources », en lecture seule, tant que son compte existe.
          </p>
        </div>
        <button
          onClick={() => setModal({ item: null })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-slate-700 hover:bg-slate-100"
        >
          <Link2 className="w-4 h-4" />
          Ajouter un lien
        </button>
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      {items && (
        <>
          <UploadBatch target={{ client_id: clientId }} onUploaded={upsert} />
          <AdminItemList
            items={items}
            onEdit={(item) => setModal({ item })}
            onChanged={upsert}
            onDeleted={(id) => setItems((all) => (all ?? []).filter((i) => i.id !== id))}
          />
        </>
      )}
      {modal && (
        <ItemEditorModal
          item={modal.item}
          target={{ client_id: clientId }}
          onClose={() => setModal(null)}
          onSaved={(item) => {
            upsert(item);
            setModal(null);
          }}
        />
      )}
    </div>
  );
}
