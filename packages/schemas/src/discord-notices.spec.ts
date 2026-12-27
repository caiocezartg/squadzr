import { describe, expect, it } from 'vitest'
import {
  discordNoticesLocaleInputSchema,
  discordNoticesStatusSchema,
  enableDiscordNoticesInputSchema,
  localeSchema,
} from './index'

describe('localeSchema', () => {
  it.each(['en', 'pt-BR'])('accepts %s', (locale) => {
    expect(localeSchema.parse(locale)).toBe(locale)
  })

  it.each(['pt-br', 'fr', '', undefined])('refuses %j', (locale) => {
    expect(localeSchema.safeParse(locale).success).toBe(false)
  })
})

describe('enableDiscordNoticesInputSchema', () => {
  it('accepts a locale with the code of an install, and without one', () => {
    expect(enableDiscordNoticesInputSchema.parse({ locale: 'en', code: 'abc' })).toEqual({
      locale: 'en',
      code: 'abc',
    })
    expect(enableDiscordNoticesInputSchema.parse({ locale: 'pt-BR' })).toEqual({ locale: 'pt-BR' })
  })

  it.each([
    ['no locale', { code: 'abc' }],
    ['an empty code', { locale: 'en', code: '' }],
    ['an oversized code', { locale: 'en', code: 'a'.repeat(513) }],
  ])('refuses %s', (_label, input) => {
    expect(enableDiscordNoticesInputSchema.safeParse(input).success).toBe(false)
  })

  it('drops a Discord account id sent by the client', () => {
    expect(
      enableDiscordNoticesInputSchema.parse({ locale: 'en', discordId: '123' })
    ).not.toHaveProperty('discordId')
  })
})

describe('discordNoticesLocaleInputSchema', () => {
  it('requires a supported locale', () => {
    expect(discordNoticesLocaleInputSchema.parse({ locale: 'en' })).toEqual({ locale: 'en' })
    expect(discordNoticesLocaleInputSchema.safeParse({ locale: 'de' }).success).toBe(false)
  })
})

describe('discordNoticesStatusSchema', () => {
  it('describes a server that sends no notices', () => {
    const status = { available: false, enabled: false, disabledReason: null, installUrl: null }

    expect(discordNoticesStatusSchema.parse(status)).toEqual(status)
  })

  it('refuses an unknown reason', () => {
    expect(
      discordNoticesStatusSchema.safeParse({
        available: true,
        enabled: false,
        disabledReason: 'expired',
        installUrl: null,
      }).success
    ).toBe(false)
  })
})
