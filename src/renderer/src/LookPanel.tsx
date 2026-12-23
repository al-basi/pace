// Everything about how the window looks, changed live.

import { ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_LOOK, DEFAULT_SETTINGS } from '../../core/defaults'
import { ownPictureId, pictureName, type PictureChoice } from '../../core/pictures'
import type { Look, Scene } from '../../core/types'
import { t } from './i18n'
import { pictures } from './pictures'
import { api, useStore } from './store'
import { ColorField, Segmented, useEscape } from './ui'

const SCENES: { value: Scene; label: string }[] = [
  { value: 'dawn', label: 'As it is' },
  { value: 'dusk', label: 'Dusk' },
  { value: 'blue', label: 'Blue' },
  { value: 'night', label: 'Night' },
  { value: 'plain', label: 'Plain' }
]
const ACCENTS = ['#FFD79A', '#FC734D', '#FF8FB1', '#B9A7FF', '#7CC7FF', '#0297DE', '#7FE3B0', '#FFFFFF']

export function LookPanel({ onClose }: { onClose(): void }) {
  const { doc, dispatch, toast } = useStore()
  const { look, accent, theme } = doc.settings
  const ref = useRef<HTMLDivElement>(null)
  const set = (patch: Partial<Look>) => dispatch({ type: 'settings/update', patch: { look: { ...look, ...patch } } })

  useEffect(() => {
    const chosen = ref.current?.querySelector<HTMLElement>('.look-pictures [aria-pressed="true"]')
    ;(chosen ?? ref.current?.querySelector<HTMLElement>('button'))?.focus()
    const away = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      if (!ref.current?.contains(el) && !el.closest('.look-btn')) onClose()
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [onClose])
  useEscape(onClose)

  /** Untinted, so what is chosen is what is shown. */
  const show = (picture: Look['picture']) => set({ picture, scene: 'dawn' })
  const [own, setOwn] = useState<{ id: string; small: string }[]>([])
  useEffect(() => void api.ownPictures().then(setOwn), [])
  const add = async () => {
    const res = await api.addPictures()
    if (res.error) toast(t(res.error), { error: true })
    if (!res.added.length) return
    setOwn(await api.ownPictures())
    show(`own:${res.added[res.added.length - 1]}`)
  }
  const chosenOwn = own.find((p) => p.id === ownPictureId(look.picture))
  const remove = async (id: string) => {
    await api.removePicture(id)
    setOwn(await api.ownPictures())
    show(DEFAULT_LOOK.picture)
  }
  const tiles: { id: PictureChoice; name: string; small: string }[] = [...pictures.map((p) => ({ ...p, name: t(p.name) })), ...own.map((p) => ({ id: `own:${p.id}` as const, name: pictureName(p.id), small: p.small }))]

  const small = (tiles.find((p) => p.id === look.picture) ?? tiles[0]).small

  const slider = (label: string, key: 'blur' | 'tint' | 'corners', min: number, max: number) => (
    <label className="look-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} value={look[key]} onChange={(e) => set({ [key]: Number(e.target.value) })} />
    </label>
  )

  return (
    <div className="look" role="dialog" aria-label={t('Look')} ref={ref}>
      <div className="look-pictures" role="group" aria-label={t('Picture')}>
        {tiles.map((p) => (
          <button key={p.id} type="button" aria-pressed={look.scene !== 'plain' && look.picture === p.id} aria-label={p.name} title={p.name} style={{ backgroundImage: `url("${p.small}")` }} onClick={() => show(p.id)} />
        ))}
        <button type="button" aria-label={t('Add your own')} title={t('Add your own')} onClick={() => void add()}>
          <ImagePlus size={18} />
        </button>
      </div>
      {chosenOwn && look.scene !== 'plain' && (
        <button type="button" className="btn small quiet" onClick={() => void remove(chosenOwn.id)}>
          {t('Remove {name}', { name: pictureName(chosenOwn.id) })}
        </button>
      )}
      <div className="look-scenes">
        {SCENES.map((s) => (
          <button key={s.value} type="button" aria-pressed={look.scene === s.value} onClick={() => set({ scene: s.value })}>
            <span className={`look-thumb backdrop scene-${s.value}`} style={s.value === 'plain' ? undefined : { backgroundImage: `url("${small}")` }} />
            {t(s.label)}
          </button>
        ))}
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
