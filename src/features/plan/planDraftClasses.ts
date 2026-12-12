/**
 * The draft's color (docs/PLAN.md § Drafts): sky, which means one thing on the
 * plan: "proposed". Literal class strings in one place, so Tailwind sees them
 * and the color can change in one edit. Emerald, red and amber keep their
 * meanings (added up, a remote change's glow, Unplanned at $0; below $0; the
 * lock).
 */
export const planDraftClasses = {
  /** The table while a draft is open. */
  tableRing: 'ring-[1.5px] ring-sky-500/70',
  /** A changed line's typed number, and changed totals (read brighter, like the plan's input column). */
  value: 'text-sky-300',
  /** A changed number worked out from a line's input. */
  derivedValue: 'text-sky-400',
  /** The plan's number under a changed one. */
  was: 'text-zinc-500 line-through decoration-zinc-500/70',
  /** The pill's Draft button while a draft is open. */
  pillOpen: 'bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-500/50 hover:bg-sky-500/25',
} as const
