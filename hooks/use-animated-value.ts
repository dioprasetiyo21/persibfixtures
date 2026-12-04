'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  animatedValueAt,
  planValueAnimation,
  SEASON_STATS_ANIMATION_MS,
} from '@/lib/season-stats-animation'

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Counts a number up from zero whenever `active` becomes true.
 *
 * The value starts at its target so server markup and hydration are stable;
 * a layout effect rewinds it before paint and then advances it with rAF.
 * Cleanup cancels the previous frame, which prevents overlapping animations
 * when the user changes pages quickly.
 */
export function useAnimatedValue(
  target: number,
  active: boolean,
  duration = SEASON_STATS_ANIMATION_MS,
): number {
  const safeTarget = Number.isFinite(target) ? target : 0
  const [value, setValue] = useState(safeTarget)
  const frame = useRef<number | null>(null)

  useIsomorphicLayoutEffect(() => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current)
      frame.current = null
    }

    const plan = planValueAnimation(safeTarget, active, prefersReducedMotion())
    setValue(plan.from)

    if (!plan.animate) {
      setValue(plan.to)
      return
    }

    const startedAt = performance.now()
    const tick = (now: number) => {
      const elapsed = now - startedAt
      if (elapsed >= duration) {
        setValue(plan.to)
        frame.current = null
        return
      }
      setValue(animatedValueAt(plan.from, plan.to, elapsed, duration))
      frame.current = requestAnimationFrame(tick)
    }

    frame.current = requestAnimationFrame(tick)

    return () => {
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current)
        frame.current = null
      }
    }
  }, [active, duration, safeTarget])

  return value
}
