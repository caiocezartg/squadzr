import { gameSlugParamSchema } from '@squadzr/schemas'

/** A slug that passes the API's contract as it is; the contract trims, so a padded one does not. */
export function canNameGamePage(slug: string): boolean {
  const parsed = gameSlugParamSchema.safeParse({ slug })
  return parsed.success && parsed.data.slug === slug
}
