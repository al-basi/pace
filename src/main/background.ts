// Reminders, and staying in the tray so they arrive with the window closed.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Menu, Notification, Tray, app, nativeImage, type BrowserWindow } from 'electron'
import { buildOccurrences } from '../core/occurrences'
import { LONGEST_LEAD, bundle, remindersDue, type Reminder } from '../core/reminders'
import { DAY } from '../core/time'
import type { Doc, Feeds } from '../core/types'

export const iconFile = () => join(__dirname, '../../resources', process.platform === 'win32' ? 'icon.ico' : 'icon.png')

interface Host {
  /** Brings the window to the front, on `day` if given. */
  open(day?: string): void
  getDoc(): Doc
  getFeeds(): Feeds
  /** Where the time of the last look is kept. null = tests, which keep nothing and show nothing. */
  file: string | null
}

export function startBackground(host: Host) {
  let tray: Tray | null = null
  let quitting = false
  const live = new Set<Notification>()

  // ---- Reminders ----
  const saved = host.file && existsSync(host.file) ? Number(readFileSync(host.file, 'utf8')) : NaN
  let looked = saved > 0 && saved < Date.now() ? saved : Date.now()

  /** Everything that fell due since the last look, also what came while the computer slept. */
  const look = (now = Date.now()): Reminder[] => {
    // The clock was set back: start over from here instead of staying quiet until it catches up.
    if (now < looked) looked = now
    const doc = host.getDoc()
    const occurrences = buildOccurrences(doc, host.getFeeds(), { from: looked - DAY, to: now + LONGEST_LEAD, includeHidden: true })
    const due = bundle(remindersDue(doc, occurrences, looked, now))
    looked = now
    return due
  }
  const show = (r: Reminder) => {
    const n = new Notification({ title: r.title, body: r.body, icon: nativeImage.createFromPath(iconFile()) })
    // Kept until it is gone, or a click would find nothing to call.
    live.add(n)
    n.on('click', () => {
      live.delete(n)
      host.open(r.day)
    })
    n.on('close', () => live.delete(n))
    n.show()
  }
  const remember = () => {
    try {
      if (host.file) writeFileSync(host.file, String(looked))
    } catch {
      /* the worst case is a reminder shown twice */
    }
  }

  if (host.file) {
    setInterval(() => {
      const due = look()
      due.forEach(show)
      if (due.length) remember()
    }, 15_000)
    app.on('before-quit', () => {
      quitting = true
      remember()
    })
  }

  // ---- Tray ----
  const apply = () => {
    const wanted = !!host.file && host.getDoc().settings.keepRunning
    if (wanted && !tray) {
      tray = new Tray(nativeImage.createFromPath(iconFile()))
      tray.setToolTip('Chroniq')
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: 'Open Chroniq', click: () => host.open() },
          { label: 'Today', click: () => host.open('today') },
          { type: 'separator' },
          { label: 'Quit', click: () => app.quit() }
        ])
      )
      tray.on('click', () => host.open())
    } else if (!wanted && tray) {
      tray.destroy()
      tray = null
    }
  }
  const watchWindow = (win: BrowserWindow) =>
    win.on('close', (e) => {
      if (!tray || quitting) return
      e.preventDefault()
      win.hide()
    })

  return { look, apply, watchWindow }
}
