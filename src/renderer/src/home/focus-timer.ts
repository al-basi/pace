// The focus timer keeps running while you switch tabs or views, so its state
// lives outside React.

import { useSyncExternalStore } from 'react'

export interface TimerState {
  phase: 'idle' | 'focus' | 'break'
  /** When the running phase ends (ms), or remaining ms when paused. */
  endsAt: number
  paused: boolean
  remaining: number
  subjectId?: string
  /** Length of the running focus round in minutes. */
  minutes: number
}

let state: TimerState = { phase: 'idle', endsAt: 0, paused: false, remaining: 0, minutes: 25 }
const listeners = new Set<() => void>()
let ticker: number | null = null
let onFinish: ((finished: TimerState) => void) | null = null

function set(next: TimerState): void {
  state = next
  listeners.forEach((l) => l())
}

function tick(): void {
  if (state.phase === 'idle' || state.paused) return
  const remaining = state.endsAt - Date.now()
  if (remaining <= 0) {
    const finished = state
    set({ ...state, phase: 'idle', remaining: 0 })
    stopTicker()
    onFinish?.(finished)
  } else set({ ...state, remaining })
}

function stopTicker(): void {
  if (ticker !== null) window.clearInterval(ticker)
  ticker = null
}

export const focusTimer = {
  start(phase: 'focus' | 'break', minutes: number, subjectId?: string): void {
    stopTicker()
    set({ phase, endsAt: Date.now() + minutes * 60_000, paused: false, remaining: minutes * 60_000, subjectId, minutes })
    ticker = window.setInterval(tick, 500)
  },
  pause(): void {
    if (state.phase === 'idle' || state.paused) return
    stopTicker()
    set({ ...state, paused: true, remaining: Math.max(0, state.endsAt - Date.now()) })
  },
  resume(): void {
    if (!state.paused) return
    set({ ...state, paused: false, endsAt: Date.now() + state.remaining })
    ticker = window.setInterval(tick, 500)
  },
  stop(): void {
    stopTicker()
    set({ ...state, phase: 'idle', paused: false, remaining: 0 })
  },
  onFinish(cb: (finished: TimerState) => void): void {
    onFinish = cb
  }
}

export function useFocusTimer(): TimerState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state
  )
}
