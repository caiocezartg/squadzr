import { describe, expect, it } from 'vitest'
import { roundedCount } from './rounded-count'

const format = (value: number) => value.toLocaleString('en')

describe('roundedCount', () => {
  it.each([
    [0, '0'],
    [99, '99'],
    [100, '100'],
    [126, '120+'],
    [5_745, '5,700+'],
    [6_000, '6,000'],
    [40_969, '40,000+'],
  ])('shows %i as %s', (count, shown) => {
    expect(roundedCount(count, format)).toBe(shown)
  })
})
