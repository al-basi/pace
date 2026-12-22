// The window where the student logs in to Canvas, on the school's own pages.
//
// It lives in a browser session that exists only in memory and only for one
// login. What comes out is the cookies Canvas itself would get, never those of
// the login service, and never what was typed.

import { app, BrowserWindow, session, type Session } from 'electron'
import { CanvasError } from './client'

const secure = (url: string) => url.startsWith('https://')

function lockDown(ses: Session): void {
  ses.setPermissionRequestHandler((_wc, _permission, answer) => answer(false))
  ses.setPermissionCheckHandler(() => false)
  ses.setDevicePermissionHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
}

let logins = 0

/** Resolves with a Cookie header, or null when the student closed the window. */
export async function logIn(origin: string, works: (cookies: string) => Promise<boolean>, signal: AbortSignal, show = true): Promise<string | null> {
  // No "persist:", so nothing of this reaches the disk.
  const ses = session.fromPartition(`canvas-login-${++logins}`, { cache: false })
  lockDown(ses)
  const win = new BrowserWindow({
    width: 520,
    height: 760,
    show,
    autoHideMenuBar: true,
    title: new URL(origin).host,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: false, spellcheck: false }
  })
  const page = win.webContents
  page.setWindowOpenHandler(() => ({ action: 'deny' }))
  const onlyHttps = (e: Electron.Event<{ url: string }>) => void (secure(e.url) || e.url === 'about:blank' || e.preventDefault())
  page.on('will-frame-navigate', onlyHttps)
  page.on('will-redirect', onlyHttps)
  // The title is the only address bar there is, so the page does not get to write it.
  win.on('page-title-updated', (e) => e.preventDefault())
  page.on('did-navigate', (_e, url) => win.setTitle(new URL(url).host))
  // Electron otherwise hands over the first certificate on the computer.
  const noCertificate = (e: Electron.Event, wc: Electron.WebContents | null, _url: string, _list: Electron.Certificate[], answer: () => void) => {
    if (wc !== page) return
    e.preventDefault()
    answer()
  }
  app.on('select-client-certificate', noCertificate)

  try {
    return await new Promise<string | null>((resolve, reject) => {
      win.once('closed', () => resolve(null))
      signal.addEventListener('abort', () => resolve(null), { once: true })
      // Canvas answering is the proof. No page or cookie name has to be known.
      page.on('did-navigate', async (_e, url) => {
        if (new URL(url).origin !== origin) return
        const cookies = (await ses.cookies.get({ url: `${origin}/api/v1/` })).map((c) => `${c.name}=${c.value}`).join('; ')
        if (cookies && (await works(cookies))) resolve(cookies)
      })
      // Being sent on to another page also ends a load, and is no failure.
      win.loadURL(`${origin}/login`).catch((err: { code?: string }) => err.code !== 'ERR_ABORTED' && reject(new CanvasError('offline')))
    })
  } finally {
    app.off('select-client-certificate', noCertificate)
    if (!win.isDestroyed()) win.destroy()
    await ses.clearStorageData()
    await ses.clearAuthCache()
    await ses.closeAllConnections()
  }
}
