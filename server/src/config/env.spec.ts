import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadEnv, parseEnv } from './env'

const REQUIRED_ENV = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/squadzr',
  BETTER_AUTH_SECRET: 'env-spec-secret-with-more-than-32-characters',
  DISCORD_CLIENT_ID: 'env-spec-client-id',
  DISCORD_CLIENT_SECRET: 'env-spec-client-secret',
}

describe('PORT', () => {
  it.each([undefined, ''])('is 3000 when it is %j', (port) => {
    expect(parseEnv({ ...REQUIRED_ENV, PORT: port }).PORT).toBe(3000)
  })
})

describe('HOST', () => {
  it('listens on every IPv4 address by default, which keeps local development unchanged', () => {
    expect(parseEnv(REQUIRED_ENV).HOST).toBe('0.0.0.0')
  })

  it.each(['::', '0.0.0.0', '127.0.0.1', '::1', 'localhost'])('reads %j', (host) => {
    expect(parseEnv({ ...REQUIRED_ENV, HOST: host }).HOST).toBe(host)
  })

  it.each(['', '0.0.0,0', '256.0.0.1', 'example.com', ':::'])('refuses %j', (host) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => parseEnv({ ...REQUIRED_ENV, HOST: host })).toThrow()
  })
})

describe('TRUST_PROXY_HOPS', () => {
  it('trusts one edge proxy by default', () => {
    expect(parseEnv(REQUIRED_ENV).TRUST_PROXY_HOPS).toBe(1)
  })

  it('reads a hop count, zero included', () => {
    expect(parseEnv({ ...REQUIRED_ENV, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2)
    expect(parseEnv({ ...REQUIRED_ENV, TRUST_PROXY_HOPS: '0' }).TRUST_PROXY_HOPS).toBe(0)
  })

  it.each(['-1', '1.5', 'true', ''])('refuses %j', (value) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => parseEnv({ ...REQUIRED_ENV, TRUST_PROXY_HOPS: value })).toThrow()
  })
})

describe('EDGE_AUTH_TOKEN', () => {
  const TOKEN = 'edge-secret-0123456789abcdef-0123456789'

  it('is unset by default: the origin lock is off', () => {
    expect(parseEnv(REQUIRED_ENV).EDGE_AUTH_TOKEN).toBeUndefined()
  })

  it('reads an empty value as unset', () => {
    expect(parseEnv({ ...REQUIRED_ENV, EDGE_AUTH_TOKEN: '' }).EDGE_AUTH_TOKEN).toBeUndefined()
  })

  it('reads a token as it is', () => {
    expect(parseEnv({ ...REQUIRED_ENV, EDGE_AUTH_TOKEN: TOKEN }).EDGE_AUTH_TOKEN).toBe(TOKEN)
  })

  it.each([
    ['shorter than 32 characters', 'short-secret'],
    ['holding a space', `${TOKEN} x`],
    ['holding a newline', `${TOKEN}\n`],
    ['holding a non-ASCII character', `${TOKEN}é`],
  ])('refuses a token %s', (_label, value) => {
    expect(() => parseEnv({ ...REQUIRED_ENV, EDGE_AUTH_TOKEN: value })).toThrow()
  })

  it('does not repeat a refused token in the error', () => {
    const refused = `${TOKEN} refused`

    expect(() => parseEnv({ ...REQUIRED_ENV, EDGE_AUTH_TOKEN: refused })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(refused) })
    )
  })
})

