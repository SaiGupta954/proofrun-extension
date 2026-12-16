import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Plus, Trash2 } from 'lucide-react';
import { listProjects, type Project } from '@/shared/library';
import {
  emptyStore,
  loadSecretStore,
  saveSecretStore,
  SECRET_NAME,
  type SecretStore,
} from '@/shared/secrets';
import { Button, Input, Select } from '@/ui/components';
import { toast } from '@/ui/hooks/useToast';

/**
 * Edits test secrets. Values are stored in chrome.storage.local only, never
 * logged, never exported and never sent to a model.
 */
export function SecretsEditor() {
  const [store, setStore] = useState<SecretStore>(emptyStore());
  const [projects, setProjects] = useState<Project[]>([]);
  const [scope, setScope] = useState<string>('global');
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [shown, setShown] = useState<Set<string>>(new Set());

  useEffect(() => {
    void loadSecretStore().then(setStore);
    void listProjects().then(setProjects);
  }, []);

  const map = scope === 'global' ? store.global : (store.projects[scope] ?? {});
  const write = async (next: Record<string, string>) => {
    const s: SecretStore =
      scope === 'global'
        ? { ...store, global: next }
        : { ...store, projects: { ...store.projects, [scope]: next } };
    setStore(s);
    await saveSecretStore(s);
  };

  const add = async () => {
    const n = name
      .trim()
      .replace(/^\{\{|\}\}$/g, '')
      .toUpperCase();
    if (!SECRET_NAME.test(n))
      return toast({ tone: 'warn', title: 'Use letters, digits and _ (e.g. TEST_PASSWORD)' });
    if (!value) return toast({ tone: 'warn', title: 'Enter a value' });
    await write({ ...map, [n]: value });
    setName('');
    setValue('');
    toast({ tone: 'pass', title: `Saved {{${n}}}` });
  };

  const overridden = (n: string) => scope !== 'global' && n in store.global;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="text-muted text-[12px]">Scope</span>
        <Select
          className="w-56"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          aria-label="Secret scope"
        >
          <option value="global">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              Project: {p.name}
            </option>
          ))}
        </Select>
        {scope !== 'global' && (
          <span className="text-faint text-[11.5px]">Overrides values with the same name.</span>
        )}
      </div>

      <div className="ring-line divide-line/60 divide-y rounded-xl ring-1">
        {Object.keys(map)
          .sort()
          .map((n) => (
            <div key={n} className="flex items-center gap-2 px-3 py-2">
              <KeyRound className="text-faint size-3.5" />
              <code className="text-[12px]">{`{{${n}}}`}</code>
              {overridden(n) && <span className="text-faint text-[11px]">overrides global</span>}
              <div className="flex-1" />
              <span className="text-muted max-w-[200px] truncate font-mono text-[12px]">
                {shown.has(n) ? map[n] : '•'.repeat(Math.min(10, map[n]!.length))}
              </span>
              <Button
                size="icon"
                variant="ghost"
                aria-label={shown.has(n) ? `Hide ${n}` : `Show ${n}`}
                onClick={() =>
                  setShown((s) => {
                    const x = new Set(s);
                    if (x.has(n)) x.delete(n);
                    else x.add(n);
                    return x;
                  })
                }
              >
                {shown.has(n) ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Delete ${n}`}
                onClick={() => {
                  const next = { ...map };
                  delete next[n];
                  void write(next);
                }}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
          ))}
        {!Object.keys(map).length && (
          <div className="text-faint px-3 py-3 text-[12px]">No secrets in this scope yet.</div>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="TEST_PASSWORD"
          className="w-48 font-mono text-[12px] uppercase"
          aria-label="Secret name"
        />
        <Input
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Value"
          className="flex-1"
          aria-label="Secret value"
        />
        <Button type="submit" variant="secondary" icon={<Plus className="size-4" />}>
          Add
        </Button>
      </form>
    </div>
  );
}
