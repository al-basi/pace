// A keyboard shortcut that works in every program, written the way Electron wants it: "Alt+Shift+N".

import type { Page } from './pages'
import type { ID, Settings, Subject } from './types'

const HELD = ['Ctrl', 'Alt', 'Shift', 'Super']
const KEY = /^(?:[A-Z0-9]|F(?:[1-9]|1\d|2[0-4])|Space)$/

/** Not Ctrl+Alt with a letter: on many keyboards that is AltGr, which types characters. */
export const DEFAULT_CAPTURE: Settings['capture'] = { on: false, keys: 'Alt+Shift+N' }

/** The shortcut takes its keys from every other program, so one held key is too few: Ctrl+C would stop copying. */
export function isShortcut(v: unknown): v is string {
  if (typeof v !== 'string') return false
  const parts = v.split('+')
  const key = parts.pop()!
  return KEY.test(key) && parts.length >= 2 && parts.join() === HELD.filter((h) => parts.includes(h)).join()
}

export interface KeyPress {
  /** The key by what the user's keyboard layout calls it, which `code` does not know and `key` hides behind Shift and Alt. */
  keyCode: number
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
  metaKey: boolean
}

export function shortcutOf(e: KeyPress): string | null {
  const n = e.keyCode
  const key = n === 32 ? 'Space' : n >= 112 && n <= 135 ? `F${n - 111}` : String.fromCharCode(n)
  const held = [e.ctrlKey, e.altKey, e.shiftKey, e.metaKey]
  const keys = [...HELD.filter((_, i) => held[i]), key].join('+')
  return isShortcut(keys) ? keys : null
}

export const shortcutText = (keys: string, platform: string) => keys.replace('Super', platform === 'darwin' ? 'Cmd' : 'Win')

/** All that the small window gets to know. */
export interface CaptureState {
  dark: boolean
  accent: string
  corners: number
  subjects: Subject[]
  /** So a line that names one of them can be put there. */
  pages: Page[]
  /** What tells pages of the same name apart, by note. */
  made: Map<ID, string>
  today: string
}
