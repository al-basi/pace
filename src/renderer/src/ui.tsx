// Small shared building blocks.

import { Check as CheckIcon, MoreHorizontal, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { SWATCHES, isHexColor } from '../../core/util'
import { t } from './i18n'
import { api, useStore } from './store'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
export const colorVar = (color: string) => ({ '--c': color }) as CSSProperties

/** Black or white, whichever reads better on the colour. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4)
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return lum > 0.3 ? '#15161B' : '#FFFFFF'
}

/** Round check-off button. The tick draws itself when it becomes checked. */
export function Check({ checked, onChange, label, small }: { checked: boolean; onChange(next: boolean): void; label?: string; small?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label ?? (checked ? t('Mark as not done') : t('Mark as done'))}
      title={label ?? (checked ? t('Mark as not done') : t('Mark as done'))}
      className={cx('check', checked && 'on', small && 'small')}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation()
        onChange(!checked)
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
    </button>
  )
}

export function IconButton({ label, onClick, children, active, className }: { label: string; onClick?(e: React.MouseEvent): void; children: ReactNode; active?: boolean; className?: string }) {
  return (
    <button type="button" className={cx('icon-btn', active && 'active', className)} aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  )
}

const escapes: { current: () => void }[] = []
/** Esc closes only what was opened last: a menu before the panel it is in, a dialog before the one under it. */
/** Called when a button is pressed that may go away with what it did. The keyboard then goes on from the next button in `area`. */
export function refocus(area: Element | null) {
  if (!area) return
  const seen = new MutationObserver(() => {
    if (document.activeElement !== document.body) return
    seen.disconnect()
    area.querySelector<HTMLElement>('button:not([disabled])')?.focus()
  })
  seen.observe(area, { childList: true, subtree: true })
  setTimeout(() => seen.disconnect(), 1000)
}

export function useEscape(onEscape: () => void, active = true) {
  const latest = useRef(onEscape)
  latest.current = onEscape
  useEffect(() => {
    if (!active) return
    const keys = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || escapes[escapes.length - 1] !== latest) return
      e.preventDefault()
      e.stopPropagation()
      latest.current()
    }
    escapes.push(latest)
    document.addEventListener('keydown', keys)
    return () => {
      escapes.splice(escapes.indexOf(latest), 1)
      document.removeEventListener('keydown', keys)
    }
  }, [active])
}

/** Keeps a panel on screen until its way out is over. The movement itself is `.slide` in app.css. */
export function Slide({ open, className, children }: { open: boolean; className: string; children: ReactNode }) {
  const [here, setHere] = useState(open)
  // Open already when its screen came up, it is simply there.
  const [still, setStill] = useState(open)
  useEffect(() => {
    if (open) return setHere(true)
    setStill(false)
    const timer = window.setTimeout(() => setHere(false), 260)
    return () => window.clearTimeout(timer)
  }, [open])
  if (!open && !here) return null
  // On its way out it takes no clicks and no focus. React 18 only passes `inert` on as a plain attribute.
  return (
    <div className={cx('slide', className, open && 'open', open && still && 'still')} {...(open ? {} : { inert: '' })}>
      {children}
    </div>
  )
}

export function Modal({ title, onClose, children, wide, footer }: { title: string; onClose(): void; children: ReactNode; wide?: boolean; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useEscape(onClose)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>('[autofocus], input, select, textarea, button:not(.modal-close)')
    first?.focus()
    // Tab stays inside. On the document, because a click on a heading takes the focus out of the dialog.
    const keys = (e: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('.modal')
      if (e.key !== 'Tab' || dialogs[dialogs.length - 1] !== ref.current) return
      const stops = [...ref.current!.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')].filter((el) => el.offsetParent)
      const [head, tail] = [stops[0], stops[stops.length - 1]]
      const inside = ref.current!.contains(document.activeElement)
      if (inside && document.activeElement !== (e.shiftKey ? head : tail)) return
      e.preventDefault()
      ;(e.shiftKey ? tail : head)?.focus()
    }
    document.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('keydown', keys)
      previous?.focus?.()
    }
  }, [])
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <IconButton label={t('Close')} onClick={onClose} className="modal-close">
            <X size={18} />
          </IconButton>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}

export function Field({ label, hint, children, row }: { label: string; hint?: string; children: ReactNode; row?: boolean }) {
  return (
    <label className={cx('field', row && 'row')}>
      <span className="field-label">
        {label}
        {hint && <span className="field-hint">{hint}</span>}
      </span>
      {children}
    </label>
  )
}

