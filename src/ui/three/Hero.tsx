import { lazy, Suspense, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { cn } from '../lib/cn';

const CrystalScene = lazy(() => import('./CrystalScene'));

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Static 2D stand-in, shown while three.js loads or when WebGL is missing. */
function CrystalFallback() {
  return (
    <svg viewBox="0 0 100 120" className="h-full w-full opacity-90" aria-hidden>
      <defs>
        <linearGradient id="cf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c4b5fd" stopOpacity=".55" />
          <stop offset="1" stopColor="#6366f1" stopOpacity=".25" />
        </linearGradient>
      </defs>
      <path d="M50 8 L84 60 L50 112 L16 60 Z" fill="url(#cf)" stroke="#c4b5fd" strokeOpacity=".5" />
      <path d="M50 8 L50 112 M16 60 L84 60" stroke="#c4b5fd" strokeOpacity=".25" />
      <path
        d="M38 61 l8 8 l16 -18"
        fill="none"
        stroke="#a7f3d0"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Hero({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const [webgl] = useState(hasWebGL);
  return (
    <div className={cn('relative isolate', className)}>
      <div
        aria-hidden
        className="absolute inset-[12%] -z-10 rounded-full blur-3xl"
        style={{
          background:
            'radial-gradient(circle, hsl(var(--accent) / 0.45), hsl(var(--accent-2) / 0.15) 55%, transparent 70%)',
        }}
      />
      {webgl ? (
        <Suspense
          fallback={
            <div className="mx-auto h-full w-1/2">
              <CrystalFallback />
            </div>
          }
        >
          <CrystalScene animate={!reduced} />
        </Suspense>
      ) : (
        <div className="mx-auto h-full w-1/2">
          <CrystalFallback />
        </div>
      )}
    </div>
  );
}
