import { motion } from 'framer-motion';
import { cn } from '../lib/cn';

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-[3px] transition-colors duration-200',
        checked ? 'bg-accent justify-end' : 'bg-line-strong justify-start',
      )}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 700, damping: 35 }}
        className="size-4 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.35)]"
      />
    </button>
  );
}
