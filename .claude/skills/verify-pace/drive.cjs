// Starts the built app off-screen on a data folder of its own and hands a driver to a script.
//   npx electron .claude/skills/verify-pace/drive.cjs <script.cjs> [--demo] [--size=1480x920] [--now=2027-01-10T09:00]
// The script is `module.exports = async (d) => {}`. What `d` holds is listed in SKILL.md.
const { spawn } = require('child_process')
const { mkdirSync, mkdtempSync, writeFileSync } = require('fs')
const { tmpdir } = require('os')
const { basename, join, resolve } = require('path')
const Module = require('module')
const real = require('electron')

// Nothing may put an error box on the user's screen. Whoever reads the output may stop reading
// (`| head`, a time limit): that is no error. Any other crash ends the run and says why.
for (const out of [process.stdout, process.stderr]) out.on('error', () => {})
process.on('uncaughtException', (err) => {
  console.error('CRASH', err)
  real.app.exit(1)
})

const REPO = resolve(__dirname, '../../..')
const option = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3)
const script = process.argv.slice(2).find((a) => a.endsWith('.cjs') && resolve(a) !== __filename)
if (!script) {
  console.log('Give it a script: npx electron .claude/skills/verify-pace/drive.cjs my-check.cjs --demo')
  process.exit(2)
}
const name = basename(script, '.cjs')
const root = join(tmpdir(), 'pace-verify')
const evidence = join(root, 'evidence', name)
mkdirSync(evidence, { recursive: true })
// Always a new folder. The user's own data is never opened.
const data = mkdtempSync(join(root, 'data-'))
process.env.PACE_DATA_DIR = data
// No school is asked while testing.
process.env.PACE_STAND_IN = '1'

const clock = (shift) => `(() => { const R = Date, s = ${shift}; const F = function (...a) { return new.target ? (a.length ? new R(...a) : new R(R.now() + s)) : new R(R.now() + s).toString() }; F.prototype = R.prototype; F.now = () => R.now() + s; F.UTC = R.UTC; F.parse = R.parse; globalThis.Date = F })()`
const shift = option('now') ? Date.parse(option('now')) - Date.now() : 0
if (shift) (0, eval)(clock(shift))

// Nothing may show up on the user's screen, open a file dialog or start their browser.
const opened = []
const files = { open: null, save: null }
class HiddenWindow extends real.BrowserWindow {
  constructor(o) {
    super({ ...o, show: false, useContentSize: true, webPreferences: { ...o.webPreferences, offscreen: true } })
  }
  show() {}
  flashFrame() {}
}
// Shortcuts for the whole system stay with the user. A script calls `shortcuts['Alt+Shift+N']()` instead.
const shortcuts = {}
const standIns = {
  Tray: class {
    setToolTip() {}
    setContextMenu() {}
    on() {}
    destroy() {}
  },
  globalShortcut: {
    register: (keys, pressed) => !!(shortcuts[keys] = pressed),
    unregister: (keys) => void delete shortcuts[keys]
  },
  BrowserWindow: HiddenWindow,
  dialog: {
    showOpenDialog: async () => (files.open ? { canceled: false, filePaths: [].concat(files.open) } : { canceled: true, filePaths: [] }),
    showSaveDialog: async () => (files.save ? { canceled: false, filePath: files.save } : { canceled: true })
  },
  shell: { openExternal: async (url) => void opened.push(url), showItemInFolder: (path) => void opened.push(path) }
}
const electron = new Proxy(real, { get: (target, key) => standIns[key] ?? target[key] })
const load = Module._load
Module._load = function (request, parent, main) {
  return request === 'electron' && /out[\\/]main/.test(parent?.filename ?? '') ? electron : load.call(this, request, parent, main)
}
real.app.commandLine.appendSwitch('force-device-scale-factor', '1')

const clipboard = { text: '' }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const KEYS = { Escape: 27, Enter: 13, Tab: 9, Backspace: 8, Delete: 46, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Space: 32, Home: 36, End: 35 }

