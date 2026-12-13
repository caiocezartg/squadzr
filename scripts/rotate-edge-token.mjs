// Rotate the origin lock on the VPS, the Railway standby, both Workers and the Transform Rule.
// Requires the logged-in Railway CLI linked to squadzr/production, the cf CLI and an OpenSSH
// host alias squadzr-vps with a verified host key and noninteractive access as the project owner.
// See docs/ops/production-runbook.md. Tokens travel only over stdin and private temporary files.
//
//   bun scripts/rotate-edge-token.mjs rotate-dry   validate the Cloudflare writes without applying them
//   bun scripts/rotate-edge-token.mjs rotate       switch all five copies and sample the site
//   bun scripts/rotate-edge-token.mjs revert       emergency only, disables the lock on both origins
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const MODES = ['rotate-dry', 'rotate', 'revert']
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ZONE = '29d1bd618531a78681bf8e103f124b8a'
const RULESET = '9c6ffb169b624ebfa518cfd8a1170543'
const RULE = '3331b8035a214ec5a5dc06b37de66e54'
const CF_ATTEMPTS = 3
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const log = (...args) => console.log(new Date().toISOString(), ...args)

// `railway` and `cf` are .cmd shims on Windows, which only a shell can start. The arguments are fixed words
// and temporary paths (checked below), never the token, so joining them into one command line is safe.
const isWin = process.platform === 'win32'
const command = (cmd, args) =>
  isWin ? [[cmd, ...args].join(' '), [], { shell: true }] : [cmd, args, {}]

// Always redact the whole output first and cut after: a cut first could leave half a token in the log.
const tail = (text, lines) => text.trim().split('\n').slice(-lines).join(' | ').slice(0, 200)

/**
 * Runs a command and rejects unless it exits 0. Whatever it prints is stripped of the token before it is logged
 * or put in an error. A `silent` command (the Cloudflare writes, whose output echoes the rule or the secrets)
 * logs nothing on success, and on failure only a tail of its stderr.
 */
function runCommand(label, cmd, args, { input, token, silent = false } = {}) {
  const redact = (text) => (token ? text.split(token).join('[redacted]') : text)
  return new Promise((resolve, reject) => {
    const [file, fileArgs, opts] = command(cmd, args)
    const child = spawn(file, fileArgs, { ...opts, cwd: ROOT })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('error', (error) =>
      reject(new Error(redact(`${label} could not start: ${error.message}`)))
    )
    child.on('close', (code) => {
      if (code === 0) {
        log(silent ? `${label}: ok` : `${label}: ok ${tail(redact(out + err), 3)}`)
        return resolve(out)
      }
      reject(
        new Error(`${label} failed (exit ${code}) ${tail(redact(silent ? err : out + err), 3)}`)
      )
    })
    child.stdin.on('error', () => {}) // the command may exit before it reads its input
    child.stdin.end(input)
  })
}

const ruleBody = (token) =>
  JSON.stringify({
    action: 'rewrite',
    description: 'Origin lock: set the edge secret header on every request to the API host',
    enabled: true,
    expression: '(http.host eq "api.squadzr.app")',
    action_parameters: {
      headers: {
        'x-squadzr-edge-auth': { operation: 'set', value: token },
        'x-squadzr-worker-zone': { operation: 'set', expression: 'cf.worker.upstream_zone' },
      },
    },
  })

const secretsBody = (token) =>
  JSON.stringify({
    EDGE_AUTH_TOKEN: { type: 'secret_text', text: token },
  })

/** The three Cloudflare writes. `dryRun` asks each command to validate and change nothing. */
function cloudflareWrites(token, files, dryRun) {
  const secret = (worker) => [
    'workers',
    'secrets',
    'bulk',
    '--worker',
    worker,
    '--secrets',
    `@${files.secrets}`,
    ...(dryRun ? ['--dry-run'] : []),
  ]
  return {
    'squadzr-web secret': secret('squadzr-web'),
    'squadzr-og secret': secret('squadzr-og'),
    'Transform Rule': [
      'rulesets',
      'rules',
      'update',
      RULE,
      '--zone',
      ZONE,
      '--ruleset-id',
      RULESET,
      '--body',
      `@${files.rule}`,
      ...(dryRun ? ['--validate-only'] : []),
    ],
  }
}

/** Runs one Cloudflare write, trying again while the temporary files still exist. */
async function writeWithRetry(label, args, token) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await runCommand(label, 'cf', args, { token, silent: true })
    } catch (error) {
      if (attempt === CF_ATTEMPTS) throw error
      log(`${error.message}; trying again`)
      await sleep(2000)
    }
  }
}

async function hostinger(action, token) {
  const args = [
    '-o',
    'BatchMode=yes',
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    'ConnectTimeout=10',
    'squadzr-vps',
    'bash',
    '/home/projects/squadzr/ops/hostinger/edge-token.sh',
    action,
  ]
  await runCommand(`hostinger: ${action}`, 'ssh', args, {
    input: token ? `${token}\n` : undefined,
    token,
    silent: true,
  })
}

/** Samples every 2 s what a visitor sees (the browser path to the API, 30 requests a minute, far under the
 *  API's limit of 300). A sample is the status code or the class of the failure. */
