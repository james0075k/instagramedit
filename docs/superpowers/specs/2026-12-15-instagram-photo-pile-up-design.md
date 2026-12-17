# Instagram Photo Pile Up Trend — Design

Date: 2026-12-15
Status: Final draft, awaiting owner approval

## 1. Intent and why

The owner (developer handle **@james.oo.7**) wants their own version of the viral "year photo recap" tool
(reference: https://duque-year-recap.netlify.app/, by a different author). A visitor uploads photos, and the tool
renders a short video where **each photo shrinks and lands inside the next one**, forming a "pile" of nested photos.
Before downloading, the visitor is asked to follow the owner on Instagram.

Why: grow the owner's Instagram audience through a trending, shareable tool, and showcase the owner as a
full-stack developer (portfolio piece). Success = the tool feels premium and fast, produces videos that look sharp on
Instagram, ranks/gets cited for "photo pile up" / "photo recap" searches, and drives follows to @james.oo.7.

## 2. Goals

- Same core behavior as the reference: upload, reorder, place each photo's landing spot, preview playback, adjust
  duration, optional left/right overlay text, orientation choice, follow gate, MP4 download.
- **2 to 50 photos** (reference: 20).
- **No visible quality loss**: originals never re-compressed before rendering; export at high resolution and bitrate.
- Dark and light themes (system default + manual toggle, remembered), iPhone-style glassmorphism.
- Polished motion design for the UI (not just the video).
- Developer section/credit for the owner, with working Instagram follow link to https://www.instagram.com/james.oo.7/.
- SEO + GEO (generative-engine optimization: content structured so AI search engines can quote and cite it).
- Separate `frontend/` and `backend/` folders, real tests for both, deployed on Netlify.
- Resumable workflow: a progress file in the repo records what is done and what is next.

## 3. Non-goals

- No user accounts, no photo storage on a server, no server-side video rendering.
- No real "did they follow" verification — Instagram offers no public API for this. The gate is honor-based,
  same as the reference (clicking Follow unlocks Download).
- No music/audio track in v1.
- No native mobile app.

## 4. Anti-goals (failure even if it "works")

- Copying the reference's code, text, or branding. This is an original implementation of the same idea.
- Uploading users' photos anywhere.
- Blurry or blocky output, or videos that won't play on iPhone/Android/Instagram.
- Emojis anywhere in UI, copy, or code comments.
- Generic "template" look; janky or laggy animation; a crash with 50 large phone photos.
- A follow gate that is broken (link not opening the right profile) or that hard-blocks download forever.

## 5. Constraints

- Hosting: Netlify (static frontend + Netlify Functions). Function payload ~6 MB and short timeouts, which is why
  rendering stays in the browser.
- Browser support: latest Chrome, Edge, Safari (iOS 16.4+ / macOS), Firefox, Samsung Internet.
- Phones have limited memory: 50 decoded 12 MP photos (~2.4 GB) would crash a tab.
- Local env: Windows 11, Node 22, npm 10, git.

## 6. Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| A. Browser renders + encodes video (WebCodecs H.264 → MP4), backend = Netlify Functions for stats and config | Fast, private, full quality, free to host. Needs a MediaRecorder fallback for browsers without WebCodecs. | **Chosen** (owner picked) |
| B. Server renders video (upload photos, ffmpeg) | Slow, privacy cost, Netlify limits make 50 photos impossible, hosting cost. | Rejected |
| C. Single static HTML file like the reference, no backend | Simplest, but no tests structure, no frontend/backend split the owner asked for. | Rejected |

Framework choice (Claude's call, owner delegated "the proper framework for the best output"):

- **Frontend: Vite + React 19 + TypeScript.** Rich interactive editor state (photo list, selection, drag, playback,
  settings) fits React; Vite gives fast builds and small bundles.
- **Styling: hand-written CSS with CSS variables** (theme tokens) via CSS Modules. Glassmorphism needs precise control
  of `backdrop-filter`, layered borders and gradients; a utility framework adds little here.
- **UI animation: Motion (`motion/react`)** for layout transitions, list reordering, modal/sheet springs, and
  page-load reveals. Respects `prefers-reduced-motion`.
- **Video render: plain Canvas 2D** (an `OffscreenCanvas` where available). One render function used by both preview
  and export, so the downloaded video matches the preview frame for frame.
- **Video encode: WebCodecs `VideoEncoder` (H.264) + `mp4-muxer` library** producing a faststart MP4 that plays on
  phones and uploads cleanly to Instagram. WebCodecs H.264 covers Chrome, Edge, Safari 16.4+ and Samsung Internet,
  i.e. nearly all real users. Fallback (builder's call): `MediaRecorder` on `canvas.captureStream()` preferring MP4,
  WebM only as last resort, extension always matching the real container; when the fallback is used the UI says
  "For the best MP4, open in Chrome or Safari". Real-time recording, HD only. No ffmpeg.wasm (bundle size).
- **Backend: Netlify Functions (TypeScript)** in `backend/`, storing counters in **Netlify Blobs**.
- **Tests:** Vitest (unit, both packages), React Testing Library (components), Playwright (end-to-end in real
  Chromium/WebKit, including a real export that produces a playable MP4).
- **Monorepo:** npm workspaces (`frontend`, `backend`) with one root `netlify.toml`.

## 7. Product design

### 7.1 Screens and layout

Single-page app, three zones:

```
+--------------------------------------------------------------+
| [mark] Photo Pile Up          [theme]  [Download video]       |  glass top bar, sticky
+-------------------+------------------------------------------+
| Hero title        |                                          |
| subtitle, credit  |            STAGE (live preview)          |
| [Upload photos]   |       dotted backdrop, glass frame       |
| thumbnail strip   |                                          |
|  (drag to reorder)|    [Play]  0.0 / 12.4 s   scrubber       |
| selected photo:   |                                          |
|  earlier / later  |  format: Horizontal | Vertical           |
|  replace / remove |  quality: HD | 4K (if supported)         |
| duration slider   |  left text / right text                  |
+-------------------+------------------------------------------+
| Content sections: How it works, FAQ, About the developer      |
| Footer: credit, Instagram link, privacy note                  |
+--------------------------------------------------------------+
```

On mobile the sidebar stacks above the stage. The controls dock into a bottom glass sheet.

### 7.2 Core flow

1. Landing shows sample photos already animating in the stage (bundled, generated gradients/art, no third-party
   photos), so the effect is clear immediately.
2. "Upload photos" (file picker, multi-select, or drag-and-drop anywhere on the page). Accepts JPEG, PNG, WebP, HEIC
   where the browser can decode it (Safari). Min 2, max 50; extra files are rejected with a clear message.
3. Edit: select a thumbnail to choose where it lands inside the next photo (drag the inset box on the stage, or tap a
   spot). Reorder by drag or Move earlier/later. Replace or remove. "Back to sample photos" resets.
4. Settings: format, quality, duration slider (0.5x to 2x of auto duration, "Default" reset), optional left/right
   overlay text (rendered into the video).
5. Download: opens the glass follow modal. "Follow @james.oo.7 on Instagram" opens the profile in a new tab (or the
   Instagram app on phones) and unlocks "Download video". The unlock is remembered in localStorage so returning
   users are not asked again. Rendering shows a progress percentage and can be cancelled. Re-download with no changes
   reuses the finished file.

### 7.3 The animation (original design of the same idea)

- Each photo is drawn cover-cropped to fill the frame.
- The previous photo sits inside the current one as an inset at a user-chosen position (default bottom-right area),
  at inset scale 0.12, with no border and no shadow (owner feedback round 1: "no fade and no frame", matching the reference sample).
- Timeline per photo (owner feedback round 2, matched to the trend reels): a 180 ms full-screen pause, then a camera
  zoom-out in 12 held stop-motion steps (smoothstep in log-zoom space) with small deterministic camera nudges on the
  in-between steps; transitions alternate 1215 ms / 1350 ms. Inset scale 12%. Recursive drawing continues until layers
  become sub-pixel. The duration slider scales the whole timeline. Example: 6 photos = 7.4 s; 50 photos = 71.8 s.
- Video clips (owner feedback rounds 4-6): a Photos | Videos switch picks the mode; the two never mix. Photos mode takes
  2-50 photos, Videos mode 2-10 videos, and each mode keeps its own list while the other is shown. No trimming: a clip
  plays whole, exactly as added, at real speed while full-screen (the duration slider scales only photo beats and
  transitions). It shows its first frame while the camera zooms out into it; once shrunk (nested) it keeps playing in a
  loop while drawn at least 5% of the frame wide, and shows a still when smaller. The video is silent. Preview runs one player per playing clip (at most three on screen) plus the next one, parked on its first frame. The export decodes clip frames exactly (mediabunny/WebCodecs, sorted
  timestamps per clip, one forward pass) at export resolution.
- Each landing spot can be set by dragging on the preview or with Horizontal / Vertical sliders (0-100%).
- Overlay text (owner feedback round 3): two optional lines, centred in the middle by default (Text 1 above Text 2), each
  movable by dragging on the preview or with Horizontal / Vertical sliders, kept inside the frame. Text size 50-200%.
  Font picker: bundled self-hosted fonts (CSP allows same-origin fonts only), system fonts, or an uploaded font file
  (FontFace API, kept for the visit). Drawn on every frame.

### 7.4 Quality ("no compression")

- Originals are kept as `File` objects (cheap: browser keeps them on disk). Memory model (builder's call, recorded):
  - Preview: each photo is decoded once into a preview bitmap (longest edge ~1280px), released full decode after.
    50 previews ≈ 250 MB worst case, safe on phones.
  - Export: at any frame only the full-frame layer (and, during a transition, the next one) is large; every nested
    inset is small. So export decodes the needed originals on demand at exact export size with a tiny LRU cache
    (2–3 bitmaps) and uses preview bitmaps for insets. 4K therefore works with 50 photos on phones, limited only by
    encoder support. Changing format/quality needs no re-import.
- EXIF orientation honored.
- Formats (owner: same as the reference sample): Horizontal 4:3 and Vertical 3:4 only.
  Presets: HD 1600×1200 / 1200×1600 (identical to the sample) at ~12 Mbps; 4K 2880×2160 / 2160×2880 at ~35 Mbps
  when the encoder supports it.
  30 fps. H.264 High profile.
- Note shown in FAQ: every video format compresses; we use high bitrates so it is visually lossless.

### 7.5 Visual design

- Themes: dark (deep graphite with subtle colored ambient blobs behind glass) and light (warm off-white). System
  default, toggle in top bar, persisted. No flash of wrong theme (inline script sets theme before paint).
- Glass: translucent panels (`backdrop-filter: blur(24px) saturate(180%)`), 1px inner highlight border, soft
  shadows, large radii (20–28px), like iOS control center. Solid fallback when `backdrop-filter` is unsupported.
- Type: **Instrument Serif** (display headlines, italic accents), **Geist** (UI text), **Geist Mono** (numbers,
  timecodes). Self-hosted via Fontsource (no Google Fonts request, better privacy and speed).
- Buttons: pill primary (gradient accent), glass secondary, icon buttons with accessible labels. Icons: Lucide.
  No emojis.
- Motion: staggered reveal on load, springy thumbnail reorder, modal scale-in, button press feedback, progress ring
  during export. All reduced under `prefers-reduced-motion`.
- Accessibility: keyboard reachable controls, visible focus, AA contrast in both themes, ARIA labels, live region for
  status messages.

### 7.6 Developer details

Owner decided: credit reads **"Made by James"**, always linked to https://www.instagram.com/james.oo.7/
(handle shown as @james.oo.7). It appears in the hero byline, a "Made by James" section (name, role "Full-stack
developer", Follow on Instagram button), the follow modal, and the footer. Emitted as `Person` JSON-LD with
`sameAs` pointing to the Instagram profile. No other links.

## 8. Backend design (`backend/`)

Netlify Functions, TypeScript, served under `/api/*` via redirects:

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Liveness, version. |
| `GET /api/stats` | Public counters: videos created, follow clicks. Shown on the page ("12,345 piles made"). |
| `POST /api/events` | Body `{ type: "video_created" \| "follow_click" \| "upload", photos?, format? }`. Validated with Zod; increments counters in Netlify Blobs. No personal data, no photos, no IPs stored. |
| `GET /api/config` | Runtime config: Instagram handle/URL, max photos (50), feature flags. Frontend falls back to built-in defaults if unreachable. |

- Basic abuse protection: body size limit, schema validation, simple per-IP rate limit held in memory per function
  instance (best effort), CORS restricted to the site origin.
- The frontend never blocks on the backend: if `/api` fails, everything still works.

## 9. SEO and GEO

- Static, crawlable HTML content in `index.html` (hero, how it works, FAQ, about developer) so crawlers and AI
  engines see text without running JS; React mounts the editor into it.
- Title/description targeting "Instagram photo pile up trend", "photo pile up video maker", "photo recap video",
  "photo dump video maker", "year recap 2026". Keyword set reused in H1/H2s, FAQ, alt text, OG and JSON-LD.
- Extra crawlable sections for search depth: "What is the photo pile up trend", "How to make it for Instagram Reels",
  "Best photo pile up ideas", each answering one search question directly.
- Open Graph + Twitter card with a designed 1200×630 image; canonical URL; favicon set and web manifest.
- JSON-LD: `WebApplication`, `FAQPage`, `HowTo`, `Person` (owner), `BreadcrumbList`.
- `robots.txt`, `sitemap.xml`, `llms.txt` (plain-language summary for AI crawlers), clear question-style FAQ
  headings with direct answers (GEO).
- Performance targets: Lighthouse 95+ on Performance, Accessibility, Best Practices, SEO. Security headers via
  `netlify.toml` (CSP, HSTS, Referrer-Policy, Permissions-Policy).

## 10. Repository layout

```
/
  netlify.toml            build, functions dir, /api redirects, headers
  package.json            npm workspaces
  PROGRESS.md             resumable workflow log (done / next / how to run)
  README.md
  docs/superpowers/...    specs and plans
  frontend/
    index.html  public/ (robots, sitemap, llms.txt, og image, icons)
    src/
      app/        App shell, theme
      editor/     state (reducer), photo list, controls
      render/     timeline math, frame renderer (pure, tested)
      export/     WebCodecs encoder, MediaRecorder fallback, download
      gate/       follow modal
      api/        backend client
      styles/     tokens, glass
    tests/ (unit) e2e/ (Playwright)
  backend/
    netlify/functions/  health, stats, events, config
    src/                validation, store, rate limit (pure, tested)
    tests/
```

## 11. Testing

- Unit (Vitest): timeline math (durations, easing, which photo is on screen at time t), inset placement, cover crop,
  file validation (count limits, types), editor reducer (reorder, replace, remove), fingerprint/reuse logic,
  backend validation, counters, rate limit.
- Component (Testing Library): upload limits and messages, follow gate unlock flow, theme toggle persistence.
- End-to-end (Playwright): UI flows (upload 2 and 50 fixture photos, reorder, theme, follow gate) on Chromium and
  WebKit. Real export test runs on the branded Chrome channel (has H.264): verify the downloaded file is a valid MP4
  (ftyp/moov boxes, correct dimensions and duration). Run locally on Windows; scripts are CI-ready.
- CI-ready scripts: `npm test`, `npm run test:e2e`, `npm run build`. TDD for logic modules.

## 12. Deployment

Netlify site connected via Netlify CLI (`netlify deploy`), build `npm run build`, publish `frontend/dist`, functions
`backend/netlify/functions`. Owner logs in to Netlify once (`netlify login`). Optional custom domain later.

## 13. Left to the builder

Exact easing curves and timings within the ranges above, sample artwork, copy wording, icon choices, component
breakdown, error message wording.

## 14. Owner decisions

- Product name: **Instagram Photo Pile Up Trend** (used in title, H1, OG, JSON-LD, manifest). Short UI wordmark:
  "Photo Pile Up".
- Credit: "Made by James", linked to Instagram @james.oo.7. No other links.
- Address: free Netlify subdomain, target `instagram-photo-pile-up-trend.netlify.app` (nearest available variant if
  taken). The site URL lives in one config constant used by canonical, sitemap, OG, JSON-LD, llms.txt and CORS;
  CORS also allows Netlify deploy-preview origins.
- SEO must be strong: see section 9.
