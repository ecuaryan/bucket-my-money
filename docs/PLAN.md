# Plan — product & implementation spec

**Status:** Built: foundation (migration `115`), the Plan tab, the link to
Auto-bucket (migrations `116`, `117`), drag to reorder lines, hardening (`118`)
household Notes (`119`) and **Drafts** (`133`, § Drafts).

**One vocabulary:** customers see **Plan**; Postgres, RPCs, TypeScript and tests
use **`plan_*`**.

**Related:** [AUTO_ORGANIZE.md](./AUTO_ORGANIZE.md), [CONTEXT.md](../CONTEXT.md),
[BRAND.md](./BRAND.md).

---

## Why

A zero-based plan for the household's pay: every dollar of income gets a job
until **Unplanned** reaches $0. It's the household's agreement with itself about
money, made ahead of time, so partners are intentional, on the same page, and
spared frustration. It is **not** spending tracking; buckets and History already
do that.

**Unplanned vs Unbucketed.** Unbucketed is real money that isn't in a bucket.
Unplanned is income the plan hasn't given a job yet. The two names are
deliberately different words.

Partners review the plan together, each on their own phone, and agree out loud.
No approval flow is needed, but **live sync between phones is essential**. A
bigger change (a raise, a rebalance) is worked out as a **draft** first: one
partner proposes numbers, the other looks them over and tweaks, and either
applies them (§ Drafts).

### How households use a plan like this (the behavior to preserve)

- **A contract.** Partners treat the plan as an agreement between themselves
  and their money. Clear rules for spending and saving keep them intentional
  and avoid frustration.
- **Changed when life changes:** a new job, a raise, a new bill, a rate change.
  They adjust numbers together until nothing is unplanned. If one partner
  tweaks something alone, the other one checks it.
- **New job = wait for a stub.** After a pay change, people wait for the first
  one or two paychecks, then copy the real tax and benefit deductions in.
- **A survivor's map.** If one partner can't handle the money (death, illness),
  the plan tells the other one what pays itself, what goes out by bill pay, and
  what has to be paid by hand. That's why **Paid by** and line notes exist.
- **Only real lines.** Spreadsheet users leave unused rows at $0 because adding
  and removing rows is a pain. Plan makes both easy, so people keep only lines
  they use. ($0 is still allowed, for example a starter line not filled in yet.)
- **Spreadsheets feed Auto-bucket by hand.** A "should match the buckets total"
  check keeps a spreadsheet and an Auto-bucket rule in agreement. Linking
  replaces that check.
- **The many views are for insight**, such as the monthly cost of something
  paid yearly, not only for the math.
- **Paydays often land early.** Deposits can arrive a day or two before the
  official payday, and households differ on whether Auto-bucket should run on
  the early deposit or the official date. That's why run days stay on the rule.

## Who

| Role   | Plan tab | Edit |
| ------ | -------- | ---- |
| Admin  | Always   | Yes  |
| Shared | Once the plan has at least one line (like Auto-bucket, which appears once a rule exists), or right away with the `gift_budgets` flag; an empty plan then shows only gift budgets | Not directly: the plan itself is view only, on purpose, so nothing changes by accident. Numbers change **through a draft**, which they can start, edit, apply or discard (§ Drafts). Lines, names, order and buckets stay admin-only (gift budgets excepted, see [GIFT_BUDGETS.md](./GIFT_BUDGETS.md)) |
| Child  | Never    | No. Blocked in RLS, since the plan shows household income |

Kids don't need a Plan. Their buckets plus their own Auto-bucket rules already
cover one allowance split across a few buckets.

## Where

A tab on the Buckets page, ordered **Buckets · Plan · Auto-bucket · Bank**,
URL tab key `plan`. Buckets stays the main feature, and Plan sits right before
the Auto-bucket rule it feeds.

**Tab icons stay.** `SegmentedTabs` currently drops icons once there are more
than three tabs. Change it to **stack the icon above the label** instead
(icon-over-label, smaller label), so four tabs fit at 375px and keep their
icons. With three or fewer tabs it keeps today's icon-beside-label layout. The
change is in the shared component, so any four-tab bar gets it, including a
kid's Buckets · Auto-bucket · Bank · Bitcoin. Plan needs a `SegmentedTabIcons`
entry (a list/document icon). Update `SegmentedTabs.test.tsx` for the stacked
layout.

---

## The table

