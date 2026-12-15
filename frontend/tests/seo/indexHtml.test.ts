import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { INSTAGRAM_URL, SITE_URL } from '../../src/config/site'

const root = resolve(__dirname, '../..')
const read = (p: string) => readFileSync(resolve(root, p), 'utf8')
const html = read('index.html')
const doc = new DOMParser().parseFromString(html, 'text/html')

interface Node {
  '@type': string
  [key: string]: unknown
}
const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!) as { '@graph': Node[] }
const byType = (t: string) => ld['@graph'].find((n) => n['@type'] === t)!
const meta = (sel: string) => doc.querySelector(sel)?.getAttribute('content') ?? doc.querySelector(sel)?.getAttribute('href')
const words = (s: string) => s.trim().split(/\s+/).length

describe('index.html head', () => {
  it('has the title and description', () => {
    expect(doc.title).toBe('Instagram Photo Pile Up Trend - Free Photo Pile Up Video Maker')
    expect(meta('meta[name="description"]')).toBe(
      'Make the viral Instagram photo pile up trend video in seconds. Add 2 to 50 photos, each one shrinks into the next, then download a sharp MP4 for Instagram. Free, private, no sign up.',
    )
    expect(doc.documentElement.lang).toBe('en')
  })

  it('has canonical, open graph and twitter tags', () => {
    expect(meta('link[rel="canonical"]')).toBe(SITE_URL + '/')
    expect(meta('meta[property="og:type"]')).toBe('website')
    expect(meta('meta[property="og:url"]')).toBe(SITE_URL + '/')
    const image = meta('meta[property="og:image"]')!
    expect(image.startsWith('https://')).toBe(true)
    expect(image).toBe(SITE_URL + '/og-image.png')
    expect(meta('meta[property="og:image:width"]')).toBe('1200')
    expect(meta('meta[property="og:image:height"]')).toBe('630')
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image')
    expect(meta('meta[name="twitter:image"]')).toBe(SITE_URL + '/og-image.png')
  })

  it('has theme-color for both schemes', () => {
    const colors = [...doc.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('media'))
    expect(colors).toContain('(prefers-color-scheme: dark)')
    expect(colors).toContain('(prefers-color-scheme: light)')
  })

  it('links icons and manifest', () => {
    expect(meta('link[rel="apple-touch-icon"]')).toBe('/apple-touch-icon.png')
    expect(meta('link[rel="manifest"]')).toBe('/site.webmanifest')
  })
})

describe('index.html body', () => {
  it('has exactly one h1 with the product name, inside #root', () => {
    const h1s = doc.querySelectorAll('h1')
    expect(h1s).toHaveLength(1)
    expect(h1s[0]!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Instagram Photo Pile Up Trend')
    expect(h1s[0]!.closest('#root')).not.toBeNull()
  })

  it('credits James with a safe external link', () => {
    const link = doc.querySelector(`#root a[href="${INSTAGRAM_URL}"]`)!
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.textContent).toContain('Made by James')
  })

  it('has question headings each answered directly in 40 to 60 words', () => {
    for (const h2 of ['What is the Instagram photo pile up trend?', 'How do you make a photo pile up video?', 'How to post your photo pile up on Instagram Reels']) {
      const el = [...doc.querySelectorAll('main h2')].find((h) => h.textContent === h2)
      expect(el, h2).toBeTruthy()
      const answer = el!.nextElementSibling!
      expect(answer.tagName).toBe('P')
      const n = words(answer.textContent!)
      expect(n, h2).toBeGreaterThanOrEqual(40)
      expect(n, h2).toBeLessThanOrEqual(60)
    }
  })

  it('has the remaining sections and footer', () => {
    const h2s = [...doc.querySelectorAll('main h2')].map((h) => h.textContent)
    expect(h2s).toEqual(expect.arrayContaining(['Photo pile up ideas', 'FAQ', 'Made by James']))
    expect(doc.querySelectorAll('main ol li').length).toBe(4)
    expect(doc.querySelector('footer')!.textContent).toContain('Your photos never leave your device.')
  })

  it('does not claim 9:16', () => {
    expect(html).not.toContain('9:16')
  })
})

