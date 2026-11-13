import { GripVertical, Plus, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { WIDGET_CATALOG, widget } from '../../../core/defaults'
import type { WidgetType } from '../../../core/types'
import { t } from '../i18n'
import { useStore } from '../store'
import { Menu, Modal, cx } from '../ui'
import { Chat, type ChatDraft } from './Chat'
import { WIDGETS, widgetName } from './widgets'

/** The assistant, on the right. */
export function Dock({ draft }: { draft: ChatDraft | null }) {
  return (
    <aside className="dock" aria-label={t('Assistant')}>
      <div className="dock-card">
        <h2 className="dock-title">
          <Sparkles size={16} /> {t('Assistant')}
        </h2>
        <Chat draft={draft} />
      </div>
    </aside>
  )
}

export function WidgetList() {
  const { doc, dispatch } = useStore()
  const [configuring, setConfiguring] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  return (
    <div className="dock-scroll">
      {doc.widgets.map((w, i) => {
        const def = WIDGETS[w.type]
        if (!def) return null
        return (
          <section
            key={w.id}
            className={cx('widget', dragId === w.id && 'dragging', overId === w.id && dragId !== w.id && 'drop')}
            onDragOver={(e) => {
              if (!dragId) return
              e.preventDefault()
              setOverId(w.id)
            }}
            onDrop={() => {
              if (dragId && dragId !== w.id) dispatch({ type: 'widget/move', id: dragId, to: i })
              setDragId(null)
              setOverId(null)
            }}
          >
            <header
              draggable
              onDragStart={(e) => {
                setDragId(w.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/semester-widget', w.id)
              }}
              onDragEnd={() => {
                setDragId(null)
                setOverId(null)
              }}
            >
              <GripVertical size={13} className="grip" aria-hidden="true" />
              <h3>{t(widgetName(w.type))}</h3>
              <Menu
                label={t('Widget options')}
                items={[
                  ...(def.configurable ? [{ label: configuring === w.id ? t('Done configuring') : t('Configure'), onSelect: () => setConfiguring(configuring === w.id ? null : w.id) }] : []),
                  { label: t('Move up'), onSelect: () => dispatch({ type: 'widget/move', id: w.id, to: i - 1 }), disabled: i === 0 },
                  { label: t('Move down'), onSelect: () => dispatch({ type: 'widget/move', id: w.id, to: i + 1 }), disabled: i === doc.widgets.length - 1 },
                  { label: t('Remove'), onSelect: () => dispatch({ type: 'widget/remove', id: w.id }), danger: true }
                ]}
              />
            </header>
            <div className="widget-body">{def.render({ w, configuring: configuring === w.id })}</div>
          </section>
        )
      })}
      <button type="button" className="dock-add" onClick={() => setAdding(true)}>
        <Plus size={15} /> {t('Add a widget')}
      </button>
      {adding && (
        <Modal title={t('Add a widget')} onClose={() => setAdding(false)}>
          <div className="catalog">
            {WIDGET_CATALOG.map((c) => (
              <button
                key={c.type}
                type="button"
                onClick={() => {
                  const w = widget(c.type as WidgetType)
                  dispatch({ type: 'widget/add', widget: w })
                  if (WIDGETS[c.type]?.configurable) setConfiguring(w.id)
                  setAdding(false)
                }}
              >
                <strong>{t(c.name)}</strong>
                <span>{t(c.description)}</span>
                {doc.widgets.some((w) => w.type === c.type) && <em>{t('added')}</em>}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  )
}