A spreadsheet-like table. **Line names are pinned on the left** and the numbers
scroll horizontally. **The page does all vertical scrolling**: the table has no
vertical scroll of its own (a scroll box inside a scrolling page eats the first
swipe on a phone). **The column header and Unplanned pin under the app bar**
(`.sticky-below-header`, like History's dates). They sit in their own sideways
scroller, kept in step with the body's, and the table rounds its corners with
`overflow: clip`, which doesn't create a scroll box that would stop the pinning.
**The section being read pins its header under them** (Income, Withheld,
Bills or Buckets, with its subtotal, **+** and ⚡). The body's sideways scroller
can't pin to the page, so each section header has a copy laid over the body
(`data-pinned-section`, hidden from screen readers and Tab), natively sticky
(`.sticky-below-plan-head`, under `--plan-head-h`) inside a box that runs from
its header to the next one's (after Buckets, the section's end). The browser
pins it and lets the next header push it up under Unplanned px for px, with
the scroll itself: script driving it a frame behind the scroll showed as jank
on phones. Script only places the boxes when sizes change (a ResizeObserver,
before paint), lets touches through a copy that isn't pinned (it sits exactly
over its real header), and keeps every sideways scroller in step.
On screens 640px and wider, the table breaks out of the app's narrow column:
it sizes to its columns (all six fit at about 810px), centered, never wider
than the window. The rest of the page stays narrow.

### Columns

**Weekly · Every 2 weeks · Twice a month · Monthly · Yearly · %**

- Periods per year: 52 · 26 · 24 · 12 · 1. % is the share of total gross income.
- These labels are Plan's own. They avoid "bi-weekly" and "bi-monthly", which
  readers confuse. The add-line **Per** picker uses the same words.
