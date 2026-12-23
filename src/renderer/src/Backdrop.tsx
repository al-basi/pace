// The picture behind everything. The one that is there stays until the next can be drawn, and then the next fades in over it.

import { useEffect, useRef, useState } from 'react'
import type { Scene } from '../../core/types'
import { cx } from './ui'

/** `url` is missing while a picture of the user's own is being read. */
export function Backdrop({ url, scene }: { url?: string; scene: Scene }) {
  const [layers, setLayers] = useState<{ id: number; url: string }[]>([])
  useEffect(() => {
    if (url) setLayers((l) => (l.at(-1)?.url === url ? l : [...l, { id: (l.at(-1)?.id ?? 0) + 1, url }]))
  }, [url])
  return (
    <div className={cx('backdrop', `scene-${scene}`)} aria-hidden="true">
      {layers.map((l) => (
        <Layer key={l.id} url={l.url} onCovers={() => setLayers((all) => all.filter((x) => x.id >= l.id))} />
      ))}
    </div>
  )
}

function Layer({ url, onCovers }: { url: string; onCovers(): void }) {
  const ref = useRef<HTMLImageElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    let current = true
    // Drawn before it is unpacked, a picture this size would be black for up to half a second.
    void ref.current!.decode().catch(() => {}).then(() => current && setReady(true))
    return () => {
      current = false
    }
  }, [])
  return <img ref={ref} src={url} alt="" decoding="sync" className={cx(ready && 'on')} onTransitionEnd={onCovers} />
}
