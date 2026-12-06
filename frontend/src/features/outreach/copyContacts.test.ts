import { describe, expect, it } from 'vitest'
import { buildCopy, describeExclusions, isDiallable } from './copyContacts'

const rows = [
  { company: 'Acme', contact: 'Jo Smith', phone: '(206) 555-0101', emailAddr: 'jo@acme.com', cat: 'Proceed', sms: 'Call/Text' },
  { company: 'Beta', contact: 'Al', phone: '555-01', emailAddr: 'al@beta', cat: 'Proceed', sms: 'Call/Text' },
  { company: 'Gone', contact: 'Ex', phone: '(206) 555-0199', emailAddr: 'ex@gone.com', cat: 'Removed', sms: 'Call/Text' },
  { company: 'Quiet', contact: 'Q', phone: '(206) 555-0123', emailAddr: '', cat: 'Proceed', sms: '' },
]

describe('buildCopy', () => {
  it('copies only diallable numbers on open channels and counts why the rest were left out', () => {
    const result = buildCopy(rows, 'phones', 'newline')
    expect(result.text).toBe('(206) 555-0101')
    expect(result.excluded).toEqual({ removed: 1, restricted: 1, incomplete: 0, invalid: 1 })
  })

  it('joins records with the chosen separator', () => {
    const result = buildCopy([rows[0], { ...rows[0], emailAddr: 'b@acme.com' }], 'emails', 'semicolon')
    expect(result.text).toBe('jo@acme.com; b@acme.com')
  })

  it('pairs a name with its value', () => {
    expect(buildCopy([rows[0]], 'name_email', 'comma').text).toBe('Jo Smith <jo@acme.com>')
    expect(buildCopy([rows[0]], 'name_phone', 'newline').text).toBe('Jo Smith\t(206) 555-0101')
  })
})

describe('isDiallable', () => {
  it('accepts 10 digits or 11 starting with 1', () => {
    expect(isDiallable('+1 206 555 0101')).toBe(true)
    expect(isDiallable('555-0101')).toBe(false)
  })
})

describe('describeExclusions', () => {
  it('names only the reasons that occurred', () => {
    expect(describeExclusions({ removed: 2, restricted: 0, incomplete: 1, invalid: 0 })).toBe('2 removed, 1 missing contact details')
    expect(describeExclusions({ removed: 0, restricted: 0, incomplete: 0, invalid: 0 })).toBe('none')
  })
})
