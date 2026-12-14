import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { buildFaqPageJsonLd, buildJsonLdGraph } from '@/lib/json-ld'
import { JsonLd } from './json-ld'

describe('JsonLd component', () => {
  it('renders one application/ld+json script tag and escapes </script> inside strings', () => {
    const data = buildJsonLdGraph([
      buildFaqPageJsonLd(
        [
          {
            question: 'Does </script><script>alert("xss")</script> break the tag?',
            answer: 'No, < is escaped as \\u003c.',
          },
        ],
        'en'
      ),
    ])

    const html = renderToStaticMarkup(<JsonLd data={data} />)
    const matches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]

    expect(matches).toHaveLength(1)
    expect(matches[0]![1]).not.toContain('</script>')
    expect(matches[0]![1]).not.toContain('<')
    expect(JSON.parse(matches[0]![1]!)).toEqual(data)
  })
})
