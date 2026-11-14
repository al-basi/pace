// The dashboard: every widget on a 12-column grid. "Customize" turns on
// dragging, resizing and removing; "Done" locks it again.

import { Check as CheckIcon, PanelLeft, Pencil, Plus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { GRID_COLUMNS, WIDGET_SIZES } from '../../../core/defaults'
import { fmtDayLong, zonedParts } from '../../../core/time'
import { clamp } from '../../../core/util'
import { t } from '../i18n'
import { useStore } from '../store'
import { IconButton, cx } from '../ui'
import { WidgetCard, WidgetCatalog } from './Dock'

const ROW = 84
const GAP = 14

export function Dashboard() {
  const { doc, dispatch, now, tz, today } = useStore()
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const [resize, setResize] = useState<{ id: string; w: number; h: number } | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const hour = zonedParts(now, tz).h
  const greeting = hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  useEffect(() => {
    if (!editing) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setEditing(false)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [editing])

  const startResize = (e: React.PointerEvent, id: string, w0: number, h0: number) => {
    e.preventDefault()
    e.stopPropagation()
    const col = ((grid.current?.clientWidth ?? 1200) + GAP) / GRID_COLUMNS
    const x0 = e.clientX
    const y0 = e.clientY
    let next = { id, w: w0, h: h0 }
    const move = (ev: PointerEvent) => {
      next = { id, w: clamp(w0 + Math.round((ev.clientX - x0) / col), 2, GRID_COLUMNS), h: clamp(h0 + Math.round((ev.clientY - y0) / (ROW + GAP)), 1, 8) }
      setResize(next)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setResize(null)
      if (next.w !== w0 || next.h !== h0) dispatch({ type: 'widget/layout', id, patch: { w: next.w, h: next.h } })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <div className={cx('dash', editing && 'editing')}>
      <header className="dash-head">
        <div>
          <h1>{t(greeting)}</h1>
          <p>{fmtDayLong(today)}</p>
        </div>
        {editing ? (
          <>
            <button type="button" className="btn" onClick={() => setAdding(true)}>
              <Plus size={14} /> {t('Add widget')}
            </button>
            <button type="button" className="btn primary" onClick={() => setEditing(false)}>
              <CheckIcon size={14} /> {t('Done')}
            </button>
          </>
        ) : (
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            <Pencil size={14} /> {t('Customize')}
          </button>
        )}
      </header>
      {editing && <p className="dash-hint">{t('Drag to reorder. Pull the corner to resize. The panel icon keeps a widget beside the calendar.')}</p>}

      <div className="dash-grid" ref={grid} style={{ '--row': `${ROW}px`, '--gap': `${GAP}px` } as React.CSSProperties}>
        {doc.widgets.map((w, i) => {
          const [dw, dh] = WIDGET_SIZES[w.type]
          const size = resize?.id === w.id ? resize : { w: w.w ?? dw, h: w.h ?? dh }
          return (
            <WidgetCard
              key={w.id}
              w={w}
              className={cx(dragId === w.id && 'dragging', overId === w.id && dragId !== w.id && 'drop', resize?.id === w.id && 'resizing')}
              style={{ gridColumn: `span ${Math.min(size.w, GRID_COLUMNS)}`, gridRow: `span ${size.h}` }}
              draggable={editing}
              onDragStart={(e) => {
                if (!editing) return
                setDragId(w.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/chroniq-widget', w.id)
              }}
              onDragEnd={() => {
                setDragId(null)
                setOverId(null)
              }}
              onDragOver={(e) => {
                if (!dragId) return
                e.preventDefault()
                if (overId !== w.id) setOverId(w.id)
              }}
              onDrop={() => {
                if (dragId && dragId !== w.id) dispatch({ type: 'widget/move', id: dragId, to: i })
                setDragId(null)
                setOverId(null)
              }}
              tools={
                editing && (
                  <>
                    <IconButton label={w.side ? t('Shown beside the calendar. Click to keep it on the dashboard only') : t('Also show beside the calendar')} active={!!w.side} onClick={() => dispatch({ type: 'widget/layout', id: w.id, patch: { side: !w.side } })}>
                      <PanelLeft size={14} />
                    </IconButton>
                    <IconButton label={t('Remove widget')} onClick={() => dispatch({ type: 'widget/remove', id: w.id })}>
                      <X size={14} />
                    </IconButton>
                  </>
                )
              }
            >
              {editing && <span className="dash-resize" role="separator" aria-label={t('Resize')} onPointerDown={(e) => startResize(e, w.id, size.w, size.h)} />}
            </WidgetCard>
          )
        })}
        {editing && (
          <button type="button" className="dock-add dash-add" onClick={() => setAdding(true)}>
            <Plus size={16} /> {t('Add widget')}
          </button>
        )}
      </div>
      {!doc.widgets.length && !editing && (
        <div className="empty">
          <h3>{t('An empty dashboard')}</h3>
          <p>{t('Choose Customize to add widgets.')}</p>
        </div>
      )}
      {adding && <WidgetCatalog onClose={() => setAdding(false)} />}
    </div>
  )
}
