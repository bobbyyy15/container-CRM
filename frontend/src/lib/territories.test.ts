import { describe, expect, it } from 'vitest'
import { territoryWarning } from './territories'

describe('territoryWarning', () => {
  const territories = [
    { name: 'Washington', enabled: true },
    { name: 'Oregon', enabled: false },
  ] as any[]

  it('says nothing for an enabled territory, a blank or an unknown value', () => {
    expect(territoryWarning('WA', territories)).toBeNull()
    expect(territoryWarning('', territories)).toBeNull()
    expect(territoryWarning('Atlantis', territories)).toBeNull()
  })

  it('warns when the territory is switched off or not listed', () => {
    expect(territoryWarning('OR', territories)).toMatch(/switched off/)
    expect(territoryWarning('Texas', territories)).toMatch(/outside the service territories/)
  })

  it('stays quiet when no territories are configured', () => {
    expect(territoryWarning('TX', [])).toBeNull()
  })
})
