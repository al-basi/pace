// Classes: choosing an icon, the columns, moving them, and hand-ins.

import { defaultRule } from '../../core/subjects'
import { toLocalIso } from '../../core/time'
import type { Subject } from '../../core/types'
import { newId } from '../../core/util'
import { givePicture, type TestPicture } from '../test-pictures'
import type { Driver } from './driver'

export async function classes(driver: Driver): Promise<void> {
  const { dispatch, getDoc, js } = driver
  const before = getDoc().subjects
  dispatch({ type: 'ui/update', patch: { screen: 'classes', dockOpen: false, sidebarOpen: false } })
  await driver.wait(600)
  await icons(driver)
  await handIns(driver)
  await moving(driver)
  await room(driver)
  for (const s of getDoc().subjects) if (!before.some((x) => x.id === s.id)) dispatch({ type: 'subject/remove', id: s.id })
  for (const s of before) dispatch({ type: 'subject/update', id: s.id, patch: { ...s, icon: s.icon, archived: s.archived } })
  await js(`document.activeElement.blur()`)
}

const typeText = async ({ win, wait }: Driver, text: string) => {
  for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(200)
}

/** Buttons and forms answer to the character of the key, which the driver's `key` leaves out. */
const enter = async ({ win, wait }: Driver) => {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
  win.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
  await wait(400)
}

