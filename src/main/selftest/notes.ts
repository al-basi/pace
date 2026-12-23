// Notes, to-dos and search: writing something down and finding it again.

import { MIN, addDays, atTime, dayKey } from '../../core/time'
import { fromAnyProgram } from './capture'
import type { Driver } from './driver'

export async function notes(driver: Driver): Promise<void> {
  const { dispatch, getDoc, win, wait, js, key, has, press, check, drag, click, rectOf } = driver
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
  }
  const today = dayKey(Date.now(), getDoc().settings.timezone)
  const field = (selector: string) => js<string>(`document.querySelector('${selector}')?.value ?? ''`)
  const clickOn = (selector: string, text: string, inside = '') => js(`(() => { const e = [...document.querySelectorAll('${selector}')].find((e) => e.textContent.includes('${text}')); (${JSON.stringify(inside)} ? e.querySelector('${inside}') : e).click() })()`).then(() => wait(300))
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard', dockOpen: false } })
  await wait(400)
  const fysikk = getDoc().subjects.find((s) => s.code === 'PHYS1250')!

  await key('5')
  await wait(300)
  check('5 opens the notes, ready to write', getDoc().ui.screen === 'notes' && (await js<boolean>(`document.activeElement.matches('.capture textarea') && !document.activeElement.value`)))
  await type('- charge the calculator tomorrow #phys')
  check('it says how it understood the line', (await has('.capture-read', 'Tomorrow')) && (await has('.capture-read', 'PHYS1250')))
  await key('Enter')
  const errand = () => getDoc().todos.find((x) => x.title === 'charge the calculator')
  check('a line that starts with a dash is a to-do', errand()?.subjectId === fysikk.id && errand()?.dueOn === addDays(today, 1) && (await field('.capture textarea')) === '')
  await type('Selftest thought about PHYS1250')
  await press('.capture-read .icon-btn')
  await js(`document.querySelector('.capture textarea').focus()`)
  await key('Enter')
  const thought = () => getDoc().notes.find((n) => n.text.startsWith('Selftest thought'))
  check('a guessed class can be refused', !!thought() && !thought()!.subjectId)

  await clickOn('.note-text', 'Selftest thought')
  await type(' again')
  await key('Escape')
  check('clicking a note changes it', thought()?.text === 'Selftest thought about PHYS1250 again' && !(await has('.note.editing')))
  await clickOn('.note', 'Selftest thought', '[aria-label="Pin to the top"]')
  check('a pinned note is on top', !!thought()?.pinned && (await js<boolean>(`document.querySelector('.note-group.pinned').textContent.includes('Selftest thought')`)))

  // ---- Topics, lists to tick, and notes that come back ----
  const list = () => getDoc().notes.find((n) => n.text.startsWith('Selftest list'))
  await js(`document.querySelector('.capture textarea').focus()`)
  await type('Selftest list #selftopic')
  await key('Enter')
  await clickOn('.note-text', 'Selftest list')
  // A sent Enter key puts in no line break of its own.
  await js(`document.execCommand('insertText', false, '\\n')`)
  await press('.note.editing [aria-label="Tick boxes"]')
  await type('one')
  await key('Enter')
  await type('two')
  await key('Escape')
  check('a list goes on by itself', list()?.text === 'Selftest list #selftopic\n[ ] one\n[ ] two', list()?.text)
  await js(`document.querySelectorAll('.toast-x').forEach((x) => x.click())`)
  await wait(400)
  const messages = await js<number>(`document.querySelectorAll('.toast').length`)
  await clickOn('.note', 'Selftest list', '.tick:last-child .check')
  check('ticking changes that line and does not open the note', !!list()?.text.endsWith('[ ] one\n[x] two') && !(await has('.note.editing')), list()?.text)
  check('and says nothing about it', messages === 0 && !(await has('.toast')), await js<string>(`[...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | ')`))
  await clickOn('.note', 'Selftest list', '.topic')
  check('a topic shows only what is about it', (await js<string>(`[...document.querySelectorAll('.note')].map((n) => n.textContent.slice(0, 13)).join()`)) === 'Selftest list' && (await has('.notes-filter button.on', '#selftopic')))
  await js(`document.querySelector('.capture textarea').focus()`)
  await type('Selftest added')
  await key('Enter')
  check('what is written there gets the topic', getDoc().notes.some((n) => n.text === 'Selftest added #selftopic'))
  await clickOn('.note', 'Selftest list', '[aria-label="Bring it back"]')
  await clickOn('.menu button', 'In a week')
  check('a note can come back in a week', list()?.showOn === addDays(today, 7) && !(await has('.note-group.back')))
  dispatch({ type: 'note/update', id: list()!.id, patch: { showOn: today } })
  await wait(300)
  check('on its day it is on top', await has('.note-group.back:first-child', 'Selftest list'))
  await clickOn('.note', 'Selftest list', '.note-foot .btn')
  check('until it is seen', !list()?.showOn && !(await has('.note-group.back', 'Selftest list')))
  for (const n of getDoc().notes.filter((n) => n.text.includes('#selftopic'))) dispatch({ type: 'note/remove', id: n.id })
  await wait(300)
  check('a topic without notes is gone, and everything is shown again', !(await has('.notes-filter', '#selftopic')) && (await has('.notes-filter button.on', 'Everything')))

  await clickOn('.task-group .row-main', 'charge the calculator')
  await js(`(() => { const s = document.querySelector('.task-edit select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, ''); s.dispatchEvent(new Event('change', { bubbles: true })) })()`)
  await wait(200)
  check('a to-do can change class', !!errand() && !errand()!.subjectId)
  await key('Escape')

  await clickOn('.notes-filter button', fysikk.name)
  check('a class narrows both lists', !(await has('.notes', 'charge the calculator')) && !(await has('.notes', 'Selftest thought')) && (await has('.note', 'Lab report')))
  await js(`document.activeElement.blur()`)

  await key('K', ['control'])
  await type('selftest again')
  check('search finds a note by any of its words', await has('.find .quick-option.on', 'Selftest thought'))
  await key('Enter')
  await wait(300)
  check('and opens it', !(await has('.find')) && (await field('.note.editing textarea')).startsWith('Selftest thought'))
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('K', ['control'])
  await type('Selftest idea from anywhere')
  await key('Enter')
  check('what is not found can be saved', getDoc().notes.some((n) => n.text === 'Selftest idea from anywhere'))

  await clickOn('.note', 'Selftest thought', '[aria-label="Make it a to-do"]')
  check('a note becomes a to-do', !thought() && getDoc().todos.some((x) => x.title.startsWith('Selftest thought')))
  await js('window.pace.undo()')
  await wait(300)
  check('and back again', !!thought() && !getDoc().todos.some((x) => x.title.startsWith('Selftest thought')))

  // ---- To-dos in the calendar ----
  const day = addDays(today, 1)
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'day', date: day } })
  await wait(500)
  const chip = `.due.to-do[data-key="t:${errand()!.id}"]`
  check(
    'a to-do stands on its day in the calendar, on one line',
    (await has(chip, 'charge the calculator')) && (await js<boolean>(`(() => { const [c, t] = ['${chip}', '${chip} .due-title'].map((s) => document.querySelector(s).getBoundingClientRect()); return c.height < 24 && t.top >= c.top - 1 && t.bottom <= c.bottom + 1 && t.width > 60 })()`))
  )
  await js(`document.querySelector('${chip} .check').click()`)
  await wait(300)
  check('and is ticked off there', !!errand()?.doneAt && (await has(`${chip}.done`)))
  await js('window.pace.undo()')
  await wait(300)
  dispatch({ type: 'ui/update', patch: { view: 'week' } })
  await wait(500)
  const due = errand()!.dueOn!
  const other = await js<string>(`[...document.querySelectorAll('.tg-dayhead')].map((d) => d.dataset.day).find((d) => d !== '${due}')`)
  const [at, head] = [(await rectOf(chip))!, (await rectOf(`.tg-dayhead[data-day="${other}"]`))!]
  const events = getDoc().events.length
  await drag(at.left + 40, at.top + 8, head.left + 40, at.top + 8)
  await wait(300)
  check('dragging it to another day moves it there, and nothing else happens', errand()?.dueOn === other && getDoc().events.length === events && getDoc().ui.screen === 'calendar', `${due} to ${errand()?.dueOn}`)
  await js('window.pace.undo()')
  await wait(300)
  check('which can be undone', errand()?.dueOn === due)

  // ---- Onto an hour: time is set aside ----
  await js(`document.querySelector('.tg-scroll').scrollTop = 0`)
  const hours = await js<{ top: number; hourH: number; first: number }>(`(() => { const d = document.querySelectorAll('.tg-hours div'), r = d[0].getBoundingClientRect(); return { top: r.top, hourH: r.height, first: Number(d[1].textContent.slice(0, 2)) - 1 } })()`)
  const column = (await rectOf(`.tg-col[data-day="${other}"]`))!
  const yOf = (hour: number) => hours.top + (hour - hours.first) * hours.hourH + 4
  const aside = () => getDoc().events.find((e) => e.id === errand()?.eventId)
  await drag(at.left + 40, at.top + 8, column.left + 40, yOf(hours.first + 3))
  await wait(300)
  const tz = getDoc().settings.timezone
  const minutes = getDoc().settings.defaultEventMinutes
  check('dragging it onto an hour sets that time aside', aside()?.start === atTime(other, (hours.first + 3) * 60, tz) && aside()!.end - aside()!.start === minutes * MIN && errand()?.dueOn === due, aside() && new Date(aside()!.start).toISOString())
  const again = (await rectOf(chip))!
  await drag(again.left + 40, again.top + 8, column.left + 40, yOf(hours.first + 4))
  await wait(300)
  check('doing it again moves that time', aside()?.start === atTime(other, (hours.first + 4) * 60, tz) && getDoc().events.length === events + 1)
  await js('window.pace.undo()')
  await js('window.pace.undo()')
  await wait(300)
  check('and undo gives it back', !aside() && getDoc().events.length === events)
  const back = (await rectOf(chip))!
  await click(back.left + 40, back.top + 8)
  await wait(500)
  check('clicking it opens it among the to-dos', getDoc().ui.screen === 'notes' && !errand()?.doneAt && (await js<boolean>(`document.querySelector('.task-edit input')?.value === 'charge the calculator'`)))
  await key('Escape')
  await fromAnyProgram(driver)
}
