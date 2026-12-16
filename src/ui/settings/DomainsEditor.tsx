import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Plus, RotateCcw, X } from 'lucide-react';
import { normalizePattern } from '@/shared/domains';
import { DEFAULT_ALLOWED_DOMAINS } from '@/shared/settings';
import { useSettings } from '../hooks/useSettings';
import { Button, Input } from '../components';

export function DomainsEditor() {
  const { settings, update } = useSettings();
  const [draft, setDraft] = useState('');
  const domains = settings.allowedDomains;

  const add = () => {
    const p = normalizePattern(draft);
    if (!p || domains.includes(p)) return setDraft('');
    void update({ allowedDomains: [...domains, p] });
    setDraft('');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        <AnimatePresence initial={false}>
          {domains.map((d) => (
            <motion.span
              key={d}
              layout
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-surface-2 ring-line inline-flex h-7 items-center gap-1.5 rounded-lg pr-1 pl-2.5 font-mono text-[12px] ring-1"
            >
              <Globe className="text-faint size-3" />
              {d}
              <button
                type="button"
                aria-label={`Remove ${d}`}
                onClick={() => void update({ allowedDomains: domains.filter((x) => x !== d) })}
                className="text-faint hover:bg-fail/15 hover:text-fail grid size-5 cursor-pointer place-items-center rounded-md"
              >
                <X className="size-3" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="staging.myapp.com or *.myapp.dev"
          className="font-mono text-[12px]"
        />
        <Button type="submit" variant="secondary" icon={<Plus className="size-4" />}>
          Add
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Reset to defaults"
          title="Reset to defaults"
          onClick={() => void update({ allowedDomains: DEFAULT_ALLOWED_DOMAINS })}
        >
          <RotateCcw className="size-4" />
        </Button>
      </form>
    </div>
  );
}
