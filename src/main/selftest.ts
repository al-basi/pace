// `npm run selftest`: drives the real UI off-screen with mouse and keyboard
// input against demo data in a temporary folder, and checks what ends up in the
// document. Covers the things unit tests cannot: dragging, check-off, the
// proposal flow and undo, end to end through IPC.

import type { BrowserWindow } from 'electron'
import { calendar } from './selftest/calendar'
import { canvas } from './selftest/canvas'
import { chat } from './selftest/chat'
import { classes } from './selftest/classes'
import { data } from './selftest/data'
import { createDriver, type Hooks } from './selftest/driver'
import { home } from './selftest/home'
import { notes } from './selftest/notes'
import { quickadd } from './selftest/quickadd'
import { shell } from './selftest/shell'
import { update } from './selftest/update'
import { views } from './selftest/views'

const PARTS = { calendar, views, quickadd, data, chat, home, shell, classes, canvas, notes }

/** `--part=classes,home` runs only those. */
export async function runSelfTest(win: BrowserWindow, hooks: Hooks): Promise<boolean> {
  const only = process.argv.find((a) => a.startsWith('--part='))?.slice(7).split(',')
  const driver = await createDriver(win, hooks)
  // Downloads from a stand-in server, so it only runs when it is given one.
  if (process.env.PACE_UPDATE_FEED) await update(driver)
  else for (const [name, part] of Object.entries(PARTS)) if (!only || only.includes(name)) await part(driver)
  console.log(driver.passed() ? '\nSELFTEST PASSED' : '\nSELFTEST FAILED')
  return driver.passed()
}
