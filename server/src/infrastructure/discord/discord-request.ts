import { z } from 'zod'

export const DISCORD_API_URL = 'https://discord.com/api/v10'

/** How long one request may take before it is abandoned. */
export const DISCORD_TIMEOUT_MS = 3_000

/** The longest `retry_after` worth waiting out inside one request; a longer one is the caller's to retry. */
const MAX_RETRY_WAIT_MS = 2_000

/** The part of `fetch` a Discord request uses, which a test can stand in for. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

/** Waits for the given milliseconds; a test stands in for it so no spec really sleeps. */
export type Sleep = (ms: number) => Promise<void>

export const sleepFor: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** What Discord's 429 body carries: how long to wait, in seconds (fractions allowed). */
const rateLimitBodySchema = z.object({ retry_after: z.number().nonnegative().finite() })

/** A `Retry-After` header in seconds: a plain non-negative decimal, not hex, exponent or `Infinity`. */
const retryAfterHeaderSchema = z
  .string()
  .regex(/^\d+(\.\d+)?$/)
  .transform(Number)
  .pipe(z.number().nonnegative().finite())

export type DiscordAnswer =
  | { readonly kind: 'answered'; readonly response: Response }
  /** `retryAfterMs` is how long Discord asked to wait, when it said so. */
  | { readonly kind: 'rate_limited'; readonly retryAfterMs?: number }

/**
 * Runs one Discord request and waits out a short rate limit once: a 429 that asks for at most two seconds
 * is tried again, any other is the answer. Rejects as `request` does, on a timeout or a network failure.
 */
export async function askDiscord(
  request: () => Promise<Response>,
  sleep: Sleep
): Promise<DiscordAnswer> {
  const first = await request()
  if (first.status !== 429) return { kind: 'answered', response: first }

  const retryAfterMs = await retryAfterOf(first)
  if (retryAfterMs === undefined || retryAfterMs > MAX_RETRY_WAIT_MS) {
    return rateLimited(retryAfterMs)
  }

  await sleep(retryAfterMs)
  const second = await request()
  if (second.status !== 429) return { kind: 'answered', response: second }
  return rateLimited(await retryAfterOf(second))
}

function rateLimited(retryAfterMs: number | undefined): DiscordAnswer {
  return retryAfterMs === undefined
    ? { kind: 'rate_limited' }
    : { kind: 'rate_limited', retryAfterMs }
}

/** How long Discord asked to wait, from the 429 body or else the `Retry-After` header, in milliseconds. */
async function retryAfterOf(response: Response): Promise<number | undefined> {
  const seconds = (await bodyRetryAfter(response)) ?? headerRetryAfter(response)
  // At least 1 ms: the 503 contract (`retryAfterMs`) is a positive integer, and Discord may answer 0.
  return seconds === undefined ? undefined : Math.max(1, Math.ceil(seconds * 1000))
}

async function bodyRetryAfter(response: Response): Promise<number | undefined> {
  try {
    const body = rateLimitBodySchema.safeParse(await response.json())
    return body.success ? body.data.retry_after : undefined
  } catch {
    return undefined
  }
}

function headerRetryAfter(response: Response): number | undefined {
  const header = response.headers.get('Retry-After')?.trim()
  const parsed = retryAfterHeaderSchema.safeParse(header)
  return parsed.success ? parsed.data : undefined
}
