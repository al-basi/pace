// What the settings are built from: groups of rows, a name on the left and its control on the right.

import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { ColorField, CommitInput, colorVar, cx, useEscape } from '../ui'

export function Group({ title, note, children }: { title?: string; note?: string; children: ReactNode }) {
  return (
    <section className="set-group" aria-label={title}>
      {title && <h3>{title}</h3>}
      <div className="set-rows">{children}</div>
      {note && <p>{note}</p>}
    </section>
  )
}

/** `hint` is for what the name cannot say and a wrong guess would cost something. */
export function Row({ label, hint, error, children }: { label: ReactNode; hint?: string; error?: boolean; children?: ReactNode }) {
  return (
    <div className="set-row">
      <span className="set-name">
        {label}
        {hint && <small className={cx(error && 'form-error')}>{hint}</small>}
      </span>
      {children && <span className="set-control">{children}</span>}
    </div>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="set-row">
      <span className="set-name">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </label>
  )
}

/** A number with its unit in the same field. */
export function Num({ label, unit, value, min, max, step = 1, onChange }: { label: string; unit: string; value: number; min: number; max: number; step?: number; onChange(n: number): void }) {
  return (
    <Row label={label}>
      <label className="set-num">
        <CommitInput
          type="number"
          min={min}
          max={max}
          step={step}
          value={String(value)}
          aria-label={`${label}, ${unit}`}
          onCommit={(v) => {
            const n = Number(v)
            if (v.trim() && !isNaN(n)) onChange(Math.min(max, Math.max(min, n)))
          }}
        />
        {unit}
      </label>
    </Row>
  )
}

/** A row that opens to show more. */
export function Fold({ label, value, open: initial, children }: { label: string; value?: ReactNode; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!!initial)
  return (
    <div className={cx('set-fold', open && 'open')}>
      <button type="button" className="set-row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="set-name">{label}</span>
        <span className="set-control">
          {value}
          <ChevronRight size={16} />
        </span>
      </button>
      {open && <div className="set-more">{children}</div>}
    </div>
  )
}

/** The colour of something: a dot that opens the palette. */
export function ColorDot({ value, label, onChange }: { value: string; label: string; onChange(color: string): void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  useEscape(() => setOpen(false), open)
  return (
    <span className="dot-wrap" ref={box}>
      <button type="button" className="color-dot" style={colorVar(value)} aria-label={label} title={t('Change colour')} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <span className="color-pop">
          <ColorField value={value} onChange={onChange} />
        </span>
      )}
    </span>
  )
}
