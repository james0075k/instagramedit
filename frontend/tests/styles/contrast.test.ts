import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Read from disk: Vitest runs with css: false, so ?raw CSS imports resolve to an empty string.
const readSource = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const tokens = readSource('../../src/styles/tokens.css')
const topBarCss = readSource('../../src/components/TopBar.module.css')

function luminance(hex: string): number {
  const n = hex.replace('#', '')
  const channels = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function token(name: string, scope: 'root' | 'dark' | 'light' = 'root'): string {
  const blocks: Record<typeof scope, RegExp> = {
    root: /:root\s*\{([^}]*)\}/,
    dark: /:root\[data-theme='dark'\]\s*\{([^}]*)\}/,
    light: /:root\[data-theme='light'\]\s*\{([^}]*)\}/,
  }
  const block = blocks[scope].exec(tokens)?.[1] ?? ''
  const value = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`).exec(block)?.[1]
  if (!value) throw new Error(`token ${name} not found in ${scope}`)
  return value
}

function gradientStops(): string[] {
  const m = /--accent-gradient:\s*linear-gradient\(([^)]*)\)/.exec(tokens)
  if (!m) throw new Error('accent gradient not found')
  return m[1].match(/#[0-9a-fA-F]{6}/g) ?? []
}

describe('accent contrast (WCAG)', () => {
  it('gradient stops match --accent-from / --accent-to', () => {
    expect(gradientStops()).toEqual([token('--accent-from'), token('--accent-to')])
  })

  it('white button text meets AA 4.5:1 on both gradient stops', () => {
    for (const stop of gradientStops()) {
      expect(contrast('#ffffff', stop), `white on ${stop}`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('gradient wordmark text meets AA large-text 3:1 on both theme backgrounds', () => {
    for (const bg of [token('--bg', 'dark'), token('--bg', 'light')]) {
      for (const stop of gradientStops()) {
        expect(contrast(stop, bg), `${stop} on ${bg}`).toBeGreaterThanOrEqual(3)
      }
    }
  })

  it('wordmark is never below 24px so it counts as large text', () => {
    const wordmarkSizes = [...topBarCss.matchAll(/\.wordmark\s*\{[^}]*font-size:\s*(\d+)px/g)].map((m) => Number(m[1]))
    expect(wordmarkSizes.length).toBeGreaterThan(0)
    for (const size of wordmarkSizes) expect(size).toBeGreaterThanOrEqual(24)
  })
})
