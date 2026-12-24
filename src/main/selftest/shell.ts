// What works on every screen: the rail, the side bar, shortcuts.

import { dialog, nativeImage } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DAY } from '../../core/time'
import { FIRST_PICTURE, PICTURES } from '../../core/pictures'
import type { Driver } from './driver'

export async function shell({ userData, showUpdate, dispatch, getDoc, win, js, click, key, rectOf, has, press, check, wait, until }: Driver): Promise<void> {
  const ui = () => getDoc().ui
  const focused = (selector: string) => js<boolean>(`!!document.activeElement?.closest(${JSON.stringify(selector)})`)
  const gone = async (selector: string) => !(await has(selector))
  const type = async (text: string) => {
    for (const ch of text) win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
    await wait(200)
  }
  const box = () => js<string>(`document.querySelector('.composer textarea')?.value ?? ''`)
  await key('Escape')
  await js(`document.activeElement.blur()`)
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard', dockOpen: false, sidebarOpen: false } })
  await wait(400)

  // ---- The header ----
  check('the header has no scene buttons, the look panel does', (await gone('.top [aria-label="Scene"]')) && (await (async () => {
    await press('.look-btn')
    const scenes = await js<number>(`document.querySelectorAll('.look-scenes button').length`)
    await key('Escape')
    return scenes === 5
  })()))

  // ---- The background ----
  const shownPicture = () => js<string>(`document.querySelector('#root > .backdrop img.on:last-child')?.src ?? ''`)
  const start = getDoc().settings.look
  dispatch({ type: 'settings/update', patch: { look: { ...start, scene: 'plain' } } })
  await press('.look-btn')
  const names = await js<string[]>(`[...document.querySelectorAll('.look-pictures button')].map((b) => b.getAttribute('aria-label'))`)
  const seen = new Set<string>()
  for (const [i, { id }] of PICTURES.entries()) {
    await js(`document.querySelectorAll('.look-pictures button')[${i}].click()`)
    await until(async () => (await shownPicture()).includes(`/${id}`))
    const file = await shownPicture()
    if (getDoc().settings.look.picture === id && getDoc().settings.look.scene === 'dawn' && (await js<boolean>(`new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth >= 2400); i.onerror = () => r(false); i.src = ${JSON.stringify(file)} })`))) seen.add(file)
  }
  check('every picture can be chosen, loads, and is shown as it is', seen.size === PICTURES.length && names.length === PICTURES.length + 1 && new Set(names).size === names.length, names.join(', '))
  check('and has a small copy to choose it by', await js<boolean>(`Promise.all([...document.querySelectorAll('.look-pictures button')].slice(0, ${PICTURES.length}).map((b) => new Promise((r) => { const i = new Image(); i.onload = () => r(i.naturalWidth <= 320); i.onerror = () => r(false); i.src = getComputedStyle(b).backgroundImage.slice(5, -2) }))).then((all) => all.every(Boolean))`))
  const shade = () => js<number>(`+getComputedStyle(document.querySelector('#root > .backdrop'), '::before').opacity`)
  const shades: number[] = []
  mkdirSync(join(userData, 'pictures'), { recursive: true })
  for (const [id, grey] of [['bright', 235], ['dark', 30]] as const) {
    writeFileSync(join(userData, 'pictures', `${id}.jpg`), nativeImage.createFromBitmap(Buffer.alloc(1600 * 1000 * 4, grey), { width: 1600, height: 1000 }).toJPEG(80))
    dispatch({ type: 'settings/update', patch: { look: { ...getDoc().settings.look, picture: `own:${id}` } } })
    // Reading the picture takes as long as it takes, and then it fades.
    await until(async () => (id === 'bright' ? (await shade()) > 0.3 : (await shade()) === 0))
    await wait(400)
    shades.push(await shade())
  }
  check('a bright picture is darkened behind the headline, a dark one is left alone', shades[0] > 0.3 && shades[0] < 0.65 && shades[1] === 0, shades.join(', '))
  // The user's own pictures.
  const picture = join(userData, 'My Holiday (2).png')
  writeFileSync(picture, nativeImage.createFromBitmap(Buffer.alloc(3000 * 1500 * 4, 90), { width: 3000, height: 1500 }).toPNG())
  const realDialog = dialog.showOpenDialog
  dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [picture, picture] })) as typeof dialog.showOpenDialog
  await press('.look-pictures button:last-child')
  await wait(1500)
  dialog.showOpenDialog = realDialog
  const file = join(userData, 'pictures', 'my-holiday-2-2.jpg')
  check('own pictures are added, the last one is shown', getDoc().settings.look.picture === 'own:my-holiday-2-2' && existsSync(file) && (await until(async () => (await shownPicture()).startsWith('data:image/jpeg'))), getDoc().settings.look.picture)
  check('and kept no wider than the window needs', nativeImage.createFromPath(file).getSize().width === 2880)
  check('they stand with the others', await has('.look-pictures [aria-label="My holiday 2"]'))
  check('nothing about their contents is in the document', !JSON.stringify(getDoc()).includes(readFileSync(file).toString('base64').slice(0, 200)))
  await press('.look button', 'Remove My holiday 2 2')
  await wait(500)
  check('one can be removed again, and the first picture is back', !existsSync(file) && getDoc().settings.look.picture === FIRST_PICTURE && (await gone('.look-pictures [aria-label="My holiday 2 2"]')) && existsSync(join(userData, 'pictures', 'my-holiday-2.jpg')))
  await key('Escape')
  check('Esc closes the look panel', await gone('.look'))

  // ---- A new version ----
  check('nothing is said about updates while there is none', await gone('.update-btn'))
  showUpdate({ state: 'ready', version: '9.9.9' })
  await wait(300)
  check('a downloaded version offers a restart in the header', await has('.update-btn', 'Restart to update'))
  await key(',', ['control'])
  check('and in the settings', await has('.set-row', '9.9.9 is ready'))
  showUpdate({ state: 'idle' })
  await key('Escape')
  dispatch({ type: 'settings/update', patch: { look: start } })

  // ---- The chat opens and closes ----
  const ask = await rectOf('.ask')
  await key('I', ['control'])
  check('Ctrl+I opens the chat with the cursor in the message box', ui().dockOpen && (await focused('.composer')))
  check('the Ask button stays where it was and is pressed', (await rectOf('.ask'))!.left === ask!.left && (await has('.ask[aria-pressed="true"]')))
  await type('cab')
  check('letters go into the message, not to the shortcuts', ui().dockOpen && (await box()).endsWith('cab'))
  await key('I', ['control'])
  check('Ctrl+I closes it while typing, and it leaves the screen', !ui().dockOpen && (await gone('.chat')))
  await key('I', ['control'])
  check('Ctrl+I opens it again with the draft kept', ui().dockOpen && (await box()).endsWith('cab') && (await focused('.composer')))
  // Both keys in the same moment, before the chat has had time to go.
  await js(`for (const init of [{ key: 'i', ctrlKey: true }, { key: '2' }]) document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }))`)
  await wait(400)
  check('single keys work at once after closing', !ui().dockOpen && ui().screen === 'calendar')
  await key('I', ['control'])
  await key('Escape')
  check('Escape in the chat closes it', !ui().dockOpen)
  await key('I', ['control'])
  await js(`document.activeElement.blur()`)
  await key('I', ['control'])
  check('Ctrl+I closes it too when nothing is being typed', !ui().dockOpen)
  await key('C')
  check('C alone does nothing', !ui().dockOpen)
  await press('.ask')
  const opened = ui().dockOpen
  await press('.ask')
  check('the Ask button opens and closes', opened && !ui().dockOpen)

  // ---- With something in front ----
  await key('?')
  await key('I', ['control'])
  check('Ctrl+I puts the shortcut list away and opens the chat', (await gone('.keys')) && ui().dockOpen && (await focused('.composer')))
  await key('Escape')
  await key('N')
  await key('I', ['control'])
  check('Ctrl+I leaves a form alone', !ui().dockOpen && (await has('.modal, .quick')))
  await key('Escape')

  // ---- The side bar ----
  await key('1')
  await key('B', ['control'])
  check('Ctrl+B leaves the other screens alone', !ui().sidebarOpen && !(await has('.side-btn')))
  await key('2')
  await key('B', ['control'])
  check('Ctrl+B opens the side bar', ui().sidebarOpen && (await has('.side .mini')) && (await has('.side-btn[aria-pressed="true"]')))
  await press('.side h2 button')
  check('the classes in it fold', !ui().sideClasses && (await gone('.side-subject')))
  for (const screen of ['1', '3', '4', '5']) {
    await key(screen)
    if (await has('.side')) check(`the side bar belongs to the calendar, not to screen ${screen}`, false)
    await press('.rail button[aria-label="Calendar"]')
    if (!(await has('.side .mini')) || (await has('.side-subject'))) check(`the side bar is as it was left after screen ${screen}`, false)
  }
  await press('.side h2 button')
  check('and fold out again', ui().sideClasses && (await has('.side-subject')))
  await press('.mini-day:not(.other):not(.today)')
  check('a day in the small month is shown, side bar still open', ui().screen === 'calendar' && ui().date.endsWith('-01') && ui().sidebarOpen)
  await key('I', ['control'])
  await key('B', ['control'])
  check('Ctrl+B closes it, also while typing', !ui().sidebarOpen && ui().dockOpen && (await gone('.side')))
  dispatch({ type: 'ui/update', patch: { screen: 'dashboard' } })
  await wait(200)
  dispatch({ type: 'ui/update', patch: { screen: 'calendar' } })
  await wait(400)
  check('left closed, it is closed on the way back', await gone('.side'))
  await press('.side-btn')
  check('the button in the rail opens it', ui().sidebarOpen)

  // ---- Both open ----
  const inOrder = async () => {
    const [side, stage, chat] = [await rectOf('.side'), await rectOf('.stage'), await rectOf('.chat')]
    return { side: side!, stage: stage!, chat: chat! }
  }
  let at = await inOrder()
  check('side bar, screen and chat fit next to each other', at.side.right < at.stage.left && at.stage.right < at.chat.left && at.stage.width > 700, `${Math.round(at.stage.width)} px for the screen`)
  win.setContentSize(1100, 720)
  await wait(600)
  at = await inOrder()
  check('in a small window the side bar lies over the screen', at.side.right > at.stage.left && at.stage.right < at.chat.left && at.stage.width > 600, `${Math.round(at.stage.width)} px for the screen`)
  await click(at.stage.right - 30, at.stage.top + 30)
  check('and gives way when the screen is used', !ui().sidebarOpen && ui().dockOpen)
  win.setContentSize(1480, 920)
  await wait(400)

  // ---- One toast per change, also when two changes have the same name ----
  await key('Escape')
  for (const id of ['twice-a', 'twice-b']) dispatch({ type: 'chat/add', conversationId: id, message: { id, role: 'user', text: id, at: Date.now() - DAY } })
  dispatch({ type: 'chat/remove', conversationId: 'twice-a' })
  await wait(200)
  await press('.toast-x')
  dispatch({ type: 'chat/remove', conversationId: 'twice-b' })
  await wait(200)
  check('the same change made twice offers undo both times', await has('.toast', 'Conversation deleted'))
  await press('.toast-x')
  dispatch({ type: 'ui/update', patch: { dockOpen: false, sidebarOpen: false } })
  await wait(400)
}
