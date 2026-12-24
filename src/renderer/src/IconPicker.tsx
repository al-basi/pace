// The mark of a class as a button, and what it opens: a symbol, an emoji, the
// user's own picture or letters, and the colour they stand on.

import { shortName } from '../../core/subjects'
import { ImagePlus, Pencil, Search } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { findEmoji, searchGlyphs, suggestGlyph, type Glyph } from '../../core/class-icon'
import type { ClassIcon, Subject } from '../../core/types'
import { ClassMark, GLYPH_ICONS } from './ClassMark'
import { t } from './i18n'
import { iconFromFile } from './icon-picture'
import { useStore } from './store'
import { ColorField, colorVar, cx, inkOn } from './ui'

const COLUMNS = 8
const MARGIN = 8

export function ClassIconButton({ s, size }: { s: Subject; size: number }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  return (
    <>
      <button ref={button} type="button" className="mark-btn" aria-label={t('Icon and colour of {code}', { code: shortName(s) })} title={t('Icon and colour')} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ClassMark s={s} size={size} />
        <span className="mark-edit">
          <Pencil />
        </span>
      </button>
      {open && <IconPicker s={s} anchor={button.current!} onClose={close} />}
    </>
  )
}

type Cell = { key: string; icon: ClassIcon; label: string; Glyph?: (typeof GLYPH_ICONS)[Glyph] }

function IconPicker({ s, anchor, onClose }: { s: Subject; anchor: HTMLElement; onClose(): void }) {
  const { dispatch, toast } = useStore()
  const box = useRef<HTMLDivElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [over, setOver] = useState(false)

  const emoji = findEmoji(query)
  const cells: Cell[] = [
    ...(emoji ? [{ key: emoji, icon: { kind: 'emoji', value: emoji } as const, label: emoji }] : []),
    ...(emoji ? [] : searchGlyphs(query)).map((name) => ({ key: name, icon: { kind: 'glyph', name } as const, label: name, Glyph: GLYPH_ICONS[name] }))
  ]
  const isChosen = (c: Cell) => (s.icon?.kind === 'glyph' && s.icon.name === c.key) || (s.icon?.kind === 'emoji' && s.icon.value === c.key)
  /** The one cell that Tab reaches; the arrows move it. */
  const [at, setAt] = useState(() => Math.max(0, cells.findIndex(isChosen)))

  const choose = (icon: ClassIcon | undefined) => dispatch({ type: 'subject/update', id: s.id, patch: { icon } })
  const focusCell = (i: number) => {
    setAt(i)
    grid.current?.querySelectorAll('button')[i]?.focus()
  }

  // The browser's top layer: above any dialog and never cut off by one.
  useLayoutEffect(() => {
    const el = box.current!
    el.showPopover()
    const place = () => {
      const a = anchor.getBoundingClientRect()
      const max = { x: window.innerWidth - el.offsetWidth - MARGIN, y: window.innerHeight - el.offsetHeight - MARGIN }
      el.style.left = `${Math.max(MARGIN, Math.min(a.left, max.x))}px`
      el.style.top = `${Math.max(MARGIN, Math.min(a.bottom + MARGIN, max.y))}px`
    }
    place()
    search.current?.focus()
    grid.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      if (el.contains(document.activeElement)) anchor.focus()
    }
  }, [anchor])

  useEffect(() => {
    const away = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      if (box.current?.contains(target) || anchor.contains(target)) return
      // A press beside the dialog underneath closes the picker, not the dialog as well.
      if (target.classList.contains('scrim')) e.stopPropagation()
      onClose()
    }
    document.addEventListener('mousedown', away, true)
    return () => document.removeEventListener('mousedown', away, true)
  }, [anchor, onClose])

  const takeFile = async (picked: File | undefined) => {
    if (!picked) return
    const icon = await iconFromFile(picked)
    if (icon) choose(icon)
    else toast(t('That file is not a picture Pace can read.'), { error: true })
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      return onClose()
    }
    const inGrid = grid.current?.contains(e.target as Node)
    const inSearch = e.target === search.current
    if (inSearch && e.key === 'Enter' && query.trim() && cells.length) {
      choose(cells[0].icon)
      focusCell(0)
    } else if (inSearch && e.key === 'ArrowDown') focusCell(at)
    else if (inGrid) {
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, ArrowUp: at - COLUMNS, ArrowDown: at + COLUMNS, Home: 0, End: cells.length - 1 }[e.key]
      if (to === undefined) return
      if (e.key === 'ArrowUp' && to < 0) search.current?.focus()
      else if (to >= 0 && to < cells.length) focusCell(to)
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  const sample = (label: string, pressed: boolean, icon: ClassIcon | undefined, onClick: () => void) => (
    <button type="button" aria-pressed={pressed} onClick={onClick}>
      <ClassMark s={{ ...s, icon }} size={36} />
      {label}
    </button>
  )

  return (
    <div
      ref={box}
      className={cx('picker', over && 'over')}
      role="dialog"
      aria-label={t('Icon and colour')}
      tabIndex={-1}
      style={{ ...colorVar(s.color), '--mark-ink': inkOn(s.color) } as React.CSSProperties}
      {...{ popover: 'manual' }}
      onKeyDown={onKey}
      onPaste={(e) => {
        const [pasted] = e.clipboardData.files
        if (!pasted) return
        e.preventDefault()
        void takeFile(pasted)
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        void takeFile(e.dataTransfer.files[0])
      }}
    >
      <div className="picker-kinds">
        {suggestGlyph(s) && sample(t('Suggested'), !s.icon, undefined, () => choose(undefined))}
        {sample(t('Letters'), s.icon?.kind === 'letters', { kind: 'letters' }, () => choose({ kind: 'letters' }))}
        {s.icon?.kind === 'picture' ? (
          sample(t('Picture'), true, s.icon, () => file.current?.click())
        ) : (
          <button type="button" aria-pressed={false} title={t('Choose, paste or drop a picture')} onClick={() => file.current?.click()}>
            <span className="picker-own">
              <ImagePlus size={18} />
            </span>
            {t('Picture')}
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void takeFile(e.target.files?.[0])
            // Choosing the same file again should work.
            e.target.value = ''
          }}
        />
      </div>
      <label className="picker-search">
        <Search size={15} />
        <input
          ref={search}
          value={query}
          placeholder={t('Search, or type an emoji')}
          aria-label={t('Search, or type an emoji')}
          onChange={(e) => {
            setQuery(e.target.value)
            setAt(0)
          }}
        />
      </label>
      <div className="picker-grid" ref={grid} role="listbox" aria-label={t('Symbols')}>
        {cells.map((c, i) => (
          <button key={c.key} type="button" role="option" aria-selected={isChosen(c)} aria-label={t(c.label)} title={t(c.label)} tabIndex={i === at ? 0 : -1} onFocus={() => setAt(i)} onClick={() => choose(c.icon)}>
            {c.Glyph ? <c.Glyph size={19} /> : c.label}
          </button>
        ))}
        {!cells.length && <p>{t('No symbol for that.')}</p>}
      </div>
      <ColorField value={s.color} onChange={(color) => dispatch({ type: 'subject/update', id: s.id, patch: { color } })} />
    </div>
  )
}
