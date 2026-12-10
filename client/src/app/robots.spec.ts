import { describe, expect, it } from 'vitest'
import robots from './robots'

describe('robots', () => {
  it('allows every crawler on the site, disallows admin and api, and names the sitemap', () => {
    expect(robots()).toEqual({
      rules: {
        userAgent: '*',
        allow: '/',
        disallow: ['/admin', '/api'],
      },
      sitemap: 'https://squadzr.app/sitemap.xml',
    })
  })
})
