// Stands in for the system's shortcuts, so no test takes keys from the user.

import type { SystemKeys } from '../capture'

export function fakeSystemKeys(): SystemKeys & { taken: Set<string>; held: Map<string, () => void> } {
  const taken = new Set<string>()
  const held = new Map<string, () => void>()
  return {
    /** Keys that another program has. */
    taken,
    held,
    register: (keys, pressed) => !taken.has(keys) && !!held.set(keys, pressed),
    unregister: (keys) => void held.delete(keys)
  }
}