async function driver(win, main = true) {
  const page = win.webContents
  page.debugger.attach('1.3')
  const cdp = (method, params) => page.debugger.sendCommand(method, params)
  const errors = []
  page.debugger.on('message', (_e, method, p) => {
    if (method === 'Runtime.exceptionThrown') errors.push(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text)
    if (method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push(p.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300))
  })
  // The window is never in front, where fields get no focus or blur events.
  await cdp('Emulation.setFocusEmulationEnabled', { enabled: true })
  await cdp('Page.enable')
  await cdp('Runtime.enable')
  if (shift) {
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: clock(shift) })
    const loaded = new Promise((r) => page.once('did-finish-load', r))
    page.reload()
    await loaded
  }
  if (main) {
    const [width, height] = (option('size') ?? '1480x920').split('x').map(Number)
    win.setContentSize(width, height)
    await sleep(1500)
  }

  const js = (code) => page.executeJavaScript(code)
  const mouse = (type, x, y, buttons = 0) => cdp('Input.dispatchMouseEvent', { type, x, y, buttons, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1 })
  const click = async (x, y) => {
    await mouse('mouseMoved', x, y)
    await mouse('mousePressed', x, y, 1)
    await mouse('mouseReleased', x, y)
    await sleep(300)
  }
  const rect = (selector, text = '') =>
    js(`(() => {
      const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length && (e.textContent + (e.getAttribute('aria-label') ?? '')).includes(${JSON.stringify(text)}))
      if (!e) return null
      e.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const r = e.getBoundingClientRect()
      return { left: r.left, top: r.top, width: r.width, height: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })()`)
  // The clipboard is the user's. A test that cut or copied for real would throw away what lies there,
  // and find something else in it when the user copies. So Ctrl+C, X and V run on one of our own.
  const clip = async (type) => {
    if (type === 'paste') {
      return js(`(() => {
        const el = document.activeElement
        const held = new DataTransfer()
        held.setData('text/plain', ${JSON.stringify(clipboard.text)})
        if (!el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: held, bubbles: true, cancelable: true }))) return
        const how = { inputType: 'insertFromPaste', dataTransfer: held, bubbles: true, cancelable: true }
        if (el.isContentEditable && !el.dispatchEvent(new InputEvent('beforeinput', how))) return
        document.execCommand('insertText', false, held.getData('text/plain'))
      })()`)
    }
    const text = await js(`(() => {
      const el = document.activeElement
      const held = new DataTransfer()
      if (!el.dispatchEvent(new ClipboardEvent('${type}', { clipboardData: held, bubbles: true, cancelable: true }))) return held.getData('text/plain')
      const words = 'selectionStart' in el ? el.value.slice(el.selectionStart, el.selectionEnd) : getSelection().toString()
      if (words && '${type}' === 'cut') document.execCommand('delete')
      return words
    })()`)
    if (text) clipboard.text = text
  }
  let failed = 0
  const check = (what, pass, detail) => {
    if (!pass) failed++
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${what}${detail === undefined ? '' : `  (${typeof detail === 'string' ? detail : JSON.stringify(detail)})`}`)
  }
  return {
    failed: () => failed,
    errors,
    api: {
      win,
      js,
      mouse,
      click,
      rect,
      check,
      opened,
      shortcuts,
      // The same calls for another window than the main one.
      other: async () => (await driver(real.BaseWindow.getAllWindows().find((w) => w !== win), false)).api,
      files,
      data,
      evidence,
      wait: sleep,
      doc: async () => (await js('window.pace.getState()')).doc,
      act: async (action) => {
        await js(`window.pace.dispatch(${JSON.stringify(action)})`)
        await sleep(300)
      },
      press: async (selector, text) => {
        // A busy computer draws late. What is not there after three seconds is not coming.
        let r = await rect(selector, text)
        for (let i = 0; !r && i < 30; i++) {
          await sleep(100)
          r = await rect(selector, text)
        }
        if (!r) return check(`found ${selector} ${text ?? ''}`, false)
        await click(r.x, r.y)
      },
      drag: async (x0, y0, x1, y1) => {
        await mouse('mouseMoved', x0, y0)
        await mouse('mousePressed', x0, y0, 1)
        for (let i = 1; i <= 8; i++) {
          await mouse('mouseMoved', x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8, 1)
          await sleep(20)
        }
        await mouse('mouseReleased', x1, y1)
        await sleep(400)
      },
      key: async (key, ...modifiers) => {
        const own = modifiers.length === 1 && modifiers[0] === 'control' && { c: 'copy', x: 'cut', v: 'paste' }[key.toLowerCase()]
        if (own) return void (await clip(own), await sleep(200))
        const held = (modifiers.includes('alt') ? 1 : 0) | (modifiers.includes('control') ? 2 : 0) | (modifiers.includes('shift') ? 8 : 0)
        const text = key === 'Enter' ? '\r' : key === 'Space' ? ' ' : key.length === 1 && !(held & 2) ? key : undefined
        const event = { key: key === 'Space' ? ' ' : key, code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key, windowsVirtualKeyCode: KEYS[key] ?? key.toUpperCase().charCodeAt(0), modifiers: held }
        await cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...event, ...(text ? { text } : {}) })
        await cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
        await sleep(200)
      },
      type: async (text) => {
        await cdp('Input.insertText', { text })
        await sleep(200)
      },
      has: (selector, text = '') => js(`[...document.querySelectorAll(${JSON.stringify(selector)})].some((e) => e.getClientRects().length && e.textContent.includes(${JSON.stringify(text)}))`),
      shot: async (file) => {
        await sleep(400)
        writeFileSync(join(evidence, `${file}.png`), (await page.capturePage()).toPNG())
      }
    }
  }
}

real.app.once('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    let code = 1
    try {
      const { api, errors, failed } = await driver(win)
      await require(resolve(script))(api)
      if (errors.length) console.log('PAGE ERRORS', [...new Set(errors)].slice(0, 5))
      code = failed() || errors.length ? 1 : 0
      console.log(`${code ? 'FAILED' : 'PASSED'}  ${name}. Evidence: ${evidence}`)
    } catch (err) {
      console.log('CRASH', err.stack ?? err)
    }
    // The app holds its folder until it has ended, so a small process of its own clears up after it.
    const clear = `setTimeout(() => require('fs').rmSync(process.argv[1], { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }), 500)`
    spawn(process.execPath, ['-e', clear, data], { detached: true, stdio: 'ignore', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }).unref()
    real.app.exit(code)
  })
})
require(join(REPO, 'out/main/index.js'))