- **View** button (the table's top-left corner) opens one sheet with:
  - **Compact** (off by default): smaller type and narrower columns, so about
    four columns fit on a phone instead of two. It stands in for pinch-zoom,
    which the app disables app-wide. Rows keep their 44px touch height.
  - **Largest first** (off by default): shows where the paycheck goes. Income
    keeps its section; every other line (Withheld, Bills, Buckets) shows in
    one list by yearly amount, biggest first (ties keep the saved order), with
    no section headers and no Take-home row. View only: the saved order is
    untouched, and turning it off brings the sections back. While it's on,
    grips, the line sheet's Move up / Move down, and the + on every section
    but Income are gone. While a cell is open or a finger is on the table the order
    holds still, so a row never moves under a tap; 400ms after, it settles and
    a line that moved slides to its place (opaque while sliding), glows, and
    scrolls into view if it landed off screen. Undo works the same way.
  - **Column switches** (`SwitchToggle`, like Compact), all on by default. At least one column must stay
    visible. Hiding the input's column or the ⚡ column only hides it: the line
    stays editable from any visible column.
- **Edit pill** (admins, once the plan has a line): a small pill with its own
  spot just under the table. It's natively sticky (`position: sticky`) to just
  above the bottom nav, so it floats over the table while the table runs past
  the screen, and rests in its spot at the table's end, never over the Notes.
  Its left edge never moves: it sits in a centered slot as wide as its widest
  usual state (an open draft with undo/redo, or a total), so what it gains or
  loses (undo/redo, a total, the draft's count, which keeps room for two
  digits) grows to the right and nothing slides out from under a tap. On a
  phone that's near the left edge, clear of Peek's corner. It hides while a sheet or a cell is open, keeping its spot
  so nothing below moves. Left to right:
  - **Lock editing** (off by default): the plan reads exactly as a shared
    member sees it (no **+**, no editable cells, read-only line sheets), so
    numbers can't be changed by accident. The household **Notes** under the
    plan stay editable. Locked, the pill is just the lock (and a running total, below). It's per device,
    stored with the View settings, and it doesn't apply to the empty plan's
    first **Add income**.
  - **Add up (read-only):** while locked, and always for a shared member,
    tapping a money cell adds it to a running total; tapping it again takes it
    out. Any cells, any lines, any columns: it adds whatever you tap (to price
    out combinations of bills). Tapped cells glow emerald (`aria-pressed`) and
    the pill shows **3 selected · $1,850.00** and **✕** (Clear total) beside the
    lock, which says why a tap adds instead of editing. A shared member, who has
    no lock, sees the pill only while there's a total; its spot is always kept,
    so the Notes below never move. The total is read from
    the lines each render (`planSumTotal`), so it follows a number changed on
    another phone and drops a deleted line or a hidden column; it's masked with
    Hide amounts, and while Peek shows, the pill always rests above it (like
    History's bar), so it never hops up when it widens. Unlocking clears it. A **%** cell doesn't add up: tapping
    one (or a line's name) while locked shows the small hint ("Editing is
    locked. Tap the lock to unlock.", a `TapHint`, like Peek's), which floats
    over the table and goes away after a few seconds, on the next tap, or on
    scroll.
  - **Undo / Redo**: step back and forward through the numbers typed into cells
    (a unit switch counts; adds, deletes, moves and renames go
    through their own sheets and aren't in it). Each step saves through
    `set_plan_line_amount` like a typed number, one save at a time (quick taps
    land in order; the plan reloads once the last is done). The changed line
    glows and scrolls into view if it's off screen, and a screen reader hears
    "Undid Groceries". A step whose line no longer shows the value it left (the
    other person changed it, or the line is gone) is skipped, so undo never
    overwrites someone else's edit, and the buttons are on only when a tap would
    change something. A save that fails puts its step back. A new typed number
    clears Redo. Like undo in a Google Sheet, the history is the person's own,
    in memory only: it lasts while the app is open (moving to History and back
    keeps it) and a reload or closing the app starts fresh. Logic in
    `src/lib/planUndo.ts`.
- View settings are a **per-person, per-device preference** in `localStorage`
  keyed by member, like Hide amounts (`hideAmountsStorage.ts`). They never
  change the plan, so they don't need a database table.

### One input per line

Each line stores **one typed amount in one unit**, which can be any column. The
admin types into whichever column fits: a bill under Monthly, a paycheck
deduction under Twice a month, charitable giving as 10 under %.

- The input value is brighter text than the calculated ones, with no box or
  underline: every cell is editable for admins, so marking cells adds clutter,
  but which value was typed still matters (a % line follows income; a dollar
  line doesn't). An open cell uses the app's standard input style.
- Tapping a calculated cell turns it into a focused input with its value
  selected, but nothing is stored until a new value is typed. Typing makes that
  column the line's input (see Math). Enter or tapping away commits.
- Inputs show a muted **$** prefix (or **%** suffix in the % column), so they
  read as money next to the formatted cells.

### Sections (replacing the color legend a spreadsheet would use)

Each section header shows its subtotal.

| Section      | What                                  | Money                         |
| ------------ | ------------------------------------- | ----------------------------- |
| **Income**   | One or more incomes                   | Gross pay                     |
| **Withheld** | Taxes, insurance, 401(k)              | Never reaches the bank        |
| **Bills**    | Mortgage, utilities, subscriptions, giving… | Stays in Unbucketed and is paid from there |
| **Buckets**  | Each line is one bucket               | Moved by the linked Auto-bucket rule |

Yearly bills paid by hand (auto insurance, cloud storage) are **Buckets**
lines: you save for them each run.

### Order: reads like a paycheck

1. **Unplanned** (pinned): Gross − (Withheld + Bills + Buckets). The goal is
   $0. It's green only when the exact yearly value is 0 (a tiny positive
   remainder also displays as $0.00 but isn't green), and red when negative.
2. **Income** section. Its subtotal *is* Gross, so there's no separate row.
3. **Withheld** section.
4. **Take-home** row: Gross − Withheld.
5. **Bills** section.
6. **Buckets** section.

Each total appears once, and there's no Allocated row (it's Gross − Unplanned).

### First visit and the empty plan

- The plan is **empty** when it has no lines. The empty state is one line,
  "Start your plan with your pay.", with one action, **Add income**. Shared
  members don't see the tab until the plan has a line.
- **Add income** opens a form sheet with Name, Gross amount and **Per**
  (Weekly / Every 2 weeks / Twice a month / Monthly / Yearly). **Add** stays
  disabled until Name and amount are filled.
- Adding the first income also adds starter **Withheld** lines at $0 in the
  income's unit: Federal income tax, State income tax, Social Security,
  Medicare, Medical insurance, Dental insurance, Vision insurance and 401(k).
  The bar is "on most pay stubs", so HSA, FSA, local tax, life and disability
  are left for **+**. Starter lines can be deleted.
- After that, each section header's **+** opens the same form sheet for that
  section. Lines outside Income also offer %, and Buckets lines add the bucket
  picker.
- There's deliberately no "start from an existing Auto-bucket rule" import.
  Only households that predate Plan would use it, it saves one round of typing,
  and multiple rules would need a picker.
- Deleting the last income makes Gross $0: % lines become $0 and Unplanned goes
  negative by everything else. Nothing is blocked.

### Lines

- **Fields:** section, amount + unit, sort order. New lines go to the end of
  their section (under **Largest first**, an Income line goes to its place).
- **Reorder (admins):** press a line's grip (the dots left of its name) and
  drag, or long-press the name and drag, within its section: the same gestures
  and hook as the Buckets list (`useRowLongPressReorder`; the page auto-scrolls
  near its edges). Grips show only while editing is unlocked, in sections with
  two or more lines. A tap on the name still opens the line. The line sheet's **Move up** / **Move down** do the same from
  the keyboard or a screen reader. Both save through `reorder_plan_lines`; a
  linked rule's lines follow the new order.
- **Names are the user's own**, income included, 1–40 characters.
  - A Buckets line has **no name of its own**: it shows its bucket's name, and
    renaming it there renames the bucket through the existing bucket rename
    path (same rules: 1–40 characters, unique per owner).
  - Long names wrap to two lines in the pinned column, and that row grows.
    Anything longer ends in "…".
- **Amounts:** 0 or more, up to 2 decimals. Money is capped at the
  `numeric(14,2)` range Auto-bucket uses; % is 0–100. Income lines can't use %,
  and the database enforces it.
- **% lines** are a share of **total gross**. A deduction that's a percentage of
  one earner's pay should be typed as the dollar amount from that earner's stub.
- **Buckets lines** pick a family-pool bucket with one picker whose last option
  is **New bucket** (reuses the create-bucket sheet). Nothing is picked at
  first ("Choose a bucket…"), so Add stays off until a choice is made. One plan
  line per bucket.
  **Deleting a bucket deletes its plan line** (`on delete cascade`). A bucket
  line without a bucket would be meaningless.
- **Paid by** (Bills and Buckets lines, optional): **Autopay**, **Bill pay** or
  **By hand**, shown as a small label under the line name. A Buckets line can
  be By hand too, for example auto insurance paid once a year from its bucket.
- **What's in the bucket.** A Buckets line shows its bucket's balance under its
  name, small and muted, after the Buckets tab's bucket icon (read as "In the
  bucket"). It's the same number as the bucket's row on the Buckets tab: live,
  red below $0, masked by Hide amounts. It's what the bucket holds now, not a
  plan number, so drafts and totals never touch it.
- **Notes.** A thing has one note, never two. A Buckets line shows and edits its
  bucket's existing `notes`. Other lines have their own `notes` (same column
  name as buckets), holding where and how a bill is paid, the website, and
  timing. Shared members can read notes, so **no passwords**. Make the field
  label say "Note", and keep secrets out of examples. A small icon after the
  name marks lines with a note.
- **Tapping a line's name** opens its sheet. For admins it's titled **Edit
  line**, with Name (Bucket name on bucket lines), Paid by, Note, **Save** and
  **Delete line**. Changes apply on Save, like `BucketNotesSheet`. Shared
  members get a read-only sheet titled with the line's name, showing Paid by
  and the note.
- **Delete line** confirms with `ConfirmSheet`: "Delete <name>?" plus one
  sentence. On a bucket line: "The bucket and its money stay." On other lines:
  "It comes off the plan."
- **Remote changes flash.** When the *other* person changes a line, its row
  glows emerald and fades over about 1.5s (no animation under reduced motion).
  Your own edits don't flash. The client tracks glowing row ids from realtime
  events.
- **Concurrent edits:** every plan RPC locks the `plans` row (`for update`), so
  syncs run one after another. The last write wins per line, but **leaving an
  open cell without typing never writes**: the client compares with the text
  the cell opened with, so it can't undo the other person's change. Reorders
  from one device save one after another and reload once at the end.
- **Sync vs a running rule:** an Auto-bucket run already locks its
  `auto_organizes` row. The sync takes the same lock before rewriting lines, so
  a run sees either all old or all new lines, never half. **Lock order is always
  `plans` → `auto_organizes`** in every function (plan RPCs, `save_auto_organize`,
  `delete_bucket`), so they can't deadlock. Paths that change a bucket lock it
  first (bucket → plans), as `delete_bucket` does.
- **Race hardening (migration `118`):** the rule-line guard waits on the rule
  row (`for share`) so a write can't slip in while the rule is being linked,
  and the "bucket became personal" trigger takes the plan lock first, so a
  bucket made personal mid-add still leaves the plan. Bucket notes cap at
  10,000 characters (`buckets_notes_length`, `not valid` so old rows never
  block a deploy); plan line notes cap at 2,000.

### Accessibility

- The table uses real table semantics (`role="table"`, `row`, `columnheader`,
  `rowheader`, `cell`, or a native `<table>` if sticky layout allows), so a
  screen reader announces "Grocery, Monthly, $866.66".
- Inputs are labeled "<line>, <column>". Section **+** buttons are labeled "Add
  line to <section>". The ⚡ header is a button labeled with the rule's name.
- Tap targets are at least 44px. Focus is visible (emerald outline). Enter
  commits, and Escape cancels an edit.
- Colors that carry meaning (red or green Unplanned) are paired with the number
  and sign, never color alone.

### Math

- **No floating point.** JavaScript numbers can't hold most cent values exactly
  (0.1 + 0.2 ≠ 0.3), so Plan math uses integers only:
  - Money is stored as **integer cents** (`amount_cents`) and percentages as
    **integer basis points** (`percent_bp`, 10% = 1000).
  - Everything converts to one exact integer unit, **ten-thousandths of a cent
    per year**: a money line is `amount_cents × periods(unit) × 10000`, and a %
    line is `gross_yearly_cents × percent_bp`. Sums and Unplanned are exact
    integer adds.
  - Divide **once, at the end**, with a **true floor** helper (`floorDiv` in
    TypeScript, `plan_floor_div()` in SQL). The built-in `BigInt /` and
    Postgres `div()` truncate toward zero, which is wrong for negatives.
  - TypeScript uses `BigInt`. SQL uses `bigint`/`numeric`.
- **Always floor**, negatives too. An over-allocation shows its full amount
  (−$12.346 shows −$12.35), and a positive remainder never overstates what's
  free.
- **Subtotals.** A section subtotal is the floor of the exact sum. The one
  exception is the column that feeds the linked rule: there, the Buckets
  subtotal is the **sum of the floored per-run line amounts**, which is exactly
  what the rule moves. That keeps "shown = moved" true to the cent.
- **One formula, two places.** Per-run amounts are computed in SQL (the sync)
  and in TypeScript (the display). Shared test vectors run in both
  `src/**/*.test.ts` and `tests/db/`.
- **Why round down:** Auto-bucket moves whole cents, so a converted amount
  like $47 every 2 weeks becomes $50.9166 per twice-monthly run and must round.
  Rounding down never moves more than planned. The leftover fraction of a cent
  stays in Unbucketed, a few dollars a year at most. Carrying remainders between
  runs was rejected: it adds complexity to save pennies and makes amounts vary
  from run to run.
- **Hide amounts:** every Plan number, % included, respects Hide amounts and the
  Peek FAB.

---

## Drafts

A **draft** is a proposed set of numbers laid over the plan. It's how a
household reworks the plan together without touching it: one partner adjusts
numbers until Unplanned is $0, the other looks it over (and tweaks it), and
either one **applies** it. Until then, the plan, and the Auto-bucket rule it
feeds, stay exactly as they were. The spreadsheet habit it replaces: "here are
my proposed changes, are you OK with them?", then making them for real.

Agreement stays out loud, like the rest of the plan: there's no sign-off, and
either adult can apply.

### What a draft holds

- **Numbers only:** each changed line's amount and unit (a typed number in any
  column, a unit switch included). Everything else (adding or deleting lines,
  names, notes, Paid by, order, buckets, the Auto-bucket link) works exactly as
  today, straight on the plan, and stays admin-only.
  - A new line starts at $0 on the plan, as today; its number then goes in the
    draft like any other.
  - To drop a bill in a draft, set it to $0; delete the line once applied.
- **One draft per household**, shared by both adults and live on both phones.
- A line's draft number that equals the plan's number isn't a change: typing a
  line back to what the plan has takes it out of the draft.

### Who

| Role   | Draft |
| ------ | ----- |
| Admin  | Start, edit, apply, discard |
| Shared | Start, edit, apply, discard. This is the only way a shared member changes the plan's numbers |
| Child  | Never (RLS, like the plan) |

A shared member who'd rather not risk changing anything still can't by
accident: nothing in a draft touches the plan until Apply, and Apply only
appears on the review screen, with every change in front of them.

### Starting and seeing a draft

- **Draft** is a button in the edit pill, beside the lock. A shared member,
  whose pill today shows only a running total, gets the pill whenever the plan
  has a line, with **Draft** in it.
- Starting one is immediate (no sheet) and shows on both phones. While a draft
  is open, **the table is the draft for everyone in the household**: one mode,
  never a per-person toggle, so neither partner wonders which numbers they're
  looking at.
- **Draft color is sky blue**, used nowhere else on the plan table, so it
  means one thing there: "proposed." Existing colors keep their meaning: emerald (tapped to add
  up, a remote change's glow, Unplanned at $0), red (Unplanned below $0),
  amber (the lock).
  - The table gets a thin sky ring.
  - The pill's Draft button becomes **Draft · 3 changes** in sky (a count,
    so it's never stale-looking at 0: **Draft · No changes**). The count is
    every line with a changed number: the lines typed into the draft, plus %
    lines whose amount follows a drafted income.
- **Both numbers at once, no tapping.** A cell whose value the draft changes
  shows the draft number in sky with the plan's number under it, smaller,
  muted and struck through. Unchanged cells look exactly as they do today.
  - It's per cell, in every column, % included: a changed income changes every
    % line and the % column, and those cells show both numbers too.
  - Section subtotals, Take-home and Unplanned do the same. Unplanned keeps its
    own colors (green at exactly $0, red below), since they say whether the
    plan balances; its old value sits under it like the rest.
  - A row keeps its 44px height: the two numbers stack inside it (in Compact
    too).
- Everything else reads from the draft's numbers: Unplanned, subtotals, the ⚡
  column, **Largest first**, and **Add up** totals.

### Editing a draft

- The same cells, the same input, the same rules (§ One input per line). The
  only difference is where a number saves: to the draft
  (`set_plan_draft_amount`), never the plan.
- **Who can type:** in a draft, a shared member's cells open just like an
  admin's. The **lock** works in a draft for everyone (a shared member gets it
  too, while a draft is open): locked, taps add up instead of editing.
- **Undo / Redo** work the same, through `planUndo.ts`, with a separate history
  for the draft: steps typed into the draft never undo onto the plan, and the
  draft's history ends when the draft does.
- **The other phone's edits glow** emerald, as on the plan.
- A cell opened in a draft saves to a draft, even if the other phone applied
  or discarded it meanwhile (the number starts a new one); it never reaches
  the plan. Apply and Discard wait for numbers still saving.
- The draft's Undo history belongs to that draft (by when it started), so
  coming back to the tab after a draft ended elsewhere never undoes an applied
  change.
- An admin's structural edits during a draft (add a line, delete one, rename)
  go to the plan as usual. Deleting a line drops its draft change with it.

### Review: the compare sheet

Tapping **Draft · 3 changes** opens a sheet (`SheetHeader`, title **Draft**)
that shows the plan and the draft side by side:

- **Columns:** **Current**, **Draft**, **Change** (signed: +$100.00,
  −$50.00), under each line's name (a name line, then the three numbers, so
  the widest Yearly amounts fit a phone), for one period at a time, picked with the same chips and labels as
  the table (Weekly … Yearly). It opens on the ⚡ linked column when there is
  one, else Monthly, and remembers the choice per device with the View
  settings.
- **Rows:** **Unplanned** first, then every changed line in plan order. A line
  whose draft number equals its plan number again (the other person typed it
  back, or the plan caught up) drops off on its own.
- **Draft numbers are sky** here too; Current is plain; Change is plain with
  its sign.
- **Hide amounts** masks it all, like every Plan number.
- **Actions:** **Apply changes** (the sheet's one primary button) and
  **Discard**. A draft with no changes shows only **Discard**, which needs no
  confirm then (it loses nothing).

### Apply and discard

- **Apply changes** writes every change to the plan at once
  (`apply_plan_draft`), so the plan is never half-updated, re-syncs the linked
  Auto-bucket rule once, and ends the draft for both phones. Toast: **Plan
  updated**.
- **What you saw is what applies.** The sheet sends the changes it showed
  (each line's current and draft numbers). If anything moved since (the other
  phone typed into the draft, or a plan number changed), nothing is written and
  the sheet says **The draft changed. Check it and apply again.** It's already
  showing the new numbers by then (realtime), so checking is one look.
- **Discard** (with changes) confirms with `ConfirmSheet`: **Discard the
  draft?** / **Its 3 changes are lost.** The plan is untouched either way.

### Data and security

- `plans.draft_started_at timestamptz` (null when there's no draft). A draft
  with no changes still exists, so both phones show it.
- `plan_draft_lines` (migration `133`): `line_id` (primary key; `(line_id,
  plan_id)` references `plan_lines` `on delete cascade`, so a draft row always
  belongs to its line's plan), `family_id`, `plan_id` (`(plan_id, family_id)`
  references `plans`), `unit`, `amount_cents` *or* `percent_bp` (exactly one,
  the same checks as `plan_lines`), `updated_at`. At most 300 rows per
  household (`_enforce_row_limit`, migration `120`), like the plan's lines.
- **Same number** (`_plan_same_amount`, mirrored by `samePlanAmount`): the
  same %, or money with the same yearly amount, whatever the unit. $100 a
  month and $1,200 a year are the same number; a draft row equal to the plan
  is deleted.
- **RPCs** (SECURITY DEFINER, admin or shared, never child, through a new
  `_plan_adult_family()` beside `_plan_admin_family()`; all take the plan lock
  first, like every plan RPC):
  - `start_plan_draft()`: no-op if one is open.
  - `set_plan_draft_amount(line, unit, cents | bp)`: validates with
    `_plan_check_amount`; deletes the row when it equals the plan's number.
    Starts the draft if none is open (the other phone may have just discarded
    it).
  - `discard_plan_draft()`.
  - `set_plan_line_amount` refuses while a draft is open (`55000`,
    `PlanDraftOpenError`): the plan's numbers change only by applying. A
    phone that hadn't heard of the draft yet saves the number to it instead.
  - `apply_plan_draft(p_changes jsonb)`: checks `p_changes` matches the draft
    rows and the plan's current numbers exactly (both ways: nothing missing,
    nothing extra), else raises `55000` (`PlanDraftChangedError` in the
    client) and writes nothing; then updates `plan_lines` in one statement
    (one linked-rule sync), deletes the draft rows and clears
    `draft_started_at`.
- **RLS:** select for admin and shared, like `plan_lines`; no direct writes.
  `plan_draft_lines` joins `supabase_realtime` (replica identity full), on the
  Plan tab's existing channel.
- **Export:** draft rows go in `export_household_data`. No privacy page change:
  planned amounts are already listed.

### Code (reuse first)

- **`src/lib/planDraft.ts`** (pure, no React or Supabase):
  `planLinesWithDraft(lines, draft)` returns the lines with draft numbers
  swapped in, so every existing view (table, math, Largest first, Add up)
  runs unchanged on them; `planDraftChanges(lines, draft)` lists the real
  changes (what Apply sends); `planDraftChangedIds` adds the % lines that
  follow a drafted income, for the count; `withDraftAmount` is the optimistic
  local edit. Unit-tested.
- **Data:** `fetchPlanDraft` and the RPC wrappers (`startPlanDraft`,
  `setPlanDraftAmount`, `discardPlanDraft`, `applyPlanDraft`) sit in
  `src/lib/plan.ts` beside the plan's. The review period is
  `PlanViewPrefs.draftPeriod`.
- **Table:** `PlanTable` gets the plan's line values for comparison and draws
  the stacked "was" number in its cell renderer; no second table.
- **Pill:** `PlanEditBar` gains the Draft button (icon only beside a running
  total); **sheet:** `PlanDraftSheet` in `PlanSheets.tsx`, built from
  `SheetHeader`, `ChoiceChips` and `ConfirmSheet`.
- **Copy:** `src/lib/brand/plan.ts`. Sky classes are literal strings in one
  place (`planDraftClasses`), like the gift status tints.

### Tests

- Unit: `planLinesWithDraft`, `planDraftChanges`, `planDraftChangedIds` (unit switches, % lines following
  a drafted income, a draft equal to the plan, a deleted line).
- `tests/db/plan_drafts.test.ts`: shared can start, edit, apply and discard;
  child can't read or write; shared still can't write the plan directly;
  equal-to-plan removes the row; apply is atomic and syncs the linked rule
  once; a stale apply writes nothing; deleting a line drops its draft row;
  household limit.
- e2e: start a draft, change two numbers, see both values in the cells and the
  count, open the compare sheet, apply, and the plan shows the new numbers;
  discard confirms only with changes; a shared member applies a draft.

## Notes

One free-text **Notes** section sits under the table, for what the table can't
hold: what's on autopay and from which account, where the policies and papers
are, the accounts a partner would need to know about. It's the estate-reminder
role a spreadsheet's margin notes play, kept with the plan so the partner who
needs it can read it.

- Same access as the plan (migration `119`): admins write it
  (`set_plan_notes`), shared members read it (RLS on `plans`), kids never see
  it. Stored on `plans.notes`, at most 20,000 characters; blank clears it.
- Shared members see the section only when there's a note. Admins see **Add
  notes** until there is one, then the note with **Edit** (hidden while editing
  is locked).
- Plain text with line breaks, no formatting. Like line notes, it's visible to
  shared members, so **no passwords**.
- It updates live on both phones (realtime on `plans`).
- Households with the `gift_budgets` flag get **Gift budgets** under the Notes
  ([GIFT_BUDGETS.md](./GIFT_BUDGETS.md)).

## Link to Auto-bucket

Auto-bucket stays a **standalone feature**. The link is a convenience: it ends
re-typing amounts into a rule after every plan change.

- The plan links to **one** rule, picked by an admin, or none. Other rules are
  untouched. Unlinking keeps the rule and its current lines as they are.
- **Linking never silently empties a rule** (migration `117`). When the plan
  has no Buckets lines yet, linking copies the rule's lines into the plan as
  Buckets lines in the column that matches its schedule, at their per-run
  amounts. That conversion is exact, so the rule moves the same money as
  before. When the plan already has Buckets lines, they replace the rule's,
  and the confirm says so with counts: "Its 10 buckets will be replaced by
  your plan's 4."
- **Linkable rules:** household (`owner_member_id is null`; never a kid's rule,
  and the SECURITY DEFINER link RPC checks this itself), `auto_organize_kind =
  'organize'`, and a cadence that matches a Plan column:

  | Rule cadence                        | Runs/year | Plan column     |
  | ----------------------------------- | --------- | --------------- |
  | Interval, every 1 week              | 52        | Weekly          |
  | Interval, every 2 weeks             | 26        | Every 2 weeks   |
  | Monthly on 1 day (incl. last day)   | 12        | Monthly         |
  | Monthly on 2 days                   | 24        | Twice a month   |

  Other cadences (every 3+ weeks, every N months, 3+ days a month, Manual only)
  can't be linked, and the rule picker shows them disabled. While a rule is
  linked, its schedule picker offers only these four.
- **The plan sets the rule's lines; the rule keeps its own run days.** Whether
  to run on an early deposit or the official payday is the household's call.
- **Amount per run** = `floor_cent(yearly ÷ runs per year)`, from that column.
  Only Buckets lines with a per-run amount of $0.01 or more are sent. A linked
  rule with no qualifying lines keeps zero lines, and its runs move nothing.
- **All writes are server-side and atomic** (migration `116`). Built with
  triggers instead of the originally planned `save_auto_organize` RPC, so the
  existing Auto-bucket editor path stays untouched for every unlinked rule:
  1. Statement triggers on `plan_lines` re-sync the linked rule's lines in the
     same transaction as any plan change, including line deletes that cascade
     from a deleted bucket.
  2. A trigger on `auto_organizes` re-syncs when the linked rule's schedule
     changes (the editor still updates the rule row directly), and rejects a
     schedule, kind or owner with no Plan column while linked.
  3. A guard trigger on `auto_organize_lines` rejects every write to a linked
     rule's lines except the sync's own (marked with a transaction-local
     setting clients can't reach), so a stale editor or another admin gets an
     error instead of overwriting them. `saveAutoOrganize` skips line writes
     for a linked rule.
- **Bucket deletes:** `delete_bucket` currently deletes any rule left with no
  lines. It must skip a rule that's linked to a plan, so deleting the last
  bucket line doesn't silently delete the linked rule.
- **In Plan:** the linked column's header is green with ⚡. Tapping it opens a
  sheet with the rule's name, schedule, amount per run (live), bucket count and
  **Open in Auto-bucket**. Columns keep their fixed order.
- **In Auto-bucket:** the linked rule shows a **PLAN** chip, its bucket list is
  read-only with **Set in Plan**, and its name, schedule, Pause and Run now
  stay editable.
- Deleting the linked rule clears the link (`on delete set null`). The plan is
  unaffected.

---

## Schema sketch

Names are provisional. **Every table has its own `family_id`**: RLS and
Realtime filters need it on the table itself.

- `plans`: `family_id` unique, `auto_organize_id` nullable and unique
  (`on delete set null`), `updated_at`.
- `plan_lines`: `family_id`, `plan_id`, `section`
  (`income|withheld|bills|buckets`), `name` (null on bucket lines), `unit`
  (`week|two_weeks|twice_month|month|year|percent`), `amount_cents` bigint *or*
  `percent_bp` int (exactly one, matching `unit`), `bucket_id` (buckets
  section only, unique per plan, `on delete cascade`), `paid_by` nullable
  (`autopay|bill_pay|by_hand`; bills and buckets only), `notes` nullable (null
  on bucket lines), `sort_order`. Check constraints enforce the section rules
  and bounds.

**Security:** RLS select for admin and shared members of the family, never
child. All writes go through SECURITY DEFINER RPCs with admin checks. Write
explicit `service_role` grants (hosted doesn't auto-grant). Add `plans` and
`plan_lines` to the `supabase_realtime` publication (replica identity full).
The Plan tab's channel also watches `buckets` (names, notes, deletes) and
`auto_organizes` (the linked rule's schedule) for this family.

## Copy, docs & privacy

- Strings go in `src/lib/brand/plan.ts`, with no subtitles or helper text (see
  BRAND.md § Voice).
- Add a short Plan paragraph to the BRAND.md product narrative and CONTEXT.md,
  and a Plan row to AGENTS.md's "Where to put new code" table. Rename
  AUTO_ORGANIZE.md's "Plan total (required)" heading so it doesn't clash.
- Update `site/src/pages/privacy.astro`: the app now stores household income,
  planned amounts and plan notes.
- Consider adding the Plan tab to the PWA screenshots (`npm run pwa:screenshots`).

## Tests

- Unit: conversions, `floorDiv` (including negatives), runs per year for the
  four linkable cadences, Unplanned exactly 0, the linked-column subtotal
  equalling the sum of per-run lines, and shared vectors.
- `tests/db/plan.test.ts`:
  - children can't read plan tables; shared members can read but not write
  - sync rewrites only the linked rule
  - a schedule change through `save_auto_organize` re-syncs
  - direct line writes on a linked rule are rejected
  - kid, non-`organize` and unsupported-cadence rules can't be linked
  - deleting a bucket removes its line and keeps the linked rule
  - $0 lines are skipped
  - same vectors as the unit tests

- **e2e smoke** (`tests/e2e/plan.spec.ts`, Playwright): add an income, add a
  bucket line, link a rule, and check the rule's amount in Auto-bucket matches
  the ⚡ column. Then edit the line and check both update.
- **Regression:** moving the Auto-bucket editor onto `save_auto_organize` must
  keep every existing `auto_organize*.test.ts` passing unchanged. Add tests
  that unlinked rules behave exactly as before.

## Engineering notes

- Follow existing patterns: data loading like the Buckets tab's (no new cache
  layer), realtime via a route-scoped channel, brand strings in
  `src/lib/brand/plan.ts`, and math in one pure module (`src/lib/planMath.ts`)
  with no React or Supabase imports, so it's trivially unit-testable.
- Keep components small: `PlanTab`, `PlanTable`, `PlanLineSheet`,
  `PlanAddLineSheet`, `PlanViewSheet`, `PlanLinkedRuleSheet`.
- The spec ships in PR 1 and is kept current as later PRs land.

## Rollout

No feature flag. Plan ships to every household. It's a new tab, and nothing
changes for households that never open it.

## Suggested PRs

1. **Foundation:** schema, RLS, grants, RPCs, `floorDiv` math in SQL and
   TypeScript with shared vectors, `tests/db/plan.test.ts`.
2. **Plan tab, read and edit:** tab, table, sections, inputs, line sheet, add,
   delete, reorder, bucket picker, View sheet, realtime and flash, Hide amounts,
   privacy page, docs.
3. **Link to Auto-bucket:** `save_auto_organize` RPC (the editor moves onto it),
   line-write guard, `delete_bucket` change, link picker, ⚡ column and sheet,
   PLAN chip and locked lines.

## Out of scope

- Sign-off on a draft (either adult applies; agreement is out loud), and a
  change log of plan edits.
- Structural changes in a draft (adding, deleting or renaming lines).
- Kid Plans.
- Calculated lines beyond %, such as a loan payment from balance × rate; type it
  as a monthly number.
- Linking to more than one rule, or to cadences without a Plan column.
- Comparing actual spending against the plan.
- A structured "accounts to remember" (estate) list. For now the plan's
  **Notes** cover it as free text (see § Notes).
