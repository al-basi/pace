// Notes, to-dos and search: writing something down and finding it again.

import { addDays, dayKey } from '../../core/time'
import type { Driver } from './driver'

export async function notes({ dispatch, getDoc, win, wait, js, key, has, press, check }: Driver): Promise<void> {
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
  await type('- charge the calculator tomorrow #fys')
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
  check('a pinned note is on top', !!thought()?.pinned && (await js<boolean>(`document.querySelector('.note-group').textContent.includes('Selftest thought')`)))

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
  await js(`document.querySelector('${chip}').click()`)
  await wait(500)
  check('clicking it opens it among the to-dos', getDoc().ui.screen === 'notes' && !errand()?.doneAt && (await js<boolean>(`document.querySelector('.task-edit input')?.value === 'charge the calculator'`)))
  await key('Escape')
}
