// One of each kind of item, in every state. Made for --now=2026-10-14T13:00, without --demo.
const D = 864e5
exports.at = (day, time = '00:00') => { const d = new Date(Date.now() + day * D); const [h, m] = time.split(':'); d.setHours(+h, +m, 0, 0); return d.getTime() }
exports.day = (i) => { const d = new Date(Date.now() + i * D); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const { at, day } = exports
exports.setup = async ({ act, doc, key, wait }, { widgets, theme = 'dark', settings = {}, notes = true } = {}) => {
  await key('Escape'); await wait(200)
  const cal = (await doc()).calendars[0].id
  await act({ type: 'settings/update', patch: { theme, look: { ...(await doc()).settings.look, scene: 'plain' }, ...settings } })
  const sub = (id, code, name, color, more) => act({ type: 'subject/add', subject: { id, code, name, color, deadlines: [], rule: { calendarIds: [], match: [code], lectureWords: [], excludeWords: [], countUnlabeled: false }, ...more } })
  await sub('c', 'MATH2100', 'Calculus 3', '#3D6BFF', { alias: 'Calc', examAt: at(6, '09:00'), deadlines: [
    { id: 'hlate', title: 'Hand-in late', dueAt: at(-2, '23:59') }, { id: 'hdone', title: 'Hand-in given', dueAt: at(-7, '23:59'), done: true },
    { id: 'htoday', title: 'Hand-in today', dueAt: at(0, '23:59') }, { id: 'hnext', title: 'Hand-in Saturday', dueAt: at(3, '14:00') }, { id: 'hfar', title: 'Hand-in far', dueAt: at(12, '23:59') }, { id: 'hdt', title: 'Hand-in given today', dueAt: at(0, '20:00'), done: true }] })
  await sub('p', 'PHYS1250', 'Physics', '#FF5D8F', { examAt: at(0, '15:00') })
  await sub('o', 'CHEM1000', 'Chemistry', '#F0B429', { examAt: at(-3, '09:00') })
  const todo = (id, title, more) => act({ type: 'todo/add', todo: { id, title, createdAt: Date.now(), ...more } })
  await todo('tlate', 'Todo late', { subjectId: 'c', dueOn: day(-2) })
  await todo('ttoday', 'Todo today', { subjectId: 'c', dueOn: day(0) })
  await todo('tfree', 'Todo no class', { dueOn: day(0) })
  await todo('tdone', 'Todo done', { subjectId: 'c', dueOn: day(0), doneAt: Date.now() })
  await todo('tnext', 'Todo Saturday', { subjectId: 'c', dueOn: day(3) })
  await todo('tfar', 'Todo far', { subjectId: 'p', dueOn: day(12) })
  const ev = (id, title, a, b, more) => act({ type: 'event/add', event: { id, calendarId: cal, title, start: a, end: b, ...more } })
  await ev('lec', 'MATH2100 Calculus 3 - Lecture', at(0, '16:15'), at(0, '18:00'), { subjectId: 'c', category: 'lecture', location: 'Hall A' })
  await ev('lecd', 'MATH2100 Calculus 3 - Lecture', at(0, '08:15'), at(0, '10:00'), { subjectId: 'c', category: 'lecture', location: 'Hall A', done: true, doneAt: Date.now() })
  await ev('lecp', 'MATH2100 Calculus 3 - Lecture', at(-1, '08:15'), at(-1, '10:00'), { subjectId: 'c', category: 'lecture', location: 'Hall A' })
  await ev('lecn', 'MATH2100 Calculus 3 - Lecture', at(3, '10:15'), at(3, '12:00'), { subjectId: 'c', category: 'lecture', location: 'Hall A' })
  await ev('own', 'Dentist', at(0, '18:30'), at(0, '19:30'), {})
  await ev('ownc', 'Study group', at(1, '10:00'), at(1, '12:00'), { subjectId: 'c', category: 'study' })
  await ev('night', 'Night shift', at(0, '22:00'), at(1, '06:00'), {})
  await ev('nightp', 'Night train', at(-1, '21:00'), at(0, '14:00'), {})
  await ev('trip', 'Cabin trip', 0, 0, { allDay: true, date: day(0), endDate: day(3) })
  if (notes) await act({ type: 'note/add', note: { id: 'n1', text: 'Laplace turns it into algebra', createdAt: Date.now(), subjectId: 'c' } })
  if (widgets) {
    for (const w of (await doc()).widgets) await act({ type: 'widget/remove', id: w.id })
    for (const [type, w, h, config = {}] of widgets) await act({ type: 'widget/add', widget: { id: `w-${type}${w}${h}`, type, w, h, config } })
  }
}
