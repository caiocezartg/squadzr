import { describe, expect, it } from 'vitest'
import { gameCs2, gameLol } from '@/test/fixtures'
import { releaseYearsToShow } from './release-years'

const among = (id: string, name: string, releaseYear?: number) => ({
  ...gameLol,
  id,
  name,
  releaseYear,
})

describe('releaseYearsToShow', () => {
  it('gives the year of each Game whose name repeats in the list, ignoring case', () => {
    const years = releaseYearsToShow([
      among('a', 'Among Us', 2018),
      among('b', 'AMONG US', 2010),
      { ...gameCs2, releaseYear: 2023 },
    ])

    expect([...years]).toEqual([
      ['a', 2018],
      ['b', 2010],
    ])
  })

  it('gives none to a Game without a date, while its namesake keeps its own', () => {
    const years = releaseYearsToShow([among('a', 'Among Us', 2018), among('b', 'Among Us')])

    expect([...years]).toEqual([['a', 2018]])
  })

  it('gives none when every name is different', () => {
    expect(
      releaseYearsToShow([among('a', 'Among Us', 2018), among('b', 'Among Ass', 2021)])
    ).toEqual(new Map())
  })
})
