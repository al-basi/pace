// The desk: writing something down, opening it on the sheet, finding it again, and the piles.

import { MIN, addDays, atTime, dayKey } from '../../core/time'
import { fromAnyProgram } from './capture'
import type { Driver } from './driver'

export async function notes(driver: Driver): Promise<void> {
  const { dispatch, getDoc, win, wait, js, key, has, press, check, drag, click, rectOf, until } = driver
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
  }
  const today = dayKey(Date.now(), getDoc().settings.timezone)
  const blank = (selector: string) => js<boolean>(`document.querySelector('${selector}')?.hasAttribute('data-blank') ?? false`)
  const clickOn = (selector: string, text: string, inside = '') => js(`(() => { const e = [...document.querySelectorAll('${selector}')].find((e) => e.textContent.includes('${text}')); (${JSON.stringify(inside)} ? e.querySelector('${inside}') : e).click() })()`).then(() => wait(300))
  const writeOnPaper = () => js(`document.querySelector('.new-note .paper-write').focus()`)
  const write = (text: string) => js(`document.execCommand('insertText', false, ${JSON.stringify(text)})`).then(() => wait(300))
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard', dockOpen: false } })
  await wait(400)
  const fysikk = getDoc().subjects.find((s) => s.code === 'PHYS1250')!
  const calculus = getDoc().subjects.find((s) => s.code === 'MATH2100')!

  await key('5')
  await wait(400)
  check('5 opens the desk, ready to write', getDoc().ui.screen === 'notes' && (await js<boolean>(`document.activeElement.matches('.new-note .paper-write') && document.activeElement.hasAttribute('data-blank')`)))
  await type('- charge the calculator tomorrow #phys')
  check('the paper says how it understood the line', (await has('.new-read', 'tomorrow')) && (await has('.new-read', fysikk.name)))
  await key('Enter')
  const errand = () => getDoc().todos.find((x) => x.title === 'charge the calculator')
  check('a line that starts with a dash is a to-do', errand()?.subjectId === fysikk.id && errand()?.dueOn === addDays(today, 1) && (await blank('.new-note .paper-write')))

  await type('Selftest thought about PHYS1250')
  const crossed = await js<string>(`document.querySelector('.new-read .icon-btn')?.ariaLabel ?? 'no cross'`)
  await press('.new-read .icon-btn')
  await writeOnPaper()
  await key('Enter')
  const thought = () => getDoc().notes.find((n) => n.text.startsWith('Selftest thought'))
  check('a guessed class can be refused', !!thought() && !thought()!.subjectId, `${crossed} ${thought()?.subjectId}`)
  const at = await js<number>(`[...document.querySelectorAll('.desk-list .card')].findIndex((c) => c.textContent.includes('Selftest thought'))`)
  check('what was just written lies open, first of all', at === 0, `card ${at + 1}`)

  // ---- The sheet: one press opens a note, Esc puts it back ----
  await clickOn('.card', 'Selftest thought')
  check('pressing a note opens it on the sheet', (await has('.sheet')) && (await has('.sheet .paper-write', 'Selftest thought')))
  check('the sheet says where it came from', await has('.sheet-top', 'Desk'))
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await type(' again')
  await key('Escape')
  await wait(300)
  check('what was written there is saved, as one step', thought()?.text === 'Selftest thought about PHYS1250 again' && !(await has('.sheet')), thought()?.text)
  await js('window.pace.undo()')
  await wait(300)
  check('and one undo takes the whole sitting back', thought()?.text === 'Selftest thought about PHYS1250')

  await clickOn('.card', 'Selftest thought', '[aria-label="Pin to the top"]')
  check('a note can be pinned', !!thought()?.pinned)

  // ---- The keyboard alone: arrow to a note, Enter opens it, Alt moves to the next ----
  await js(`document.querySelector('.desk-list .card').focus()`)
  const first = await js<string>(`document.activeElement.getAttribute('aria-label')`)
  await key('Down')
  const second = await js<string>(`document.activeElement.getAttribute('aria-label')`)
  check('the arrows walk from note to note', !!first && !!second && first !== second, `${first} then ${second}`)
  await key('Enter')
  await wait(400)
  check('Enter opens the one you are on', (await has('.sheet')) && (await has('.sheet .paper-write', second.slice(0, 12))))
  await key('Down', ['alt'])
  await wait(400)
  check('Alt+Down goes to the next one', (await has('.sheet')) && !(await has('.sheet .paper-write', second.slice(0, 12))))
  await key('Up', ['alt'])
  await wait(400)
  check('and Alt+Up comes back', await has('.sheet .paper-write', second.slice(0, 12)))
  await key('Escape')
  await wait(300)

  // ---- Lists to tick, topics, and notes that come back ----
  await writeOnPaper()
  await type('Selftest list #selftopic')
  await key('Enter')
  const list = () => getDoc().notes.find((n) => n.text.startsWith('Selftest list'))
  await clickOn('.card', 'Selftest list')
  await wait(300)
  await js(`document.querySelector('.sheet .paper-write').focus()`)
  await key('End', ['control'])
  // A sent Enter key puts in no line break of its own. (journeys/paper.cjs tries the real key.)
  await write('\n[ ] one\n[ ] two')
  check('"[ ] " written at the front becomes a box to tick', await js<boolean>(`[...document.querySelectorAll('.sheet .pl-line')].slice(-2).every((l) => l.classList.contains('pl-tick'))`))
  await press('.sheet [aria-label="Boxes to tick"]')
  check('and the button takes the boxes off the line the caret is on', await js<boolean>(`!document.querySelector('.sheet .pl-line:last-child').classList.contains('pl-tick')`))
  await press('.sheet [aria-label="Boxes to tick"]')
  await key('Escape')
  await wait(300)
  check('what was written is kept as written', list()?.text === 'Selftest list #selftopic\n[ ] one\n[ ] two', list()?.text)
  await js(`document.querySelectorAll('.toast-x').forEach((x) => x.click())`)
  await wait(400)
  const messages = await js<number>(`document.querySelectorAll('.toast').length`)
  await clickOn('.card', 'Selftest list', '.tick:last-child .check')
  check('ticking a line on the desk changes it and does not open the note', !!list()?.text.endsWith('[ ] one\n[x] two') && !(await has('.sheet')), list()?.text)
  check('and says nothing about it', messages === 0 && !(await has('.toast')), await js<string>(`[...document.querySelectorAll('.toast')].map((x) => x.innerText).join(' | ')`))

  await clickOn('.card', 'Selftest list', '.topic')
  check('a topic shows everything about it, with a way back', (await js<string>(`[...document.querySelectorAll('.card')].map((n) => n.textContent.slice(0, 13)).join()`)) === 'Selftest list' && (await has('.top-text h1', '#selftopic')))
  await writeOnPaper()
  await type('Selftest added')
  await key('Enter')
  check('what is written there gets the topic', getDoc().notes.some((n) => n.text === 'Selftest added #selftopic'))

  await clickOn('.card', 'Selftest list')
  await press('.beside [title]', 'In a week')
  await key('Escape')
  await wait(300)
  check('a note can be brought back in a week', list()?.showOn === addDays(today, 7) && !(await has('.day', 'Back today')))
  dispatch({ type: 'note/update', id: list()!.id, patch: { showOn: today } })
  await wait(400)
  const lead = await js<string>(`[...document.querySelectorAll('.desk-list .card')].find((c) => c.textContent.includes('Selftest list'))?.closest('.day').querySelector('h2')?.textContent ?? ''`)
  check('on its day it says so on the desk', lead === 'Back today', lead)
  await clickOn('.card', 'Selftest list', 'footer .btn')
  check('until it is seen', !list()?.showOn)
  for (const n of getDoc().notes.filter((n) => n.text.includes('#selftopic'))) dispatch({ type: 'note/remove', id: n.id })
  await wait(400)
  check('a topic without notes is gone, and the whole desk is back', !(await has('.top-text h1', '#selftopic')))

  // ---- The piles ----
  await clickOn('.pile', fysikk.name)
  const kept = [await has('.desk-tasks', 'charge the calculator'), await has('.desk-main', 'Selftest thought'), await has('.card', 'Lab report')]
  check('a pile keeps only its own notes and to-dos', kept[0] && !kept[1] && kept[2], kept.join(' '))
  check('and the headline says which class it is', await has('.top-text h1', fysikk.name))
  await clickOn('.pile', fysikk.name)
  await wait(300)

  // ---- Finding, with half a word and a spelling mistake ----
  await js(`document.querySelector('.finder input').focus()`)
  await type('selftets thougt')
  await wait(400)
  check('a misspelled word still finds the note', await has('.day:first-child .card:first-child', 'Selftest thought'))
  check('the headline says what came back', await has('.top-text h1', 'note'))
  await clickOn('.card', 'Selftest thought')
  check('and it opens on the sheet', (await has('.sheet')) && (await has('.sheet .paper-write', 'Selftest thought')))
  check('its class, its day and when to bring it back are beside it', await has('.beside', 'Bring it back'))
  await key('Escape')
  await js(`(() => { const f = document.querySelector('.finder input'); f.focus(); f.select() })()`)
  await key('Backspace')
  await wait(300)

  // ---- Ctrl+K still finds everything ----
  await js(`document.activeElement.blur()`)
  await key('K', ['control'])
  await type('selftest thought')
  check('Ctrl+K finds a note by its words', await has('.find .quick-option.on', 'Selftest thought'))
  await key('Enter')
  await wait(400)
  check('and opens it on the sheet', !(await has('.find')) && (await has('.sheet')))
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('K', ['control'])
  await type('Selftest idea from anywhere')
  await key('Enter')
  check('what is not found can be saved', getDoc().notes.some((n) => n.text === 'Selftest idea from anywhere'))

  await clickOn('.card', 'Selftest thought', '[aria-label="Make it a to-do"]')
  check('a note becomes a to-do', !thought() && getDoc().todos.some((x) => x.title.startsWith('Selftest thought')))
  await js('window.pace.undo()')
  await wait(300)
  check('and back again', !!thought() && !getDoc().todos.some((x) => x.title.startsWith('Selftest thought')))

  // ---- The class page opens a note on the same sheet, and puts you back ----
  dispatch({ type: 'note/update', id: thought()!.id, patch: { subjectId: calculus.id } })
  await wait(200)
  dispatch({ type: 'ui/update', patch: { screen: 'classes' } })
  await wait(400)
  await press('.class .class-head', calculus.code)
  await wait(500)
  await clickOn('.sp-notes .card', 'Selftest thought')
  check('a note from the class page opens on the sheet', getDoc().ui.screen === 'notes' && (await has('.sheet')))
  check('and the way back names the class', await has('.sheet-top', calculus.name))
  await press('.sheet-top .btn')
  await wait(500)
  check('pressing it goes back to the class page', await has('.sp-side'))
  await press('.sp [aria-label="Close"]')
  await wait(300)
  check('and the class page closes again', !(await has('.sp')))
  dispatch({ type: 'note/update', id: thought()!.id, patch: { subjectId: undefined } })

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
  await wait(900)
  const due = errand()!.dueOn!
  const other = await js<string>(`[...document.querySelectorAll('.tg-dayhead')].map((d) => d.dataset.day).find((d) => d !== '${due}')`)
  // The week slides into place: a drag that starts before it has stopped lands nowhere.
  await until(async () => {
    const r = await rectOf(chip)
    return !!r && r.width > 60 && r.left === (await rectOf(chip))!.left
  })
  const head = (await rectOf(`.tg-dayhead[data-day="${other}"]`))!
  const events = getDoc().events.length
  // A sent press can be dropped on a busy machine. Once more before it counts as a failure.
  // Onto the all-day row of that day: a drop one row lower would be a time, not a day.
  const allDay = (await rectOf('.tg-allday'))!
  const chipAt = (await rectOf(chip))!
  await drag(chipAt.left + 40, chipAt.top + 8, head.left + 40, allDay.top + allDay.height / 2)
  await until(async () => errand()?.dueOn !== due)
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
  const toHour = async (hour: number, again = true) => {
    const at = (await rectOf(chip))!
    const was = aside()?.start
    await drag(at.left + 40, at.top + 8, column.left + 40, yOf(hour))
    await until(async () => !!aside() && aside()!.start !== was)
    if (again && aside()?.start === was) await toHour(hour, false)
  }
  await toHour(hours.first + 3)
  const tz = getDoc().settings.timezone
  const minutes = getDoc().settings.defaultEventMinutes
  check('dragging it onto an hour sets that time aside', aside()?.start === atTime(other, (hours.first + 3) * 60, tz) && aside()!.end - aside()!.start === minutes * MIN && errand()?.dueOn === due, aside() && new Date(aside()!.start).toISOString())
  await toHour(hours.first + 4)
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