function startProbe() {
  const samples = []
  let running = true
  const sample = () =>
    fetch('https://api.squadzr.app/api/games?limit=1', { signal: AbortSignal.timeout(5000) })
      .then((res) => String(res.status))
      .catch((err) => `err:${err?.name ?? 'unknown'}`)
      .then((result) => samples.push(result))
  const loop = (async () => {
    while (running) {
      void sample()
      await sleep(2000)
    }
  })()
  return {
    halt: () => void (running = false),
    async stop() {
      running = false
      await loop
      await sleep(6000) // let the last samples land
      const failed = samples.filter((result) => result !== '200')
      return `${failed.length} of ${samples.length} samples failed${failed.length ? ` (${[...new Set(failed)].join(', ')})` : ''}`
    },
  }
}

const privateFile = (dir, name, content) => {
  const file = join(dir, name)
  writeFileSync(file, content, { mode: 0o600 })
  return file
}

const makeFiles = (dir, token) => ({
  secrets: privateFile(dir, 'secrets.json', secretsBody(token)),
  rule: privateFile(dir, 'rule.json', ruleBody(token)),
})

async function rehearse(dir, token = randomBytes(36).toString('base64url')) {
  const writes = cloudflareWrites(token, makeFiles(dir, token), true)
  for (const [label, args] of Object.entries(writes)) {
    await runCommand(`${label} (dry run)`, 'cf', args, { token, silent: true })
  }
}

/** Switches the three Cloudflare places together. Every attempt ends before the temporary files go. */
async function switchCloudflare(dir, token) {
  const writes = Object.entries(cloudflareWrites(token, makeFiles(dir, token), false))
  const results = await Promise.allSettled(
    writes.map(([label, args]) => writeWithRetry(label, args, token))
  )
  const done = writes.filter((_, i) => results[i].status === 'fulfilled').map(([label]) => label)
  const missing = writes.filter((_, i) => results[i].status === 'rejected').map(([label]) => label)
  if (missing.length) {
    throw new Error(
      `PRODUCTION INCONSISTENT: both origins have the new token. Cloudflare (${missing.join(', ')}) does not. ` +
        `New token in: Hostinger, Railway${done.map((label) => `, ${label}`).join('')}. ` +
        'Run rotate again (it makes a fresh token for all 5 places) or revert.'
    )
  }
}

async function rotate(dir) {
  const token = randomBytes(36).toString('base64url') // 48 visible ASCII characters
  const ready = await fetch('https://api.squadzr.app/health/ready', {
    signal: AbortSignal.timeout(3000),
  })
  if (ready.status !== 200) throw new Error('API unavailable. Rotation stopped before any writes.')
  await hostinger('check')
  await rehearse(dir, token)

  const probe = startProbe()
  try {
    await switchTokens(probe, dir, token)
  } finally {
    probe.halt() // a failure must not leave the sampling loop keeping the process alive
  }
}

async function switchTokens(probe, dir, token) {
  // Update the idle origin before interrupting traffic on the active one.
  await runCommand(
    'railway: set EDGE_AUTH_TOKEN (starts the deploy)',
    'railway',
    ['variable', 'set', 'EDGE_AUTH_TOKEN', '--stdin', '--service', 'api'],
    { input: token, token }
  ).catch((error) => {
    throw new Error(
      `${error.message}. Cloudflare was not touched. Check the Railway variable, then run rotate again.`
    )
  })

  try {
    await hostinger('rotate', token)
  } catch (error) {
    throw new Error(
      `${error.message}. Railway holds the new token. Check the VPS and retry rotate immediately. ` +
        'Cloudflare still uses the old token.'
    )
  }
  // The active API is ready. Minimize time spent rejecting the old header.
  await switchCloudflare(dir, token)

  // Watch the site for a short while.
  await sleep(20_000)
  log(`site probe: ${await probe.stop()}`)
}

const mode = process.argv[2]
if (!MODES.includes(mode)) {
  console.error(
    `usage: rotate-edge-token.mjs <${MODES.join(' | ')}>  (see the header of this file)`
  )
  process.exit(1)
}

const dir = mkdtempSync(join(tmpdir(), 'edge-token-'))
// Ctrl+C skips `finally`: clean up here and say what state production may be in.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    rmSync(dir, { recursive: true, force: true })
    console.error(
      'Interrupted. If rotate had started, production may be inconsistent: run rotate again or revert.'
    )
    process.exit(130)
  })
}
try {
  // On Windows the commands run through a shell with only simple quoting: refuse paths it could misread.
  if (isWin && !/^[\w:\\/.-]+$/.test(dir))
    throw new Error(`the temporary directory path has unsupported characters: ${dir}`)
  if (mode === 'revert') {
    await hostinger('check')
    await hostinger('revert')
    // Deleting the Railway variable needs an explicit redeploy.
    await runCommand('railway: remove EDGE_AUTH_TOKEN', 'railway', [
      'variable',
      'delete',
      'EDGE_AUTH_TOKEN',
      '--service',
      'api',
    ])
    await runCommand('railway: redeploy api', 'railway', ['redeploy', '--service', 'api', '--yes'])
  } else if (mode === 'rotate-dry') {
    await rehearse(dir)
  } else {
    await rotate(dir)
  }
  log(`done (${mode})`)
} catch (error) {
  console.error(new Date().toISOString(), error.message)
  process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
