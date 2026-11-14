// `npm run screenshots`: starts the app off-screen with demo data in a temporary
// data folder, walks through the main views in both themes and writes PNGs to
// docs/screenshots. Used for the README and for checking the design.

import type { BrowserWindow } from 'electron'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildOccurrences } from '../core/occurrences'
import { planStudySessions } from '../core/planner'
import type { Action } from '../core/reducer'
import { DAY, addDays, dayKey, dayStart, startOfWeek } from '../core/time'
import type { Doc, Feeds } from '../core/types'
import { newId } from '../core/util'

interface Hooks {
  dispatch(action: Action): void
  getDoc(): Doc
  getFeeds(): Feeds
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function runScreenshots(win: BrowserWindow, { dispatch, getDoc, getFeeds }: Hooks): Promise<void> {
  const out = join(process.cwd(), 'docs', 'screenshots')
  mkdirSync(out, { recursive: true })
  win.setContentSize(1480, 920)
  await new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => resolve()))
  await wait(2500)

  const shot = async (name: string) => {
    await wait(700)
    const image = await win.webContents.capturePage()
    writeFileSync(join(out, `${name}.png`), image.toPNG())
    console.log('wrote', name)
  }

  const click = async (selector: string) => {
    const rect = await win.webContents.executeJavaScript(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + Math.min(r.width / 2, 30), y: r.top + Math.min(r.height / 2, 14) } : null })()`)
    if (!rect) return console.log('not found:', selector)
    const at = { x: Math.round(rect.x), y: Math.round(rect.y) }
    win.webContents.sendInputEvent({ type: 'mouseMove', ...at })
    win.webContents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 })
    win.webContents.sendInputEvent({ type: 'mouseUp', ...at, button: 'left', clickCount: 1 })
    await wait(350)
  }
  const key = async (keyCode: string) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
    await wait(300)
  }
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(300)
  }

  const tz = getDoc().settings.timezone
  const now = Date.now()
  const today = dayKey(now, tz)
  const nextMonday = addDays(startOfWeek(today, 1), 7)

  // A proposal for next week from the built-in planner, plus the chat that led to it.
  const doc = getDoc()
  const occurrences = buildOccurrences(doc, getFeeds(), { from: now - 300 * DAY, to: now + 300 * DAY, includeHidden: true })
  const plan = planStudySessions({ doc, occurrences, from: dayStart(nextMonday, tz), to: dayStart(addDays(nextMonday, 7), tz), now })
  const proposalId = newId()

  const js = (code: string) => win.webContents.executeJavaScript(code)
  const clickText = (selector: string, text: string) => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((b) => b.textContent.trim() === ${JSON.stringify(text)})?.click()`)
  const subjectId = doc.subjects[0]?.id

  // Dark first: it is the look most people will use.
  for (const theme of ['dark', 'light'] as const) {
    dispatch({ type: 'settings/update', patch: { theme } })
    dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: nextMonday, dockTab: 'widgets', dockOpen: true, sidebarOpen: true, viewId: null } })
    await shot(`week-${theme}`)
    dispatch({ type: 'ui/update', patch: { view: 'month', date: today } })
    await shot(`month-${theme}`)
    dispatch({ type: 'ui/update', patch: { view: 'day', date: addDays(nextMonday, 1) } })
    await shot(`day-${theme}`)
    dispatch({ type: 'ui/update', patch: { view: 'agenda', date: today } })
    await shot(`agenda-${theme}`)
    dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
    await shot(`dashboard-${theme}`)

    if (theme === 'dark') {
      await clickText('.dash-head .btn', 'Customize')
      await shot('dashboard-customize')
      await key('Escape')
      dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'month', date: today } })
      await wait(300)
      await click('.month-cell.today')
      await shot('day-panel')
      await key('Escape')
      if (subjectId) {
        dispatch({ type: 'ui/update', patch: { dockTab: 'calendars' } })
        await wait(300)
        await click('.side-subject button')
        await shot('subject-page')
        await key('Escape')
        await shot('calendars')
      }
      // The saved "Study view": lectures and study sessions only.
      const study = getDoc().views[0]
      if (study) {
        dispatch({ type: 'ui/update', patch: { view: 'week', date: nextMonday, viewId: study.id, dockTab: 'widgets' } })
        await shot('study-view')
        dispatch({ type: 'ui/update', patch: { viewId: null } })
      }
      dispatch({ type: 'chat/add', message: { id: newId(), role: 'user', at: now, text: "I want to get through 7 lectures this week. I also have work, a doctor's appointment on Tuesday and lectures in other subjects. Plan the week so the extra 7 are easy to get through." } })
      dispatch({ type: 'chat/add', message: { id: newId(), role: 'assistant', at: now, provider: 'claude', tools: ['list_events', 'get_lecture_backlog', 'get_planning_rules', 'find_free_time', 'propose_changes'], proposalId, text: plan.rationale } })
      dispatch({ type: 'proposal/add', proposal: { id: proposalId, createdAt: now, source: 'chat:claude', rationale: plan.rationale, changes: plan.changes, status: 'pending' } })
    }
    dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: nextMonday, dockTab: 'widgets' } })
    await wait(1400) // let the sweep finish
    await shot(`proposal-${theme}`)

    if (theme === 'dark') {
      await clickText('.compare button', 'Current')
      await shot('proposal-compare')
      await clickText('.compare button', 'Suggested')
      await click('.ev.ghost')
      await shot('panel-proposal')
      await key('Escape')
      dispatch({ type: 'ui/update', patch: { view: 'month', date: nextMonday } })
      await shot('proposal-month')
      dispatch({ type: 'ui/update', patch: { view: 'week' } })
      await wait(300)
      await click('.ev.readonly')
      await shot('panel-lecture')
      await key('Escape')
      await click('.quick-btn')
      await type('Math exercise fri 14-16')
      await shot('quick-add')
      await key('Escape')
      await click('[aria-label^="Settings"]')
      await shot('settings-general')
      for (const tab of ['Subjects', 'Planning rules', 'Assistant', 'Connect', 'Data and templates', 'Calendars']) {
        await clickText('.settings-nav button', tab)
        await shot(`settings-${tab.toLowerCase().split(' ')[0]}`)
      }
      await key('Escape')
    }
  }
}
