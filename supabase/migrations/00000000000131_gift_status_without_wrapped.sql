-- Gift budgets: drop the Wrapped status (docs/GIFT_BUDGETS.md § Gift rows).
-- A tag # already says a present is wrapped, so Wrapped was a second way to
-- say the same thing. Wrapped gifts become Bought (the plain "we have it"
-- state, shown with no chip); their tag # stays.

update public.gift_budget_items set status = 'bought' where status = 'wrapped';

alter table public.gift_budget_items drop constraint gift_budget_items_status_check;
alter table public.gift_budget_items
  add constraint gift_budget_items_status_check
  check (status in ('to_buy', 'ordered', 'bought', 'return'));
