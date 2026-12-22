// What the widgets share.

import type { ReactNode } from 'react'
import type { WidgetInstance } from '../../../core/types'
import { useStore } from '../store'

export interface WidgetProps {
  w: WidgetInstance
  configuring: boolean
  onConfigure(): void
}

export const str = (c: Record<string, unknown>, k: string, fallback = '') => (typeof c[k] === 'string' ? (c[k] as string) : fallback)

export function useConfig(w: WidgetInstance) {
  const { dispatch } = useStore()
  return (patch: Record<string, unknown>) => dispatch({ type: 'widget/update', id: w.id, config: patch })
}

export function Empty({ children, action }: { children: ReactNode; action?: { label: string; onSelect(): void } }) {
  return (
    <div className="w-empty">
      <p>{children}</p>
      {action && (
        <button type="button" className="btn small" onClick={action.onSelect}>
          {action.label}
        </button>
      )}
    </div>
  )
}

/** The small count in a widget's top right corner. */
export const Meta = ({ children }: { children: ReactNode }) => <span className="widget-meta">{children}</span>
