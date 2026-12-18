import { DocsShell } from '../../help';
import { SupportContactCard } from './SupportContactCard';

// Client-facing docs page. The HelpProvider (audience="client") is supplied by ClientLayout.
// D-060: the "Contact et support" block sits above the docs.
export function MyHelpView() {
  return (
    <div className="flex flex-col gap-4">
      <SupportContactCard />
      <div className="h-[calc(100vh-8rem)] overflow-hidden rounded-xl border border-slate-200 bg-white">
        <DocsShell />
      </div>
    </div>
  );
}
