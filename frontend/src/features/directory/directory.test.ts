import { describe, expect, it } from 'vitest'
import { changedFields, contactName, pageLabel, place } from './directory'

describe('directory helpers', () => {
  it('sends only the fields a form changed, trimmed', () => {
    expect(changedFields(
      { name: 'Acme', industry: null, address_city: 'Seattle' },
      { name: ' Acme ', industry: 'Freight', address_city: '' },
    )).toEqual({ industry: 'Freight', address_city: '' })
  })

  it('treats null and blank as the same, so an untouched empty field is not sent', () => {
    expect(changedFields({ industry: null }, { industry: '  ' })).toEqual({})
  })

  it('names a contact, or says it has no name', () => {
    expect(contactName({ first_name: 'Jo', last_name: 'Smith' })).toBe('Jo Smith')
    expect(contactName({ first_name: 'Jo', last_name: null })).toBe('Jo')
    expect(contactName({})).toBe('(no name)')
  })

  it('labels a page of results', () => {
    expect(pageLabel(0, 50, 312)).toBe('1–50 of 312')
    expect(pageLabel(300, 12, 312)).toBe('301–312 of 312')
    expect(pageLabel(0, 0, 0)).toBe('No results')
  })

  it('joins the parts of a place that are present', () => {
    expect(place('Seattle', 'WA', null)).toBe('Seattle, WA')
    expect(place(null, null, null)).toBe('')
  })
})
