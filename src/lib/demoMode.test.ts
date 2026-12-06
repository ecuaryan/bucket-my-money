import { describe, expect, it } from 'vitest'
import { DEMO_PATH, detectDemoMode } from './demoMode'

describe('detectDemoMode', () => {
  it('opening /demo is a demo, whatever the tab flag says', () => {
    expect(detectDemoMode(DEMO_PATH, () => null)).toBe(true)
  })

  it('a tab already in the demo stays in it on other routes', () => {
    expect(detectDemoMode('/kids', () => '1')).toBe(true)
  })

  it('any other page without the flag is the real app', () => {
    expect(detectDemoMode('/', () => null)).toBe(false)
    expect(detectDemoMode('/demo/extra', () => null)).toBe(false)
    expect(detectDemoMode('/', () => '0')).toBe(false)
  })
})
