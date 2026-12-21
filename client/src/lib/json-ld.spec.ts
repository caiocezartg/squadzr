import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import ptBR from '@/locales/pt-BR.json'
import {
  buildBreadcrumbListJsonLd,
  buildFaqPageJsonLd,
  buildGamePageJsonLd,
  buildLandingJsonLd,
  buildOrganizationJsonLd,
  buildPublicPageJsonLd,
  buildWebApplicationJsonLd,
  buildWebSiteJsonLd,
  serializeJsonLd,
} from './json-ld'
import { SITE_NAME, SITE_URL, siteDescription } from './site-metadata'

describe('JSON-LD builders', () => {
  it('builds a WebSite node at the home URL and in the language of the render', () => {
    expect(buildWebSiteJsonLd('en')).toEqual({
      '@type': 'WebSite',
      '@id': 'https://squadzr.app/#website',
      name: SITE_NAME,
      url: 'https://squadzr.app',
      inLanguage: 'en',
      publisher: { '@id': `${SITE_URL}/#organization` },
    })

    expect(buildWebSiteJsonLd('pt-BR')).toEqual({
      '@type': 'WebSite',
      '@id': 'https://squadzr.app/pt-br/#website',
      name: SITE_NAME,
      url: 'https://squadzr.app/pt-br',
      inLanguage: 'pt-BR',
      publisher: { '@id': `${SITE_URL}/#organization` },
    })
  })

  it('builds an Organization node with the SVG logo, an empty sameAs list and the About page', () => {
    expect(buildOrganizationJsonLd('en')).toEqual({
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: SITE_NAME,
      url: SITE_URL,
      logo: 'https://squadzr.app/squadzr-logo.svg',
      sameAs: [],
      mainEntityOfPage: 'https://squadzr.app/about',
    })
  })

  it('points the Organization at the About page of the render, keeping one @id in both languages', () => {
    const english = buildOrganizationJsonLd('en')
    const portuguese = buildOrganizationJsonLd('pt-BR')

    expect(portuguese).toEqual({ ...english, mainEntityOfPage: 'https://squadzr.app/pt-br/about' })
    expect(portuguese['@id']).toBe(english['@id'])
    expect(buildPublicPageJsonLd('pt-BR')['@graph'][1]).toEqual(portuguese)
    expect(buildLandingJsonLd('en', en.landing.faq.items)['@graph'][1]).toEqual(english)
  })

  it('builds a free GameApplication WebApplication node on the landing of the render', () => {
    expect(buildWebApplicationJsonLd('pt-BR')).toMatchObject({
      '@id': 'https://squadzr.app/pt-br/#webapp',
      url: 'https://squadzr.app/pt-br',
      description: siteDescription('pt-BR'),
      inLanguage: 'pt-BR',
    })
    expect(buildWebApplicationJsonLd('en')).toEqual({
      '@type': 'WebApplication',
      '@id': 'https://squadzr.app/#webapp',
      name: SITE_NAME,
      url: 'https://squadzr.app',
      description: siteDescription('en'),
      inLanguage: 'en',
      applicationCategory: 'GameApplication',
      operatingSystem: 'Web',
      offers: {
        '@type': 'Offer',
        price: 0,
        priceCurrency: 'USD',
      },
    })
  })

  it('builds a FAQPage node matching every entry in order', () => {
    const faq = buildFaqPageJsonLd(en.landing.faq.items, 'en')

    expect(faq).toEqual({
      '@type': 'FAQPage',
      '@id': 'https://squadzr.app/#faq',
      inLanguage: 'en',
      mainEntity: en.landing.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.answer,
        },
      })),
    })
  })

  it('builds a public page graph with WebSite and Organization only', () => {
    const graph = buildPublicPageJsonLd('pt-BR')

    expect(graph['@context']).toBe('https://schema.org')
    expect(graph['@graph'].map((node) => node['@type'])).toEqual(['WebSite', 'Organization'])
    expect(graph['@graph'][0]).toMatchObject({ '@type': 'WebSite', inLanguage: 'pt-BR' })
  })

  it('builds a BreadcrumbList from a trail, positions from 1, named after its last step', () => {
    expect(
      buildBreadcrumbListJsonLd([
        { name: 'Squadzr', url: 'https://squadzr.app/pt-br' },
        { name: 'Jogos', url: 'https://squadzr.app/pt-br#jogos' },
        { name: 'Valorant', url: 'https://squadzr.app/pt-br/games/valorant' },
      ])
    ).toEqual({
      '@type': 'BreadcrumbList',
      '@id': 'https://squadzr.app/pt-br/games/valorant#breadcrumb',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Squadzr', item: 'https://squadzr.app/pt-br' },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Jogos',
          item: 'https://squadzr.app/pt-br#jogos',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Valorant',
          item: 'https://squadzr.app/pt-br/games/valorant',
        },
      ],
    })
  })

  it('builds a Game Page graph from the public page nodes and the trail', () => {
    const trail = [{ name: 'Squadzr', url: 'https://squadzr.app' }]
    const graph = buildGamePageJsonLd('pt-BR', trail)

    expect(graph['@graph']).toEqual([
      ...buildPublicPageJsonLd('pt-BR')['@graph'],
      buildBreadcrumbListJsonLd(trail),
    ])
  })

  it('builds a landing graph with WebSite, Organization, WebApplication and FAQPage', () => {
    const graph = buildLandingJsonLd('pt-BR', ptBR.landing.faq.items)

    expect(graph['@context']).toBe('https://schema.org')
    expect(graph['@graph'].map((node) => node['@type'])).toEqual([
      'WebSite',
      'Organization',
      'WebApplication',
      'FAQPage',
    ])
    const faqNode = graph['@graph'][3]
    expect(faqNode).toMatchObject({
      '@type': 'FAQPage',
      '@id': 'https://squadzr.app/pt-br/#faq',
      inLanguage: 'pt-BR',
    })
    if (faqNode && '@type' in faqNode && faqNode['@type'] === 'FAQPage') {
      expect(faqNode.mainEntity).toHaveLength(ptBR.landing.faq.items.length)
    }
  })

  it('escapes < so a </script> payload inside a string cannot close the script tag', () => {
    const payload = {
      '@context': 'https://schema.org',
      '@graph': [
        buildFaqPageJsonLd(
          [{ question: 'Safe?</script><script>alert(1)</script>', answer: 'Yes < 100%.' }],
          'en'
        ),
      ],
    }

    const serialized = serializeJsonLd(payload)

    expect(serialized).not.toContain('</script>')
    expect(serialized).not.toContain('<')
    expect(serialized).toContain('\\u003c/script>')
    expect(JSON.parse(serialized)).toEqual(payload)
  })
})
