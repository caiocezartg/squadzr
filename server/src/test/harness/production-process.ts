import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'
import { TEST_AUTH_SECRET } from './test-server'

const SERVER_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const REDIRECT_OUTBOUND = fileURLToPath(
  new URL('../fixtures/redirect-outbound-fetch.ts', import.meta.url)
)

export interface EnvelopeItem {
  type: string
  payload: Record<string, unknown>
}

export interface OutboundRequest {
  host: string
  headers: IncomingHttpHeaders
}

export interface FakeNetwork {
  /** Points at this server; the key is made up. */
  readonly dsn: string
  readonly origin: string
  /** Every envelope received, exactly as it came over the wire, with its request headers. */
  readonly envelopes: string[]
  /** What the API sent to Discord, Twitch and IGDB, redirected here. */
  readonly outbound: OutboundRequest[]
  items(type: string): Record<string, unknown>[]
  /** Runs `act` with another answer at one third-party address (`host/path`). */
  answering<T>(address: string, answer: Answer, act: () => Promise<T>): Promise<T>
  close(): Promise<void>
}

interface Answer {
  status: number
  body: unknown
}

/**
 * By host, or by host and path: a sign-in, a known invite with a voice channel, and a Twitch token. IGDB
 * refuses every request (400).
 */
const THIRD_PARTY_ANSWERS: Record<string, unknown> = {
  'discord.com/api/oauth2/token': {
    access_token: 'fake',
    token_type: 'Bearer',
    expires_in: 604_800,
    scope: 'identify email',
  },
  'discord.com/api/users/@me': {
    id: '80351110224678912',
    username: 'planted-player',
    discriminator: '0',
    avatar: null,
    email: 'player@squadzr.test',
    verified: true,
  },
  'discord.com': {
    guild: { id: '1234567890123456', name: 'Fake Server' },
    channel: { id: '1234567890123457', name: 'Fake call', type: 2 },
  },
  'id.twitch.tv': { access_token: 'fake', expires_in: 3600, token_type: 'bearer' },
}

function parseEnvelope(envelope: string): EnvelopeItem[] {
  const lines = envelope.split('\n').filter((line) => line !== '')
  const items: EnvelopeItem[] = []
  // The first line is the envelope's own header; then each item is a header line and a payload line.
  for (let index = 1; index + 1 < lines.length; index += 2) {
    const [header, payload] = lines.slice(index, index + 2).map((line) => JSON.parse(line))
    items.push({ type: header.type, payload })
  }
  return items
}

/** One local server standing in for Sentry's ingest endpoint and for the third parties the API calls. */
export async function startFakeNetwork({ hang = false } = {}): Promise<FakeNetwork> {
  const envelopes: string[] = []
  const bodies: string[] = []
  const outbound: OutboundRequest[] = []
  const overrides = new Map<string, Answer>()

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks).toString('utf8')

    const [, kind, host = '', ...path] = decodeURIComponent(request.url ?? '').split('/')
    if (kind === 'outbound') {
      outbound.push({ host, headers: request.headers })
      const address = [host, ...path].join('/')
      const known = THIRD_PARTY_ANSWERS[address] ?? THIRD_PARTY_ANSWERS[host]
      const { status, body } = overrides.get(address) ?? {
        status: known ? 200 : 400,
        body: known ?? {},
      }
      response.statusCode = status
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify(body))
      return
    }

    bodies.push(body)
    envelopes.push(`${request.url}\n${JSON.stringify(request.headers)}\n${body}`)
    if (!hang) response.end('{}')
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo

  return {
    dsn: `http://publickey@127.0.0.1:${port}/1`,
    origin: `http://127.0.0.1:${port}`,
    envelopes,
    outbound,
    items: (type) =>
      bodies
        .flatMap(parseEnvelope)
        .filter((item) => item.type === type)
        .map((item) => item.payload),
    async answering(address, answer, act) {
      overrides.set(address, answer)
      try {
        return await act()
      } finally {
        overrides.delete(address)
      }
    },
    async close() {
      server.closeAllConnections()
      server.close()
      await once(server, 'close')
    },
  }
}

export interface ProductionProcess {
  readonly url: string
  /** The JSON log lines written to stdout. */
  logLines(): Record<string, unknown>[]
  output(): string
  /** Ends the process without a graceful shutdown, for cleanup. */
  kill(): Promise<void>
  /** Asks for a graceful shutdown and resolves with the exit code and how long it took. */
  stop(): Promise<{ code: number | null; ms: number }>
}

/**
 * Starts `src/index.ts`, the module production runs, on a free port and waits until it is ready. On Windows
 * about 1 start in 75 of Bun 1.3.8 never gets there: it spins while it loads modules, with or without
 * Sentry. So start as few processes as the test needs. Linux, which production and CI run, does not do it.
 */
export async function startProductionProcess(
  env: Record<string, string>,
  network: FakeNetwork
): Promise<ProductionProcess> {
  const { PATH, Path, SystemRoot, TEMP } = process.env
  const port = await freePort()
  const child = spawn('bun', ['--no-env-file', '--preload', REDIRECT_OUTBOUND, 'src/index.ts'], {
    cwd: SERVER_ROOT,
    env: {
      ...(PATH && { PATH }),
      ...(Path && { Path }),
      ...(SystemRoot && { SystemRoot }),
      ...(TEMP && { TEMP }),
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
      DISCORD_CLIENT_ID: 'integration-test-client-id',
      DISCORD_CLIENT_SECRET: 'integration-test-client-secret',
      FAKE_OUTBOUND_ORIGIN: network.origin,
      ...env,
    } as NodeJS.ProcessEnv,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => (stdout += chunk))
  child.stderr.on('data', (chunk) => (stderr += chunk))
  const exited = once(child, 'exit') as Promise<[number | null]>

  const url = `http://127.0.0.1:${port}`
  const deadline = Date.now() + 25_000
  for (;;) {
    const ready = await fetch(`${url}/health/ready`, { signal: AbortSignal.timeout(2_000) }).catch(
      () => null
    )
    if (ready?.ok) break
    if (child.exitCode !== null || Date.now() > deadline) {
      const state = child.exitCode === null ? 'still running after 25 s' : `exit ${child.exitCode}`
      child.kill('SIGKILL')
      throw new Error(`The API did not start (${state}):\n${stdout}\n${stderr}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
  }

  return {
    url,
    output: () => `${stdout}\n${stderr}`,
    logLines: () =>
      stdout
        .split('\n')
        .filter((line) => line.startsWith('{'))
        .map((line) => JSON.parse(line) as Record<string, unknown>),
    async kill() {
      child.kill('SIGKILL')
      await exited
    },
    async stop() {
      const startedAt = Date.now()
      // Windows cannot deliver SIGTERM, so the preload turns this line into the same event.
      child.stdin.write('SIGTERM\n')
      const stuck = AbortSignal.timeout(10_000)
      const [code] = await Promise.race([
        exited,
        once(stuck, 'abort').then(() => {
          throw new Error(`The API did not stop:\n${stdout}\n${stderr}`)
        }),
      ])
      return { code, ms: Date.now() - startedAt }
    },
  }
}

async function freePort(): Promise<number> {
  const probe = createServer().listen(0, '127.0.0.1')
  await once(probe, 'listening')
  const { port } = probe.address() as AddressInfo
  probe.close()
  await once(probe, 'close')
  return port
}
