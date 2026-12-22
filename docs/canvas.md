# Canvas

The school's Canvas can be connected so hand-ins, announcements and grades arrive by themselves. The app only reads. It never hands anything in, answers, or marks anything as read in Canvas.

## Two ways in

| | Access token | Calendar feed |
|---|---|---|
| Hand-ins with due dates | yes | yes |
| What you have handed in | yes | no |
| Announcements, grades | yes | no |
| Where in Canvas | Account, Settings, New Access Token | Calendar, Calendar Feed |

Press `4`, type the address of your Canvas, and follow the steps. A school can switch off tokens for students, and a token can run out. The feed is the way in then.

**If this app is given to others.** Canvas' API policy says that an application with many users must use OAuth, and that asking *other* people to make a token by hand and paste it in breaks the policy. A token you make for your own use is what they are for. Before the app is shared, the token way must be replaced by OAuth, with a developer key from each school. The calendar feed is not affected.

## What happens to the hand-ins

- A hand-in becomes a normal deadline in the class its course belongs to. The class is found from the course code, and can be changed, made or ignored under Courses.
- Canvas decides title, due date and points. You decide the tick. When Canvas gets the hand-in it is ticked, and a request to try again opens it.
- A hand-in you had already written down (same title, same day) is taken over, not doubled.
- One that is deleted in Canvas goes away. One you remove stays away until you press "Bring back". Old ones, and those in courses that have ended, stay.
- Only your own choices are in the document: matches, removals and what you have read. An update is never an undo step, and undo never brings old Canvas data back.
- Hand-ins without a due date are not shown.

The app asks when it starts, at the interval set for calendars, and when you press the button. If Canvas does not answer, the last copy stays.

## Your login

The token or feed link is encrypted with the system's key store in `canvas.json`, one folder above `data`. Where there is no key store (some Linux systems) only the file's permissions protect it. It is never in the document, a backup, a log, an error or the window. What Canvas said last is in `data/canvas.json`, without the login.

Requests are GET, https and to the school's own address. A redirect or a next page somewhere else is refused, not followed. Text from Canvas is reduced to paragraphs, lists and web links, and is never shown as HTML.

The assistant can read announcements and grades with `get_canvas`, and what it reads goes to the AI service you use. The text is marked as written by others, and no tool can write to Canvas.

## What is proven, and what is not

Everything here is tested against a stand-in school (`src/main/canvas/fake.ts`, `tests/canvas.test.ts`, `npm run selftest`). **It has never talked to a real Canvas.** The stand-in follows Canvas' published documentation. These points come from Canvas' public source code or guides instead, and are the first to check if something looks wrong:

- `submissions.submitted` and `redo_request` on planner items. Without them, handed in is worked out from `graded` and `needs_grading`.
- `due_at`, `points_possible` and `assignment_id` inside a planner item's `plannable`.
- `read_state` and `user_name` on announcements.
- The header `Accept: application/json+canvas-string-ids`, and 100 items per page.
- The feed: `event-assignment-<id>` as UID, the course code in brackets after the title, the course id in the link, and 23:59 written as a whole day.
- The pages `/profile/settings` and `/calendar`, and the names of the buttons there.

System notifications, and the encryption on macOS and Linux, are not tested either.
