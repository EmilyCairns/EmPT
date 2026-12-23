# EmPT design system

> **Warm apothecary journal on parchment.**

This document decides how EmPT looks and feels. Anyone changing the app's appearance, whether that's you, a developer or an AI assistant, must follow it. If a change would break a rule here, update this document first.

EmPT should read like a premium editorial wellness journal printed on warm cream paper. Serif headlines speak with quiet authority, and a humanist sans carries the interface in the calm voice of a good coach. Surfaces are never sterile white: everything sits in a warm parchment range. A single terracotta accent marks actions and active states, like a wax seal on an apothecary label. Shapes are generously rounded but never toy-like, because shadows are rare and colour does most of the work.

## How it fits together

| File | What it controls | Who edits it |
| --- | --- | --- |
| `DESIGN.md` (this file) | The **rules**: brand, tone, when to use which colour or component | You |
| `design-tokens.css` | The **values**: every colour, font, size, spacing, corner and shadow | You |
| `styleguide.html` | A **preview** of every token and component | Nobody: it updates itself |
| `styles.css` | How components are built from the tokens | Developer / AI |

**To change the look:** edit a value in `design-tokens.css`, then reload `styleguide.html` (in the browser, or at `…/EmPT/styleguide.html` once the site is live).

`design-tokens.css` has two layers:
1. **Palette:** the named colours (Parchment, Ink, Terracotta Seal…).
2. **Roles:** what each colour is *for* (`--color-bg`, `--color-accent`…).

`styles.css` only uses roles. To recolour something, point its role at a different palette colour.

---

## 1. Brand

- **App name:** EmPT. It's set in `config.js` (`APP_NAME`) and `manifest.webmanifest`. The wordmark is set in the serif, in Ink, next to the terracotta seal icon.
- **Personality:** calm, warm, editorial, unhurried. It's health and fitness that trusts the reader to slow down, never a shouty gym.
- **Accent:** Terracotta Seal `#b05a36`. It's the **only** accent colour.
- **Logo / icon:** `icon.svg`, a **Perth sunrise over a barbell**: a terracotta half sun with five short rays rising behind an Ink barbell (the horizon). Training first thing in the morning, in the sun. The phone icons in `icons/` put the same picture on Aged Paper.
- **Theme:** **light only.** The parchment warmth *is* the brand, so there is deliberately no dark mode.

## 2. Voice and wording

1. **Talk to the client as "you"**, and keep it warm and short. ("You're all caught up.")
2. **Sentence case everywhere.** Eyebrow labels are typed in sentence case; the styling turns them into capitals.
3. **Buttons say what they do** using a verb: "Add client", "Save", "Send". Avoid "OK" and "Submit".
4. **British English spelling:** personalised, colour, organise.
5. **Encourage, don't nag.** Celebrate completed workouts. Never shame missed ones.
6. **Errors explain what to do next**, in plain words.
7. **The italic word is the emotional word.** In a serif headline, the roman words set up the structure, and the one word that carries the feeling goes in italic: "Your training, *personalised*." or "Hi *Amy*". See section 4.

## 3. Colour

### Palette

| Name | Value | Use |
| --- | --- | --- |
| Terracotta Seal | `#b05a36` | Primary button fills, accent borders, active tab underline, unread dot |
| Terracotta Text | `#a4522f` | Terracotta used **as text** (eyebrows, outlined buttons, exercise numbers). It's a touch deeper so small text stays readable on Aged Paper |
| Parchment | `#fef9ef` | Page canvas, header, dialogs, inputs. The base tone |
| Aged Paper | `#f5eee1` | Cards, goals box, hover wash. One step deeper than the canvas |
| Warm Taupe | `#d1c9bf` | Hairline borders and dividers |
| Ink | `#2a2b2f` | Headings, primary text, your own chat bubbles, toasts |
| Charcoal | `#333333` | Longer reading text (workout notes, coaching notes) |
| Graphite | `#515151` | Helper text, dates, placeholders |
| Ash | `#808988` | Input borders **only**: the one cool neutral |
| Brick | `#8a2c1c` | Destructive actions and errors **only** |

### Surfaces (how things are layered)

| Level | Colour | Used for |
| --- | --- | --- |
| 0 | Parchment | Page background |
| 1 | Aged Paper | Cards and panels: a soft step up, with **no shadow** |
| 2 | Warm Taupe outline | Bordered containers and dividers |
| 3 | Terracotta | Active and selected interactive states |

### Rules

1. **Never use pure white (`#ffffff`)** anywhere. It kills the parchment warmth.
2. **Terracotta is reserved for three jobs:** primary buttons, eyebrow labels and active/selected states (including outlined buttons, the active tab, the selected client and the unread dot). Never use it for body text, large background areas or text bigger than 24px.
3. **No second accent colour.** The system is warm monochrome plus one rust. Brick is not an accent: it appears only on delete buttons and error messages. **One exception, chosen by the owner:** the plate calculator drawing uses the standard gym plate colours (25 kg red, 20 kg blue, 15 kg yellow, 10 kg green, 5 kg white, 2.5 kg red, 1.25 kg silver), because clients recognise them from the gym. These colours (`--plate-*` tokens) must never be used anywhere else. **A second owner exception:** sessions with the trainer are a warm brown, Camel (`--color-camel`, via `--color-session-bg`) with Ink writing (8 : 1), so they stand out from workouts. Camel is used for nothing else.
4. **Build depth with colour before shadow:** Parchment, then Aged Paper, then a Taupe outline.
5. **Text on a terracotta or ink fill is Parchment.**
6. **Contrast:** body text must be at least **4.5 : 1** against its background, and large text and icons at least **3 : 1**. Checked pairs: Ink on Parchment 13.5, Graphite on Aged Paper 6.9, Terracotta Text on Aged Paper 4.8, Parchment on Terracotta 4.6, Brick on Parchment 8.1. Check any new colour with a contrast checker (search "WebAIM contrast checker").
7. **Never use colour alone to carry meaning.** Completed workouts get a "✓ Done" badge; errors are written out in words.

