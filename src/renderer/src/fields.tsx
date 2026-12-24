// Fields that keep what you type to themselves until you are done, so a half-typed
// date never reaches the document. Done means Enter, leaving the field, or the
// field going away: closing a panel never loses what was written in it.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { readDay, readTime, showDay } from '../../core/fields'
import { addDays, atTime, dayKey, fmtHHMM, fmtTime, minutesOfDay, parseHHMM } from '../../core/time'
import { t } from './i18n'
import { MiniMonth } from './MiniMonth'
import { useStore } from './store'
import { cx } from './ui'

function useDraft(value: string, onCommit: (v: string) => void, required = false) {
  const [draft, setDraft] = useState(value)
  // What came from outside replaces what is there, but never what is being written.
  const seen = useRef(value)
  useEffect(() => {
    // React may ask this later, when `seen` has moved on already.
    const before = seen.current
    setDraft((d) => (d === before ? value : d))
    seen.current = value
  }, [value])
  const latest = useRef({ draft, value, onCommit })
  latest.current = { draft, value, onCommit }
  const commit = (next = latest.current.draft) => {
    if (required && !next.trim()) return setDraft(latest.current.value)
    if (next !== latest.current.value) latest.current.onCommit(next)
    // A second commit of the same text (blur, then unmount) must do nothing.
    latest.current = { ...latest.current, draft: next, value: next }
    seen.current = next
  }
  useEffect(() => () => commit(), [])
  // What it says now, also right after a commit, when React has not drawn it yet.
  return { draft, setDraft, commit, text: () => latest.current.draft, reset: () => setDraft(value) }
}

type InputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>

/** With `required`, emptying it puts the old text back. */
export function CommitInput({ value, onCommit, onKeyDown, ...rest }: { value: string; onCommit(v: string): void } & InputProps) {
  const { draft, setDraft, commit } = useDraft(value, onCommit, rest.required)
  return (
    <input
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        onKeyDown?.(e)
      }}
    />
  )
}

export function CommitTextarea({ value, onCommit, ...rest }: { value: string; onCommit(v: string): void } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const { draft, setDraft, commit } = useDraft(value, onCommit)
  return <textarea {...rest} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => commit()} />
}

/** A whole number that counts at once, and can be emptied to write another. */
export function NumberField({ value, min, max, onChange, ...rest }: { value: number; min: number; max: number; onChange(n: number): void } & InputProps) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text ?? value}
      onChange={(e) => {
        setText(e.target.value)
        if (e.target.value) onChange(Math.max(min, Math.min(max, Math.round(Number(e.target.value)) || min)))
      }}
      onBlur={() => setText(null)}
    />
  )
}

/** Text that stands for a value: what cannot be read is marked, and goes back when you leave. */
function useReadable(value: string, show: (v: string) => string, read: (text: string) => string | null, onCommit: (v: string) => void) {
  const shown = value && show(value)
  const settle = (text: string) => {
    const next = read(text)
    if (next !== null && next !== value) onCommit(next)
  }
  const field = useDraft(shown, settle)
  const next = field.draft === shown ? value : read(field.draft)
  return {
    next,
    set: (v: string) => {
      field.setDraft(v && show(v))
      field.commit(v && show(v))
    },
    props: {
      value: field.draft,
      'aria-invalid': next === null || undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => field.setDraft(e.target.value),
      onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select()
    },
    leave: () => {
      const left = read(field.text())
      field.commit()
      field.setDraft(left === null ? shown : left && show(left))
    }
  }
}

/** A time of day as "HH:MM", shown the way the Clock setting says. */
export function TimeField({ value, onCommit, className, ...rest }: { value: string; onCommit(v: string): void } & InputProps) {
  const { hour12 } = useStore().doc.settings
  const show = (v: string) => fmtTime(parseHHMM(v) * 60_000, 'UTC', hour12)
  const f = useReadable(value, show, readTime, onCommit)
  const step = (by: number) => f.next && f.set(fmtHHMM((parseHHMM(f.next) + by + 1440) % 1440))
  return (
    <input
      {...rest}
      {...f.props}
      className={cx('time-field', className)}
      inputMode="numeric"
      onBlur={f.leave}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        step(e.key === 'ArrowUp' ? 15 : -15)
      }}
    />
  )
}

/** A day as "YYYY-MM-DD", typed or picked from a small month. Empty is only possible with `clearable`, and nothing before `min`. */
export function DateField({ value, onCommit, clearable, min = '', className, ...rest }: { value: string; onCommit(v: string): void; clearable?: boolean; min?: string } & InputProps) {
  const { today } = useStore()
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const read = (text: string) => {
    if (!text.trim()) return clearable ? '' : null
    const day = readDay(text, value || today)
    return day && day < min ? min : day
  }
  const f = useReadable(value, showDay, read, onCommit)

  useLayoutEffect(() => {
    if (!open || !pop.current) return
    const at = input.current!.getBoundingClientRect()
    const { offsetWidth: w, offsetHeight: h } = pop.current
    pop.current.style.left = `${Math.min(at.left, window.innerWidth - w - 8)}px`
    pop.current.style.top = `${at.bottom + h + 12 > window.innerHeight ? at.top - h - 6 : at.bottom + 6}px`
  }, [open])

  return (
    <>
      <input
        {...rest}
        {...f.props}
        ref={input}
        className={cx('date-field', className)}
        placeholder={t('Pick a day')}
        onFocus={(e) => {
          f.props.onFocus(e)
          setOpen(true)
        }}
        onMouseDown={() => setOpen(true)}
        onBlur={() => {
          f.leave()
          setOpen(false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape' && open) {
            // Only the month closes; the panel around it stays.
            e.stopPropagation()
            setOpen(false)
          }
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          f.set(f.next ? addDays(f.next, e.key === 'ArrowDown' ? 1 : -1) : today)
        }}
      />
      {open &&
        createPortal(
          // Keeping the focus in the field keeps the field from closing the month before the click lands.
          <div ref={pop} className="date-pop" onMouseDown={(e) => e.preventDefault()}>
            <MiniMonth
              value={f.next || today}
              onPick={(day) => {
                f.set(day)
                input.current?.blur()
              }}
            />
            {clearable && value && (
              <button
                type="button"
                className="btn small quiet"
                onClick={() => {
                  f.set('')
                  input.current?.blur()
                }}
              >
                {t('Remove the date')}
              </button>
            )}
          </div>,
          document.body
        )}
    </>
  )
}

/** A day and a time together, such as an exam. A new one starts at `defaultTime`. */
export function MomentField({ value, onCommit, clearable, defaultTime, label }: { value: number | undefined; onCommit(at: number | undefined): void; clearable?: boolean; defaultTime: string; label: string }) {
  const { tz } = useStore()
  const day = value === undefined ? '' : dayKey(value, tz)
  const time = value === undefined ? defaultTime : fmtHHMM(minutesOfDay(value, tz))
  return (
    <span className="moment-field">
      <DateField value={day} clearable={clearable} onCommit={(d) => onCommit(d ? atTime(d, parseHHMM(time), tz) : undefined)} aria-label={t('{what}, day', { what: label })} />
      {day && <TimeField value={time} onCommit={(v) => onCommit(atTime(day, parseHHMM(v), tz))} aria-label={t('{what}, time', { what: label })} />}
    </span>
  )
}
