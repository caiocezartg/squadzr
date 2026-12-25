import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadCatalogImportEnv } from './catalog-import-env'

const REQUIRED_ENV = {
  DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/squadzr',
  IGDB_CLIENT_ID: 'igdb-client-id',
  IGDB_CLIENT_SECRET: 'igdb-client-secret',
}

// CCC-90: the import owns a small environment schema. It must not require the
// API's auth or Discord variables, and the narrowing override is optional.
describe('loadCatalogImportEnv', () => {
  beforeEach(() => {
    vi.spyOn(process, 'exit').mockImplementation((code) => {
      throw new Error(`process.exit(${code})`)
    })
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('accepts the database URL and the IGDB credentials alone', () => {
    expect(loadCatalogImportEnv(REQUIRED_ENV)).toEqual({
      DATABASE_URL: REQUIRED_ENV.DATABASE_URL,
      IGDB_CLIENT_ID: REQUIRED_ENV.IGDB_CLIENT_ID,
      IGDB_CLIENT_SECRET: REQUIRED_ENV.IGDB_CLIENT_SECRET,
      CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK: false,
    })
  })

  it('reads the narrowing override', () => {
    const env = loadCatalogImportEnv({
      ...REQUIRED_ENV,
      CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK: 'true',
    })

    expect(env.CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK).toBe(true)
  })

  it('treats an empty override as unset', () => {
    const env = loadCatalogImportEnv({
      ...REQUIRED_ENV,
      CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK: '',
    })

    expect(env.CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK).toBe(false)
  })

  it('ignores the removed threshold variables, whatever they hold', () => {
    const env = loadCatalogImportEnv({
      ...REQUIRED_ENV,
      IGDB_POPULARITY_THRESHOLD: '50',
      IGDB_HYPE_THRESHOLD: 'many',
    })

    expect(env).not.toHaveProperty('IGDB_POPULARITY_THRESHOLD')
    expect(env).not.toHaveProperty('IGDB_HYPE_THRESHOLD')
  })

  it.each(['DATABASE_URL', 'IGDB_CLIENT_ID', 'IGDB_CLIENT_SECRET'] as const)(
    'stops the import on a missing %s',
    (key) => {
      const source: Record<string, string> = { ...REQUIRED_ENV }
      delete source[key]

      expect(() => loadCatalogImportEnv(source)).toThrow('process.exit(1)')
    }
  )

  it('stops the import on an empty credential', () => {
    expect(() => loadCatalogImportEnv({ ...REQUIRED_ENV, IGDB_CLIENT_SECRET: '' })).toThrow(
      'process.exit(1)'
    )
  })

  it('stops the import on an override that is not a boolean', () => {
    expect(() =>
      loadCatalogImportEnv({
        ...REQUIRED_ENV,
        CATALOG_IMPORT_OVERRIDE_FRACTION_CHECK: 'yes please',
      })
    ).toThrow('process.exit(1)')
  })
})
