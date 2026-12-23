// The small window that a shortcut opens while another program is in front.

import { BrowserWindow, screen } from 'electron'
import { addDays, dayKey } from '../../core/time'
import type { Driver } from './driver'

export async function fromAnyProgram({ dispatch, getDoc, win, wait, js, key, has, press, check, until, capture, systemKeys }: Driver): Promise<void> {
  const setting = () => getDoc().settings.capture
  const held = () => [...systemKeys.held.keys()].join()
  const inRow = (inside: string) => `[...document.querySelectorAll('.set-row')].find((r) => r.textContent.includes('Write from any program')).querySelector('${inside}')`
  const pressKeys = async (keyCode: string, ...modifiers: ('control' | 'alt' | 'shift')[]) => {
    await js(`(() => { const b = ${inRow('.btn')}; b.focus(); b.click() })()`)
    await wait(200)
    for (const type of ['keyDown', 'keyUp'] as const) win.webContents.sendInputEvent({ type, keyCode, modifiers })
    await wait(400)
  }

  // ---- The setting ----
  await js(`document.activeElement.blur()`)
  check('no keys are taken until the user asks for it', !setting().on && !held() && BrowserWindow.getAllWindows().length === 1)
  await key(',', ['control'])
  systemKeys.taken.add('Alt+Shift+N')
  await js(`${inRow('.switch')}.click()`)
  await wait(300)
  check('keys that another program has are not switched on, and it says so', !setting().on && (await has('.set-row .form-error', 'Another program uses Alt+Shift+N')))
  systemKeys.taken.clear()
  await js(`${inRow('.switch')}.click()`)
  await wait(300)
  check('switching it on takes the suggested keys', setting().on && held() === 'Alt+Shift+N' && !(await has('.set-row .form-error')))
  await pressKeys('K', 'control', 'shift')
  check('other keys can be pressed instead', setting().keys === 'Ctrl+Shift+K' && held() === 'Ctrl+Shift+K', setting().keys)
  await pressKeys('C', 'control')
  check('a shortcut every program needs is refused', setting().keys === 'Ctrl+Shift+K' && (await has('.set-row .form-error', 'Hold two of')))
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '€', keyCode: 69, modifierAltGraph: true, bubbles: true, cancelable: true }))`)
  await wait(200)
  check('so are keys that type a character', setting().keys === 'Ctrl+Shift+K' && (await has('.set-row .form-error', 'Those keys type €')))
  await key('Escape')
  check('Esc stops listening and leaves the settings open', (await has('.settings')) && !(await has('.set-row .form-error')))
  systemKeys.taken.add('Ctrl+Alt+J')
  await pressKeys('J', 'control', 'alt')
  check('taken keys leave the old ones working', setting().keys === 'Ctrl+Shift+K' && held() === 'Ctrl+Shift+K' && (await has('.set-row .form-error', 'Another program uses Ctrl+Alt+J')))
  await key('Escape')

  // ---- The window ----
  const shortcut = async () => {
    const was = capture.isOpen()
    systemKeys.held.get(setting().keys)!()
    // The first time, the page may still be on its way.
    await until(async () => capture.isOpen() !== was && (await inSmall<boolean>(`!!document.querySelector('textarea')`)))
  }
  const page = () => capture.window()!.webContents
  const inSmall = <T>(code: string): Promise<T> => page().executeJavaScript(code)
  const words = () => inSmall<string>(`document.querySelector('textarea').value`)
  const hit = async (keyCode: string) => {
    for (const type of ['keyDown', 'keyUp'] as const) page().sendInputEvent({ type, keyCode })
    await wait(300)
  }
  await shortcut()
  const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const at = capture.window()!.getBounds()
  check('the shortcut opens the small window on the screen with the mouse', capture.isOpen() && at.x >= area.x && at.y >= area.y && at.x + at.width <= area.x + area.width && at.y + at.height <= area.y + area.height, `${at.x}, ${at.y}, ${at.width} by ${at.height}`)
  check('ready to write', await inSmall<boolean>(`document.activeElement.matches('textarea')`))
  check('it can write and close, and nothing else', await inSmall<boolean>(`!window.pace && !window.require && Object.keys(window.capture).join() === 'onState,save,close'`))
  await inSmall(`void (location.href = 'https://example.org/')`)
  await wait(300)
  check('and cannot be led to another page', page().getURL().endsWith('/capture.html'), page().getURL())
  const line = '- selftest from outside tomorrow #phys'
  for (const ch of line) page().sendInputEvent({ type: 'char', keyCode: ch })
  await until(async () => (await words()) === line)
  check('it reads the line as the notes do', await inSmall<boolean>(`['Tomorrow', 'PHYS1250'].every((x) => document.querySelector('.capture-read').textContent.includes(x))`))
  await hit('Escape')
  const escaped = !capture.isOpen()
  await shortcut()
  check('Esc closes it and keeps what was typed', escaped && capture.isOpen() && (await words()) === line)
  capture.window()!.emit('blur')
  const left = !capture.isOpen()
  capture.stop()
  capture.apply()
  await shortcut()
  check('so does going to another program, also when Pace is started again', left && capture.isOpen() && (await words()) === line && (await inSmall<boolean>(`document.querySelector('textarea').selectionStart === ${line.length}`)))

  const before = getDoc()
  const saved = () => getDoc().todos.find((x) => x.title === 'selftest from outside')
  await hit('Enter')
  check('Enter saves and closes', !capture.isOpen() && saved()?.dueOn === addDays(dayKey(Date.now(), before.settings.timezone), 1) && saved()?.subjectId === before.subjects.find((s) => s.code === 'PHYS1250')!.id)
  check('the main window says so', await has('.toast', 'To-do added'))
  await shortcut()
  check('the next time it is empty', capture.isOpen() && (await words()) === '')
  await shortcut()
  check('the shortcut also closes it', !capture.isOpen())
  await key('Z', ['control'])
  check('undo takes back that one thing', !saved() && getDoc().todos.length === before.todos.length && getDoc().notes.length === before.notes.length)
  dispatch({ type: 'settings/update', patch: { capture: { on: false, keys: 'Alt+Shift+N' } } })
  await press('.toast-x')
  check('switched off, it lets go of the keys and the window', !held() && !capture.window())
  systemKeys.taken.clear()
}