## 4. Typography

| Family | Font in the app | Stands in for | Used for |
| --- | --- | --- | --- |
| Serif | **Newsreader** | Financier Display | Headlines only: page titles, card titles, dialog titles, the wordmark |
| Sans | **Inter** | Ftbase | All body text and interface text |
| Mono | **JetBrains Mono** | Fragment Mono | Tiny all-caps badges ("✓ Done · 30 Nov"). Use sparingly |

Fonts load from Google Fonts in the `<head>` of `index.html` and `styleguide.html`. If you buy licences for Financier Display and Ftbase, self-host them and change `--font-display` / `--font-body`.

### Type scale

| Role | Token | Size | Family | Notes |
| --- | --- | --- | --- | --- |
| Mono badge | `--text-mono` | 11px | Mono | All caps |
| Eyebrow | `--text-eyebrow` | 12px | Sans 600 | All caps, Terracotta Text. Used for `h3` and `.eyebrow` |
| Body small | `--text-body-sm` | 14px | Sans | Dates, helper text, small buttons |
| Body | `--text-body` | 16px | Sans 400 | Default; **every input is at least this size** |
| Lead | `--text-body-lg` | 18px | Sans 300 | Intro paragraphs |
| Title | `--text-title` | 26px | Serif 400 | Card and dialog titles, wordmark. *Added for the app* |
| Heading | `--text-heading` | 34px | Serif 400 | Page headings ("Hi *Amy*"). Smallest size allowed to use italic |
| Heading large | `--text-heading-lg` | 45px | Serif 400 | Sign-in headline (drops to 34px on phones) |

The 64px, 80px and 88px sizes from the reference are for marketing heroes. If EmPT ever gets a landing page, add them as tokens then.

### Rules

1. **The serif is for headlines only.** Never use it for body text, buttons or labels.
2. **Roman plus italic in one headline is the signature move.** Write it as `<em>` inside an `h1` or `.display`. The italic is weight 300; the roman is 400. Only one word or short phrase is italic, and it's the emotional word. Never italicise whole sentences, UI labels or body text.
3. **Italic only at 34px and above.** Card and dialog titles (26px) stay roman.
4. **All sans text uses `--tracking-body` (−0.023em),** which is set once on `body`. Never override it per element. **Never apply it to the serif**: headings reset to normal tracking.
5. Sans weights: 300 for lead text, 400 for body, 600 for buttons, labels and eyebrows, and 700 only for rare emphasis.
6. **An eyebrow sits 8–12px above the heading it introduces.** Use it for section names ("Up next"), workout dates, "Your goals" and "Exercise 01".

## 5. Spacing and layout

1. **8px base unit.** Use `--space-2` (8px) and its multiples: 16, 24, 32, 40, 48, 64, 80. The half-steps `--space-1` (4), `--space-3` (12) and `--space-5` (20) are only for fine component tuning (button and input padding, tight gaps).
2. **Density is comfortable.** Whitespace is a design material, not a gap filler. Cards have 32px padding inside (24px on phones), elements sit 16px apart, and sections are separated by 40px or more.
3. On phones, content keeps `--gutter` (24px, or 16px on very small phones) from the screen edge, and **the page never scrolls sideways**.
4. **Design for phones first.** The layout switches to desktop at **760px**. That number is written in the `@media` rule at the bottom of `styles.css`, because CSS can't use a token there.
5. **One sticky top bar** with a Warm Taupe hairline beneath it. The trainer's client list is the only sidebar. It's an app necessity, kept quiet: Parchment, no chrome.

## 6. Shape and elevation

| Element | Radius token | Value |
| --- | --- | --- |
| Buttons | `--radius-buttons` | 40px |
| Cards, dialogs, chat window, chat bubbles, textareas | `--radius-cards` | 24px |
| Inputs, badges, dots, toasts | `--radius-pills` | fully round |
| Navigation items (client list) | `--radius-nav` | 12px |
| Chart bars (future) | `--radius-chart` | 2px: deliberately square |

1. **Rounded shapes are non-negotiable.** Never use rectangular buttons or square-cornered cards.
2. Single-line inputs are pills. Multi-line text boxes use the 24px card radius, because a pill can't hold several lines.
3. **Only two shadows exist:**
   - `--shadow-xl` for things floating above the page: dialogs and toasts.
   - `--shadow-lg`, a subtle glow, is reserved for an active search/input state.
   Cards never have shadows. Don't add small, sharp drop shadows.

## 7. Components

