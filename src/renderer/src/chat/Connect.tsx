// Connecting the user's ChatGPT plan. The sign-in itself happens on OpenAI's page.

import type { ChatGptView, ProblemAction } from '../../../core/chatgpt'
import { t } from '../i18n'
import { api, useStore } from '../store'

export const MANAGE_USAGE = 'https://chatgpt.com/settings/usage'

const ACTIONS: Record<ProblemAction, { label: string; run(): void }> = {
  signIn: { label: 'Continue with ChatGPT', run: () => api.chatGpt({ type: 'signIn', choice: { kind: 'continue' } }) },
  newAccount: { label: 'Use another account', run: () => api.chatGpt({ type: 'signIn', choice: { kind: 'new' } }) },
  enablePlan: { label: 'Let Pace use my plan', run: () => api.chatGpt({ type: 'signIn', choice: { kind: 'enablePlan' } }) },
  manageUsage: { label: 'Manage usage', run: () => api.openExternal(MANAGE_USAGE) }
}

export function ProblemButton({ action }: { action: ProblemAction }) {
  return (
    <button type="button" className="btn primary msg-action" onClick={ACTIONS[action].run}>
      {t(ACTIONS[action].label)}
    </button>
  )
}

export function Connect({ view }: { view: ChatGptView }) {
  const { doc } = useStore()
  if (view.busy === 'signingIn')
    return (
      <div className="connect" aria-live="polite">
        <h3>{t('Finish in your browser')}</h3>
        <p>{t('Sign in on OpenAI’s page, then come back here.')}</p>
        <button type="button" className="btn" onClick={() => api.chatGpt({ type: 'cancelSignIn' })}>
          {t('Cancel')}
        </button>
      </div>
    )
  const { session, notice, saved } = view
  const planOff = session.state === 'planOff'
  return (
    <div className="connect" aria-live="polite">
      <h3>{planOff ? t('One permission is missing') : session.state === 'expired' ? t('Sign in again') : t('Use your ChatGPT plan')}</h3>
      <p>{notice ? t(notice.text) : planOff ? t('You are signed in, but Pace may not use your plan yet.') : doc.settings.shareNotes ? t('Your messages, and what is needed from your calendar, to-dos and notes to answer them, are sent to OpenAI.') : t('Your messages, and what is needed from your calendar and to-dos to answer them, are sent to OpenAI.')}</p>
      <ProblemButton action={planOff ? 'enablePlan' : notice?.action === 'newAccount' ? 'newAccount' : 'signIn'} />
      {saved.length > 0 && !planOff && notice?.action !== 'newAccount' && (
        <button type="button" className="btn quiet" onClick={ACTIONS.newAccount.run}>
          {t(ACTIONS.newAccount.label)}
        </button>
      )}
    </div>
  )
}

/** Shown once, after the first sign-in. */
export function Welcome() {
  return (
    <div className="connect">
      <h3>{t('You’re using your ChatGPT plan')}</h3>
      <p>{t('What you ask here counts toward your plan’s limits.')}</p>
      <button type="button" className="btn primary" onClick={() => api.chatGpt({ type: 'welcomeSeen' })}>
        {t('Got it')}
      </button>
    </div>
  )
}
