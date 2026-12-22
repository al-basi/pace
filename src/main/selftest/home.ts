// The home screen and its widgets.

import type { Driver } from './driver'

export async function home({ getDoc, js, key, check }: Driver): Promise<void> {
  // 9. Home: arrange, resize with the keyboard-reachable buttons, and put back.
  await key('Escape')
  await js(`document.activeElement.blur()`)
  await key('1')
  check('1 opens home with its widgets', (await js<number>(`document.querySelectorAll('.widget').length`)) === getDoc().widgets.length)
}
