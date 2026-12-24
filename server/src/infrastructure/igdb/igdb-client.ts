import type { Clock } from '@domain/services/clock.interface'
import { readJson } from '@infrastructure/http/read-json'
import { igdbTokenResponseSchema } from '@infrastructure/igdb/igdb.schemas'
import { RequestPacer, defaultSleep, type Sleep } from '@infrastructure/igdb/request-pacer'

const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token'

/** A 429 or a 5xx is retried; every other status fails the request immediately. */
const MAX_RETRIES = 3
const BACKOFF_BASE_MS = 500

export interface IgdbClientOptions {
  readonly clientId: string
  readonly clientSecret: string
  readonly clock: Clock
  readonly fetch?: typeof globalThis.fetch
  readonly sleep?: Sleep
}

/** One failed IGDB/Twitch request, after the retry budget when it was retryable. */
export class IgdbRequestError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
    detail: string
  ) {
    super(`IGDB request to ${url} failed with status ${status}${detail ? `: ${detail}` : ''}`)
    this.name = 'IgdbRequestError'
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500
}

async function responseDetail(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 300)
  } catch {
    return ''
  }
}

/**
 * The paced, retried requests of one Twitch application, to IGDB v4 and to the
 * Twitch API, which take the same app access token.
 */
export class IgdbClient {
  private readonly fetchImpl: typeof globalThis.fetch
  private readonly sleep: Sleep
  private readonly pacer: RequestPacer

  constructor(private readonly options: IgdbClientOptions) {
    this.fetchImpl = options.fetch ?? globalThis.fetch
    this.sleep = options.sleep ?? defaultSleep
    this.pacer = new RequestPacer(options.clock, this.sleep)
  }

  /** A client-credentials token; the caller keeps it for as long as its run. */
  async requestAccessToken(): Promise<string> {
    const response = await this.requestWithRetry(TWITCH_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.options.clientId,
        client_secret: this.options.clientSecret,
        grant_type: 'client_credentials',
      }).toString(),
    })

    const token = await readJson(response, igdbTokenResponseSchema, 'IGDB token response')
    return token.access_token
  }

  /** One authenticated Apicalypse query against an IGDB v4 endpoint. */
  query(url: string, accessToken: string, body: string, signal?: AbortSignal): Promise<Response> {
    return this.requestWithRetry(url, {
      method: 'POST',
      headers: {
        ...this.authorization(accessToken),
        'Content-Type': 'text/plain',
        Accept: 'application/json',
      },
      body,
      signal,
    })
  }

  /** One authenticated read of the Twitch API. */
  get(url: string, accessToken: string, signal?: AbortSignal): Promise<Response> {
    return this.requestWithRetry(url, { headers: this.authorization(accessToken), signal })
  }

  private authorization(accessToken: string) {
    return { 'Client-ID': this.options.clientId, Authorization: `Bearer ${accessToken}` }
  }

  /** Paces every request and retries 429/5xx with bounded exponential backoff. */
  private async requestWithRetry(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      await this.pacer.waitTurn()
      const response = await this.fetchImpl(url, init)

      if (response.ok) return response
      if (!isRetryableStatus(response.status) || attempt >= MAX_RETRIES) {
        throw new IgdbRequestError(url, response.status, await responseDetail(response))
      }

      await response.body?.cancel()
      await this.sleep(BACKOFF_BASE_MS * 2 ** attempt)
    }
  }
}
