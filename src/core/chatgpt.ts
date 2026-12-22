// What the window and the main process both know about the ChatGPT connection.
// Nothing here can hold a token: the types have no field for one.

/** The intensities OpenAI documents for the Responses API. */
export const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type Effort = (typeof EFFORTS)[number]
/** Offered when the model list says nothing about intensity. */
const ASSUMED_EFFORTS: readonly Effort[] = ['low', 'medium', 'high']

export interface ChatGptModel {
  slug: string
  name: string
  efforts: readonly Effort[]
  defaultEffort?: Effort
}

export const PROBLEM_ACTIONS = ['signIn', 'newAccount', 'enablePlan', 'manageUsage'] as const
/** The button that gets the user past a problem. */
export type ProblemAction = (typeof PROBLEM_ACTIONS)[number]

const PROBLEMS = {
  // Signing in
  declined: { text: 'You did not allow it, so nothing was connected.', action: 'signIn' },
  timedOut: { text: 'The sign-in was not finished.', action: 'signIn' },
  browserFailed: { text: 'Could not open your browser.', action: 'signIn' },
  wrongAccount: { text: 'That is a different ChatGPT account. The saved one was not changed.', action: 'newAccount' },
  signInFailed: { text: 'The sign-in could not be verified. Try again.', action: 'signIn' },
  clientRejected: { text: 'OpenAI no longer knows this connection. Connect again as a new account.', action: 'newAccount' },
  // The account
  notSignedIn: { text: 'Sign in with ChatGPT first.', action: 'signIn' },
  expired: { text: 'Your ChatGPT sign-in has ended.', action: 'signIn' },
  planOff: { text: 'You are signed in, but Chroniq may not use your ChatGPT plan yet.', action: 'enablePlan' },
  notSaved: { text: 'The sign-in could not be saved on this computer. You will have to sign in again after a restart.' },
  revokeUnconfirmed: { text: 'Signed out here, but OpenAI did not confirm it. You can disconnect Chroniq in ChatGPT’s settings.' },
  // Asking the model
  offline: { text: 'Could not reach ChatGPT. Check your connection.' },
  usageLimit: { text: 'You have reached a usage limit for your plan or for Chroniq.', action: 'manageUsage' },
  notEligible: { text: 'This account or workspace cannot use its ChatGPT plan here.', action: 'newAccount' },
  accessRejected: { text: 'OpenAI did not accept the sign-in.', action: 'signIn' },
  unavailable: { text: 'ChatGPT is not available right now. Try again in a while.' },
  refused: { text: 'OpenAI refused the request.' },
  effortRejected: { text: 'This model does not take that intensity. Choose another.' },
  modelRejected: { text: 'This model is not available to you. Choose another.' },
  interrupted: { text: 'The answer was cut off.' },
  tooManySteps: { text: 'That took too many steps. Ask for a smaller change.' }
} as const satisfies Record<string, { text: string; action?: ProblemAction }>
export type ProblemCode = keyof typeof PROBLEMS

export interface Problem {
  code: ProblemCode
  /** Ready to show. */
  text: string
  action?: ProblemAction
}
export const problem = (code: ProblemCode, detail?: string): Problem => ({ code, ...PROBLEMS[code], ...(detail ? { text: `${PROBLEMS[code].text} ${detail}` } : {}) })

export interface SavedAccount {
  clientId: string
  label: string
}

export type ModelCatalog = { state: 'loading' } | { state: 'loaded'; models: readonly ChatGptModel[] } | { state: 'failed'; problem: Problem }

export type SessionView =
  | { state: 'signedOut' }
  /** Signed out by OpenAI; one click brings the same account back. */
  | { state: 'expired'; account: SavedAccount }
  /** Signed in, without permission to use the plan. */
  | { state: 'planOff'; account: SavedAccount }
  | { state: 'ready'; account: SavedAccount; catalog: ModelCatalog; showWelcome: boolean }

/** Everything the window may know, pushed whole on every change. */
export interface ChatGptView {
  session: SessionView
  /** Separate from `session`: the current account keeps working while another one signs in. */
  busy: 'signingIn' | 'signingOut' | null
  saved: readonly SavedAccount[]
  /** Outcome of the last account action, when it needs saying. */
  notice?: Problem
}

export type SignInChoice =
  /** The most recent account, or a new one if there is none. */
  | { kind: 'continue' }
  | { kind: 'saved'; clientId: string }
  | { kind: 'new' }
  /** The same account, asking for permission to use the plan again. */
  | { kind: 'enablePlan' }

export type ChatGptCommand = { type: 'signIn'; choice: SignInChoice } | { type: 'cancelSignIn' } | { type: 'signOut' } | { type: 'reloadModels' } | { type: 'welcomeSeen' }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const asEffort = (v: unknown): Effort | undefined => EFFORTS.find((e) => e === v)

/** Reads OpenAI's model list: the ones meant for display, in OpenAI's order. */
export function parseModels(body: unknown): ChatGptModel[] {
  const list = isObj(body) && Array.isArray(body.models) ? body.models : []
  return list.filter(isObj).flatMap((m) => {
    if (m.visibility !== 'list' || typeof m.slug !== 'string') return []
    const levels = (Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : []).flatMap((l) => asEffort(isObj(l) ? l.effort : l) ?? [])
    return [{ slug: m.slug, name: typeof m.display_name === 'string' && m.display_name ? m.display_name : m.slug, efforts: levels.length ? levels : ASSUMED_EFFORTS, defaultEffort: asEffort(m.default_reasoning_level) }]
  })
}

/** The saved choice against the live list. The picker and the request both use this, so they cannot disagree. */
export function selectModel(models: readonly ChatGptModel[], slug: string | undefined, effort: string | undefined): { model: ChatGptModel; effort: Effort | undefined } | null {
  const model = models.find((m) => m.slug === slug) ?? models[0]
  return model ? { model, effort: model.efforts.find((e) => e === effort) } : null
}
