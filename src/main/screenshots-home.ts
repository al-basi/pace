// Every widget at its smallest, default and a large size, dark and light, with
// and without data. `--screenshots --part=home` takes only these.

import type { BrowserWindow } from 'electron'
import { WIDGET_CATALOG, WIDGET_MIN, WIDGET_SIZES, widget } from '../core/defaults'
import type { Action } from '../core/reducer'
import type { Doc, WidgetType } from '../core/types'

interface Hands {
  win: BrowserWindow
  dispatch(action: Action): void
  getDoc(): Doc
  shot(name: string): Promise<void>
}

export async function homeShots({ win, dispatch, getDoc, shot }: Hands): Promise<void> {
  const settled = () => new Promise((r) => setTimeout(r, 500))
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code)
  const fill = (size: (type: WidgetType) => [number, number]) => {
    for (const w of getDoc().widgets) dispatch({ type: 'widget/remove', id: w.id })
    for (const { type } of WIDGET_CATALOG) {
      const [w, h] = size(type)
      dispatch({ type: 'widget/add', widget: { ...widget(type), w, h } })
    }
  }
  const pages = async (name: string) => {
    await settled()
    const pages = await js<number>(`(() => { const s = document.querySelector('.home-scroll'); return Math.ceil((s.scrollHeight - 20) / s.clientHeight) })()`)
    for (let i = 0; i < pages; i++) {
      await js(`(() => { const s = document.querySelector('.home-scroll'); s.scrollTo({ top: ${i} * (s.clientHeight + 12), behavior: 'instant' }) })()`)
      await shot(`${name}-${i + 1}`)
    }
  }
  const everySize = async (name: string) => {
    fill((type) => WIDGET_MIN[type])
    await pages(`${name}-smallest`)
    fill((type) => [Math.max(2, WIDGET_MIN[type][0]), 2])
    await pages(`${name}-small`)
    fill((type) => WIDGET_SIZES[type])
    await pages(`${name}-default`)
    fill(() => [4, 4])
    await pages(`${name}-large`)
  }

  const at = (selector: string, text = '') => js<{ x: number; y: number }>(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)})).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })()`)
  const press = async (selector: string, text = '') => {
    await js(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}))?.click()`)
    await settled()
  }

  dispatch({ type: 'ui/update', patch: { screen: 'dashboard', dockOpen: false } })
  win.setContentSize(940, 600)
  await shot('narrow')
  await press('.top-actions .btn', 'Arrange')
  await shot('narrow-arrange')
  await press('.tray .btn', 'Done')
  win.setContentSize(1480, 920)
  dispatch({ type: 'ui/update', patch: { dockOpen: true } })
  await shot('beside-chat')
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  for (const theme of ['light', 'dark'] as const) {
    dispatch({ type: 'settings/update', patch: { theme } })
    await press('.top-actions .btn', 'Arrange')
    for (const group of ['Day', 'Calendar', 'Classes', 'Study']) {
      await press('.tray [role="radio"]', group)
      await shot(`arrange-${theme}-${group.toLowerCase()}`)
    }
    await press('.tray .btn', 'Done')
  }
  await press('.top-actions .btn', 'Arrange')
  await press('.tray [role="radio"]', 'Day')
  const [card, target] = [await at('.tray-card', 'To do'), await at('[data-widget]', 'Focus')]
  win.webContents.sendInputEvent({ type: 'mouseMove', ...card })
  win.webContents.sendInputEvent({ type: 'mouseDown', ...card, button: 'left', clickCount: 1 })
  for (let i = 1; i <= 10; i++) win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(card.x + ((target.x - card.x) * i) / 10), y: Math.round(card.y + ((target.y - 120 - card.y) * i) / 10) })
  await shot('arrange-carrying')
  win.webContents.sendInputEvent({ type: 'mouseUp', x: target.x, y: target.y - 120, button: 'left', clickCount: 1 })
  await shot('arrange-dropped')
  await press('.tray .btn', 'Done')
  dispatch({ type: 'widget/add', widget: { ...widget('links'), config: { links: ['https://innsida.example.edu', 'https://ntnu.blackboard.com', 'https://github.com', 'https://www.nrk.no'].map((url) => ({ url })) } }, to: 0 })
  dispatch({ type: 'widget/add', widget: { ...widget('countdown') }, to: 0 })
  await shot('links')
  await press('.widget-links header button')
  await press('.widget-countdown header button')
  await shot('set-up')
  dispatch({ type: 'widget/reset' })

  for (const theme of ['dark', 'light'] as const) {
    dispatch({ type: 'settings/update', patch: { theme } })
    await everySize(`widgets-${theme}`)
  }
  for (const c of getDoc().calendars) dispatch({ type: 'calendar/remove', id: c.id })
  for (const s of getDoc().subjects) dispatch({ type: 'subject/remove', id: s.id })
  for (const x of getDoc().todos) dispatch({ type: 'todo/remove', id: x.id })
  for (const theme of ['light', 'dark'] as const) {
    dispatch({ type: 'settings/update', patch: { theme } })
    await everySize(`widgets-empty-${theme}`)
  }
}
