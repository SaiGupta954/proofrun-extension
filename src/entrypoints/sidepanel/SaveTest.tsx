import { useState } from 'react';
import { Save } from 'lucide-react';
import type { Plan } from '@/agent/schemas';
import { saveTest, type SavedTest } from '@/shared/library';
import { Button, Field, Input, Modal, Select } from '@/ui/components';
import { useComposer } from '@/ui/hooks/useComposer';
import { libraryChanged, useLibrary } from '@/ui/hooks/useLibrary';
import { toast } from '@/ui/hooks/useToast';

/** "Save test" button + dialog. Updates the saved test when one is being edited. */
export function SaveTestButton({
  test,
  plan,
  startUrl,
  testId,
  defaultName,
  className,
  size = 'md',
  onSaved,
}: {
  test: string;
  plan: Plan;
  startUrl?: string;
  testId?: string;
  defaultName?: string;
  className?: string;
  size?: 'sm' | 'md';
  onSaved?: (t: SavedTest) => void;
}) {
  const { projects } = useLibrary();
  const composer = useComposer();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [projectId, setProjectId] = useState<string>('');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);

  const show = () => {
    setName(defaultName ?? plan.title);
    setProjectId(composer.projectId ?? '');
    setUrl(startUrl ?? '');
    setOpen(true);
  };

  const submit = async (asNew: boolean) => {
    setBusy(true);
    try {
      const saved = await saveTest({
        id: asNew ? undefined : testId,
        name,
        test,
        plan,
        projectId: projectId || undefined,
        startUrl: url.trim() || undefined,
      });
      libraryChanged();
      composer.set({ testId: saved.id, testName: saved.name });
      onSaved?.(saved);
      toast({
        tone: 'pass',
        title: testId && !asNew ? 'Test updated' : 'Test saved',
        body: saved.name,
      });
      setOpen(false);
    } catch (e) {
      toast({ tone: 'fail', title: 'Could not save', body: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        className={className}
        size={size}
        variant="secondary"
        icon={<Save className="size-3.5" />}
        onClick={show}
      >
        {testId ? 'Save' : 'Save test'}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={testId ? 'Update saved test' : 'Save test'}
      >
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit(false);
          }}
        >
          <Field label="Name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Project">
            <Select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Start page"
            hint="Suites open this page before the test runs. Leave empty to run on whatever page is open."
          >
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="http://localhost:3000/"
              className="font-mono text-[12px]"
            />
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            {testId && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => void submit(true)}
              >
                Save as new
              </Button>
            )}
            <Button type="submit" variant="primary" loading={busy}>
              {testId ? 'Update' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
