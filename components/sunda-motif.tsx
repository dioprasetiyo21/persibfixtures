import { cn } from '@/lib/utils'

type SundaMotifProps = {
  className?: string
}

/**
 * Decorative, original Sundanese-inspired motif: sun rays + gentle waves.
 * It references "Ex Undis Sol" visually without reproducing a historical coat of arms.
 */
export function SundaMotif({ className }: SundaMotifProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 320 180"
      className={cn('pointer-events-none select-none', className)}
      fill="none"
    >
      <defs>
        <linearGradient id="sunda-accent" x1="0" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--sunda-green)" />
          <stop offset="0.5" stopColor="var(--sunda-gold)" />
          <stop offset="1" stopColor="var(--sunda-blue)" />
        </linearGradient>
      </defs>
      <g stroke="url(#sunda-accent)" strokeWidth="2" opacity="0.45">
        <path d="M160 112V18M124 108 74 52M196 108l50-56M104 126 34 108M216 126l70-18M88 142H18M232 142h70" />
        <circle cx="160" cy="118" r="26" />
        <path d="M8 150c22 0 22-12 44-12s22 12 44 12 22-12 44-12 22 12 44 12 22-12 44-12 22 12 44 12 22-12 44-12" />
        <path d="M8 170c22 0 22-10 44-10s22 10 44 10 22-10 44-10 22 10 44 10 22-10 44-10 22 10 44 10 22-10 44-10" opacity="0.7" />
      </g>
    </svg>
  )
}

export function SundaFlagStrip({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('flex overflow-hidden rounded-full ring-1 ring-white/15', className)}
    >
      <span className="h-full flex-1 bg-sunda-green/85" />
      <span className="h-full flex-1 bg-sunda-gold/85" />
      <span className="h-full flex-1 bg-sunda-blue/85" />
    </div>
  )
}
