import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }))

import { DEMO_SERVER_MESSAGES, DEMO_START_FAILED } from '@/lib/brand'
import { demoStartErrorMessage, startDemoHousehold } from './demo'
import { setDemoStartError } from './demoMode'

describe('demoStartErrorMessage', () => {
  it('shows start_demo’s own refusals word for word', () => {
    for (const message of DEMO_SERVER_MESSAGES) expect(demoStartErrorMessage(message)).toBe(message)
  })

  it('hides anything else behind the generic line', () => {
    expect(demoStartErrorMessage('permission denied for function start_demo')).toBe(DEMO_START_FAILED)
    expect(demoStartErrorMessage(undefined)).toBe(DEMO_START_FAILED)
  })
})

describe('startDemoHousehold', () => {
  beforeEach(() => {
    rpc.mockReset()
    setDemoStartError(null)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('sends the visitor’s time zone', async () => {
    rpc.mockResolvedValue({ data: 'id', error: null })
    expect(await startDemoHousehold()).toBe(true)
    expect(rpc).toHaveBeenCalledWith('start_demo', {
      p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  })

  it('reports failure', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: DEMO_SERVER_MESSAGES[0] } })
    expect(await startDemoHousehold()).toBe(false)
  })
})
