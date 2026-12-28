import { describe, expect, it, vi } from 'vitest'
import { generateMetadata } from './page'

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))

describe('the Settings route', () => {
  it('has its own title and stays out of search', async () => {
    expect(await generateMetadata()).toEqual({
      title: 'title',
      robots: { index: false, follow: false },
    })
  })
})
