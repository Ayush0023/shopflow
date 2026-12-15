import { describe, expect, it } from 'vitest'
import { money } from '../lib/format.js'

describe('money', () => {
  it('formats rupees the Indian way', () => {
    expect(money('124999.00')).toContain('1,24,999')
    expect(money(49)).toContain('₹')
  })
})