export function Switch({ checked, onChange, label, hint, title }: { checked: boolean; onChange(next: boolean): void; label: string; hint?: string; title?: string }) {
  return (
    <label className="switch-row" title={title}>
      <span className="field-label">
        {label}
        {hint && <span className="field-hint">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={title ?? label} className={cx('switch', checked && 'on')} onClick={() => onChange(!checked)}>
        <span />
      </button>
    </label>
  )
}

export function Segmented<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange(v: T): void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={cx(o.value === value && 'on')} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Swatches for speed, plus the system colour picker for any colour. It reports once, when that picker closes, so a colour is one undo step. `live` reports every shade on the way. */
export function ColorField({ value, onChange, swatches = SWATCHES, live }: { value: string; onChange(color: string): void; swatches?: string[]; live?: boolean }) {
  const [draft, setDraft] = useState(value)
  const custom = useRef<HTMLInputElement>(null)
  const report = useRef(onChange)
  report.current = onChange
  useEffect(() => setDraft(value), [value])
  // React's onChange is the browser's "input" event, so "change" is listened for directly.
  useEffect(() => {
    const el = custom.current!
    const settled = () => report.current(el.value)
    el.addEventListener('change', settled)
    return () => el.removeEventListener('change', settled)
  }, [])
  return (
    <div className="color-field">
      {swatches.map((c) => (
        <button key={c} type="button" className={cx('swatch', c.toLowerCase() === value.toLowerCase() && 'on')} style={{ background: c }} aria-label={t('Colour {c}', { c })} onClick={() => onChange(c)} />
      ))}
      <label className="swatch custom" style={{ background: draft }} title={t('Pick any colour')}>
        <input ref={custom} type="color" value={isHexColor(draft) ? draft : '#3D6BFF'} onChange={(e) => (setDraft(e.target.value), live && onChange(e.target.value))} aria-label={t('Pick any colour')} />
      </label>
    </div>
  )
}

export interface MenuItem {
  label: string
  onSelect(): void
  danger?: boolean
  disabled?: boolean
  /** Marks the current choice in a pick-one menu. */
  checked?: boolean
}

/** With `find` there is a field on top, and `items` is asked for what answers to its words. */
export function Menu({ items, find, label, children, buttonClass, className }: { label: string; children?: ReactNode; buttonClass?: string; className?: string } & ({ items: MenuItem[]; find?: undefined } | { items(words: string): MenuItem[]; find: string })) {
  const [open, setOpen] = useState(false)
  const [words, setWords] = useState('')
  const rows = !open ? [] : typeof items === 'function' ? items(words) : items
  const ref = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const button = () => ref.current?.querySelector('button')
  // Above everything, so no panel cuts it off. Under its button, or over it when there is no room.
  useLayoutEffect(() => {
    if (!open) return
    const el = menu.current!
    ;(el as HTMLElement & { showPopover(): void }).showPopover()
    const at = button()!.getBoundingClientRect()
    const below = at.bottom + 4
    // In line with the right edge of its button. One with a field is wide, and lines up on the left.
    const left = find ? Math.min(at.left, window.innerWidth - 8 - el.offsetWidth) : Math.min(at.right, window.innerWidth - 8) - el.offsetWidth
    el.style.left = `${Math.max(8, left)}px`
    // Over its button it hangs from the button's edge, so it stays there when it gets shorter.
    if (below + el.offsetHeight > window.innerHeight - 8 && at.top - 4 - el.offsetHeight >= 8) el.style.bottom = `${window.innerHeight - at.top + 4}px`
    else el.style.top = `${below + el.offsetHeight > window.innerHeight - 8 ? 8 : below}px`
    el.querySelector<HTMLElement>('input, button:not(:disabled)')?.focus({ preventScroll: true })
  }, [open])
  useEffect(() => {
    if (!open) return setWords('')
    // A press in the menu is not one beside it, and its own field scrolls when the words get long.
    const close = (e: Event) => !(e.target instanceof Node && ref.current?.contains(e.target)) && setOpen(false)
    const moves = ['scroll', 'resize'] as const
    document.addEventListener('mousedown', close)
    for (const m of moves) window.addEventListener(m, close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      for (const m of moves) window.removeEventListener(m, close, true)
    }
  }, [open])
  useEscape(() => {
    setOpen(false)
    button()?.focus()
  }, open)
  const pick = (it: MenuItem) => {
    setOpen(false)
    // The field that had the keyboard is gone with the menu.
    if (find) button()?.focus()
    it.onSelect()
  }
  const arrows = (e: React.KeyboardEvent) => {
    // While words are typed, Enter takes the first that answers.
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
      if (e.nativeEvent.isComposing) return
      e.preventDefault()
      const first = rows.find((it) => !it.disabled)
      return words.trim() && first ? pick(first) : undefined
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (e.key === 'Tab') setOpen(false)
    if (!step) return
    e.preventDefault()
    const all = [...menu.current!.querySelectorAll<HTMLElement>('input, button:not(:disabled)')]
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus()
  }
  return (
    <div className={cx('menu-wrap', className)} ref={ref}>
      {buttonClass ? (
        <button type="button" className={cx(buttonClass, open && 'open')} aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {children}
        </button>
      ) : (
        <IconButton label={label} onClick={() => setOpen((o) => !o)} active={open}>
          {children ?? <MoreHorizontal size={16} />}
        </IconButton>
      )}
      {open && (
        <div ref={menu} className="menu" role="menu" onKeyDown={arrows} {...{ popover: 'manual' }}>
          {find && <input type="text" value={words} placeholder={find} aria-label={find} onChange={(e) => setWords(e.target.value)} />}
          {rows.map((it, i) => (
            <button
              key={find ? i : it.label}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              className={cx(it.danger && 'danger', it.checked && 'checked')}
              onClick={() => pick(it)}
            >
              {it.label}
            </button>
          ))}
          {find && !rows.length && <p>{t('Nothing by those words.')}</p>}
        </div>
      )}
    </div>
  )
}

export function Toasts() {
  const { toasts, dismissToast } = useStore()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={cx('toast', x.error && 'error')}>
          {!x.error && !x.undo && <CheckIcon size={15} />}
          <span>{t(x.text)}</span>
          {x.undo && (
            <button
              type="button"
              onClick={() => {
                api.undo()
                dismissToast(x.id)
              }}
            >
              {t('Undo')}
            </button>
          )}
          <button type="button" className="toast-x" aria-label={t('Dismiss')} onClick={() => dismissToast(x.id)}>
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  )
}

export { CommitInput, CommitTextarea } from './fields'
