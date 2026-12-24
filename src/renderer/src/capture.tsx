// The small window that opens from any program.

import { createRoot } from 'react-dom/client'
import type { Thought } from '../../core/notes'
import type { CaptureState } from '../../core/shortcut'
import { CaptureLine } from './notes/Capture'
import './styles'
import './styles/capture.css'
import { inkOn } from './ui'

const api = (window as unknown as { capture: { onState(cb: (s: CaptureState) => void): void; save(thought: Thought): void; close(): void } }).capture
const root = createRoot(document.getElementById('root')!)

api.onState(({ dark, accent, corners, subjects, pages, made, today }) => {
  const { dataset, style } = document.documentElement
  dataset.theme = dark ? 'dark' : 'light'
  style.setProperty('--spark', accent)
  style.setProperty('--spark-ink', inkOn(accent))
  style.setProperty('--r', `${corners}px`)
  root.render(<CaptureLine subjects={subjects} pages={pages} made={made} today={today} draft="pace.draft" autoFocus onSave={api.save} />)
})
window.addEventListener('focus', () => document.querySelector('textarea')?.focus())
// Before the field sees it, which would only let go of the keyboard.
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || e.isComposing) return
    e.stopPropagation()
    api.close()
  },
  true
)
