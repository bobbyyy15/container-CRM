import { describe, expect, it } from 'vitest'
import { pathFor, screenFromPath } from './route'

describe('screen addresses', () => {
  it('round-trips every screen through its path', () => {
    for (const screen of ['dashboard', 'prospects', 'sales-tracker', 'state-analytics'] as const) {
      expect(screenFromPath(pathFor(screen)) ?? 'dashboard').toBe(screen)
    }
  })

  it('ignores trailing slashes and anything after the screen', () => {
    expect(screenFromPath('/prospects/')).toBe('prospects')
    expect(screenFromPath('/inquiries/abc')).toBe('inquiries')
  })

  it('names no screen for the root or an unknown path', () => {
    expect(screenFromPath('/')).toBeNull()
    expect(screenFromPath('/not-a-screen')).toBeNull()
  })
})
