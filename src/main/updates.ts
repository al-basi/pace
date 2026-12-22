// New versions come from the releases of the repository the app was built from.
// A release is downloaded in the background and put in place at a restart.

import type { AppUpdater } from 'electron-updater'
import type { UpdateView } from '../core/update'
import { HOUR } from '../core/time'

const CHECK_EVERY = 6 * HOUR
/** The updater would give every computer an id and send it along. Everyone sends the same one instead. */
const NOBODY = '00000000-0000-0000-0000-000000000000'

export interface Updates {
  view(): UpdateView
  /** Looks now, whatever the setting says. */
  check(): Promise<void>
  /** Closes the app, puts the new version in place and opens it. */
  install(): void
  close(): void
}

export interface UpdatesHost {
  /** Null when this copy cannot update itself. */
  load(): Promise<AppUpdater | null>
  automatic(): boolean
  changed(view: UpdateView): void
}

export async function startUpdates(host: UpdatesHost): Promise<Updates> {
  const updater = await host.load().catch(() => null)
  let view: UpdateView = updater ? { state: 'idle' } : { state: 'unsupported' }
  if (!updater) return { view: () => view, check: async () => {}, install: () => {}, close: () => {} }

  const show = (next: UpdateView) => {
    // A version that waits for a restart keeps waiting, whatever a later look finds out.
    if (view.state === 'ready' && next.state !== 'ready') return
    view = next
    host.changed(view)
  }
  updater.logger = null
  updater.autoDownload = true
  updater.autoInstallOnAppQuit = true
  updater.requestHeaders = { 'x-user-staging-id': NOBODY }
  updater.on('checking-for-update', () => show({ state: 'checking' }))
  updater.on('update-not-available', () => show({ state: 'current' }))
  updater.on('update-available', ({ version }) => show({ state: 'downloading', version, percent: 0 }))
  updater.on('download-progress', ({ percent }) => {
    if (view.state === 'downloading' && Math.floor(percent) > view.percent) show({ ...view, percent: Math.floor(percent) })
  })
  updater.on('update-downloaded', ({ version }) => show({ state: 'ready', version }))
  updater.on('error', () => show({ state: 'failed' }))

  const check = async () => {
    if (view.state === 'checking' || view.state === 'downloading' || view.state === 'ready') return
    try {
      const found = await updater.checkForUpdates()
      // The download goes on by itself. If it breaks off, that arrives as an 'error'.
      found?.downloadPromise?.catch(() => {})
    } catch {
      show({ state: 'failed' })
    }
  }
  const lookByItself = () => {
    if (host.automatic()) void check()
  }
  const first = setTimeout(lookByItself, 10_000)
  const timer = setInterval(lookByItself, CHECK_EVERY)

  return {
    view: () => view,
    check,
    install: () => view.state === 'ready' && updater.quitAndInstall(true, true),
    close: () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }
}
