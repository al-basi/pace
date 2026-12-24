// Writing something down from any program: a shortcut the whole system knows, and a small window with one line.

import { BrowserWindow, ipcMain, nativeTheme, screen } from 'electron'
import { join } from 'node:path'
import { thoughtAction, type Thought } from '../core/notes'
import { madeOf, pagesOf } from '../core/pages'
import type { Action } from '../core/reducer'
import { isShortcut, type CaptureState } from '../core/shortcut'
import type { Doc, Settings } from '../core/types'
import { newId } from '../core/util'

/** What Electron's globalShortcut does. The tests bring their own, so they never take keys from the user. */
export interface SystemKeys {
  register(keys: string, pressed: () => void): boolean
  unregister(keys: string): void
}

interface Host {
  getDoc(): Doc
  today(): string
  dispatch(action: Action): void
  keys: SystemKeys
  /** Tests draw the window off-screen and never show it. */
  offscreen: boolean
}

const WIDTH = 640
const HEIGHT = 116

export function startCapture(host: Host) {
  let win: BrowserWindow | null = null
  let loaded: Promise<unknown> = Promise.resolve()
  let open = false
  let held: string | null = null

  const paper = () => (nativeTheme.shouldUseDarkColors ? '#1A1A1C' : '#FFFFFF')
  const tell = () => {
    const { settings, subjects, notes } = host.getDoc()
    const pages = pagesOf(notes)
    const state: CaptureState = { dark: nativeTheme.shouldUseDarkColors, accent: settings.accent, corners: settings.look.corners, subjects, pages, made: madeOf(pages, settings.timezone, settings.hour12), today: host.today() }
    win?.setBackgroundColor(paper())
    win?.webContents.send('capture', state)
  }

  // Made before it is needed: what is typed right after the shortcut would otherwise go to the program in front.
  const make = () => {
    if (win) return
    const made = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      title: 'Pace',
      backgroundColor: paper(),
      // On a Mac only a panel leaves the program behind it in front.
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}),
      // Draws while hidden, so it never opens on what it looked like last time.
      webPreferences: { preload: join(__dirname, '../preload/capture.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, offscreen: host.offscreen, backgroundThrottling: false }
    })
    win = made
    made.on('blur', hide)
    made.on('closed', () => {
      if (win !== made) return
      win = null
      open = false
    })
    made.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    made.webContents.on('will-navigate', (e) => e.preventDefault())
    loaded = process.env.ELECTRON_RENDERER_URL ? made.loadURL(`${process.env.ELECTRON_RENDERER_URL}/capture.html`) : made.loadFile(join(__dirname, '../renderer/capture.html'))
    loaded.then(tell, (err) => console.error('Could not load the capture window:', err))
  }

  const show = async () => {
    make()
    await loaded
    if (!win || open) return
    tell()
    const { workArea } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const width = Math.min(WIDTH, workArea.width - 32)
    win.setBounds({ x: Math.round(workArea.x + (workArea.width - width) / 2), y: Math.round(workArea.y + workArea.height * 0.24), width, height: HEIGHT })
    open = true
    if (host.offscreen) return
    win.show()
    win.focus()
  }
  /** Windows then puts the program that was in front back there. */
  function hide() {
    if (!open) return
    open = false
    win?.hide()
  }

  /** False when another program has the keys. What was held before is then still held. */
  const hold = (keys: string | null): boolean => {
    if (keys === held) return true
    if (keys && !host.keys.register(keys, () => (open ? hide() : void show()))) return false
    if (held) host.keys.unregister(held)
    held = keys
    return true
  }

  /** Brings the shortcut in line with the settings. False when it does not work. */
  const apply = (): boolean => {
    const { on, keys } = host.getDoc().settings.capture
    const works = hold(on ? keys : null)
    if (!works) hold(null)
    if (held) (make(), tell())
    else close()
    return works
  }
  const close = () => {
    const old = win
    win = null
    open = false
    old?.destroy()
  }

  ipcMain.handle('capture:keys', (_e, next?: Settings['capture']): boolean => {
    if (!next) return apply()
    if (!isShortcut(next.keys) || (next.on && !hold(next.keys))) return false
    host.dispatch({ type: 'settings/update', patch: { capture: { on: next.on, keys: next.keys } } })
    return true
  })
  ipcMain.on('capture:save', (_e, thought: Thought) => {
    hide()
    host.dispatch(thoughtAction(thought, newId(), Date.now()))
  })
  ipcMain.on('capture:close', hide)

  return {
    apply,
    stop: () => {
      hold(null)
      close()
    },
    window: () => win,
    isOpen: () => open
  }
}
