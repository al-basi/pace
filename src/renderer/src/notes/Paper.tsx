// The one place words are written, on the desk and in the sheet. A plain field for now:
// the writing sheet replaces it behind this same contract.

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { nextLine, toggleBoxes } from '../../../core/notes'

export interface PaperHandle {
  focus(at?: 'start' | 'end'): void
  toggle(kind: 'tick' | 'list'): void
}

interface PaperProps {
  /** Plain text, the format of src/core/notes.ts. */
  text: string
  label: string
  placeholder?: string
  autoFocus?: boolean
  /** The first line is drawn as a title when more follows. */
  titled?: boolean
  /** Words to light up. */
  lit?: string[]
  onChange(text: string): void
  /** Set: Enter saves and Shift+Enter makes a line. Not set: Enter makes a line. */
  onSubmit?(): void
  onLeave?(): void
  onTopic?(topic: string): void
}

export const Paper = forwardRef<PaperHandle, PaperProps>(function Paper({ text, label, placeholder, autoFocus, onChange, onSubmit, onLeave }, ref) {
  const field = useRef<HTMLTextAreaElement>(null)
  // After a change made for the writer, the caret stands where they go on writing.
  const [caret, setCaret] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (caret === null) return
    field.current!.setSelectionRange(caret, caret)
    setCaret(null)
  }, [caret, text])
  const put = (next: { text: string; caret: number }) => {
    onChange(next.text)
    setCaret(next.caret)
  }
  useImperativeHandle(ref, () => ({
    focus(at) {
      const el = field.current
      if (!el) return
      el.focus({ preventScroll: true })
      const to = at === 'start' ? 0 : el.value.length
      el.setSelectionRange(to, to)
    },
    toggle(kind) {
      const el = field.current!
      el.focus()
      const { selectionStart, selectionEnd } = el
      if (kind === 'tick') return put(toggleBoxes(text, selectionStart, selectionEnd))
      const start = text.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1
      const line = text.slice(start, text.indexOf('\n', start) + 1 || undefined)
      const next = /^\s*[-*]\s/.test(line) ? line.replace(/^(\s*)[-*]\s+/, '$1') : `- ${line.replace(/^\s*\[[ xX]?\]\s*/, '')}`
      put({ text: text.slice(0, start) + next + text.slice(start + line.length), caret: start + next.length })
    }
  }))

  return (
    <textarea
      ref={field}
      className="paper-field"
      rows={1}
      value={text}
      autoFocus={autoFocus}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape' && onLeave) {
          e.stopPropagation()
          return onLeave()
        }
        if (e.key !== 'Enter') return
        if (onSubmit && !e.shiftKey) {
          e.preventDefault()
          return onSubmit()
        }
        const { selectionStart: at, selectionEnd } = e.currentTarget
        const next = at === selectionEnd ? nextLine(text, at) : null
        if (!next) return
        e.preventDefault()
        put(next)
      }}
    />
  )
})
