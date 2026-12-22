// The assistant on a ChatGPT plan, against the stand-in.

import { addDays, dayKey, startOfWeek } from '../../core/time'
import type { Driver } from './driver'

export async function chat({ dispatch, getDoc, openAi, js, key, has, until, press, send, check }: Driver): Promise<void> {
  const monday = addDays(startOfWeek(dayKey(Date.now(), getDoc().settings.timezone), 1), 7)
  // 8. The assistant on a ChatGPT plan: sign in, choose, ask, decide.
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: monday } })
  await key('C')
  check('C opens the assistant, which asks to connect', await has('.chat .connect button', 'Continue with ChatGPT'))
  await press('.chat .connect button', 'Continue with ChatGPT')
  check('signing in brings the models of the account', await until(() => has('.model-btn', 'GPT Large')))
  check('the first sign-in says whose plan is used, once', await until(() => has('.chat .connect', 'You’re using your ChatGPT plan')))
  await press('.chat .connect button', 'Got it')
  check('the welcome goes away', !(await has('.chat .connect')))

  await press('.model-btn')
  await press('.effort-steps button:nth-child(3)')
  check('intensity follows the choice', getDoc().settings.chatEfforts.chatgpt === 'high' && (await has('.model-btn', 'High')))
  await press('.models button', 'GPT Small')
  check('model follows the choice', getDoc().settings.chatModels.chatgpt === 'gpt-small' && (await has('.model-btn', 'GPT Small')))
  await key('Escape')

  const saturday = `${addDays(monday, 5)}T10:00`
  const propose = (title: string) => ({ name: 'propose_changes', args: { rationale: 'A free morning.', changes: [{ op: 'create_event', title, start: saturday, end: `${addDays(monday, 5)}T11:00` }] } })
  const events = getDoc().events.length
  openAi.replies.push({ say: 'Looking. ', call: [propose('Read chapter 4')] }, { say: 'Saturday morning is free.' })
  await send('Find an hour to read')
  const sent = openAi.requests[openAi.requests.length - 1]?.body
  check('the chosen model and intensity are what is sent', sent?.model === 'gpt-small' && sent.reasoning?.effort === 'high')
  check('an answer proposes and changes nothing', getDoc().events.length === events && (await has('.changes', 'Read chapter 4')) && (await has('.msg.assistant', 'Saturday morning is free.')))
  await press('.changes button', 'Accept')
  check('accepting in the chat adds it', getDoc().events.length === events + 1)
  await press('.changes button', 'Undo')
  check('undo in the chat takes it back', getDoc().events.length === events)
  await press('.changes button', 'Discard')

  dispatch({ type: 'settings/update', patch: { reviewChanges: false } })
  openAi.replies.push({ call: [propose('Go for a run')] }, { say: 'Added.' })
  await send('Add a run')
  check('with asking switched off, the change is made at once', getDoc().events.some((e) => e.title === 'Go for a run'))
  await js(`document.activeElement.blur()`)
  await key('Z', ['control'])
  check('and one undo takes it back', getDoc().events.length === events)
  dispatch({ type: 'settings/update', patch: { reviewChanges: true } })

  openAi.replies.push({ status: 429, code: 'subscription_sharing_usage_limit_exceeded' })
  await send('And again')
  check('a used-up plan says so and offers the way on', await has('.msg.error button', 'Manage usage'))
  const shown = JSON.stringify(getDoc()) + (await js<string>(`document.documentElement.outerHTML`))
  check('no token reaches the document or the window', openAi.secrets.size > 0 && ![...openAi.secrets].some((s) => shown.includes(s)))
}
