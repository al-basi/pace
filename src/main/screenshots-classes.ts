// The classes in every state worth looking at: icons, awkward colours, one to
// ten of them, and little room.

import type { BrowserWindow } from 'electron'
import type { Action } from '../core/reducer'
import { defaultRule } from '../core/subjects'
import { DAY } from '../core/time'
import type { Doc, Subject } from '../core/types'
import { newId } from '../core/util'
import { givePicture, type TestPicture } from './test-pictures'

export interface Tools {
  win: BrowserWindow
  dispatch(action: Action): void
  getDoc(): Doc
  shot(name: string): Promise<void>
  click(selector: string): Promise<void>
  key(keyCode: string): Promise<void>
  type(text: string): Promise<void>
  js(code: string): Promise<unknown>
}

const MORE: [code: string, name: string, color: string][] = [
  ['TKJ4102', 'Generell kjemi', '#FFFF00'],
  ['HFEX0001', 'Examen philosophicum', '#101010'],
  ['ECON1010', 'Økonomi og ledelse', '#FFFFFF'],
  ['COMP2450', 'Databaser', '#8B5CF6'],
  ['TMM4100', 'Materialteknikk', '#E5484D'],
  ['KULT1001', 'Sammensatt', '#0EA5C6']
]

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function classShots({ win, dispatch, getDoc, shot, click, key, type, js }: Tools): Promise<void> {
  const own = getDoc().subjects
  const look = (theme: 'dark' | 'light') => dispatch({ type: 'settings/update', patch: { theme } })
  const setIcon = (i: number, icon: Subject['icon']) => dispatch({ type: 'subject/update', id: getDoc().subjects[i].id, patch: { icon } })
  /** Keeps the first `n` of the demo's classes and the ones above. */
  const show = (n: number) => {
    for (const s of getDoc().subjects) dispatch({ type: 'subject/update', id: s.id, patch: { archived: getDoc().subjects.indexOf(s) >= n || undefined } })
  }

  dispatch({ type: 'ui/update', patch: { screen: 'classes', dockOpen: false } })
  await shot('classes-4')
  look('light')
  await shot('classes-4-light')
  look('dark')
  await click('.class-add')
  await type('Exercise 11')
  await shot('classes-add')
  await key('Escape')

  for (const [code, name, color] of MORE) dispatch({ type: 'subject/add', subject: { id: newId(), code, name, color, examAt: Date.now() + 40 * DAY, deadlines: [], rule: defaultRule(code) } })
  setIcon(4, { kind: 'emoji', value: '🧪' })
  setIcon(9, { kind: 'letters' })
  // Overdue, a long list, and a title that does not fit.
  const busy = getDoc().subjects[5].id
  const titles = ['Skisse til semesteroppgave om sansning og erkjennelse', 'Lesegruppe 4', 'Lesegruppe 5', 'Refleksjonsnotat', 'Semesteroppgave']
  titles.forEach((title, i) => dispatch({ type: 'deadline/add', subjectId: busy, deadline: { id: newId(), title, dueAt: Date.now() + (i * 4 - 3) * DAY } }))
  for (const n of [1, 2, 7, 10]) {
    show(n)
    await shot(`classes-${n}`)
  }
  look('light')
  await shot('classes-10-light')
  await js(`document.querySelector('.classes').scrollTo(0, 9999)`)
  await shot('classes-10-light-end')
  look('dark')
  await shot('classes-10-end')
  win.setContentSize(1100, 720)
  for (const n of [4, 10]) {
    show(n)
    dispatch({ type: 'ui/update', patch: { dockOpen: true } })
    await shot(`classes-${n}-small`)
  }
  win.setContentSize(1480, 920)
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  show(own.length)
  await js(`document.querySelector('.classes').scrollTo(0, 0)`)

  await click('.class-head')
  await click('.mark-btn')
  await shot('icon-picker')
  await type('chem')
  await shot('icon-picker-search')
  look('light')
  await shot('icon-picker-light')
  look('dark')
  await key('Escape')
  await js(`[...document.querySelectorAll('.sp-tabs button')].at(-1).click()`)
  await shot('class-hand-ins')
  await key('Escape')

  const pictures: TestPicture[] = ['darkLogo', 'whiteLogo', 'onWhite', 'photo']
  for (const [i, name] of pictures.entries()) {
    await click(`.class:nth-child(${i + 1}) .class-head`)
    await click('.mark-btn')
    await js(givePicture(name, 'file'))
    await wait(400)
    if (name === 'photo') await shot('icon-picker-picture')
    await key('Escape')
    await key('Escape')
  }
  await shot('class-pictures')
  look('light')
  await shot('class-pictures-light')
  look('dark')
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week' } })
  await shot('class-pictures-week')
  dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
  await wait(500)

  const from = (await js(`(() => { const r = document.querySelector('.class-top').getBoundingClientRect(); return { x: r.left + 120, y: r.top + 40 } })()`)) as { x: number; y: number }
  const mouse = (type: 'mouseDown' | 'mouseMove' | 'mouseUp', x: number) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(from.y + (x - from.x) / 12), button: 'left', clickCount: 1 })
  mouse('mouseMove', from.x)
  mouse('mouseDown', from.x)
  for (let i = 1; i <= 10; i++) {
    mouse('mouseMove', from.x + i * 42)
    await wait(30)
  }
  await shot('classes-dragging')
  await key('Escape')
  mouse('mouseUp', from.x + 420)
}