async function icons(driver: Driver): Promise<void> {
  const { dispatch, getDoc, js, key, has, until, press, click, check, rectOf, wait } = driver
  const first = () => getDoc().subjects[0]
  const icon = () => JSON.stringify(first().icon)
  /** With the real mouse, so a click also moves the keyboard. */
  const tap = async (selector: string) => {
    const r = (await rectOf(selector))!
    await click(r.left + r.width / 2, r.top + r.height / 2)
  }

  await tap('.class .class-head')
  check('clicking the top of a class opens its page', await has('.sp'))
  await tap('.sp .mark-btn')
  check('clicking the mark opens the icons, ready to search', await js<boolean>(`document.activeElement === document.querySelector('.picker-search input')`))
  await typeText(driver, 'kjemi')
  check('search narrows the symbols, in Norwegian too', (await js<number>(`document.querySelectorAll('.picker-grid button').length`)) === 1)
  await enter(driver)
  check('Enter chooses the symbol', icon() === '{"kind":"glyph","name":"flask"}')
  await key('Z', ['control'])
  check('undo brings the suggestion back', first().icon === undefined)

  await js(`(() => { const i = document.querySelector('.picker-search input'); i.focus(); i.select() })()`)
  await key('Backspace')
  await key('Down')
  await key('Right')
  await key('Down')
  await enter(driver)
  // Second column, second row of eight.
  check('arrows walk the grid and Enter chooses', icon() === '{"kind":"glyph","name":"wind"}', icon())

  await js(`document.querySelector('.picker-search input').focus()`)
  await js(`document.execCommand('insertText', false, '👩‍🔬')`)
  await wait(200)
  await enter(driver)
  check('any emoji can be typed', icon() === '{"kind":"emoji","value":"👩‍🔬"}' && (await has('.sp .class-mark', '👩‍🔬')), icon())
  await press('.picker-kinds button', 'Letters')
  check('letters can be chosen', icon() === '{"kind":"letters"}' && (await has('.sp .class-mark', 'MA')))
  await press('.picker-kinds button', 'Suggested')
  check('and the suggestion again', first().icon === undefined)

  const give = async (name: TestPicture, by: 'file' | 'paste' | 'drop') => {
    const was = icon()
    await js(givePicture(name, by))
    await until(async () => icon() !== was)
    const now = first().icon
    return now?.kind === 'picture' ? now : null
  }
  const dark = await give('darkLogo', 'file')
  check('a see-through logo from a file is kept small, on a light plate', !!dark && dark.dataUrl.length < 20_000 && dark.plate === 'light', `${dark?.dataUrl.length} characters`)
  const size = await js<string>(`(() => { const i = document.querySelector('.sp .class-mark img'); return i.naturalWidth + 'x' + i.naturalHeight })()`)
  check('it is 128 pixels and still see-through', size === '128x128' && (await js<boolean>(`(() => { const i = document.querySelector('.sp .class-mark img'); const x = document.createElement('canvas').getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(64, 2, 1, 1).data[3] === 0 })()`)), size)
  check('a pasted white logo gets a dark plate', (await give('whiteLogo', 'paste'))?.plate === 'dark')
  const photo = await give('photo', 'drop')
  check('a dropped photo fills the mark', !!photo && photo.plate === undefined && photo.dataUrl.length < 90_000, `${photo?.dataUrl.length} characters`)
  const kept = icon()
  await js(`(() => { const d = new DataTransfer(); d.items.add(new File(['not a picture'], 'x.png', { type: 'image/png' })); const i = document.querySelector('.picker input[type=file]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  check('a file that is no picture changes nothing and says so', (await until(() => has('.toast.error', 'not a picture'))) && icon() === kept)

  const colour = first().color
  await js(`(() => { const i = document.querySelector('.picker input[type=color]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const c of ['#111111', '#222222', '#ffff00']) { set.call(i, c); i.dispatchEvent(new Event('input', { bubbles: true })) } i.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await wait(300)
  check('any colour can be picked beside the icon', first().color === '#ffff00', first().color)
  await js(`document.querySelector('.picker-grid button').focus()`)
  await key('Z', ['control'])
  check('dragging through shades is one undo step', first().color === colour, first().color)

  await key('Escape')
  check('Esc closes the icons and leaves the class open', !(await has('.picker')) && (await has('.sp')))
  check('and the keyboard is back on the mark', await js<boolean>(`document.activeElement === document.querySelector('.sp .mark-btn')`))
  await enter(driver)
  check('Enter on the mark opens the icons', await has('.picker'))
  await click(8, 450)
  check('a click outside closes only the icons', !(await has('.picker')) && (await has('.sp')))
  await key('Escape')
  dispatch({ type: 'subject/update', id: first().id, patch: { icon: undefined } })

  await key(',', ['control'])
  await press('.settings-nav button', 'Classes')
  await press('.set-class button', first().name)
  await tap('.set-subject .mark-btn')
  await press('.picker-kinds button', 'Letters')
  check('the same choice is in the settings', icon() === '{"kind":"letters"}')
  await key('Escape')
  check('where Esc also closes only the icons', !(await has('.picker')) && (await has('.modal')))
  await key('Escape')
  dispatch({ type: 'subject/update', id: first().id, patch: { icon: undefined } })
}

async function handIns(driver: Driver): Promise<void> {
  const { dispatch, getDoc, js, key, has, press, check, wait } = driver
  const { timezone: tz } = getDoc().settings
  const list = () => getDoc().subjects[0].deadlines
  const start = list()

  await press('.class .class-add')
  await typeText(driver, 'Oving 11')
  await enter(driver)
  const added = list().find((d) => d.title === 'Oving 11')
  const wall = (ms?: number) => (ms ? toLocalIso(ms, tz).slice(11, 16) : '')
  check('a hand-in is added in the column, a week after the last', list().length === start.length + 1 && wall(added?.dueAt) === wall(start[start.length - 1].dueAt) && (await has('.class .class-todo li', 'Oving 11')))
  check('the form closes and the keyboard stays there', !(await has('.class .handin-add')) && (await js<boolean>(`document.activeElement === document.querySelector('.class .class-add')`)))
  await press('.class .class-add')
  await key('Escape')
  check('Esc closes the form', !(await has('.class .handin-add')))

  await js(`[...document.querySelectorAll('.class .class-todo li')].find((l) => l.textContent.includes(${JSON.stringify(start[0].title)}))?.querySelector('.check').click()`)
  await wait(300)
  check('ticking a hand-in off takes it out of the column', list()[0].done === true && !(await has('.class .class-todo li b', start[0].title)))
  await key('Z', ['control'])
  check('and undo puts it back', !list()[0].done)

  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(400)
  await js(`[...document.querySelectorAll('.widget .rows li')].find((li) => li.querySelector('b')?.textContent === ${JSON.stringify(start[0].title)} && li.querySelector('.check')).querySelector('.check').click()`)
  await wait(300)
  check('it can be ticked off on the home screen too', list()[0].done === true)
  await key('Z', ['control'])
  dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
  await wait(400)

  dispatch({ type: 'deadline/add', subjectId: getDoc().subjects[0].id, deadline: { id: newId(), title: 'Late one', dueAt: Date.now() - 3 * 86_400_000 } })
  await wait(200)
  check('what is overdue comes first', await js<boolean>(`document.querySelector('.class .class-todo li').textContent.includes('Late one') && !!document.querySelector('.class .class-todo li .late')`))
  for (const n of [1, 2]) dispatch({ type: 'deadline/add', subjectId: getDoc().subjects[0].id, deadline: { id: newId(), title: `Far ${n}`, dueAt: Date.now() + (30 + n) * 86_400_000 } })
  await wait(200)
  const rows = () => js<number>(`document.querySelectorAll('.class:first-of-type .class-todo li').length`)
  const more = '.class:first-of-type .class-todo > ul + .class-more'
  check('a long list is cut', (await rows()) === 4 && (await has(more, 'more')), String(await rows()))
  await press(more)
  check('and opens', await has('.class .class-todo li', 'Far 2'))

  await press('.class .class-head')
  const row = (title: string) => `[...document.querySelectorAll('.sp-side .task-group li')].find((li) => li.textContent.includes('${title}'))`
  const edit = (title: string) => js(`${row(title)}.querySelector('.row-main').click()`).then(() => wait(200))
  await edit(list()[0].title)
  await js(`document.querySelector('.sp-side .row-edit').select()`)
  await typeText(driver, 'Renamed')
  await enter(driver)
  check('a hand-in can be renamed', list()[0].title === 'Renamed', list()[0].title)
  await edit('Renamed')
  await js(`document.querySelector('.sp-side .row-edit').select()`)
  await key('Backspace')
  await enter(driver)
  check('but not to nothing', list()[0].title === 'Renamed' && (await has('.sp-side li', 'Renamed')))
  const id = list()[0].id
  for (const [field, text] of [['time', '07:08'], ['date', '6 May 2031']]) {
    await edit('Renamed')
    await js(`(() => { const i = document.querySelector('.sp-side li .${field}-field'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '${text}'); i.dispatchEvent(new Event('input', { bubbles: true })); i.blur() })()`)
    await wait(300)
  }
  const moved = list()[list().length - 1]
  check('its date can be moved, and the list stays in order', moved.id === id && toLocalIso(moved.dueAt, tz).startsWith('2031-05-06T07:08'))
  await js(`document.querySelector('.sp-side [aria-label="Remove Renamed"]').click()`)
  await wait(300)
  check('and it can be removed', !list().some((d) => d.id === id))

  await js(`document.querySelector('.sp-side .new-note .paper-write').focus()`)
  await typeText(driver, 'Selftest formula')
  await key('Enter')
  const written = getDoc().notes.find((n) => n.text === 'Selftest formula')
  check('a note written on the page belongs to the class', written?.subjectId === getDoc().subjects[0].id && (await has('.sp-notes .card', 'Selftest formula')))
  await key('Escape')
  check('Esc leaves the field first', await has('.sp'))

  const proposals = getDoc().proposals.length
  await js(`${row('Oving 11')}.querySelector('.menu-wrap button').click()`)
  await wait(300)
  check('its menu is not cut off', await js<boolean>(`(() => { const r = document.querySelector('.menu').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })()`))
  await press('.menu button', '2 h')
  const plan = getDoc().proposals.at(-1)
  check('time can be set aside for a hand-in', getDoc().proposals.length === proposals + 1 && !!plan?.changes.some((c) => c.op === 'create_event' && c.title.includes('Oving 11')))
  if (plan) dispatch({ type: 'proposal/resolve', proposalId: plan.id, accept: [], reject: plan.changes.map((c) => c.id), at: Date.now() })
  dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
  await wait(300)
  await press('.class .class-head')
  await key('Escape')
}

async function moving(driver: Driver): Promise<void> {
  const { win, dispatch, getDoc, js, key, has, drag, check, wait, until, rectOf, mouse, press } = driver
  // One hidden class in between: the order on screen is not the order in the document.
  dispatch({ type: 'subject/add', subject: { id: 'hidden', code: 'OLD100', name: 'Finished', color: '#888888', deadlines: [], rule: defaultRule('OLD100'), archived: true } })
  dispatch({ type: 'subject/move', id: 'hidden', to: 1 })
  await wait(300)
  const shown = () => getDoc().subjects.filter((s) => !s.archived).map((s) => s.code)
  const onScreen = () => js<string[]>(`[...document.querySelectorAll('.class-head > span:last-child > span')].map((e) => e.textContent)`)
  const [a, b, c, ...rest] = shown()
  const same = (x: string[], y: string[]) => x.join() === y.join()

  const from = (await rectOf('.class:nth-child(1) .class-top'))!
  const to = (await rectOf('.class:nth-child(3) .class-top'))!
  await drag(from.left + 90, from.top + 30, to.left + 90, to.top + 60)
  check('dragging a class moves it', same(shown(), [b, c, a, ...rest]) && same(await onScreen(), shown()), shown().join(' '))
  check('letting go does not open it', !(await has('.sp')))
  await key('Z', ['control'])
  await drag(from.left + 90, from.top + 30, from.left + 130, from.top + 40)
  check('nor when it is let go where it was', !(await has('.sp')) && same(shown(), [a, b, c, ...rest]))
  check('undo puts it back', same(shown(), [a, b, c, ...rest]) && same(await onScreen(), shown()))

  mouse('mouseMove', from.left + 90, from.top + 30)
  mouse('mouseDown', from.left + 90, from.top + 30)
  for (const x of [120, 200, to.left + 60, to.left + 90]) {
    mouse('mouseMove', x, from.top + 40)
    await wait(40)
  }
  await until(async () => same(await onScreen(), [b, c, a, ...rest]))
  const midway = await onScreen()
  await key('Escape')
  mouse('mouseUp', to.left + 90, from.top + 40)
  await wait(400)
  check('Esc while dragging gives it up', same(midway, [b, c, a, ...rest]) && same(shown(), [a, b, c, ...rest]) && same(await onScreen(), shown()) && !(await has('.sp')), midway.join(' '))

  await js(`document.querySelector('.class .class-grip').focus()`)
  await key('Right')
  await key('Right')
  check('arrow keys move it, and the keyboard follows', same(shown(), [b, c, a, ...rest]) && (await js<boolean>(`document.activeElement === document.querySelector('.class:nth-child(3) .class-grip')`)), shown().join(' '))
  await key('Left')
  await key('Left')
  check('and back', same(shown(), [a, b, c, ...rest]) && getDoc().subjects.length === shown().length + 1)

  // Every slide that starts is counted: on a busy computer it can be over before the test gets to look.
  await js(`(() => { const animate = Element.prototype.animate; window.slides = 0; Element.prototype.animate = function (frames, how) { if (how?.id === 'slide') window.slides++; return animate.call(this, frames, how) } })()`)
  const nudge = async () => {
    await js('window.slides = 0')
    await key('Right')
    const n = await js<number>('window.slides')
    await key('Left')
    return n
  }
  const sliding = await nudge()
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
  const calm = await nudge()
  await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] })
  check('the others slide out of the way, but not with reduced motion', sliding > 0 && calm === 0, `${sliding} and ${calm}`)

  await press('.class .week-strip')
  check('the week of a class opens the calendar', getDoc().ui.screen === 'calendar' && getDoc().ui.view === 'week')
  dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
  await wait(400)
  await press('.class button.class-next')
  check('what is next opens its details', await has('.panel'))
  await key('Escape')
}

/** Ten classes in awkward colours, in the smallest window that matters. */
async function room({ dispatch, getDoc, js, check, wait, win, press, key }: Driver): Promise<void> {
  const extra = ['#FFFF00', '#101010', '#FFFFFF', '#00FF00', '#000080', '#FF0000'].map((color, i): Subject => ({ id: `x${i}`, code: `LONG${1000 + i}`, name: 'Internasjonaliseringsteori og kommunikasjonsvitenskap', color, deadlines: [], rule: defaultRule(`LONG${1000 + i}`) }))
  for (const subject of extra) dispatch({ type: 'subject/add', subject })
  dispatch({ type: 'ui/update', patch: { screen: 'classes', dockOpen: true } })
  await wait(400)
  await press('.class:nth-child(5) .btn', 'Choose its events')
  check('a class without events leads to its settings', await js<boolean>(`[...document.querySelectorAll('.set-subject input')].some((i) => i.value === 'LONG1000')`))
  await key('Escape')
  const { theme } = getDoc().settings
  for (const [w, h] of [[1480, 920], [1100, 720]]) {
    win.setContentSize(w, h)
    await wait(500)
    const wide = await js<string>(`[...document.querySelectorAll('.classes, .class')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.className).join()`)
    check(`ten classes fit beside the chat at ${w}x${h}`, wide === '' && (await js<number>(`document.querySelectorAll('.class').length`)) === 10, wide)
  }
  for (const next of ['dark', 'light'] as const) {
    dispatch({ type: 'settings/update', patch: { theme: next } })
    await wait(400)
    // Every channel is read off a canvas, which understands any colour notation.
    const worst = await js<number>(`(() => {
      const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const light = (css) => { x.fillStyle = css; x.fillRect(0, 0, 1, 1); const [r, g, b] = [...x.getImageData(0, 0, 1, 1).data].map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      return Math.min(...[...document.querySelectorAll('.class-top')].map((e) => { const s = getComputedStyle(e); const [a, b] = [light(s.color), light(s.backgroundColor)].sort((p, q) => q - p); return (a + 0.05) / (b + 0.05) }))
    })()`)
    check(`the name reads on any class colour, ${next}`, worst >= 4.5, `lowest contrast ${worst.toFixed(1)}`)
  }
  dispatch({ type: 'settings/update', patch: { theme } })
  dispatch({ type: 'ui/update', patch: { dockOpen: false } })
  win.setContentSize(1480, 920)
  await wait(400)
}
