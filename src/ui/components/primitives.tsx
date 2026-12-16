import {
  forwardRef,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../lib/cn';

export function Card({
  className,
  interactive,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        'card',
        interactive &&
          'hover:shadow-pop transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5',
        className,
      )}
      {...rest}
    />
  );
}

export type Tone = 'pass' | 'fail' | 'warn' | 'info' | 'accent' | 'neutral';
const toneClass: Record<Tone, string> = {
  pass: 'bg-pass/12 text-pass ring-pass/25',
  fail: 'bg-fail/12 text-fail ring-fail/25',
  warn: 'bg-warn/12 text-warn ring-warn/25',
  info: 'bg-info/12 text-info ring-info/25',
  accent: 'bg-accent/14 text-accent ring-accent/30',
  neutral: 'bg-surface-2 text-muted ring-line',
};
const dotClass: Record<Tone, string> = {
  pass: 'bg-pass',
  fail: 'bg-fail',
  warn: 'bg-warn',
  info: 'bg-info',
  accent: 'bg-accent',
  neutral: 'bg-faint',
};

export function Badge({
  tone = 'neutral',
  dot,
  pulse,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium ring-1 ring-inset',
        toneClass[tone],
        className,
      )}
    >
      {dot && (
        <span className="relative flex size-1.5">
          {pulse && (
            <span
              className={cn(
                'absolute inset-0 animate-ping rounded-full opacity-70',
                dotClass[tone],
              )}
            />
          )}
          <span className={cn('relative size-1.5 rounded-full', dotClass[tone])} />
        </span>
      )}
      {children}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-current/20 bg-current/10 px-1 font-sans text-[10.5px] font-medium',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

const fieldBase =
  'w-full rounded-[10px] bg-bg-elev text-fg placeholder:text-faint ring-1 ring-line transition-[box-shadow,background] duration-150 outline-none hover:ring-line-strong focus:ring-2 focus:ring-accent/70';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cn(fieldBase, 'h-9 px-3', className)} {...rest} />;
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(fieldBase, 'resize-none px-3 py-2.5 leading-relaxed', className)}
      {...rest}
    />
  );
});

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn('relative', className)}>
      <select className={cn(fieldBase, 'h-9 appearance-none pr-8 pl-3')} {...rest}>
        {children}
      </select>
      <ChevronDown className="text-faint pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2" />
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  aside,
}: {
  label: string;
  hint?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-muted flex items-center justify-between text-[12px] font-medium">
        {label}
        {aside}
      </span>
      {children}
      {hint && <span className="text-faint block text-[11.5px] leading-snug">{hint}</span>}
    </label>
  );
}
