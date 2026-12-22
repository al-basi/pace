// The assistant on a ChatGPT plan, against the stand-in.

import { currentConversation, isAnswering } from '../../core/conversations'
import { DAY, addDays, dayKey, startOfWeek } from '../../core/time'
import type { Driver } from './driver'

export async function chat({ dispatch, getDoc, openAi, win, js, key, has, until, press, send, check, wait }: Driver): Promise<void> {
  const monday = addDays(startOfWeek(dayKey(Date.now(), getDoc().settings.timezone), 1), 7)
  // 8. The assistant on a ChatGPT plan: sign in, choose, ask, decide.
  dispatch({ type: 'ui/update', patch: { screen: 'calendar', view: 'week', date: monday } })
  await key('I', ['control'])
  check('Ctrl+I opens the assistant, which asks to connect', await has('.chat .connect button', 'Continue with ChatGPT'))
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

  const had = { todos: getDoc().todos.length, notes: getDoc().notes.length }
  openAi.replies.push(
    { call: [{ name: 'propose_changes', args: { rationale: 'As you asked.', changes: [{ op: 'create_todo', title: 'Buy a calculator', due: monday }, { op: 'create_note', text: 'The lab is in the basement' }] } }] },
    { say: 'One to-do and one note.' }
  )
  await send('Remember the lab, and that I need a calculator')
  check('the assistant can suggest a to-do and a note', (await has('.changes', 'Buy a calculator')) && (await has('.changes', 'The lab is in the basement')) && getDoc().notes.length === had.notes)
  await press('.changes button', 'Accept')
  check('accepting saves both', getDoc().todos.some((x) => x.title === 'Buy a calculator' && x.dueOn === monday) && getDoc().notes.length === had.notes + 1)
  await press('.changes button', 'Undo')
  check('and one undo takes both back', getDoc().todos.length === had.todos && getDoc().notes.length === had.notes)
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

  // ---- Conversations ----
  const doc = () => getDoc()
  const current = () => currentConversation(doc())
  const first = current()!
  // Undoing the run above made it a suggestion again.
  const runs = doc().proposals.filter((p) => p.status === 'pending')
  for (const p of runs) dispatch({ type: 'proposal/resolve', proposalId: p.id, accept: [], reject: p.changes.map((c) => c.id), at: Date.now() })
  const list = () => js<string[]>(`[...document.querySelectorAll('.convos .convo b')].map((b) => b.textContent)`)
  const focusedTitle = () => js<string>(`document.activeElement?.closest('.convo')?.querySelector('b')?.textContent ?? document.activeElement?.className ?? ''`)
  check('the title is what was asked first', await has('.chat-title', 'Find an hour to read'))
  await key('N', ['control', 'shift'])
  check('Ctrl+Shift+N gives a clean page that offers to continue', current() === null && (await has('.chat-clean .convo', 'Find an hour to read')) && (await has('.chat-ideas button', 'Plan for my next exam')))
  openAi.replies.push({ call: [propose('Buy skis')] }, { say: 'Saturday works.' })
  await send('When can I buy skis?')
  const second = current()!
  check('the next message starts a conversation of its own', second.id !== first.id && second.messages.length === 2 && doc().conversations.find((c) => c.id === first.id)!.messages.length === first.messages.length)
  check('and only what was said in it is sent along', !JSON.stringify(openAi.requests[openAi.requests.length - 1].body.input).includes('Find an hour to read'))

  // A suggestion waits in its own conversation.
  check('while its conversation is open, the bar leaves the buttons to it', (await has('.proposal')) && !(await has('.proposal .btn.spark')))
  await press('.chat-new')
  check('elsewhere, the bar has the buttons and the conversation says it waits', (await has('.proposal .btn.spark')) && (await has('.chat-clean .convo', '1 suggestion waiting')))
  await press('.proposal [aria-label="Ask for a new version"]')
  check('asking for a new version goes back to that conversation', current()?.id === second.id && (await js<string>(`document.querySelector('.composer textarea').value`)).startsWith('Change the proposal:'))
  await js(`document.querySelector('.composer textarea').select()`)
  await key('Backspace')
  await press('.changes button', 'Discard')

  // The list, from the keyboard.
  const old = (id: string, days: number, asked: string, answered: string) => {
    dispatch({ type: 'chat/add', conversationId: id, message: { id: `${id}1`, role: 'user', text: asked, at: Date.now() - days * DAY } })
    dispatch({ type: 'chat/add', conversationId: id, message: { id: `${id}2`, role: 'assistant', text: answered, at: Date.now() - days * DAY + 1000 } })
  }
  old('old-lab', 3, 'Before the lab', 'Read about **induction** first.')
  old('old-exam', 40, 'Plan the exam', 'Start with Laplace.')
  dispatch({ type: 'chat/open', conversationId: second.id })
  await wait(200)
  await press('.chat-title')
  check('the list takes the place of the messages, grouped by age', (await list()).join() === ['When can I buy skis?', 'Find an hour to read', 'Before the lab', 'Plan the exam'].join() && !(await has('.composer')) && (await js<string>(`[...document.querySelectorAll('.convos h3')].map((h) => h.textContent).join()`)) === 'Today,Last 7 days,Earlier', (await list()).join(', '))
  await key('Down')
  await key('Down')
  await key('Down')
  const third = await focusedTitle()
  await key('Up')
  check('arrows move through it', third === 'Before the lab' && (await focusedTitle()) === 'Find an hour to read')
  // A button reacts to the character of the key, which the driver's keys do not carry.
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
  win.webContents.sendInputEvent({ type: 'char', keyCode: 'Enter' })
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
  await wait(400)
  check('Enter opens one, with the cursor in the message box', current()?.id === first.id && (await js<boolean>(`document.activeElement.tagName === 'TEXTAREA'`)))
  await press('.chat-title')
  for (const ch of 'induction') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(200)
  check('search finds what was said and shows it', (await list()).join() === 'Before the lab' && (await has('.convo-meta', 'Read about induction first')))
  await key('Down')
  await key('F2')
  await js(`document.activeElement.select()`)
  for (const ch of 'Induction lab') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(100)
  await key('Escape')
  check('Escape in the name field only leaves the field', (await has('.convos')) && doc().conversations.some((c) => c.title === 'Before the lab'))
  await key('F2')
  await js(`document.activeElement.select()`)
  for (const ch of 'Induction lab') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(100)
  await key('Enter')
  check('F2 and Enter rename it', doc().conversations.some((c) => c.id === 'old-lab' && c.title === 'Induction lab') && (await focusedTitle()) === 'Induction lab')
  await key('Delete')
  check('Delete removes it and offers undo', !doc().conversations.some((c) => c.id === 'old-lab') && (await has('.toast', 'Conversation deleted')))
  await press('.toast button', 'Undo')
  check('undo puts it back with everything in it', doc().conversations.find((c) => c.id === 'old-lab')?.messages.length === 2)
  await key('Escape')
  check('Escape goes from the list to the conversation, then closes', !(await has('.convos')) && doc().ui.dockOpen)

  // An old conversation is only continued on purpose.
  dispatch({ type: 'chat/open', conversationId: 'old-exam' })
  await key('Escape')
  await key('I', ['control'])
  check('opening the chat on a new day gives a clean page', current() === null && (await has('.chat-clean')))
  await press('.chat-title')
  await press('.convo-open', 'Plan the exam')
  await key('Escape')
  await key('I', ['control'])
  check('one that was picked from the list stays', current()?.id === 'old-exam')
  await key('N', ['control', 'shift'])
  dispatch({ type: 'chat/open', conversationId: first.id })
  await wait(200)
  // The day turns: a clock one day ahead, and the user coming back to the window.
  await js(`window.realNow = Date.now; void 0`)
  const daysAhead = async (n: number) => {
    await js(`Date.now = () => window.realNow() + ${n * DAY}; window.dispatchEvent(new Event('focus'))`)
    await wait(300)
  }
  await js(`document.querySelector('.composer textarea').focus()`)
  win.webContents.sendInputEvent({ type: 'char', keyCode: 'x' })
  await wait(100)
  await daysAhead(1)
  check('the day turning does not take the page from someone writing', current()?.id === first.id)
  await key('Backspace')
  await daysAhead(1)
  check('and gives a clean page once nothing is being written', current() === null)
  await daysAhead(0)

  // An answer on its way in another conversation.
  openAi.replies.push({ hang: 'Let me think.' })
  await js(`document.querySelector('.composer textarea').focus()`)
  for (const ch of 'Think hard') win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
  await wait(100)
  await key('Enter')
  await until(() => has('.msg.assistant', 'Let me think.'))
  const thinking = current()!
  await key('N', ['control', 'shift'])
  check('an answer elsewhere is announced, and nothing can be sent meanwhile', (await has('.chat-elsewhere', 'Think hard')) && (await js<boolean>(`document.querySelector('.chat-ideas button').disabled`)))
  await press('.chat-title')
  check('its conversation cannot be deleted', !(await js<boolean>(`!![...document.querySelectorAll('.convo')].find((c) => c.textContent.includes('Think hard')).querySelector('[aria-label="Delete"]')`)))
  await key('Down')
  await key('Delete')
  check('not from the keyboard either', doc().conversations.some((c) => c.id === thinking.id))
  await key('Escape')
  await press('.chat-elsewhere button', 'Stop')
  check('Stop ends it', (await until(async () => !isAnswering(doc()))) && !(await has('.chat-elsewhere')))
}
