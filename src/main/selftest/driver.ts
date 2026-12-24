// The hands and eyes of the self-test: mouse, keyboard and what is on screen.

import type { BrowserWindow } from 'electron'
import { isAnswering } from '../../core/conversations'
import type { Reminder } from '../../core/reminders'
import type { Action } from '../../core/reducer'
import type { Doc, Feeds } from '../../core/types'
import type { UpdateView } from '../../core/update'
import type { Updates } from '../updates'
import type { startCapture } from '../capture'
import type { fakeCanvas } from '../canvas/fake'
import type { fakeOpenAi } from '../chatgpt/fake'
import type { fakeSystemKeys } from './system-keys'

export interface Hooks {
  dispatch(action: Action): void
  getDoc(): Doc
  getFeeds(): Feeds
  /** What the app would remind of at that moment, counted from the last time it was asked. */
  remindersAt(now: number): Reminder[]
  /** The stand-in for OpenAI. Nothing here reaches the real one. */
  openAi: ReturnType<typeof fakeOpenAi>
  /** The stand-in for a school's Canvas. */
  school: ReturnType<typeof fakeCanvas>
  userData: string
  updates: Updates
  /** The small window that opens from any program, and the stand-in for the keys that open it. */
  capture: ReturnType<typeof startCapture>
  systemKeys: ReturnType<typeof fakeSystemKeys>
  /** Shows the window what the updater would have found. */
  showUpdate(view: UpdateView): void
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function createDriver(win: BrowserWindow, hooks: Hooks) {
  const { getDoc } = hooks
  win.setContentSize(1480, 920)
  await new Promise<void>((resolve) => win.webContents.once('did-finish-load', () => resolve()))
  await sleep(2000)
  // The window is off-screen and never in front, where fields get no focus or blur events.
  win.webContents.debugger.attach('1.3')
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true })
  const js = <T>(code: string): Promise<T> => win.webContents.executeJavaScript(code)
  // On a busy computer a pause alone is not enough. What was sent before it must have been handled,
  // and what slides into place must have arrived: a press on the way there lands somewhere else.
  const still = () => Promise.race([js(`(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    await frame(); await frame()
    const moving = document.getAnimations().filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime))
    await Promise.all(moving.map((a) => a.finished.catch(() => 0)))
    return 0
  })()`).catch(() => 0), sleep(3000)])
  const wait = async (ms: number) => {
    await js('0').catch(() => 0)
    await sleep(ms)
    await still()
  }
  const mouse = (type: 'mouseDown' | 'mouseUp' | 'mouseMove', x: number, y: number) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 })
  const drag = async (x0: number, y0: number, x1: number, y1: number) => {
    mouse('mouseMove', x0, y0)
    mouse('mouseDown', x0, y0)
    // A busy machine needs a moment to notice the button is down before the pointer leaves.
    await sleep(80)
    for (let i = 1; i <= 6; i++) {
      mouse('mouseMove', x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6)
      await sleep(40)
    }
    mouse('mouseUp', x1, y1)
    await wait(400)
  }
  const click = async (x: number, y: number) => {
    mouse('mouseMove', x, y)
    mouse('mouseDown', x, y)
    mouse('mouseUp', x, y)
    await wait(400)
  }
  const key = async (keyCode: string, modifiers: ('control' | 'shift' | 'alt')[] = []) => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers })
    await wait(400)
  }
  const rectOf = (selector: string) => js<{ left: number; top: number; right: number; bottom: number; width: number; height: number } | null>(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } : null })()`)

  let ok = true
  const check = (name: string, pass: boolean, detail = '') => {
    if (!pass) ok = false
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`)
  }
  const has = (selector: string, text = '') => js<boolean>(`[...document.querySelectorAll(${JSON.stringify(selector)})].some((e) => e.textContent.includes(${JSON.stringify(text)}))`)
  /** Ten seconds at most: on a computer busy with other things a page can take several. */
  const until = async (what: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await what()) return true
      await wait(100)
    }
    return false
  }
  const press = async (selector: string, text = '') => {
    await js(`[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.includes(${JSON.stringify(text)}))?.click()`)
    await wait(300)
  }
  const send = async (text: string) => {
    await js(`document.querySelector('.composer textarea').focus()`)
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
    await key('Enter')
    await until(async () => !isAnswering(getDoc()))
    await wait(300)
  }

  return { ...hooks, win, wait, js, mouse, drag, click, key, rectOf, has, until, press, send, check, passed: () => ok }
}

export type Driver = Awaited<ReturnType<typeof createDriver>>
