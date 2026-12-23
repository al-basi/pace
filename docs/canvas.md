# Canvas

The school's Canvas can be connected so hand-ins, announcements and grades arrive by themselves. The app only reads. It never hands anything in, answers, or marks anything as read in Canvas.

## Three ways in

| | Log in | Access token | Calendar feed |
|---|---|---|---|
| Hand-ins with due dates | yes | yes | yes |
| What you have handed in | yes | yes | no |
| Announcements, grades | yes | yes | no |
| Lasts | until Canvas ends the login, by default a day without use | until the date you choose | until you reset it |
| Where | the school's own login page, in a window | Account, Settings, New Access Token | Calendar, Calendar Feed |

Press `4`, type the address of your Canvas, and follow the steps.

**Is logging in here allowed?** Ask your school's IT first. Canvas' own login works for its API, but Canvas documents OAuth for apps and not this. Its API policy says use must be authorised, and that you may not break your school's rules. A school that has switched off tokens for students may not want this either. If the answer is no, use the calendar feed, which Canvas offers to students.

> I use a calendar on my own computer that reads my hand-ins, announcements and grades from Canvas. It never writes. May I log in to Canvas inside it, or can you give me a read-only token or a developer key with read scopes?

**If this app is given to others.** Then the login and the token must be replaced by OAuth, with a developer key from each school. The calendar feed is not affected.

## What happens to the hand-ins

- A hand-in becomes a normal deadline in the class its course belongs to. The class is found from the course code or its name, and can be changed under Courses.
- "Add all" under Courses makes a class of each current course that has none, and "Add" makes one of them. The rule is in `src/core/canvas-classes.ts`:
  - Two courses with the same code become one class. An archived class with that code or name is brought back instead.
  - Without a proper code the class gets a short one from its name, and its events in the timetable are found by the name.
  - Courses that have ended or that you have hidden are not offered.
- Canvas lists old courses too, because many are never closed. Pace shows the current ones and folds the rest under "Not shown", each with the reason. The rule is in `src/core/canvas-courses.ts`. The first of these that knows, decides:
  1. What the user chose with Show or Hide.
  2. A hand-in due within 60 days shows the course.
  3. Canvas says that the course is concluded.
  4. The semester in the name, the code or the term, or else the dates of the course.
     `src/core/semesters.ts` reads semesters, quarters, numbered terms and school years in the usual languages, and turns the seasons around for users south of the equator.
     A term it cannot place, like "202608" or "Michaelmas", is current when one of its courses is in use.
  5. Signs of life: a newer course with the same code, when it was opened, lectures in the calendar, posts and hand-ins.
- A course that is not shown brings nothing new into a class, but what the class already has from it stays.
- Canvas decides title, due date and points. You decide the tick. When Canvas gets the hand-in it is ticked, and a request to try again opens it.
- A hand-in you had already written down (same title, same day) is taken over, not doubled.
- One that is deleted in Canvas goes away. One you remove stays away until you press "Bring back". Old ones, and those in courses that have ended, stay.
- Only your own choices are in the document: matches, removals and what you have read. An update is never an undo step, and undo never brings old Canvas data back.
- Hand-ins without a due date are not shown.

The app asks when it starts, at the interval set for calendars, and when you press the button. If Canvas does not answer, the last copy stays.

## Your login

**The login window** shows the school's own pages in a browser session that is only in memory and is wiped when the window closes. The app does not read what you type. It keeps the cookies Canvas itself gets, and none from the login service. The page gets no way into the app, no popups, downloads or permissions, and stays on https. The title is always the real host. Canvas renews the login while it is used, so asking every hour can keep it alive. When it ends, the last copy stays, the app stops asking, and you log in again.

**Disconnect** deletes the login here. It does not log you out of Canvas, because that would log you out everywhere. To end the login everywhere, log out of Canvas in your browser.

The login, token or feed link is encrypted with the system's key store in `canvas.json`, one folder above `data`. Where there is no key store (some Linux systems) only the file's permissions protect it. The encryption does not stop another program that runs as you. It is never in the document, a backup, a log, an error or the window. What Canvas said last is in `data/canvas.json`, without the login.

Requests are GET, https and to the school's own address. A redirect or a next page somewhere else is refused, not followed. Text from Canvas is reduced to paragraphs, lists and web links, and is never shown as HTML.

The assistant can read announcements and grades with `get_canvas` when the switch under Courses is on. It is off from the start when you log in, because Canvas' API policy does not allow access through outside AI tools the school has not approved. Hand-ins are deadlines in your classes, so the assistant always sees those. What it reads goes to the AI service you use. The text is marked as written by others, and no tool can write to Canvas.

## What is proven, and what is not

Everything here is tested against a stand-in school (`src/main/canvas/fake.ts`, `tests/canvas.test.ts`, `npm run selftest`). **It has never talked to a real Canvas.** The stand-in follows Canvas' published documentation. These points come from Canvas' public source code or guides instead, and are the first to check if something looks wrong:

- `submissions.submitted` and `redo_request` on planner items. Without them, handed in is worked out from `graded` and `needs_grading`.
- `due_at`, `points_possible` and `assignment_id` inside a planner item's `plannable`.
- `read_state` and `user_name` on announcements.
- The header `Accept: application/json+canvas-string-ids`, and 100 items per page.
- The feed: `event-assignment-<id>` as UID, the course code in brackets after the title, the course id in the link, and 23:59 written as a whole day.
- The pages `/profile/settings` and `/calendar`, and the names of the buttons there.

**Logging in.** Only a real login can show whether the school's login service accepts a window inside an app, whether it needs a popup or a passkey, and how long the login lasts. Popups are refused. The app does not pretend to be another browser.

System notifications, and the encryption on macOS and Linux, are not tested either.
