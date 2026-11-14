import { LayoutGrid } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { WIDGET_CATALOG, widget } from '../../../core/defaults'
import type { WidgetInstance, WidgetType } from '../../../core/types'
import { t } from '../i18n'
import { useStore } from '../store'
import { Menu, Modal, cx, type MenuItem } from '../ui'
import { Chat, type ChatDraft } from './Chat'
import { WIDGETS, widgetName } from './widgets'

/** The assistant, on the right. */
export function Dock({ draft }: { draft: ChatDraft | null }) {
  return (
    <aside className="dock" aria-label={t('Assistant')}>
      <div className="card dock-card">
        <Chat draft={draft} />
      </div>
    </aside>
  )
}

/** One widget in its card. `tools` and `children` let the dashboard add its editing controls. */
export function WidgetCard({ w, menu, tools, className, style, children, ...rest }: { w: WidgetInstance; menu?: MenuItem[]; tools?: ReactNode; className?: string; style?: React.CSSProperties; children?: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  const [configuring, setConfiguring] = useState(false)
  const def = WIDGETS[w.type]
  if (!def) return null
  const items: MenuItem[] = [...(def.configurable ? [{ label: configuring ? t('Done') : t('Configure'), onSelect: () => setConfiguring(!configuring) }] : []), ...(menu ?? [])]
  return (
    <section className={cx('card widget', `widget-${w.type}`, className)} style={style} {...rest}>
      <header>
        <h3>{t(widgetName(w.type))}</h3>
        {tools}
        {items.length > 0 && <Menu label={t('Widget options')} items={items} />}
      </header>
      <div className="widget-body">{def.render({ w, configuring })}</div>
      {children}
    </section>
  )
}

/** The few widgets that sit beside the calendar. The full set lives on the dashboard. */
export function SideWidgets() {
  const { doc, dispatch } = useStore()
  const side = doc.widgets.filter((w) => w.side)
  const toDashboard = () => dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  return (
    <div className="dock-scroll">
      {side.map((w) => (
        <WidgetCard key={w.id} w={w} menu={[{ label: t('Only show on the dashboard'), onSelect: () => dispatch({ type: 'widget/layout', id: w.id, patch: { side: false } }) }]} />
      ))}
      <button type="button" className="dock-add" onClick={toDashboard}>
        <LayoutGrid size={15} /> {side.length ? t('All widgets') : t('Pick widgets on the dashboard')}
      </button>
    </div>
  )
}

export function WidgetCatalog({ onClose, onAdded }: { onClose(): void; onAdded?(w: WidgetInstance): void }) {
  const { doc, dispatch } = useStore()
  return (
    <Modal title={t('Add a widget')} onClose={onClose}>
      <div className="catalog">
        {WIDGET_CATALOG.map((c) => (
          <button
            key={c.type}
            type="button"
            onClick={() => {
              const w = widget(c.type as WidgetType)
              dispatch({ type: 'widget/add', widget: w })
              onAdded?.(w)
              onClose()
            }}
          >
            <strong>{t(c.name)}</strong>
            <span>{t(c.description)}</span>
            {doc.widgets.some((w) => w.type === c.type) && <em>{t('added')}</em>}
          </button>
        ))}
      </div>
    </Modal>
  )
}
