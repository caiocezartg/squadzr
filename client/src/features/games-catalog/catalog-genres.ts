/** The slugs of every genre in the catalog, most games first. The `genres` messages name each one. */
export const CATALOG_GENRES = [
  'indie',
  'strategy',
  'adventure',
  'simulator',
  'role-playing-rpg',
  'arcade',
  'shooter',
  'sport',
  'racing',
  'puzzle',
  'platform',
  'fighting',
  'card-and-board-game',
  'hack-and-slash-beat-em-up',
  'turn-based-strategy-tbs',
  'real-time-strategy-rts',
  'tactical',
  'music',
  'quiz-trivia',
  'point-and-click',
  'moba',
  'visual-novel',
  'pinball',
] as const

export type CatalogGenre = (typeof CATALOG_GENRES)[number]

/** The genres with a chip under the search bar. */
export const QUICK_GENRES = [
  'shooter',
  'moba',
  'role-playing-rpg',
  'strategy',
  'sport',
  'racing',
  'fighting',
] as const satisfies readonly CatalogGenre[]

export function isCatalogGenre(slug: string): slug is CatalogGenre {
  return (CATALOG_GENRES as readonly string[]).includes(slug)
}
