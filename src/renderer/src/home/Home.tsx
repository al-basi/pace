// The home screen: widgets on a 12-column grid that fills the window. "Arrange"
// turns on moving, resizing, adding and removing.

import { Check, Settings2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { indexToward } from '../../../core/grid'
import type { WidgetInstance } from '../../../core/types'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, cx } from '../ui'
import { measure, resized, sizeOf, useArrange } from './arrange'
import { useGridMotion } from './grid-motion'
import { Tray } from './Tray'
import { WIDGETS, widgetName } from './widgets'

const ARROWS: Record<string, { col: number; row: number }> = { ArrowLeft: { col: -1, row: 0 }, ArrowRight: { col: 1, row: 0 }, ArrowUp: { col: 0, row: -1 }, ArrowDown: { col: 0, row: 1 } }

export function Home({ editing, onEdit }: { editing: boolean; onEdit(on: boolean): void }) {
  const { doc, dispatch } = useStore()
  const grid = useRef<HTMLDivElement>(null)
  const motion = useGridMotion(grid)
  const { widgets, active, carrying, startMove, startAdd, startSize } = useArrange(grid, motion)
  useEffect(() => () => onEdit(false), [onEdit])

  // Moving a node in the page drops its focus and its scroll position. So while
  // arranging, only the CSS order changes, and the page follows afterwards.
  const pageOrder = useRef<string[]>([])
  if (!editing) pageOrder.current = widgets.map((w) => w.id)
  for (const w of widgets) if (!pageOrder.current.includes(w.id)) pageOrder.current.push(w.id)
  const place = (w: WidgetInstance) => pageOrder.current.indexOf(w.id)
  const inPage = widgets.map((w, order) => ({ w, order })).sort((a, b) => place(a.w) - place(b.w))

  const remove = (w: WidgetInstance) => {
    const i = widgets.indexOf(w)
    const neighbour = widgets[i + 1] ?? widgets[i - 1]
    if (neighbour) grid.current?.querySelector<HTMLElement>(`[data-widget="${neighbour.id}"]`)?.focus({ preventScroll: true })
    dispatch({ type: 'widget/remove', id: w.id })
  }

  /** Arrow keys move the focused widget, with Shift they resize it. */
  const onKey = (e: React.KeyboardEvent, w: WidgetInstance) => {
    if (!editing || e.target !== e.currentTarget) return
    if (e.key === 'Delete' || e.key === 'Backspace') return remove(w)
    const dir = ARROWS[e.key]
    if (!dir) return
    e.preventDefault()
    e.stopPropagation()
    if (e.shiftKey) {
      const size = sizeOf(w)
      const next = resized(w, { w: size.w + dir.col, h: size.h + dir.row })
      if (next.w !== size.w || next.h !== size.h) dispatch({ type: 'widget/layout', id: w.id, patch: next })
      return
    }
    const from = widgets.indexOf(w)
    const to = indexToward(widgets.map(sizeOf), from, dir, measure(grid.current!).columns)
    if (to !== from) dispatch({ type: 'widget/move', id: w.id, to })
  }

  return (
    <div className={cx('home', editing && 'editing', carrying && 'carrying')}>
      <div className="home-scroll">
        <div className="home-grid" ref={grid}>
          {inPage.map(({ w, order }) => (
            <Widget
              key={w.id}
              w={w}
              editing={editing}
              lifted={active === w.id}
              order={order}
              onRemove={() => remove(w)}
              onPointerDown={(e) => {
                if (!editing || e.button !== 0 || (e.target as HTMLElement).closest('button')) return
                e.preventDefault()
                e.currentTarget.focus({ preventScroll: true })
                if ((e.target as HTMLElement).closest('.widget-size')) startSize(e, w)
                else startMove(e, w)
              }}
              onKeyDown={(e) => onKey(e, w)}
            />
          ))}
        </div>
        {!widgets.length && !editing && (
          <div className="home-empty">
            <button type="button" className="btn glass" onClick={() => onEdit(true)}>
              {t('Add widgets')}
            </button>
          </div>
        )}
      </div>
      {editing && <Tray widgets={doc.widgets} onCarry={startAdd} onDone={() => onEdit(false)} />}
    </div>
  )
}

interface WidgetFrame extends React.HTMLAttributes<HTMLElement> {
  w: WidgetInstance
  editing: boolean
  lifted: boolean
  order: number
  onRemove(): void
}

function Widget({ w, editing, lifted, order, onRemove, ...rest }: WidgetFrame) {
  const [configuring, setConfiguring] = useState(false)
  const def = WIDGETS[w.type]
  const name = t(widgetName(w.type))
  const size = sizeOf(w)
  return (
    <section className={cx('widget glass', `widget-${w.type}`, size.h === 1 && 'low', lifted && 'lifted')} data-widget={w.id} aria-label={name} tabIndex={editing ? 0 : undefined} style={{ '--w': size.w, '--h': size.h, order } as React.CSSProperties} {...rest}>
      <header>
        <h2>{name}</h2>
        {!editing && !configuring && def.Meta && <def.Meta />}
        {!editing && def.configurable && (
          <IconButton label={configuring ? t('Done') : t('Set up {name}', { name })} active={configuring} onClick={() => setConfiguring(!configuring)}>
            {configuring ? <Check size={14} /> : <Settings2 size={14} />}
          </IconButton>
        )}
        {editing && (
          <IconButton label={t('Remove {name}', { name })} onClick={onRemove}>
            <X size={14} />
          </IconButton>
        )}
      </header>
      <div className="widget-body" {...(editing ? { inert: '' } : {})}>
        {def.render({ w, configuring, onConfigure: () => setConfiguring(true) })}
      </div>
      {editing && <span className="widget-size" title={t('Drag to resize')} />}
    </section>
  )
}
