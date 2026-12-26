import * as z from 'zod/mini'

/** An invalid URL parameter drops out of the result, so its default applies. */
export function lenient<T extends z.ZodMiniType>(schema: T) {
  return z.catch(z.optional(schema), undefined)
}
