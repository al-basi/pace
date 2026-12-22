// Everything about how the window looks, changed live.

import { useEffect, useRef } from 'react'
import { DEFAULT_LOOK, DEFAULT_SETTINGS } from '../../core/defaults'
import type { Look, Scene } from '../../core/types'
import { t } from './i18n'
import { api, useStore } from './store'
import { ColorField, Segmented } from './ui'

const SCENES: { value: Scene; label: string }[] = [
  { value: 'dawn', label: 'Dawn' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'blue', label: 'Blue hour' },
  { value: 'night', label: 'Night' },
  { value: 'plain', label: 'Plain' }
]
const ACCENTS = ['#FFD79A', '#FC734D', '#FF8FB1', '#B9A7FF', '#7CC7FF', '#0297DE', '#7FE3B0', '#FFFFFF']

export function LookPanel({ onClose, onOwnPicture }: { onClose(): void; onOwnPicture(dataUrl: string): void }) {
  const { doc, dispatch, toast } = useStore()
  const { look, accent, theme } = doc.settings
  const ref = useRef<HTMLDivElement>(null)
  const set = (patch: Partial<Look>) => dispatch({ type: 'settings/update', patch: { look: { ...look, ...patch } } })

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus()
    const away = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      if (!ref.current?.contains(el) && !el.closest('.look-btn')) onClose()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [onClose])

  const pick = async () => {
    const res = await api.pickPicture()
    if (res.error) toast(res.error, { error: true })
    if (!res.dataUrl) return
    onOwnPicture(res.dataUrl)
    set({ picture: 'own', scene: look.scene === 'plain' ? 'dawn' : look.scene })
  }

  const slider = (label: string, key: 'blur' | 'tint' | 'corners', min: number, max: number) => (
    <label className="look-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={look[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />
    </label>
  )

  return (
    <div className="look" role="dialog" aria-label={t('Look')} ref={ref}>
      <div className="look-scenes">
        {SCENES.map((s) => (
          <button key={s.value} type="button" aria-pressed={look.scene === s.value} onClick={() => set({ scene: s.value })}>
            <span className={`look-thumb backdrop scene-${s.value}`} />
            {t(s.label)}
          </button>
        ))}
      </div>
      <div className="look-row">
        <button type="button" className="btn small" onClick={() => void pick()}>
          {t('Use my own picture')}
        </button>
        {look.picture === 'own' && (
          <button type="button" className="btn small quiet" onClick={() => set({ picture: 'default' })}>
            {t('Use the mountain')}
          </button>
        )}
      </div>
      <ColorField live value={accent} swatches={ACCENTS} onChange={(c) => dispatch({ type: 'settings/update', patch: { accent: c } })} />
      {slider(t('Blur'), 'blur', 0, 40)}
      {slider(t('Solid'), 'tint', 30, 95)}
      {slider(t('Corners'), 'corners', 0, 28)}
      <div className="look-row">
        <Segmented label={t('Glass')} value={theme} onChange={(v) => dispatch({ type: 'settings/update', patch: { theme: v } })} options={[{ value: 'dark', label: t('Dark') }, { value: 'light', label: t('Light') }, { value: 'system', label: t('System') }]} />
        <button type="button" className="btn small quiet" onClick={() => dispatch({ type: 'settings/update', patch: { look: DEFAULT_LOOK, accent: DEFAULT_SETTINGS.accent, theme: DEFAULT_SETTINGS.theme } })}>
          {t('Reset')}
        </button>
      </div>
    </div>
  )
}
