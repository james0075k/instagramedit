// Renders public/og-image.png and the PNG icons with Playwright Chromium.
// Run once: node scripts/og-image.mjs (needs `npx playwright install chromium`).
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const here = dirname(fileURLToPath(import.meta.url))
const pub = resolve(here, '../public')
const fontFile = resolve(here, '../../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2')
const font = readFileSync(fontFile).toString('base64')
const favicon = readFileSync(resolve(pub, 'favicon.svg'), 'utf8')

const card = `<!doctype html><html><head><style>
@font-face{font-family:'Instrument Serif';src:url(data:font/woff2;base64,${font}) format('woff2');}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;background:#07080b;color:#f5f6fa;font-family:system-ui,'Segoe UI',sans-serif;position:relative;overflow:hidden}
.b{position:absolute;border-radius:50%;filter:blur(110px)}
.b1{width:620px;height:620px;left:-140px;top:-180px;background:#5b4bff;opacity:.45}
.b2{width:560px;height:560px;right:-120px;bottom:-200px;background:#ff4f8b;opacity:.4}
.panel{position:absolute;inset:48px;border-radius:36px;background:rgba(22,24,32,.62);border:1px solid rgba(255,255,255,.12);box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}
.stack{position:absolute;right:110px;top:120px;width:390px;height:390px}
.stack i{position:absolute;border-radius:28px;border:1px solid rgba(255,255,255,.3)}
.s1{inset:0;background:linear-gradient(135deg,#6d5cff,#c2306f)}
.s2{inset:46px;background:linear-gradient(135deg,#8a7bff,#e0568f)}
.s3{inset:92px;background:linear-gradient(135deg,#a89cff,#f08aae)}
.s4{inset:138px;background:#fff}
.text{position:absolute;left:110px;top:150px;width:560px}
h1{font-family:'Instrument Serif',Georgia,serif;font-weight:400;font-size:96px;line-height:1.02;letter-spacing:-.01em}
h1 em{background:linear-gradient(120deg,#8a7bff,#ff5f9e);-webkit-background-clip:text;background-clip:text;color:transparent;padding-right:6px}
p{margin-top:28px;font-size:28px;color:#9ba1b3}
.by{position:absolute;left:110px;bottom:92px;font-size:28px;font-weight:600}
</style></head><body><div class="b b1"></div><div class="b b2"></div><div class="panel"></div>
<div class="stack"><i class="s1"></i><i class="s2"></i><i class="s3"></i><i class="s4"></i></div>
<div class="text"><h1>Instagram Photo <em>Pile Up</em> Trend</h1><p>Free photo pile up video maker</p></div>
<div class="by">Made by James</div></body></html>`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
  await page.setContent(card)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: resolve(pub, 'og-image.png') })

  for (const [name, size] of [['apple-touch-icon', 180], ['icon-192', 192], ['icon-512', 512]]) {
    const p = await browser.newPage({ viewport: { width: size, height: size } })
    await p.setContent(
      `<body style="margin:0;background:#07080b"><div style="width:${size}px;height:${size}px">${favicon.replace('width="64" height="64"', `width="${size}" height="${size}"`)}</div></body>`,
    )
    await p.screenshot({ path: resolve(pub, `${name}.png`) })
    await p.close()
  }
} finally {
  await browser.close()
}
