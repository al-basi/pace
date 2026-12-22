// The home screen: widgets on a 12-column grid that fills the window. "Arrange"
// turns on moving, resizing, adding and removing.

import { Plus, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { GRID_COLUMNS, WIDGET_CATALOG, WIDGET_SIZES, widget } from '../../../core/defaults'
import type { WidgetInstance } from '../../../core/types'
import { clamp } from '../../../core/util'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, Menu, cx } from '../ui'
import { WIDGETS, widgetName } from './widgets'

const MAX_ROWS = 8
const MIN_COLUMNS = 2

export function Home({ editing, onDone }: { editing: boolean; onDone(): void }) {
  const { doc, dispatch } = useStore()
  const grid = useRef<HTMLDivElement>(null)
  /** While a widget is being dragged: its id and where it would land. */
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null)
  const [size, setSize] = useState<{ id: string; w: number; h: number } | null>(null)

  const order = [...doc.widgets]
  if (drag) {
    const from = order.findIndex((w) => w.id === drag.id)
    if (from >= 0) order.splice(drag.to, 0, ...order.splice(from, 1))
  }

  const follow = (move: (e: PointerEvent) => void, done: () => void) => {
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      done()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const startMove = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, .widget-size')) return
    e.preventDefault()
    let to = doc.widgets.findIndex((w) => w.id === id)
    setDrag({ id, to })
    follow(
      (ev) => {
        const over = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => el instanceof HTMLElement && el.dataset.widget && el.dataset.widget !== id) as HTMLElement | undefined
        if (!over) return
        // The widget under the pointer gives up its place.
        const next = [...grid.current!.querySelectorAll<HTMLElement>('[data-widget]')].findIndex((el) => el === over)
        if (next >= 0 && next !== to) {
          to = next
          setDrag({ id, to })
        }
      },
      () => {
        setDrag(null)
        dispatch({ type: 'widget/move', id, to })
      }
    )
  }

  const startSize = (e: React.PointerEvent, w: WidgetInstance, w0: number, h0: number) => {
    e.preventDefault()
    e.stopPropagation()
    const box = (e.currentTarget.closest('[data-widget]') as HTMLElement).getBoundingClientRect()
    const col = box.width / w0
    const row = box.height / h0
    const x0 = e.clientX
    const y0 = e.clientY
    let next = { w: w0, h: h0 }
    follow(
      (ev) => {
        next = { w: clamp(w0 + Math.round((ev.clientX - x0) / col), MIN_COLUMNS, GRID_COLUMNS), h: clamp(h0 + Math.round((ev.clientY - y0) / row), 1, MAX_ROWS) }
        setSize({ id: w.id, ...next })
      },
      () => {
        setSize(null)
        if (next.w !== w0 || next.h !== h0) dispatch({ type: 'widget/layout', id: w.id, patch: next })
      }
    )
  }

  /** Arrow keys move the focused widget, with Shift they resize it. */
  const onKey = (e: React.KeyboardEvent, w: WidgetInstance, w0: number, h0: number) => {
    if (!editing || e.target !== e.currentTarget) return
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (e.key === 'Delete') dispatch({ type: 'widget/remove', id: w.id })
    if (!step) return
    e.preventDefault()
    e.stopPropagation()
    if (e.shiftKey) dispatch({ type: 'widget/layout', id: w.id, patch: { w: clamp(w0 + step[0], MIN_COLUMNS, GRID_COLUMNS), h: clamp(h0 + step[1], 1, MAX_ROWS) } })
    else dispatch({ type: 'widget/move', id: w.id, to: clamp(doc.widgets.indexOf(w) + (step[0] || step[1]), 0, doc.widgets.length - 1) })
  }

  const spare = WIDGET_CATALOG.filter((c) => !doc.widgets.some((w) => w.type === c.type) || ['note', 'countdown', 'progress'].includes(c.type))

  return (
    <div className={cx('home', editing && 'editing')}>
      <div className="home-scroll">
        <div className="home-grid" ref={grid}>
          {order.map((w) => {
            const [dw, dh] = WIDGET_SIZES[w.type]
            const s = size?.id === w.id ? size : { w: w.w ?? dw, h: w.h ?? dh }
            return (
              <Widget key={w.id} w={w} editing={editing} lifted={drag?.id === w.id || size?.id === w.id} style={{ '--w': s.w, '--h': s.h } as React.CSSProperties} onPointerDown={(e) => editing && startMove(e, w.id)} onKeyDown={(e) => onKey(e, w, s.w, s.h)}>
                {editing && <span className="widget-size" title={t('Drag to resize')} onPointerDown={(e) => startSize(e, w, s.w, s.h)} />}
              </Widget>
            )
          })}
        </div>
        {!doc.widgets.length && !editing && <p className="home-empty">{t('Choose Arrange to add widgets.')}</p>}
      </div>
      {editing && (
        <div className="tray glass">
          {spare.map((c) => (
            <button key={c.type} type="button" className="btn small" title={t(c.description)} onClick={() => dispatch({ type: 'widget/add', widget: widget(c.type) })}>
              <Plus size={13} /> {t(c.name)}
            </button>
          ))}
          <span className="tray-space" />
          <button type="button" className="btn small quiet" onClick={() => dispatch({ type: 'widget/reset' })}>
            {t('Reset')}
          </button>
          <button type="button" className="btn small primary" onClick={onDone}>
            {t('Done')}
          </button>
        </div>
      )}
    </div>
  )
}

function Widget({ w, editing, lifted, children, ...rest }: { w: WidgetInstance; editing: boolean; lifted: boolean } & React.HTMLAttributes<HTMLElement>) {
  const { dispatch } = useStore()
  const [configuring, setConfiguring] = useState(false)
  const def = WIDGETS[w.type]
  const name = t(widgetName(w.type))
  return (
    <section className={cx('widget glass', `widget-${w.type}`, lifted && 'lifted')} data-widget={w.id} aria-label={name} tabIndex={editing ? 0 : undefined} {...rest}>
      <header>
        <h2>{name}</h2>
        {!editing && def.Meta && <def.Meta />}
        {!editing && def.configurable && <Menu label={t('Widget options')} items={[{ label: configuring ? t('Done') : t('Configure'), onSelect: () => setConfiguring(!configuring) }]} />}
        {editing && (
          <IconButton label={t('Remove {name}', { name })} onClick={() => dispatch({ type: 'widget/remove', id: w.id })}>
            <X size={14} />
          </IconButton>
        )}
      </header>
      <div className="widget-body" {...(editing ? { inert: '' } : {})}>
        {def.render({ w, configuring })}
      </div>
      {children}
    </section>
  )
}
