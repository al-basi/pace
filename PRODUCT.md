# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

(An Electron desktop app. The interface is web technology in a desktop window; Windows first, macOS and Linux later.)

## Users

Anyone who organises their own day at a desk and wants it under control. The first and best-served group is university students (NTNU in particular) juggling lectures, a job, appointments and exam preparation; the student features are one part of the product, not its limit.

They open it daily, usually in the evening or on a Sunday, to see what is coming, tick off what is done and plan what is next.

## Product Purpose

Pace is a personal calendar and dashboard that helps one person take charge of their day. It gathers calendars from elsewhere (1024 NTNU, Google Calendar, any iCal link) next to the user's own, tracks progress on what they have to get through (lectures per subject, deadlines, study time), and lets the user's own AI assistant propose a plan. Success is the user feeling that everything is in one tidy place and that the day is theirs.

The owner's phrase for the idea: conquer the day. The owner also calls it a "second brain": organised, customisable, tidy.

## Positioning

- The assistant can only propose. Nothing changes until the user accepts, and accepting is one undo step.
- It uses the AI subscription the user already has: ChatGPT by signing in, or Claude Code, Codex and Claude Desktop. The sign-in stays on the computer, encrypted, and is never in a backup.
- Everything is local: no account, no cloud, no telemetry.
- Subscribed calendars stay read-only, but the user's check-offs and notes on them survive every refresh.

## Operating Context

- A desktop window, often next to lecture notes or a browser. Mouse and keyboard.
- Four screens: a home of widgets the user arranges, the calendar (month, week, day, list), classes, and Canvas.
- Side panels beside the calendar: a few widgets or the calendar/subject lists on the left, the assistant on the right.
- Typical session: look at today, tick things off, ask the assistant to plan the week, review the suggestions in the calendar, accept or adjust.

## Capabilities and Constraints

- Calendars: local (editable) and subscribed (read-only iCal with recurrence, time zones, overlays).
- Subjects with lecture/exercise/lab classification, lecture backlog, exam dates, deadlines, a page per subject.
- Saved views that filter by calendar and by type of event.
- Widgets on a 12-column dashboard grid; a subset also shown beside the calendar.
- Assistant: built-in chat running the user's Claude Code or Codex CLI locked to calendar tools, plus an MCP bridge. Model and effort are chosen by the user from what the CLI offers.
- The user chooses an accent colour and a highlight colour; subjects and calendars each have their own colour. Any design must work with arbitrary user colours.
- All UI text in English, translatable.
- The calendar grid has hard, square lines; the events on it are rounded blocks. The owner asked for this explicitly.

## Brand Commitments

- Name: Pace (chrono + IQ). Wordmark is lowercase.
- Owner's stated taste: luxurious but with personality; clean; alive; not a generic dashboard. Fond of the liquid-glass material. Dark theme must be black / dark grey, never navy or tinted blue. Likes the colours #02070A, #0297DE and #FC734D, and is open to better ones.
- Less text in the interface; the owner has flagged wordiness more than once.

## Evidence on Hand

- A working app with demo data (`npx electron . --demo`), screenshots in `docs/screenshots/`, three earlier design mockups in `docs/design/mockups/`.
- No testimonials, users, or metrics exist. Do not invent any.

## Product Principles

1. The user decides. The assistant suggests; the calendar never changes behind their back.
2. One tidy place. Everything about the day and the term is reachable in a click and nothing is cluttered.
3. Yours to shape. Colours, views, widgets and rules are changed in the app, never in a file.
4. Show progress. Ticking something off should feel like a small win.
5. Private by default. Data stays on the computer.

## Accessibility & Inclusion

Keyboard navigation throughout, visible focus, reduced-motion respected, text contrast of at least 4.5:1 on every surface including translucent ones.
