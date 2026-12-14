/**
 * A label that changes (Save → Saving…, Copy link → Copied) inside a control
 * that keeps one width: every variant is stacked invisibly in the same grid
 * cell, so the control is as wide as its widest label and nothing beside it
 * moves or rewraps when the label swaps. The sizers are CSS generated content,
 * so they stay out of the text and the accessible name.
 */
export function StableLabel({
  labels,
  align = 'center',
  children,
}: {
  /** Every label the control shows, the current one included. */
  labels: readonly string[]
  /** Where the current label sits in the widest one's room. */
  align?: 'center' | 'end'
  children: string
}) {
  return (
    <span
      className={
        'inline-grid ' + (align === 'end' ? 'justify-items-end' : 'justify-items-center')
      }
    >
      {labels.map((label) => (
        <span
          key={label}
          aria-hidden="true"
          data-label={label}
          className="invisible col-start-1 row-start-1 whitespace-nowrap before:content-[attr(data-label)]"
        />
      ))}
      <span className="col-start-1 row-start-1 whitespace-nowrap">{children}</span>
    </span>
  )
}
