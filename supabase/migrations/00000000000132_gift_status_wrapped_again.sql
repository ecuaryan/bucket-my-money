-- Wrapped is a status again. Migration 131 dropped it on the idea that a tag #
-- means wrapped, but the tag # is also the order to open gifts, so it's often
-- set before the gift is wrapped. Gifts 131 turned into Bought stay Bought;
-- which of them were wrapped is re-marked by hand (docs/GIFT_BUDGETS.md).
alter table public.gift_budget_items drop constraint gift_budget_items_status_check;
alter table public.gift_budget_items add constraint gift_budget_items_status_check
  check (status in ('to_buy', 'ordered', 'bought', 'wrapped', 'return'));
