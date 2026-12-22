import { useEffect, useState } from 'react'
import { unreadAnnouncements, type CanvasView } from '../../../core/canvas'
import { api, useStore } from '../store'

let latest: CanvasView | null = null
const listeners = new Set<(view: CanvasView) => void>()

function receive(view: CanvasView) {
  latest = view
  listeners.forEach((l) => l(view))
}

/** The Canvas connection as the main process sees it. Null until it has answered once. */
export function useCanvas(): CanvasView | null {
  const [view, setView] = useState(latest)
  useEffect(() => {
    if (!listeners.size && !latest) {
      api.onCanvas(receive)
      void api.getCanvas().then(receive)
    }
    listeners.add(setView)
    setView(latest)
    return () => void listeners.delete(setView)
  }, [])
  return view
}

export function useUnread(): number {
  const { doc } = useStore()
  return unreadAnnouncements(useCanvas()?.snapshot ?? null, doc).length
}
