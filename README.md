<div align="center">

<img src="frontend/public/og-image.png" alt="Instagram Photo Pile Up Trend" width="100%" />

# Instagram Photo Pile Up Trend

**Each photo shrinks into the next until your whole story sits in one frame.**

[**Open the app**](https://photo-pile-up-trend-james.netlify.app) ·
[How it works](#how-it-works) ·
[Run locally](#run-locally) ·
[Deploy](#deploy)

![React 19](https://img.shields.io/badge/React-19-149eca)
![Vite 8](https://img.shields.io/badge/Vite-8-646cff)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Netlify](https://img.shields.io/badge/Netlify-Functions-00ad9f)
![Lighthouse](https://img.shields.io/badge/Lighthouse-95%20%7C%20100%20%7C%20100-0cce6b)

</div>

---

## Features

| | |
|---|---|
| **2 to 50 photos** | Upload, reorder, replace or remove at any time |
| **Choose the landing spot** | Drag where each photo lands inside the next one |
| **Full-quality export** | MP4 in HD (1600x1200 / 1200x1600) or 4K, no recompression of your photos |
| **Horizontal or vertical** | 4:3 for posts, 3:4 for portrait |
| **Private by design** | Photos never leave the device: decoding, rendering and encoding run in the browser |
| **Light and dark themes** | Glass interface that works on phones, tablets and desktops |
| **Picks up where you left off** | Your session is kept on the device for 7 days |

## How it works

1. **Add photos.** They are decoded on the device; nothing is uploaded.
2. **Arrange.** Set the order, pick where each photo lands, adjust the duration.
3. **Preview.** A canvas renderer plays the pile-up live, using the same code as the export.
4. **Download.** The video is encoded in the browser with WebCodecs (H.264 MP4), with a MediaRecorder fallback on older browsers.

## Tech stack

| Part | Built with |
|---|---|
| `frontend/` | Vite 8, React 19, TypeScript, Motion, Canvas 2D, WebCodecs via mediabunny, Web Workers, IndexedDB |
| `backend/` | Netlify Functions (TypeScript), Netlify Blobs, Zod. Anonymous counters only: `/api/health`, `/api/config`, `/api/stats`, `/api/events` |
| Tests | Vitest and Testing Library (unit), Playwright on Chromium, WebKit and Chrome (end to end, including a real MP4 export) |
| Quality | Strict CSP and security headers, structured data for search and AI answers, `llms.txt`, Lighthouse mobile 95 / 100 / 100 |

## Run locally

Requires Node.js 20 or newer.

```bash
npm install
npm run dev          # app and functions via Netlify Dev
npm test             # unit tests, frontend and backend
npm run typecheck
npm run build        # production build in frontend/dist
npm run test:e2e     # Playwright end-to-end tests
```

## Deploy

```bash
npm run build
npx netlify deploy --prod --filter frontend \
  --site 773844ca-a400-484a-b67c-b0705c90d5f1 \
  --dir frontend/dist --functions backend/netlify/functions --no-build
```

## Project layout

```text
frontend/   React app, renderer, exporter, static SEO content, e2e tests
backend/    Netlify Functions and their unit tests
docs/       design spec and implementation plan
PROGRESS.md build log, decisions and how to resume work
```

## Credits

Made by **James**, full-stack developer.
Follow on Instagram: [@james.oo.7](https://www.instagram.com/james.oo.7/)
