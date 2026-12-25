import { z } from 'zod'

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