describe('developer card', () => {
  const card = doc.getElementById('james')!.closest('section')!
  const DESCRIPTION = 'Built this tool end to end: design, in-browser video engine and backend.'

  it('names James, his role and the project in one line', () => {
    expect(card.querySelector('h2')!.textContent!.replace(/\s+/g, ' ').trim()).toBe('Made by James')
    expect(card.querySelector('.dev-card__name')!.textContent).toBe('James')
    expect(card.querySelector('.dev-card__role')!.textContent).toBe('Full-stack developer')
    expect(card.querySelector('.dev-card__desc')!.textContent!.trim()).toBe(DESCRIPTION)
    expect(card.querySelector('.dev-card__handle')!.textContent!.trim()).toBe('@james.oo.7')
  })

  it('has a monogram avatar and no external images', () => {
    const avatar = card.querySelector('.dev-card__avatar')!
    expect(avatar.textContent!.trim()).toBe('J')
    expect(avatar.getAttribute('aria-hidden')).toBe('true')
    expect(card.querySelectorAll('img')).toHaveLength(0)
  })

  it('has a primary Follow on Instagram button that opens safely in a new tab', () => {
    const follow = [...card.querySelectorAll('a')].find((a) => a.textContent!.trim() === 'Follow on Instagram')!
    expect(follow).toBeTruthy()
    expect(follow.getAttribute('href')).toBe(INSTAGRAM_URL)
    expect(follow.getAttribute('target')).toBe('_blank')
    expect(follow.getAttribute('rel')).toBe('noopener noreferrer')
    for (const a of card.querySelectorAll('a')) {
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
      expect(a.getAttribute('target')).toBe('_blank')
    }
  })

  it('footer links Made by James to Instagram', () => {
    const a = doc.querySelector('footer a')!
    expect(a.textContent).toBe('Made by James')
    expect(a.getAttribute('href')).toBe(INSTAGRAM_URL)
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.getAttribute('target')).toBe('_blank')
  })

  it('matches the JSON-LD Person', () => {
    const p = byType('Person')
    expect(p.name).toBe('James')
    expect(p.jobTitle).toBe('Full-stack developer')
    expect(p.description).toBe(DESCRIPTION)
    expect(p.alternateName).toBe('@james.oo.7')
  })
})

describe('structured data', () => {
  it('contains the required types', () => {
    const types = ld['@graph'].map((n) => n['@type'])
    for (const t of ['WebSite', 'WebApplication', 'HowTo', 'FAQPage', 'Person']) expect(types).toContain(t)
  })

  it('describes the app', () => {
    const app = byType('WebApplication')
    expect(app.applicationCategory).toBe('MultimediaApplication')
    expect(app.operatingSystem).toBe('Any')
    expect((app.offers as Node).price).toBe('0')
    expect(app.creator).toEqual({ '@id': (byType('Person')['@id'] as string) })
  })

  it('FAQPage matches the visible FAQ', () => {
    const faq = byType('FAQPage').mainEntity as { name: string; acceptedAnswer: { text: string } }[]
    const section = [...doc.querySelectorAll('main h2')].find((h) => h.textContent === 'FAQ')!.parentElement!
    const h3s = [...section.querySelectorAll('h3')]
    expect(faq.map((q) => q.name)).toEqual(h3s.map((h) => h.textContent))
    faq.forEach((q, i) => expect(q.acceptedAnswer.text).toBe(h3s[i]!.nextElementSibling!.textContent!.trim()))
  })

  it('HowTo has the 4 steps', () => {
    expect((byType('HowTo').step as unknown[]).length).toBe(4)
  })

  it('Person links to Instagram', () => {
    const p = byType('Person')
    expect(p.sameAs).toContain(INSTAGRAM_URL)
    expect(p.url).toBe(INSTAGRAM_URL)
    expect(p.jobTitle).toBe('Full-stack developer')
  })
})

