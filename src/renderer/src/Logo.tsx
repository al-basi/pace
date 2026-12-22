// The logo: the day as a clock ring that is also a C, and a dot that is now.
// In the app it keeps time: the ring opens at the hour it is. Masters are in docs/design/logo.

import { minutesOfDay } from '../../core/time'

const HALF_DAY = 12 * 60
/** The masters are drawn at half past one. */
const DRAWN_AT = 90

export function Logo({ now, tz }: { now: number; tz: string }) {
  const turn = (((minutesOfDay(now, tz) % HALF_DAY) - DRAWN_AT) / HALF_DAY) * 360
  return (
    <svg viewBox="0 0 256 256" role="img" aria-label="Chroniq" style={{ transform: `rotate(${turn}deg)` }}>
      <path fill="currentColor" d="M132.12 16.08A112 112 0 1 0 239.92 123.88A12 12 0 0 0 226.06 112.47L202.12 116.26A12 12 0 0 0 192 128.09A64 64 0 1 1 127.91 64A12 12 0 0 0 139.74 53.88L143.53 29.94A12 12 0 0 0 132.12 16.08Z" />
      <circle cx="190.23" cy="65.77" r="27" fill="var(--spark)" />
    </svg>
  )
}
