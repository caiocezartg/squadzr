import type { Game } from '@/types'

/**
 * The release year to write next to each Game's name in a shown list, keyed by Game id. Only a Game
 * whose name repeats in that list, ignoring case, has one, and only when the catalog has its date.
 */
export function releaseYearsToShow(games: readonly Game[]): ReadonlyMap<string, number> {
  const namesakes = new Map<string, number>()
  for (const { name } of games) {
    const key = name.toLowerCase()
    namesakes.set(key, (namesakes.get(key) ?? 0) + 1)
  }

  const years = new Map<string, number>()
  for (const { id, name, releaseYear } of games) {
    if (releaseYear === undefined) continue
    if ((namesakes.get(name.toLowerCase()) ?? 0) > 1) years.set(id, releaseYear)
  }
  return years
}
