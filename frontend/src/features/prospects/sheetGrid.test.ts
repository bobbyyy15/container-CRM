import { describe, expect, it } from 'vitest'
import { acceptValue, compareCells, isEditableField, matchesColumnFilters, parseClipboardGrid, planPaste } from './sheetGrid'

describe('parseClipboardGrid', () => {
  it('splits rows and tab-separated cells, dropping the newline a spreadsheet copy ends with', () => {
    expect(parseClipboardGrid('a\tb\r\nc\td\r\n')).toEqual([['a', 'b'], ['c', 'd']])
  })
  it('keeps a single value as one cell', () => {
    expect(parseClipboardGrid('hello')).toEqual([['hello']])
  })
})

describe('planPaste', () => {
  const selection = { r1: 2, r2: 4, c1: 1, c2: 2 }

  it('fills the whole selection with one value', () => {
    const writes = planPaste([['x']], selection, 10, 10)
    expect(writes).toHaveLength(6)
    expect(writes.every(w => w.value === 'x')).toBe(true)
  })

  it('repeats one row down a taller selection', () => {
    const writes = planPaste([['a', 'b']], selection, 10, 10)
    expect(writes.filter(w => w.c === 1).map(w => w.value)).toEqual(['a', 'a', 'a'])
    expect(writes.filter(w => w.c === 2).map(w => w.value)).toEqual(['b', 'b', 'b'])
  })

  it('lands a block at the top-left of the selection and clips it to the grid', () => {
    const writes = planPaste([['1', '2'], ['3', '4']], { r1: 9, r2: 9, c1: 0, c2: 0 }, 10, 10)
    expect(writes).toEqual([{ r: 9, c: 0, value: '1' }, { r: 9, c: 1, value: '2' }])
  })
})

describe('acceptValue', () => {
  it('returns the canonical spelling for fixed-list columns and refuses anything else', () => {
    expect(acceptValue('sms', 'calls only')).toBe('Calls Only')
    expect(acceptValue('email', 'warning')).toBe('Warning')
    expect(acceptValue('cat', 'maybe')).toBeNull()
  })
  it('refuses an email without @ and a blank in a required column', () => {
    expect(acceptValue('emailAddr', 'nobody')).toBeNull()
    expect(acceptValue('company', '  ')).toBeNull()
    expect(acceptValue('notes', '')).toBe('')
  })
})

describe('isEditableField', () => {
  it('keeps derived columns read-only and prospect-only columns off warm leads', () => {
    expect(isEditableField('added', 'prospect')).toBe(false)
    expect(isEditableField('sms', 'warm')).toBe(false)
    expect(isEditableField('sms', 'prospect')).toBe(true)
  })
})

describe('compareCells', () => {
  it('sorts text naturally and blanks last', () => {
    expect(['Unit 10', '', 'Unit 2'].sort(compareCells)).toEqual(['Unit 2', 'Unit 10', ''])
  })
  it('sorts dates by value', () => {
    expect(compareCells('2026-01-05', '2025-12-31')).toBeGreaterThan(0)
  })
})

describe('matchesColumnFilters', () => {
  it('needs every filter to match, case-insensitively', () => {
    const row: Record<string, string> = { company: 'Acme Containers', state: 'WA' }
    expect(matchesColumnFilters({ company: 'acme', state: 'wa' }, f => row[f] ?? '')).toBe(true)
    expect(matchesColumnFilters({ company: 'acme', state: 'or' }, f => row[f] ?? '')).toBe(false)
  })
})