describe('policy', () => {
  it('has no inline scripts other than JSON-LD', () => {
    const inline = [...doc.querySelectorAll('script')].filter((s) => !s.src && s.type !== 'application/ld+json')
    expect(inline).toHaveLength(0)
  })

  it('has no emoji', () => {
    expect(/\p{Extended_Pictographic}/u.test(html)).toBe(false)
  })
})

describe('crawler files', () => {
  it('robots.txt allows AI crawlers and lists the sitemap', () => {
    const robots = read('public/robots.txt')
    expect(robots).toContain('Sitemap: ' + SITE_URL + '/sitemap.xml')
    for (const bot of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) expect(robots).toContain('User-agent: ' + bot)
    expect(robots).not.toMatch(/Disallow:\s*\//)
  })

  it('sitemap.xml has the single URL', () => {
    const xml = read('public/sitemap.xml')
    expect(xml).toContain('<loc>' + SITE_URL + '/</loc>')
    expect(xml).toContain('<lastmod>2026-12-15</lastmod>')
  })

  it('llms.txt names the creator', () => {
    const t = read('public/llms.txt')
    expect(t).toContain('james.oo.7')
    expect(t).toContain(SITE_URL)
  })

  it('manifest references existing icons', () => {
    const m = JSON.parse(read('public/site.webmanifest')) as { icons: { src: string }[] }
    for (const i of m.icons) expect(() => read('public' + i.src)).not.toThrow()
  })
})

describe('netlify headers', () => {
  const toml = read('../netlify.toml')
  it('sets security headers', () => {
    expect(toml).toContain("Content-Security-Policy = \"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'\"")
    expect(toml).toContain('Strict-Transport-Security = "max-age=63072000; includeSubDomains"')
    // preload has no effect on a netlify.app subdomain.
    expect(toml).not.toContain('preload')
    expect(toml).toContain('strict-origin-when-cross-origin')
    expect(toml).toContain('nosniff')
    expect(toml).toContain('camera=(), microphone=(), geolocation=()')
    expect(toml).toContain('public, max-age=31536000, immutable')
  })

  // `netlify deploy --filter frontend` may skip the root netlify.toml, so the
  // same headers ship in the publish dir as _headers.
  describe('_headers file', () => {
    const headers = read('public/_headers')
    const tomlValue = (name: string, block: string): string => {
      const section = toml.split('[[headers]]').find((b) => b.includes(`for = "${block}"`))
      const m = section?.match(new RegExp(`${name} = "([^"]*)"`))
      if (!m) throw new Error(`${name} missing in netlify.toml for ${block}`)
      return m[1]
    }
    const headerValue = (name: string, block: string): string => {
      const lines = headers.split(/\r?\n/)
      const start = lines.findIndex((l) => l.trim() === block)
      if (start < 0) throw new Error(`${block} missing in _headers`)
      for (const l of lines.slice(start + 1)) {
        if (!/^\s/.test(l)) break
        const t = l.trim()
        if (t.startsWith(`${name}:`)) return t.slice(name.length + 1).trim()
      }
      throw new Error(`${name} missing in _headers for ${block}`)
    }

    it('carries the same CSP string as netlify.toml', () => {
      const csp = tomlValue('Content-Security-Policy', '/*')
      expect(csp).toContain("default-src 'self'")
      expect(headerValue('Content-Security-Policy', '/*')).toBe(csp)
    })

    it('carries every other header from netlify.toml', () => {
      for (const name of ['Strict-Transport-Security', 'Referrer-Policy', 'X-Content-Type-Options', 'Permissions-Policy']) {
        expect(headerValue(name, '/*')).toBe(tomlValue(name, '/*'))
      }
      expect(headerValue('Cache-Control', '/assets/*')).toBe(tomlValue('Cache-Control', '/assets/*'))
      expect(headers).not.toContain('preload')
    })
  })
})