describe('DISCORD_BOT_TOKEN', () => {
  const TOKEN = 'fake.bot-token_0123456789'

  it('is unset by default: the Discord lookup carries no credentials', () => {
    expect(parseEnv(REQUIRED_ENV).DISCORD_BOT_TOKEN).toBeUndefined()
  })

  it('reads an empty value as unset', () => {
    expect(parseEnv({ ...REQUIRED_ENV, DISCORD_BOT_TOKEN: '' }).DISCORD_BOT_TOKEN).toBeUndefined()
  })

  it('reads a token as it is', () => {
    expect(parseEnv({ ...REQUIRED_ENV, DISCORD_BOT_TOKEN: TOKEN }).DISCORD_BOT_TOKEN).toBe(TOKEN)
  })

  it.each([
    ['holding a space', `${TOKEN} x`],
    [
      'holding a newline',
      `${TOKEN}
`,
    ],
    ['holding a non-ASCII character', `${TOKEN}é`],
  ])('refuses a token %s', (_label, value) => {
    expect(() => parseEnv({ ...REQUIRED_ENV, DISCORD_BOT_TOKEN: value })).toThrow()
  })

  it('does not repeat a refused token in the error', () => {
    const refused = `${TOKEN} refused`

    expect(() => parseEnv({ ...REQUIRED_ENV, DISCORD_BOT_TOKEN: refused })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining(refused) })
    )
  })
})

describe('DISCORD_NOTICES_ENABLED', () => {
  const read = (value: string) =>
    parseEnv({ ...REQUIRED_ENV, DISCORD_NOTICES_ENABLED: value }).DISCORD_NOTICES_ENABLED

  it('is off by default, with a bot token too', () => {
    expect(parseEnv(REQUIRED_ENV).DISCORD_NOTICES_ENABLED).toBe(false)
    expect(
      parseEnv({ ...REQUIRED_ENV, DISCORD_BOT_TOKEN: 'fake-token' }).DISCORD_NOTICES_ENABLED
    ).toBe(false)
  })

  it('reads true, false and an empty value', () => {
    expect(read('true')).toBe(true)
    expect(read('false')).toBe(false)
    expect(read('')).toBe(false)
  })

  it.each(['1', 'yes', 'TRUE'])('refuses %j', (value) => {
    expect(() => read(value)).toThrow()
  })
})

describe('abuse limits', () => {
  it('default to 300 requests a minute, 20 upgrades a minute and 10 sockets per address', () => {
    const env = parseEnv(REQUIRED_ENV)

    expect(env).toMatchObject({
      RATE_LIMIT_MAX: 300,
      RATE_LIMIT_WINDOW_MS: 60_000,
      WS_UPGRADES_PER_MINUTE: 20,
      WS_MAX_CONNECTIONS_PER_IP: 10,
    })
  })

  it('read whole numbers, and 0 as no limit', () => {
    const env = parseEnv({
      ...REQUIRED_ENV,
      RATE_LIMIT_MAX: '0',
      RATE_LIMIT_WINDOW_MS: '10000',
      WS_UPGRADES_PER_MINUTE: '5',
      WS_MAX_CONNECTIONS_PER_IP: '0',
    })

    expect(env).toMatchObject({
      RATE_LIMIT_MAX: 0,
      RATE_LIMIT_WINDOW_MS: 10_000,
      WS_UPGRADES_PER_MINUTE: 5,
      WS_MAX_CONNECTIONS_PER_IP: 0,
    })
  })

  it.each([
    ['RATE_LIMIT_MAX', '-1'],
    ['RATE_LIMIT_MAX', '1.5'],
    ['RATE_LIMIT_MAX', 'many'],
    ['RATE_LIMIT_WINDOW_MS', '0'],
    ['WS_UPGRADES_PER_MINUTE', 'x'],
    ['WS_MAX_CONNECTIONS_PER_IP', '-3'],
  ])('refuse %s=%s', (name, value) => {
    expect(() => parseEnv({ ...REQUIRED_ENV, [name]: value })).toThrow()
  })
})

describe('BETTER_AUTH_COOKIE_DOMAIN', () => {
  it('is unset by default', () => {
    expect(parseEnv(REQUIRED_ENV).BETTER_AUTH_COOKIE_DOMAIN).toBeUndefined()
  })

  it('accepts a parent domain', () => {
    const env = parseEnv({ ...REQUIRED_ENV, BETTER_AUTH_COOKIE_DOMAIN: 'squadzr.app' })

    expect(env.BETTER_AUTH_COOKIE_DOMAIN).toBe('squadzr.app')
  })

  it.each([
    ['a URL', 'https://squadzr.app'],
    ['a leading dot', '.squadzr.app'],
    ['a single label', 'localhost'],
    ['an IP address', '127.0.0.1'],
    ['a port', 'squadzr.app:443'],
    ['a wildcard', '*.squadzr.app'],
    ['an empty value', ''],
  ])('rejects %s', (_label, value) => {
    expect(() => parseEnv({ ...REQUIRED_ENV, BETTER_AUTH_COOKIE_DOMAIN: value })).toThrow(
      'BETTER_AUTH_COOKIE_DOMAIN must be a parent domain such as squadzr.app'
    )
  })
})

