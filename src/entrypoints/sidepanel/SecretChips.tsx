import { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { loadSecretStore, resolveSecrets, SECRETS_KEY } from '@/shared/secrets';
import { useComposer } from '@/ui/hooks/useComposer';

/** Names of the secrets available to the current project, as insertable {{chips}}. Values are never read into the UI. */
export function SecretChips({ onInsert }: { onInsert: (text: string) => void }) {
  const projectId = useComposer((s) => s.projectId);
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    const load = () =>
      void loadSecretStore().then((st) =>
        setNames(Object.keys(resolveSecrets(st, projectId)).sort()),
      );
    load();
    const on = (ch: Record<string, unknown>, area: string) =>
      area === 'local' && SECRETS_KEY in ch && load();
    chrome.storage.onChanged.addListener(on);
    return () => chrome.storage.onChanged.removeListener(on);
  }, [projectId]);
  if (!names.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 px-1 pb-1.5">
      <KeyRound className="text-faint size-3" />
      {names.map((n) => (
        <button
          key={n}
          type="button"
          title="Insert placeholder (the value is filled in locally and never sent to the model)"
          onClick={() => onInsert(`{{${n}}}`)}
          className="bg-surface-2 text-muted hover:text-fg ring-line h-5 cursor-pointer rounded-md px-1.5 font-mono text-[10.5px] ring-1"
        >
          {`{{${n}}}`}
        </button>
      ))}
    </div>
  );
}
