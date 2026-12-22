// The widgets to choose from, each shown with the user's own data. Click one to
// add it, or drag it to where it should be.

import { Check } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { WIDGET_CATALOG, widget, type WidgetGroup } from '../../../core/defaults'
import type { WidgetInstance } from '../../../core/types'
import { newId } from '../../../core/util'
import { t } from '../i18n'
import { useStore } from '../store'
import { Segmented, cx } from '../ui'
import { WIDGETS } from './widgets'

const GROUPS: { value: WidgetGroup; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'classes', label: 'Classes' },
  { value: 'study', label: 'Study' }
]
/** A press that moves further than this is a drag. */
const SLOP = 5

export function Tray({ widgets, onCarry, onDone }: { widgets: WidgetInstance[]; onCarry(e: React.PointerEvent, w: WidgetInstance): void; onDone(): void }) {
  const { dispatch } = useStore()
  const [group, setGroup] = useState<WidgetGroup>('day')
  return (
    <div className="tray glass" role="region" aria-label={t('Widgets to add')}>
      <div className="tray-bar">
        <Segmented label={t('Kind of widget')} value={group} onChange={(g) => setGroup(g)} options={GROUPS.map((g) => ({ ...g, label: t(g.label) }))} />
        <span className="tray-space" />
        <button type="button" className="btn small quiet" onClick={() => dispatch({ type: 'widget/reset' })}>
          {t('Reset')}
        </button>
        <button type="button" className="btn small primary" onClick={onDone}>
          {t('Done')}
        </button>
      </div>
      <div className="tray-cards" onWheel={(e) => !e.deltaX && (e.currentTarget.scrollLeft += e.deltaY)}>
        {WIDGET_CATALOG.filter((c) => c.group === group).map((c) => (
          <Card key={c.type} entry={c} added={!c.many && widgets.some((w) => w.type === c.type)} onCarry={onCarry} />
        ))}
      </div>
    </div>
  )
}

function Card({ entry, added, onCarry }: { entry: (typeof WIDGET_CATALOG)[number]; added: boolean; onCarry(e: React.PointerEvent, w: WidgetInstance): void }) {
  const { dispatch } = useStore()
  const sample = useMemo(() => widget(entry.type), [entry.type])
  const press = useRef<{ x: number; y: number } | null>(null)
  const lift = (e: React.PointerEvent) => {
    press.current = null
    onCarry(e, { ...sample, id: newId() })
  }
  return (
    <div className={cx('tray-card', added && 'added')}>
      <div className="tray-face" aria-hidden="true" {...{ inert: '' }}>
        <div className={cx('tile', `widget-${entry.type}`)}>
          <div className="widget-body">{WIDGETS[entry.type].render({ w: sample, configuring: false, onConfigure: () => {} })}</div>
        </div>
      </div>
      {/* The button covers the whole card. */}
      <button
        type="button"
        disabled={added}
        onPointerDown={(e) => {
          if (e.button === 0) press.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={(e) => press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) >= SLOP && lift(e)}
        onPointerLeave={(e) => press.current && lift(e)}
        onClick={(e) => {
          // From the keyboard there was no press; after a drag it is spent.
          if (press.current || e.detail === 0) dispatch({ type: 'widget/add', widget: { ...sample, id: newId() } })
          press.current = null
        }}
      >
        <b>
          {t(entry.name)} {added && <Check size={13} aria-label={t('On your home screen')} />}
        </b>
        <span>{t(entry.description)}</span>
      </button>
    </div>
  )
}
