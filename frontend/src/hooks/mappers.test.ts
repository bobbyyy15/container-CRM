import { describe, expect, it } from 'vitest'
import { formatDateOnly, mapSaleRow } from './mappers'

describe('formatDateOnly', () => {
  it('shows a date-only value on the same calendar day in local time', () => {
    expect(formatDateOnly('2026-09-15')).toBe(new Date(2026, 8, 15).toLocaleDateString())
    expect(formatDateOnly(null)).toBe('')
  })
})

describe('mapSaleRow', () => {
  it('derives per-unit prices and margin, and survives a sale with no revenue', () => {
    const sale = mapSaleRow({ id: 'abcdef12-0000', total_units: 4, buying_cost: 8000, revenue: 10000, gross_profit: 2000, status: 'Won', created_at: '2026-09-01T10:00:00Z' })
    expect(sale.buyPU).toBe(2000)
    expect(sale.sellPU).toBe(2500)
    expect(sale.margin).toBe(20)
    expect(mapSaleRow({ id: 'abcdef12-0001', total_units: 0, revenue: 0, created_at: '2026-09-01T10:00:00Z' }).margin).toBe(0)
  })

  it('uses the invoice number as the reference, then the release number', () => {
    expect(mapSaleRow({ id: 'abcdef12-0002', invoice_number: 'INV-9', sale_number: 'W-1', created_at: '2026-09-01' }).ref).toBe('INV-9')
    expect(mapSaleRow({ id: 'abcdef12-0003', sale_number: 'W-1', created_at: '2026-09-01' }).ref).toBe('W-1')
  })
})
