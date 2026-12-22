import { useEffect, useState } from 'react'
import type { UpdateView } from '../../core/update'
import { api } from './store'

let latest: UpdateView = { state: 'idle' }
let started = false
const listeners = new Set<(view: UpdateView) => void>()

function receive(view: UpdateView) {
  latest = view
  listeners.forEach((l) => l(view))
}

/** What the main process knows about a newer version. */
export function useUpdate(): UpdateView {
  const [view, setView] = useState(latest)
  useEffect(() => {
    if (!started) {
      started = true
      api.onUpdate(receive)
      void api.getUpdate().then(receive)
    }
    listeners.add(setView)
    setView(latest)
    return () => void listeners.delete(setView)
  }, [])
  return view
}
