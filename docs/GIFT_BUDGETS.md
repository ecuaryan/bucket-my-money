# Gift budgets — product & implementation spec

**Status:** Built (migrations `130`, `131`), behind the `gift_budgets` feature flag
(default **off**; see [FEATURE_FLAGS.md](./FEATURE_FLAGS.md)).

**One vocabulary:** customers see **Gift budget**; Postgres, TypeScript and
tests use **`gift_budget_*`**.

**Related:** [PLAN.md](./PLAN.md) (it lives on the Plan tab),
[CONTEXT.md](../CONTEXT.md), [BRAND.md](./BRAND.md).

---

## Why

Households that budget for gift-giving (Christmas, birthdays, any holiday) keep
a spreadsheet: one column per person, a budget for each, the gifts bought with
their prices, and a running "Remaining". This replaces that sheet, and ties it
to the bucket the money is saved in.

### The spreadsheet this replaces (the behavior to preserve)

- **One column per person or group**, with a budget ("Available") each. Groups
  count too: "Brenda/Lonnie", "White Elephant/Random Crap".
- **Gift rows:** what, a **tag #**, and the price. The tag # is written on the
  wrapped present, so the parents can tell what's inside without the kids
  knowing.
- **Prices include sales tax**, typed as `=6.99*1.06`. Almost every row does it.
- **Status by color:** orange = ordered and waiting to arrive, blue = needs to
  be returned, white = we have it (a tag # means it's also wrapped).
- **Total, Available and Remaining** per person (Remaining green when there's
  money left, red when over), and the same three for everyone.
- **"Transfer from Christmas Fund to Expenses":** the money was saved in a
  bucket; once gifts are bought, that much moves out of it to cover the
  spending.
- **Starts over each year** with the same people and roughly the same budgets.

## Who

| Role   | Sees | Edits |
| ------ | ---- | ----- |
| Admin  | Yes  | Yes   |
| Shared | Yes: the flag gives them the Plan tab even before the plan has a line | Yes: it's operational, like moving money, and the shopper may be the shared adult |
| Child  | Never: blocked in RLS. The whole point is that the kids don't know |

Plan's **Lock editing** doesn't apply: like the plan's Notes, it guards the
plan's numbers, not this list.

## Where

The **Plan** tab, under **Notes**, only for a household with the `gift_budgets`
flag. Each gift budget is its own card titled with its name ("Christmas 2026").
With none yet: one card, **Gift budgets**, with **Add gift budget**. Below the
last card, **Add gift budget** adds another (birthdays, a second holiday).

**Gift list** in a bucket's options menu (Buckets tab) is the way in from the
money: it shows only on a bucket a gift budget uses, for adults, and opens the
Plan tab at that budget (unfolded, scrolled to, glowing). If two budgets share
the bucket, it opens the first. The menu learns which buckets are linked each
time the Buckets tab shows, and from the Plan tab's budgets while they're open.

## A gift budget card

1. **Header:** the name and **Edit** (name, bucket, sales tax, Start over,
   Delete). Tapping the name folds the card to one line (name, *gifts /
   budget*, Left) for the months it isn't in use; tap again to open it. Each
   device remembers, per budget; cards start open. Folding clears the card's
   status filter.
2. **Totals:** **Budget · Gifts · Left** for everyone. Left is red with a minus
   sign when over.
3. **Bucket** (when one is picked): its balance, and **Unbucket $X**
   when gifts already paid for can come out of it (below). If the bucket holds
   less than what's still to be spent, it says how much it's short instead.
4. **Status filter:** chips with counts (To buy 3 · Ordered 5 · Return 1),
   only for the exceptions in use (no Bought chip: it's most of the list). One tap shows only those gifts, everyone opened;
   tap again for all. A filter whose last gift changes status turns off.
5. **People:** one row each, collapsed by default: name with *gifts / budget*
   under it, and Left. Tap to open it: its gifts, then **Add gift**. While a
   status filter is on, everyone it shows is open and the rows don't toggle. A person's **Edit**
   (in the open row) changes name and budget, moves them up or down, or
   deletes them. **Add person** ends the list. Which rows are open is
   remembered per person, per device.
6. **Order:** people and each person's gifts reorder like Plan lines and
   buckets: press a row's grip and drag, or long-press the row; a tap still
   opens it. Move up / Move down in the person and gift sheets do the same
   from a keyboard. Not while a status filter is on (it shows some rows only).

### Gifts

- **Fields:** **Gift** (1–80), then **Price** (optional; blank = not priced
  yet) beside **Tag #** (optional, up to 8 characters), **Add sales tax**
  (shown when the budget has a rate; on by default), and **Status**. The sheet
  is titled with whose gift it is (**Add gift for Zac**).
- **Hide amounts:** amounts in the card are masked like the rest of the app.
  An Edit person or gift sheet leaves the money field blank (shown as dots)
  rather than revealing it, and a blank field keeps the saved amount.
- **Status:** **Bought · To buy · Ordered · Return**, default **Bought** (most
  rows are added after buying). Bought is the plain "we have it" state, like a
  white cell: the row shows no chip. The others are the exceptions and show a
  small labeled chip (text, never color alone): To buy (zinc), Ordered (amber,
  the sheet's orange), Return (sky, the sheet's blue). There's no Wrapped: a
  tag # already says it (migration `131` turned Wrapped gifts into Bought,
  tags kept).
- A row reads: tag box (`5`), name, status chip (exceptions only), price with tax.
- A tag # names a wrapped package, so two gifts in one box share it. Typing a
  tag # the person already uses shows "Tag 2 is also on *gift*." under the
  field (amber, never blocks Save): it catches a typo without stopping a
  shared box.
- Tap a gift to edit it; **Delete gift** is in its sheet and confirms ("Delete
  *gift*?"), like every delete.

### Math

All integer cents, BigInt in TypeScript (`src/lib/giftBudgetMath.ts`, pure).

- **Sales tax** is a percent with up to 3 decimals (6, 8.875), stored as
  `numeric(5,3)` and turned into thousandths of a percent. A gift's cost is
  `price + round_half_up(price × rate)`, per gift (a receipt's rounding).
- **Gifts** (per person and in total) = the cost of every priced gift, any
  status. **Left** = Budget − Gifts. This is the sheet's Total / Remaining.
- **Paid** = the cost of gifts that are Ordered, Bought or Return
  (money out the door; a return counts until it's refunded and deleted).
- **Still to spend** for one person = the larger of their unspent budget
  (Budget − Paid) and the cost of their To buy gifts, never below $0. The
  card's is the sum over people (one person's leftover can't pay for another's
  overspend).
- **Ready to move** = bucket balance − still to spend. That's money for gifts
  already paid for (or extra in the bucket), so it can cover the spending:
  **Unbucket $X** opens the normal move sheet as a cover (bucket →
  Unbucketed) with the amount filled in, so it can be changed and confirms
  like any move. No running "already moved" total is stored: after the move,
  the bucket drops by exactly that much and the button goes away. Negative =
  the bucket is **short**. Neither shows until the budgets on the bucket have
  a budget set (a new budget with no people doesn't offer the whole bucket).

## Year to year

**Start over** (in Edit, with a confirm) deletes every gift and keeps the
people and their budgets. Rename the budget for the new year. Do it once the
season is done: until then everything is paid, so new savings landing in the
bucket would read as **Unbucket**.

## Sync

Both phones update live: the section opens its own realtime channel,
`gift-budgets:<family_id>`, on the three tables (only while it's mounted, so
only for flagged households), and a change from the other phone makes that row
glow like a plan line; a gift's change also glows its person's row, since it's
often collapsed. Last write wins per row. Reorders (people or gifts) save one
after another, and realtime reloads wait until the last one lands.

Reads page through the API's 1,000-row cap (ordered by id, total from the first
page), since a household may have up to 10,000 gifts. Start over deletes in
batches of 100 people, so its request URL stays short.

Budgets can share a bucket: **Unbucket** and **Short** count what every budget
on that bucket still needs, so one budget never offers money another needs.

## Schema (migration `130`)

Every table has its own `family_id`; composite foreign keys keep every
reference inside one family.

- `gift_budgets`: `name` (1–40), `bucket_id` (household bucket, `on delete
  set null`), `sales_tax_percent numeric(5,3)` 0–25, `sort_order`.
- `gift_budget_people`: `budget_id` (`on delete cascade`), `name` (1–40),
  `budget_cents` (0–$999,999,999.99), `sort_order`.
- `gift_budget_items`: `person_id` (`on delete cascade`), `name` (1–80),
  `tag` (1–8), `price_cents` (nullable, same range), `add_tax`, `status`
  (`to_buy|ordered|bought|return`; `wrapped` dropped in `131`), `sort_order`.

**Security:** RLS on all three: adults (`admin`, `member`) of the family read
and write; children get nothing. Plain table writes (no RPCs: nothing here
moves money). A budget's bucket must be a household bucket in the same family
(RLS check + composite FK). Realtime publication, replica identity full.
**Household limits:** 20 gift budgets, 1,000 people and 10,000 gifts per
household. The household export includes them.

The flag gates the UI only (like `bitcoin`): the tables are empty for everyone
else, and nothing loads unless the flag is on.

## Out of scope

- Hiding a person's list from one adult (surprises between partners are handled
  outside the app).
- Comparing against actual card transactions.
- Linking people to household members or kids' accounts.
