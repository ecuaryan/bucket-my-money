import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import FloatHero from './FloatHero'

function hero(syncing: boolean, bankSyncedLabel: string | null = 'just now') {
  return renderToStaticMarkup(
    <FloatHero
      floatLabel="Unbucketed"
      amount="$10.00"
      negative={false}
      cashSubtext={null}
      tiles={null}
      math={null}
      hint={null}
      bankSyncedLabel={bankSyncedLabel}
      canRefresh
      syncing={syncing}
      refreshError={null}
      onRefresh={() => {}}
    />,
  )
}

describe('FloatHero refresh label', () => {
  it('says Refreshing… while the icon spins, even once one bank has landed', () => {
    const html = hero(true)
    expect(html).toContain('Refreshing…')
    expect(html).not.toContain('Refreshed just now')
  })
  it('says when it last refreshed once every bank is back', () => {
    expect(hero(false)).toContain('Refreshed just now')
    expect(hero(false, null)).toContain('Refresh balances')
  })
})
