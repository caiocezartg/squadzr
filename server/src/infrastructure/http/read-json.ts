import { z } from 'zod'

/** The body of an external answer, once it matches its schema. */
export async function readJson<T extends z.ZodType>(
  response: Response,
  schema: T,
  what: string
): Promise<z.output<T>> {
  const payload: unknown = await response.json()
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw new Error(`Invalid ${what}: ${z.prettifyError(parsed.error)}`)
  }
  return parsed.data
}
