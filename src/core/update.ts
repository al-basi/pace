/** What the app knows about a newer version of itself. */
export type UpdateView =
  /** This copy cannot replace itself: it was started from the source code. */
  | { state: 'unsupported' }
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'current' }
  | { state: 'downloading'; version: string; percent: number }
  | { state: 'ready'; version: string }
  | { state: 'failed' }