| Component | Rules |
| --- | --- |
| **Primary button** (`.btn.primary`) | Terracotta fill, Parchment text, Sans 600 16px, padding 12px × 24px, 40px radius, no shadow. **At most one per card or dialog.** |
| **Outlined button** (`.btn`) | Transparent, 1.5px terracotta border, Terracotta Text. Same height as primary, never smaller. For supporting actions: "+ Add exercise", "Mark as not done". |
| **Ghost button** (`.btn.ghost`) | No border or fill, Ink text. A light Aged Paper wash on hover. For low-priority actions: Cancel, Sign out, Edit, Duplicate. |
| **Danger** (`.btn.danger`, `.danger-text`) | Brick, outlined or text-only. Delete only, and always ask for confirmation first. |
| **Icon button** (`.btn.icon`) | 40px circle, no fill, Ink symbol, Aged Paper on hover. Must have an `aria-label`. |
| **Input** | Pill, Parchment fill, 1px Ash border, padding 12px × 20px, Sans 16px Ink, Graphite placeholder. Focus: terracotta border plus a 3px soft terracotta ring. |
| **Card** (`.card`) | Aged Paper, 24px radius, 32px padding, no border, no shadow. Don't put cards inside cards. |
| **Workout card** | Eyebrow date, then a serif title, then Charcoal notes, then numbered exercises ("01", "02" in Terracotta Text). Completed workouts step *down* to Parchment with a Taupe outline and a mono "✓ Done" badge. |
| **Target weight** (`.ex-target`) | Sans 600 14px Ink, under the prescription: "Your weight: 65 kg (70% of estimated 1RM 93.3 kg)". Always show what the number is based on, and say "estimated" when it is. |
| **How to** (`details.howto`) | Underlined Ink "How to" toggle under an exercise. It opens the coaching cues and an outlined "Watch demo ↗" button. |
| **Logged sets** (`.ex-logged`) | "**Logged:** 65 kg × 8 @ 7 · …" in Charcoal 14px under the exercise. |
| **Set row** (`.set-row`) | Logging grid: terracotta set number, Last ("5 × 50kg"), then **reps then kg** pill inputs (the owner's order). **No done tick:** a set with reps counts as done, and its boxes take a terracotta outline; entering the reps the first time starts the rest timer. On barbell lifts the last column ("Plates") holds a round **bar button** (outlined terracotta barbell icon). The plan shows as grey placeholder text. **No per-set effort on the workout page** (the trainer's Log dialog still has it); clients rate the whole workout once instead. The workout page card holds only: label, name, one plan line ("4 sets · 8 reps · 65 kg (70% of 1RM) · rest 90s"), coaching notes, the sets, + Add set (with a matching dashed **− Remove set** beside it once there's more than one set, which takes off the last set and asks first if it has anything entered) and History, and a folded **How to**. |
| **Rep max chips** (`.chip`) | Parchment pills with a Taupe outline: "5RM 85 kg". An estimate uses a **dashed** outline and Graphite text. |
| **Option chips** (`.chip-toggle`) | Tap-to-select pills for multiple choice (the "How were you feeling?" check-in). Unselected: Parchment with an Ash outline. Selected: terracotta outline and Terracotta Text with a "✓". |
| **Client feedback** (`.feedback`) | On a workout card: Parchment with a Taupe outline, a "Your notes" / "Amy's notes" eyebrow, the chosen options as chips, then their comment. Private to the client and trainer. |
| **Notice** (`.notice`) | A notice board post: an Aged Paper card with an eyebrow ("Pinned · date"), a serif title, a mono "New" badge until the client has seen it, then the message. Pinned posts also sit above "Up next" on the client's workouts page. |
| **Session card** (`.session`) | Eyebrow date, the time range in the serif ("6:00 PM – 7:00 PM"), then "client · location · length" in Graphite. Cancelled sessions step down to Parchment with a Taupe outline, a struck-through time and a mono "Cancelled by …" badge. |
| **Calendar** (`.calendar`) | Month grid starting on Monday, on Parchment with a Taupe outline. Today's number is bold and underlined. The selected day has a terracotta outline. Terracotta dots show sessions; hollow Graphite dots show cancelled ones. |
| **Warning callout** (`.callout.warning`) | A Brick outline and Brick text for something the person should know before a destructive action (for example, late cancellation). Use sparingly. |
| **Tick boxes and radios** (`.check`) | Native controls in the accent colour, 20px, with the label on the same line. |
| **Mini labels** (`.mini-field`) | Eyebrow-sized Graphite capitals above compact inputs, so filled-in boxes still say what they are. |
| **Client Home** (`.home`) | The client's landing tab, aiming for about 1.5 phone screens. **Only the Today card is raised**; everything else sits flat on Parchment in short sections (h3 heading, hairline rows). Order: a muted status line (date, and "Week 2 of 4, {program}" when they're on one), birthday card (on the day), **New program** card when one is waiting, **Today**, **This week**, **Coming up**, **From {trainer}**, **Team wins**, a **Your progress** row, then "Update my health details". Goals and the full consistency picture live on the **Progress** tab, not Home. |
| **Home row** (`.home-row`) | One tappable line in a Home list: an optional 32px outlined icon circle, an optional terracotta date ("Wed 11", "Pinned") in a fixed column, a semibold title with a muted line under it, and a muted › at the end. 48px minimum height, hairline dividers. Sessions with the trainer show their title on a small Camel pill. Unread notices get the terracotta dot; tapping one opens it in a dialog. |
| **This week strip** (`.week-strip`) | The seven day dots in one row, with the streak at the end in a 64px circle (terracotta outline and number; once the week is done it becomes the tilted terracotta wax seal). One muted line underneath ("1 of 3 done · 2 more to keep your streak"). Tapping the streak opens Progress. |
| **Health form** (`.health-form`) | Full page on a client's first sign-in, before anything else: "Welcome, *Amy*", a lead line, then five numbered cards (eyebrow "1 · About you" … "5 · Emergency contact"). Screening questions are numbered (terracotta number), each with **Yes / No** pill radios; the chosen pill takes a terracotta outline. Any "yes" reveals a terracotta-outlined callout asking them to check with their GP. A consent tick box and **Save and continue** end the page. Reopened from "Update my health details" at the foot of Home. |
| **Birthday card** (`.birthday-card`) | Top of Home on the client's birthday: centred, Parchment with a 1.5px terracotta outline, eyebrow "From {trainer}", "Happy birthday, *Amy*!" in the serif at heading size (italic name), one warm line. No age shown. |
| **Health card** (`.health-card`) | Top of the trainer's Consult notes: eyebrow "Health form · private", the date it was filled in, "From Amy", a terracotta-outlined callout listing any screening "yes" answers (or one line "no to all 7"), then a two-column list of answers (labels in Graphite). Emergency phone is a tap-to-call link. |
| **Trainer Today** (`.today-panel`) | The trainer's landing page (and the first sidebar link, with a sun icon). "Good morning, *Emily*" and the date, then a full-width **Find a client** search (matches show as rows with their status line; Enter or a tap opens their Workouts tab, ready to log), **Today** (sessions open that client's Workouts tab; birthdays) with a **week-ahead strip** under it (seven outlined day tiles: weekday, date and a Camel count of sessions; today outlined terracotta; a tap opens the Calendar on that day), **Needs attention (n)** (one row per client listing every reason, most reasons first), **Streaks** (everyone, longest first: "3 wk" in terracotta, then "1 of 2 done this week · best 5 · streak at risk") and **Recent activity**. On a computer Recent activity sits down the right; on a phone a pill switch (**Activity / Needs you (n) / Streaks**, the picked one filled terracotta) shows one at a time. A finished workout opens in the **Workout window**; its client-page button goes to that workout on their Workouts tab (unfolded, scrolled to, its summary tinted Aged Paper). |
| **Log a session** (`.live-session`, trainer) | A block primary **+ Log a session** at the top of Today (above Find a client) opens **Who are you training?** (search, clients with a session today first, initials circles). That opens the session window: eyebrow date · client, the workout name as an editable serif line (dashed underline, "Session with Emily"), a quiet "Saved" / "Saving…" line, then one Aged Paper card per exercise (picture, serif name, "Last time: 5 × 60 kg" or "First time logging this", Set / Reps / kg rows with ✕, **+ Add set (same again)**), a dashed **+ Add exercise** (the library picker; a new name goes straight into the library), "Notes for {name}", and **Delete session** (ghost, Brick) / **Finish and save** (primary). It saves as you go as a hidden draft; **Close** keeps it and Today shows a **Session not finished** callout with **Continue**. Finish publishes it as done today, so the client sees it with every set. |
| **Trainer page bar** (`.trainer-nav`) | Phones only: the client page bar's look with **Today, Clients, Calendar, Exercises, Team wins** (Notices if Team wins is off); a terracotta dot on Clients when a message is unread. On a computer the sidebar does this job. |
| **Client streak** (`.client-streak`) | Under a client's name on their page, always shown: a terracotta-wash pill "**3**-week streak", then "1 of 2 done this week · Best 5 weeks" in Graphite (terracotta, plus "Streak at risk", when a streak is still to be saved this week). |
| **Picking days (optional)** | On a new program's page, one card: **Pick your training days** (the day picker and Add to my calendar), then a hairline, a short line for people whose week changes, and an outlined **Skip, I’ll do them when I can** button. Skipped programs' workouts wait in a **Not on a day yet** section at the top of the calendar (dashed terracotta outline, "Week 2" pill, this week's workouts only). Every day from today has a round **+** on the right: it opens the day with the workouts to plan (grouped by week) and "+ Something else: add my own workout". Home shows **Up next** with Start workout and Plan my week when nothing is planned today. A workout started without a day goes on the day it's finished. |
| **Recent activity feed** (`.feed`) | On the trainer's Today page, like Trainerize's "Recent activities": an Aged Paper card down the right on a computer (it stays in view while the page scrolls) and under the Today list on a phone. The last 14 days, newest first: finished workouts (effort, new bests, check-in factors, their comment, and a terracotta **milestone** pill for the 1st, 10th, 25th… workout, a terracotta **PB** pill for new bests and a soft terracotta-wash **Comment** pill when they left one), new bests, client messages (latest per day), sessions a client cancelled, health forms filled in (screening flags in Brick), and programs a client put on their calendar. Each row: initials in a terracotta-wash circle, **name** and what they did, details, quotes in terracotta italics, then the time ("Today 6:12 am"). Tapping opens that client on the right tab. 25 at a time with Show more. |
| **Client list** (`.client-list`) | Search box and a **Show** select under the Clients heading: Active (opened the app; the default), Needs you, Not opened yet, No app login, All clients, each with its count; remembered on the device. Typing in search looks through every client whatever is picked. Each client: name (semibold, terracotta dot if unread), a muted status line ("4-wk streak · session today · Ezidebit"), then terracotta flags ("Awaiting your reply · Needs a program"). A client with an account who has never opened the app shows "Hasn’t opened the app yet" as their status line; on their page the line under their name adds "Last opened today 6:12 am". The top links (Today, Exercise library, Calendar, Notice board, Team wins) each have an outlined icon in a 32px Aged Paper circle; the active one fills terracotta. |
| **Workout window** (`.workout-view`) | The trainer's window for one finished workout, opened from a finished workout in Recent activity or the **View** button on a done row. A 1000px dialog with no padding: a header (eyebrow date · client, serif title, "✓ Done 9:03 am · Week 2", the client's page button and a ✕), then two columns: the workout on the left (instructions, each exercise with its icon, label pill, plan line and its sets as terracotta "Set 1" + "5 × 80 kg", a **PB** badge on new bests; supersets and the warm-up sit behind a terracotta left rule with an eyebrow "Superset · 3 rounds") and **Comments** on the right on Aged Paper (the client's check-in card with a terracotta left rule, new bests, the trainer's replies on an accent wash, and a comment box whose Send posts to the client's chat). On phones it stacks with Comments first. Tapping outside closes it. |
| **Trainer workout row** (`.tw`) | Workouts are grouped: **Drafts · This week · Coming up**, then **Past workouts** folded. Each is one line: terracotta date, title with "2 exercises · Week 2" under it, a mono status (DRAFT, TODAY, PLANNED, MISSED, ✓ DONE · EFFORT 7) and one quick button (Publish or Log). Opening it shows the full workout card without repeating the date and title. One **+ New** button opens a small menu (**Log a session now**, Workout, Program). **Log a session now** is for training a client in person: a slimmed-down editor (title "Session with Emily", today's date, exercises only, no notes or library help) whose button is "Next: enter weights and reps"; it publishes the workout and goes straight into the Log dialog, so the sets land in the client's history. Program workouts have a **View** button that opens a read-only dialog (the same exercise list as a workout card, with Edit and Close). The streak card is a single line with Rexy and Rest weeks folded under it. |
| **Month calendar** (`.month-cal`, trainer) | The trainer's Calendar page, full width: ‹ Month Year › with **Today** and **+ Book session**, then a Monday-first grid of bordered day squares (other months on Aged Paper, today's number in a terracotta circle, the picked day with a terracotta outline). Each day lists ✦ birthdays (terracotta) and sessions as small Camel pills ("5:30 Rachel", struck through and hollow when cancelled; "+2 more" past three), and a muted "✓ 3" for workouts done. On a phone the squares shrink to the number with dots and ✓. Tapping a day fills the **day panel** (`.mc-panel`) beside the month on a computer (sticky), under it on a phone or narrow window: the date, **+ Book**, birthdays, compact session cards with Edit / Cancel / Delete, then **Workouts done** (or **Workouts planned** for future days) and **Planned but not done**, each a row with a terracotta edge (dashed when missed) that opens the workout window. Birthdays in {month} sit below. |
| **Period option** | Edit client has a tick box **Show “On my period” in their check-in** (on by default, `clients.show_period`). Unticked, that chip is left out of the client's after-workout check-in. |
| **Second login** | Edit client has an optional **Second login** email under Email (e.g. a parent's), with a muted line that they see and can do everything the client can. The client's page shows it after their email: "henry@… · also dad@…". |
| **Health check warning** | A client who answers yes to a screening question shows "Health check: needs GP clearance" in Needs attention and their list flags until the trainer taps it: a dialog lists what they said yes to, with **Okay, got it** (primary), Not now and "See their health form". Okay hides the reminder (`client_notes.health_seen_at`) until the client changes their form. Their health card keeps the screening callout, with "You marked this as seen on …" or an **Okay, got it** button. |
| **Birthday on the calendar** (`.cal-bday`) | Trainer's main calendar only: a small terracotta ✦ in the top-right of the day. The day list names whose birthday it is ("Amy's birthday · turns 32"), and **Birthdays in {month}** lists them below the calendar. In the client list, "Birthday today" and "Health check: see notes" show as small terracotta text. |
| **Program tab** (`.program-tab`, client) | Eyebrow "Your program · Week N of M", serif title, the **aim box** (a goals-style Aged Paper panel with a "From {trainer}" eyebrow), three fact tiles, then one **week panel** per week: a Parchment `<details>` with a serif "Week N", its date range and "2/3" or a terracotta "✓ Done"; the week the client is up to is open. Each **workout row** has the date stacked on the left (today in a terracotta circle), title and status, and one button: **Start** (primary, today or missed), **Preview** (outlined, upcoming) or **View** (ghost, done). Then "Other workouts" and **Past programs**, newest first (Parchment rows: serif title, dates as "6 May – 25 Aug 2026", a serif "3/4 done"; finished blocks with no workouts in EmPT, e.g. from Trainerize, show "5 a week" instead). A finished block opens read-only: "Past program" eyebrow, title, dates, aim box, three fact tiles (weeks, a week, workouts) and its workouts as cards. On the trainer's client page these sit folded under **Past programs** after the live programs, with View only (no Edit, Send or Choose days). **Ongoing programs** (no end date) replace the weeks: eyebrow "Your program · ongoing", the aim box, three tiles (workouts done, this week, started), one line of explanation, then one row per workout (a stacked "Workout" + serif letter on the left, title and "11 exercises · Last done Thu, Dec 3", and an outlined **Start**, or a primary **Continue** when it was started today), then a folded "Done lately". On Home, a day with nothing planned shows a **Pick a workout** card ("Training today?" eyebrow) with one outlined button per workout ("A · Day 1 - Lower"). The calendar + offers the same workouts to plan on a day. The offer page for an ongoing program shows tiles "4 workouts · Any days · No end date" and a single **Start my program** button instead of the day picker. |
| **Program card** (`.program`, trainer) | Eyebrow with its status ("Draft · not visible to Amy", "Sent · waiting for Amy to pick days", "On the calendar · Mon, Wed, Fri from …"), serif title, then one row per workout with a round **letter badge** (A, B, C) and Write/Edit. A draft has a dashed outline, like a draft workout. |
| **Program overview** (`.program-page`, client) | Like the workout page: back link, eyebrow, serif title, lead note, three fact tiles (weeks, a week, workouts), each workout as a card, then **Pick your training days**: seven day chips (exactly N can be on), a start date, a one-sentence preview of the first and last workout, and **Add to my calendar** (disabled until ready). |
| **Calendar** (`.cal-week`, client) | Runna-style list of weeks. Each week is a Parchment panel (the current week has an Ink outline) with a serif date range, an Ink **Week N** pill for program weeks, and the workout count. One row per day: short weekday and date on the left (today: terracotta circle), items on the right, or "Rest day" in Graphite. Past days step up to Aged Paper. |
| **Calendar item** (`.cal-chip`) | Workouts: Aged Paper card with a 4px terracotta edge. **Sessions with you stand out as a warm brown card**: Camel fill, Ink text, terracotta edge (`--color-session-bg` / `--color-session-text`). Title semibold, details in Graphite ("2 exercises · Week 1"), or Ink on a session ("6:00 PM · Studio"), since Graphite is too faint on Camel. Done: Parchment and muted; missed: dashed edge; cancelled session: steps back to a plain Parchment card, struck through. Workouts have a ghost **Move** button. While dragging, the item lifts (`--shadow-xl`) and the target day gets a terracotta outline (allowed) or a Brick outline (outside the 2-week window). |
| **Today card** (`.today-card`) | The one raised card on Home (Aged Paper, 24px padding). Eyebrow "Today's workout", the workout title in the serif at heading size, a muted line "4 exercises · about 30 min" (≈45 s per set plus its rest, plus 5 min warm-up), any session with the trainer that day (Camel pill), then a full-width **Start workout →**. The exercise list folds under "See exercises". Done or rest day: steps down to Parchment with a Taupe outline. Done shows a "✓ Done" badge; a rest day offers **Catch up →** if a workout was missed earlier that week, otherwise names the next one. |
| **Week ring and day dots** (`.ring`, `.week-dots`) | Progress ring: Taupe track, terracotta arc, "done/planned" in the serif. Beside it one encouraging sentence (streak-aware) and a dot per day, Monday first: **done** = terracotta fill with ✓, **today** = terracotta outline, **planned** = Ash outline, **missed** = dashed Ash outline, rest = plain. Every dot has a spoken label, so colour is never the only clue. |
| **Consistency** (`.consistency`) | On the client's **Progress** tab (under their goals, above their lifts). Three Parchment number tiles (weeks in a row, best streak, workouts in 12 weeks) in the serif, the **Hatch Rexy** row, then 12 weekly bars: terracotta when every planned workout was done, Ash when some were, and a dashed outline showing what was planned. Weeks with nothing planned, and **rest weeks** the trainer has marked (labelled "Rest"), pause a streak instead of breaking it. |
| **Hatch Rexy** (`.rexy-row`, replaces the old streak seals) | Streak milestones grow Rexy, the owner's dinosaur: **Egg** (2 weeks in a row), **Wobbly egg** (4), **Hatchling** (8), **Little Rexy** (12), **Rexy** (16, fist pump), **Lifter Rexy** (26, with his barbell) and **Rexy Royalty** (52, barbell and crown). Seven columns: each unlocked stage shows its picture, name in terracotta and "8 wks"; locked ones are a faded dashed egg with "?". Earned from the best streak ever, so **Rexy never shrinks**. A line below says how many weeks until he grows next. Pictures live in `img/rexy/` (`draw.py` draws the egg-to-Little-Rexy stages; the rest are the owner's artwork). |
| **Rexy pop-up** (`.rexy-pop`, `.celebrate`) | Rexy cheers big moments in a dialog: his picture stamping in (`--motion-stamp`), a big serif title in his voice and one or two lines, then **Keep it going**. Shown for: a finished week (the first time; "Rexy grew: Hatchling!" when a stage unlocks), **new PBs** ("New PB! Back squat: 5RM 85 kg") and **workout milestones** (1st, 10th, 25th, 50th…). An ordinary finished workout gets a toast in his voice instead. **His voice** is fun and a bit silly, not dinosaur-y: "T-rexcellent work!", "Daymmmnnnnn queen!", "Stronger than yesterday. Obsessed.", "Rexy's tiny arms could never." Lines live in `REXY_PB`, `REXY_WEEK` and `REXY_DONE` in app.js. When the week is done, the streak circle on Home still turns terracotta. |
| **Trainer streak card** (`.streak-card`) | Top of a client's Workouts tab: the streak in the serif ("4 weeks in a row · best 4"), a mono badge when Rexy just grew, the Rexy row, and **Send a high five** (opens an editable message for their chat, prefixed with 🙌). A **Rest weeks** fold lists 4 weeks ahead to 7 weeks back, each with **Make rest week** / **Undo**. |
| **Win** (`.win`) | A Team wins post: Aged Paper card. On the left a 40px circle with the first initial in the serif (terracotta outline on Parchment; **filled terracotta for the trainer's shout-outs**). Eyebrow "Personal best · date" (or Rexy grew, Program finished, Milestone, Shout-out), then "**Amy** hit a new 5RM: Back squat 85 kg" (name semibold). Below, the reaction pills and, for the poster or the trainer, a ghost **Remove**. |
| **Reaction** (`.react`) | Pill button, 40px tall, Taupe outline on Parchment: emoji plus a semibold count when above 0. Your own reaction: 1.5px terracotta outline with terracotta count (`aria-pressed`). Disabled for clients who aren't sharing (hover text explains why). |
| **Team wins question** (`.wins-ask`) | Shown once over Home to clients who haven't answered yet (not on a day Rexy celebrates): eyebrow "Team wins", "You’re in Team wins!", one line, what's shared and **never shared**, then a block primary **Sounds good** and a block ghost **Leave me out**. Closing it keeps them in. Nothing of theirs posts until they've seen it. Clients the trainer ticked **Leave out of Team wins** for (Edit client) never get it and see no Team wins anywhere. |
| **Added by clients** (`.ex-requests`) | Top of the trainer's Exercise library when clients have typed in exercises that aren't in it: a card with eyebrow "Added by clients (n)", one muted line, then a row per name (name semibold; who and when, muted) with small **Add to library** (primary), **Same as…** and ghost **Ignore**. The sidebar link then reads "2 new exercises to check". In the client's exercise picker, a typed name that isn't in the library shows a small **+ Add “name”** button with a muted line saying the trainer will check it. |
| **Also add for** (workout editor) | New workouts only: a row of toggle chips with the trainer's other clients under the date. Each picked client gets their own copy of the workout (same draft or published state), for clients who train together. |
| **Join card** (`.join-card`) | On Team wins for clients not sharing (they said no): eyebrow "Share your wins?", what's shared and what's **never shared** spelled out, then a block **Share my wins** button. Sharing clients see a single line instead: "You're sharing your wins as Amy" with a ghost **Stop sharing**. |
| **Rest timer** (`.rest-bar`) | A slim pill pinned to the bottom of the workout page, just above the page bar, **always visible**: "REST TIMER", − / time / +, and **Start rest**. It never starts by itself (clients found that confusing); entering a set's reps just sets it to that exercise's rest, and the Rest buttons in the set table start it straight away. Running: terracotta outline and time, with +15s and Stop. Short pips at 3, 2 and 1 seconds to go, then on finish a brief terracotta fill ("Rest over · Go!"), three loud high-low double beeps (square wave through a compressor, so clients hear it over their music) and a vibration. |
| **Client page bar** (`.bottom-nav`) | The client's five pages (Home, Calendar, Program, Progress, Chat) sit in a bar fixed to the bottom of the screen on every client page, including a workout: an outlined icon over a small semibold label, Graphite, with the current page in terracotta. A terracotta dot on Home means a new notice. Parchment with a hairline on top; on wide screens the buttons stay within the reading width. Leaving a workout this way keeps what was entered. |
| **Workout page** (`.workout-page`) | Modelled on ROCC's logging screen: a tidy table rather than big cards. Back and **Rest timer** on one line, the date, title and notes, a **progress line** ("3 of 13 done" with a thin terracotta bar), then the workout as **separate Aged Paper cards, one per part** (each exercise on its own, each superset, the warm-up), with a 24px gap of Parchment page between them and a Taupe hairline round each, so it's obvious what is done alone and what is done together. Superset cards have a full 1.5px terracotta outline as well as the bar down the left, and their heading names them ("SUPERSET E · 3 ROUNDS"), so two supersets in a row never merge. **Warm up** (exercises marked "Warm up") comes first: a terracotta bar down the left, "WARM UP", one line per exercise (bold name, "2 × 10 reps", notes muted), and a single **Warm up done** tick, with nothing to log; it counts as one item in the progress line. Each **exercise** always reads the same way: its picture on the left, then three lines beside it: the label pill (1, 2… or A, B1, B2) and the **name** in semibold Ink (tap for its history); what to do ("4 × 6-8" in mono, the weight in terracotta); then the trainer's notes in **terracotta italics**. A small "How to ›" link opens cues and the demo video when the library has them. Progress ("2/4", then ✓) sits on the right. Then the **set table**: # · **Last** (that set last time, "8 × 62.5kg") · Reps · kg · **Rest** ("60s", a small outlined button that starts the timer; in a superset only on the last exercise) (· plates button), with 40px boxes (`--radius-nav` corners). Exercises with no weight have no kg column; timed ones say Time. A dashed **+ Add set** button closes it. **Supersets** have the same terracotta left bar, "SUPERSET · 3 ROUNDS" and "Do these back to back, then rest 60 sec." at the top, dashed lines between their exercises, and Round instead of Set. The **rest timer** is always pinned at the bottom (see Rest timer). **Own workouts**: clients can add their own ("+ Add my own workout" on Home and Program): a dialog with what it was, the date and an exercise list (picture, name, Sets, Reps). Exercises are only ever **picked from the library** with the **exercise picker** (a dialog: search box, then a scrolling list of pictures and names; no free typing, so history and weights line up). Then straight into this page to log it. On their own workouts they also get "Edit workout", "Delete this workout", and a dashed "+ Add an exercise" that opens the picker and adds the exercise straight onto the workout. The trainer sees "Added by Lily" on it and "did an extra workout" in the feed. |
| **Last time under a set** (`.set-prev`) | Under each set row, starting under the kg box: "Last time: 62.5 kg × 8" in Graphite, small. Extra sets from last time are listed after the final row. |
| **Lift history** (`.lift-history`) | Wide dialog over the workout page (entries are kept): eyebrow "Your history", the lift's name, three number tiles (heaviest, best estimated 1RM, workouts logged), **Rep maxes**, then **Every set** grouped by date, newest first, with a mono "Best" badge on the strongest set. Opens scrolled to the top. |
| **Workout notes** (`.workout-notes`) | Notes stay plain text unless they hold a plan. Lines like "Week 3: 2 min run, 2 min walk × 6" (or "Weeks 5-6: …") become a **week plan** (`.week-plan`): a bordered list, one row per week, the week in semibold Ink and what to do beside it. The client's current week gets an Accent Wash background, semibold text and a mono **This week** badge. Lines starting "- " become a bulleted tip list. Use this for run plans and anything that changes week to week, so the client never has to work out which line is theirs. |
| **Workout effort** (`.effort-card`) | Card near the end of the workout page: eyebrow "Workout effort", the question in semibold, then ten equal pill buttons 1–10 in one row (Ash outline; chosen: terracotta fill). A muted line below explains the scale or names the choice ("7/10 · Hard"). Optional; tap again to clear. The trainer sees "Effort 7/10" in the client's notes on the workout card. |
| **Plate calculator** (`.plates`) | Opens in a dialog ("Loading 72.5 kg") when a client taps the bar button on a set, using that set's weight (or the plan). No 25 kg plates for now (most clients train at Revo, which has none; set in `PLATES_KG` in `config.js`). Inside: a Parchment panel with a "Plates" eyebrow, the drawing and list, then a small muted tick box "Using a 15 kg bar" at the bottom (unticked = the 20 kg bar; remembered on the phone). The bar choice is a detail, never a pair of big buttons, then **the drawing on the left and a list on the right** (side by side, also on phones). The list starts with the total in the serif ("65 kg"), then one line each, heaviest first: "20 kg bar" (semibold), "1 × 20 kg plate", "1 × 2.5 kg plate". The drawing shows **one side of the bar to scale** (captioned "One side shown. Make sure both sides are the same.", so the list doesn't repeat "each side"): 10–25 kg bumper plates all 450 mm tall and differing only in thickness, change plates (5 kg and lighter) smaller, a 415 mm sleeve on the 20 kg bar and 320 mm on the 15 kg bar. Plate thickness is exaggerated slightly so the numbers fit. Plates are drawn in the **standard gym colours** (`--plate-25` … `--plate-1-25`; see Colour rule 3), each with a Charcoal outline so the pale ones stand out on Parchment. **Each plate has its weight printed on it**, running up the plate in bold: Parchment writing on red, blue and green plates, Ink writing on yellow, white and silver ones (all at least 5.4 : 1 contrast). Colour is never the only clue: the number is always on the plate. The list beside it always gives the answer in words too. |
| **Draft workout card** (`.workout.draft`) | Trainer only. Parchment with a 1.5px **dashed** Taupe outline, a mono "Draft · not visible to …" badge, and **Publish** as its primary button in place of "Mark as done". Dashed outlines are reserved for drafts and estimates. |
| **Eyebrow** (`h3`, `.eyebrow`) | All caps, Sans 600 12px, Terracotta Text, 8–12px above what it introduces. |
| **Goals box** (`.goals`) | Aged Paper panel with an eyebrow label. Used for the client's goals and the trainer's private injuries reminder on the Workouts tab. |
| **Callout** (`.callout`) | Parchment with a Taupe outline: an eyebrow, one sentence and one small primary button. Used for "No account yet". |
| **Private vs visible cards** | Private trainer content (consult notes) sits on an Aged Paper `.card` with a "Private · only you see this" eyebrow. Content the client will see sits on a Parchment `.shared-card` with a Taupe outline and a "Visible to …" eyebrow. Never style them alike. |
| **Autosave status** | Small Graphite text, top right of the card it belongs to: "Editing…", "Saving…", "Saved 9:50 AM" or "Not saved". |
| **Badge** (`.badge`) | Mono 11px all caps, Taupe pill outline, Terracotta Text. Up to about four words. |
| **Tabs** (`.tabs`) | Sans 600, Graphite. The active tab is Ink with a 2px terracotta underline, on a Taupe hairline. |
| **Client list item** | 12px radius. On hover or when selected: an Aged Paper wash, and the selected name turns Terracotta Text. |
| **Dialog** | Parchment, 24px radius, `--shadow-xl`, serif title. Cancel (ghost) sits beside Save (primary). |
| **Chat** | A Parchment window with a Taupe outline. Your bubbles are Ink with Parchment text, on the right; theirs are Aged Paper, on the left. Each has a timestamp. |
| **Toast** (`.toast`) | Ink pill, Parchment text, `--shadow-xl`. Short confirmations only; they disappear by themselves. |
| **Inline list** (future) | Items separated by a terracotta "·" with 16px either side, wrapping with an 8px row gap. |
| **Charts** (future) | Terracotta bars with square 2px corners, 1px Taupe axes, Graphite 12px labels, no grid background. |

New components must reuse existing tokens. If a new one is genuinely needed, add it to this table and to `styleguide.html`.

## 8. Imagery and icons

1. **Photography** (if added): warm-toned, human and in motion, such as golden-hour runs or outdoor training. When text sits on a photo, add a dark warm overlay (about 60%) so the headline stays readable. Photos inside the page use the 24px radius.
2. **No stock-model gloss and no product screenshots.** Small in-card UI previews are fine.
3. **Icons are outlined**, with a 1.5–2px stroke in Ink or terracotta. Never filled, never multicolour. The set lives in `ICONS` in `app.js` (calendar, clock, megaphone, trophy, chart, dumbbell, person): add new ones there in the same 24-unit, rounded-line style. On Home each section heading has its icon in a 40px Aged Paper circle; Coming up rows show a dumbbell (workout) or person (session, on a Camel circle). **Owner-approved exception:** the four reaction emoji in Team wins (🙌 🔥 💪 👏), and only there. They are content people send each other, not interface icons.
4. Images that carry meaning have alt text. Decorative ones have `alt=""`.

## 9. Accessibility (non-negotiable)

1. Every tap target is at least `--control-height-sm` (40px). Main buttons and inputs are `--control-height` (48px).
2. Keyboard focus is always visible: a terracotta outline plus a soft ring. Never remove it.
3. Every input has a visible label. Placeholders show examples; they don't replace labels.
4. The contrast rules in section 3 apply to every colour pairing.
5. Animation stays subtle (`--motion-fast`) and turns off when the device asks for reduced motion. **The one exception is Rexy stamping in** (`--motion-stamp`) on his pop-ups, a celebratory moment; it also turns off for reduced motion.

**Exercise pictures** (`icons/exercises/`, the owner's own set): warm ink figures with a little bun, terracotta for the thing that moves, beige equipment, on a soft peach circle, 48×48. Shown at 40px beside the exercise name on the workout page and in the exercise library, and smaller in the warm-up list. Their colours are fixed in the files (see `icons/exercises/README.md`). Add new ones in the same style and list them in `icons.json`.

**Rexy keeps his own colours** (red outline, pink shading, light blue): an owner-approved exception to the single-accent rule, like the plate colours. He only appears for celebrations and the Hatch Rexy row, so he always reads as special.

## 10. Brand colour outside the tokens

These files can't read `design-tokens.css`. Update them by hand if the palette changes:

- `icon.svg`: the sun and rays (`#b05a36`, Terracotta Seal) and the barbell (`#2a2b2f`, Ink).
- `icons/*.png`: the phone home-screen icons, the same sunrise on Aged Paper (`#f5eee1`). Remake them from `icon.svg` if it changes.
- `index.html`: `<meta name="theme-color" content="#fef9ef">`, which colours the browser bar on phones.
- `manifest.webmanifest`: `theme_color` and `background_color` (both Parchment).

## 11. Rules for anyone changing the code

1. **No raw values in `styles.css`.** Colours, font sizes, spacing, radii, shadows and widths must come from `var(--…)` tokens. The only exceptions are the `760px` breakpoint, percentages, viewport units and opacity.
2. **`styles.css` uses role tokens** (`--color-accent`), not palette tokens (`--color-terracotta-seal`).
3. **No inline styles in `app.js`.** Use classes from `styles.css`.
4. Need a new value? Add a token to `design-tokens.css` with a comment saying what it's for, and mention it in this document.
5. New or changed components get added to `styleguide.html`.
6. Check every visual change at phone width (390px) and desktop width before committing.
7. Don't change the brand choices in section 1 without the owner's say-so.
