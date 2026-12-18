import { formatMoney, HIDDEN_MONEY_LABEL } from '@/lib/formatMoney'
import type { HistoryBalanceSide } from '@/lib/historyBalanceSides'

/** Width of an amount in `ch` (a digit) of the small trail text. */
function widthCh(label: string): number {
  let ch = 0
  for (const c of label.replaceAll('\u2060', '')) ch += c === ',' || c === '.' ? 0.45 : c === '•' ? 0.72 : 0.97
  return ch
}

/** The transfer amount is set larger and bolder than the trail. */
const AMOUNT_SCALE = 1.35
/** Beside the amounts: the trail's small arrow with its gaps, per side. */
const TRAIL_REM = 1.125
/** Around the transfer amount: arrow padding and the grid's two gaps. */
const MIDDLE_REM = 3.125

function rowWidth(
  sides: readonly HistoryBalanceSide[],
  amount: number,
  format: (amount: number) => string,
): string {
  const widest = Math.max(
    0,
    ...sides.map((s) =>
      s.before === null || s.after === null
        ? 0
        : widthCh(format(s.before)) + widthCh(format(s.after)),
    ),
  )
  // One side has the row to itself; two share it equally, so the wider decides.
  if (sides.length < 2) return `${widest.toFixed(2)}ch + ${TRAIL_REM}rem`
  const ch = widest * 2 + widthCh(format(amount)) * AMOUNT_SCALE
  return `${ch.toFixed(2)}ch + ${TRAIL_REM * 2 + MIDDLE_REM}rem`
}

/**
 * How wide a transfer row must be to keep "before → after" on one line. Both
 * sides stack together below it. It takes the wider of the real and the hidden
 * amounts, whichever is showing, so Hide amounts and Peek never change a row's
 * height. A toast keeps the amounts it opened with, so it passes `fixedFormat`
 * and only needs room for those.
 */
export function historyTrailFitWidth(
  sides: readonly HistoryBalanceSide[],
  amount: number,
  fixedFormat?: (amount: number) => string,
): string {
  if (fixedFormat) return `calc(${rowWidth(sides, amount, fixedFormat)})`
  const shown = rowWidth(sides, amount, (n) => formatMoney(n))
  const hidden = rowWidth(sides, amount, () => HIDDEN_MONEY_LABEL)
  return `max(${shown}, ${hidden})`
}