describe('loadEnv', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('stops server startup when BETTER_AUTH_COOKIE_DOMAIN is invalid', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit')
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)

    expect(() =>
      loadEnv({ ...REQUIRED_ENV, BETTER_AUTH_COOKIE_DOMAIN: 'https://squadzr.app' })
    ).toThrow('process.exit')
    expect(exit).toHaveBeenCalledWith(1)
  })
})

describe('IGDB settings of the manual Catalog Import', () => {
  it('boots without them', () => {
    const env = parseEnv(REQUIRED_ENV)

    expect(env.IGDB_CLIENT_ID).toBeUndefined()
    expect(env.IGDB_CLIENT_SECRET).toBeUndefined()
  })

  it('reads the credentials and ignores the removed threshold variables', () => {
    const env = parseEnv({
      ...REQUIRED_ENV,
      IGDB_CLIENT_ID: 'twitch-id',
      IGDB_CLIENT_SECRET: 'twitch-secret',
      IGDB_POPULARITY_THRESHOLD: 'many',
      IGDB_HYPE_THRESHOLD: '-1',
    })

    expect(env).toMatchObject({
      IGDB_CLIENT_ID: 'twitch-id',
      IGDB_CLIENT_SECRET: 'twitch-secret',
    })
    expect(env).not.toHaveProperty('IGDB_POPULARITY_THRESHOLD')
    expect(env).not.toHaveProperty('IGDB_HYPE_THRESHOLD')
  })

  it('treats empty credentials like unset ones', () => {
    const env = parseEnv({ ...REQUIRED_ENV, IGDB_CLIENT_ID: '', IGDB_CLIENT_SECRET: '' })

    expect(env.IGDB_CLIENT_ID).toBeUndefined()
    expect(env.IGDB_CLIENT_SECRET).toBeUndefined()
  })
})

describe('Sentry settings', () => {
  const DSN = 'https://0123456789abcdef@o1.ingest.sentry.io/2'

  it('is off by default, and an empty DSN is off too', () => {
    expect(parseEnv(REQUIRED_ENV)).toMatchObject({ SENTRY_TRACES_SAMPLE_RATE: 0.25 })
    expect(parseEnv(REQUIRED_ENV).SENTRY_DSN).toBeUndefined()
    expect(parseEnv({ ...REQUIRED_ENV, SENTRY_DSN: '' }).SENTRY_DSN).toBeUndefined()
  })

  it.each(['0', '0.5', '1'])('accepts a DSN and the sample rate %s', (rate) => {
    expect(
      parseEnv({ ...REQUIRED_ENV, SENTRY_DSN: DSN, SENTRY_TRACES_SAMPLE_RATE: rate })
    ).toMatchObject({ SENTRY_DSN: DSN, SENTRY_TRACES_SAMPLE_RATE: Number(rate) })
  })

  it.each([
    { SENTRY_DSN: 'sentry' },
    { SENTRY_DSN: 'https://o1.ingest.sentry.io/2' },
    { SENTRY_TRACES_SAMPLE_RATE: '1.1' },
    { SENTRY_TRACES_SAMPLE_RATE: '-0.1' },
    { SENTRY_TRACES_SAMPLE_RATE: 'half' },
    { SENTRY_TRACES_SAMPLE_RATE: '   ' },
  ])('refuses %o', (variables) => {
    expect(() => parseEnv({ ...REQUIRED_ENV, ...variables })).toThrow(Object.keys(variables)[0])
  })
})
