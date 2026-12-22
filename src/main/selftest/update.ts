// An installed copy finds, checks and downloads a newer version. Needs PACE_UPDATE_FEED and a packaged app.

import type { Driver } from './driver'

export async function update({ updates, check, has, wait }: Driver): Promise<void> {
  // This run ends by quitting, and what it downloaded must not be installed then.
  ;(await import('electron-updater')).default.autoUpdater.autoInstallOnAppQuit = false
  check('this copy can update itself', updates.view().state !== 'unsupported')
  void updates.check()
  for (let i = 0; i < 600 && !['ready', 'failed', 'current'].includes(updates.view().state); i++) await wait(100)
  check('the new version is found and downloaded', updates.view().state === 'ready', JSON.stringify(updates.view()))
  await wait(300)
  check('and the header offers to restart', await has('.update-btn'))
}
