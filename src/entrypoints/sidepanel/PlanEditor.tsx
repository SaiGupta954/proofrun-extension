import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, ListOrdered, Play, Plus, X } from 'lucide-react';
import type { Plan } from '@/agent/schemas';
import { Button, Card, Input, Kbd } from '@/ui/components';

function EditableList({
  items,
  onChange,
  numbering,
  placeholder,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  numbering: (i: number) => string;
  placeholder: string;
}) {
  return (
    <div className="space-y-1.5">
      <AnimatePresence initial={false}>
        {items.map((item, i) => (
          <motion.div
            key={i}
            layout
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="group flex items-start gap-2"
          >
            <span className="text-faint mt-2 w-6 shrink-0 text-right font-mono text-[11px]">
              {numbering(i)}
            </span>
            <textarea
              value={item}
              rows={1}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
              // Grow with content.
              ref={(el) => {
                if (el) {
                  el.style.height = 'auto';
                  el.style.height = `${el.scrollHeight}px`;
                }
              }}
              className="hover:bg-surface-2 focus:bg-bg-elev focus:ring-accent/60 min-h-8 flex-1 resize-none rounded-lg bg-transparent px-2 py-1.5 leading-snug ring-1 ring-transparent outline-none"
            />
            <button
              type="button"
              aria-label="Remove"
              onClick={() => onChange(items.filter((_, j) => j !== i))}
              className="text-faint hover:bg-fail/15 hover:text-fail mt-1.5 grid size-6 cursor-pointer place-items-center rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100"
            >
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
      <button
        type="button"
        onClick={() => onChange([...items, ''])}
        className="text-muted hover:bg-surface-2 hover:text-fg ml-8 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[12px]"
      >
        <Plus className="size-3.5" /> {placeholder}
      </button>
    </div>
  );
}

export function PlanEditor({
  plan,
  onChange,
  onBack,
  onRun,
  starting,
  extra,
  savedName,
}: {
  plan: Plan;
  onChange: (p: Plan) => void;
  onBack: () => void;
  onRun: () => void;
  starting: boolean;
  /** Extra footer actions (Save test). */
  extra?: ReactNode;
  /** Name of the saved test being edited. */
  savedName?: string;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
      <Card className="p-3">
        <div className="text-faint mb-1 text-[11px] font-medium tracking-wide uppercase">
          {savedName ? `Saved test · ${savedName}` : 'Plan · review before running'}
        </div>
        <Input
          value={plan.title}
          onChange={(e) => onChange({ ...plan, title: e.target.value })}
          className="h-8 bg-transparent px-2 text-[14px] font-semibold ring-0"
        />
        <div className="text-muted mt-3 mb-1.5 flex items-center gap-1.5 text-[12px] font-medium">
          <ListOrdered className="size-3.5" /> Steps
        </div>
        <EditableList
          items={plan.steps}
          onChange={(steps) => onChange({ ...plan, steps })}
          numbering={(i) => `${i + 1}.`}
          placeholder="Add step"
        />
        <div className="text-muted mt-3 mb-1.5 flex items-center gap-1.5 text-[12px] font-medium">
          <CheckCircle2 className="size-3.5" /> Assertions
        </div>
        <EditableList
          items={plan.assertions}
          onChange={(assertions) => onChange({ ...plan, assertions })}
          numbering={(i) => `A${i + 1}`}
          placeholder="Add assertion"
        />
      </Card>
      <div className="flex items-center gap-2">
        <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={onBack}>
          Edit test
        </Button>
        <div className="flex-1" />
        {extra}
        <Button
          variant="primary"
          loading={starting}
          icon={<Play className="size-3.5 fill-current" />}
          onClick={onRun}
        >
          Run plan <Kbd className="ml-0.5">⌘↵</Kbd>
        </Button>
      </div>
    </motion.div>
  );
}
