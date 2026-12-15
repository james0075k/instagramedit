# Instagram Photo Pile Up Trend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Netlify-hosted web app where visitors upload 2 to 50 photos and download a sharp MP4 in which each photo shrinks and lands inside the next one, gated by a "follow @james.oo.7" step.

**Architecture:** npm-workspaces monorepo. `frontend/` is a Vite + React 19 + TypeScript SPA that renders every frame on a Canvas 2D (one pure renderer shared by preview and export) and encodes H.264 MP4 in the browser through WebCodecs (via `mediabunny`). `backend/` holds Netlify Functions (v2, TypeScript) for health, config, stats and anonymous event counters stored in Netlify Blobs. Photos never leave the device.

**Tech Stack:** Node 22, npm 10, Vite 6, React 19, TypeScript 5 (strict), Motion (`motion/react`), lucide-react, Fontsource (Instrument Serif, Geist, Geist Mono), mediabunny, Zod, @netlify/blobs, @netlify/functions, Vitest, @testing-library/react, jsdom, Playwright, Netlify CLI.

**Spec:** `docs/superpowers/specs/2026-12-15-instagram-photo-pile-up-design.md`

## Global Constraints

- Product name: `Instagram Photo Pile Up Trend`. Short wordmark: `Photo Pile Up`.
- Credit text `Made by James`, always linking to `https://www.instagram.com/james.oo.7/` (handle shown `@james.oo.7`), `target="_blank" rel="noopener noreferrer"`.
- Site URL constant: `https://instagram-photo-pile-up-trend.netlify.app` (one constant per package; change once if the subdomain is taken).
- Photo count: min 2, max 50 (hard cap; owner confirmed). Users can replace or remove any photo.
- No emojis anywhere: UI copy, code, comments, commit messages.
- Photos are never sent over the network. The app must work fully if `/api/*` fails.
- No copying of the reference site's code or copy text.
- Fonts self-hosted via Fontsource only; no Google Fonts requests.
- TypeScript `strict: true` in both packages. No `any` in exported signatures.
- Every animation respects `prefers-reduced-motion: reduce`.
- Glass panels: `backdrop-filter: blur(24px) saturate(180%)`, with a solid fallback under `@supports not (backdrop-filter: blur(1px))`.
- Export: 30 fps, H.264, two shapes only: Horizontal 4:3 and Vertical 3:4 (owner: same format as the reference sample). Sizes and bitrates exactly as in Task 4's `EXPORT_PRESETS`.
- Resumable workflow: every task's commit step also ticks that task in `PROGRESS.md` and writes the next task's name under "Next".
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A batch containing an unsupported or corrupt file (HEIC on Chrome, a renamed .txt, a truncated JPEG) — the bad file is skipped with a named message, all others load. Test in Task 6.
2. Adding past the limit (45 photos present, 10 picked) — first 5 accepted, message says 5 were not added because the max is 50. Test in Task 6.
3. Extreme photos (48 MP, 10:1 panorama, 1:10 strip, EXIF-rotated portrait) — previews are resized, cover-crop fills the frame without distortion, no crash. Tests in Tasks 5 and 6.
4. Changing anything during export — all editing controls disabled while exporting; Cancel aborts, frees resources and leaves the app usable; next export works. Tests in Tasks 8 and 11.
5. Backend unreachable or blocked by an ad blocker — no error shown, stats badge hidden, follow gate and download still work. Tests in Tasks 10 and 13.

---

## File Structure

```
package.json                     workspaces, root scripts
netlify.toml                     build, publish, functions dir, headers
PROGRESS.md                      resumable task log
README.md
backend/
  package.json  tsconfig.json  vitest.config.ts
  src/config.ts                  SITE_URL, INSTAGRAM, MAX_PHOTOS, allowed origins
  src/validation.ts              Zod event schema, parseEvent
  src/rateLimit.ts               in-memory fixed-window limiter
  src/store.ts                   CounterStore interface, memory + Netlify Blobs impls
  src/http.ts                    json(), cors headers, origin check, body size guard
  src/handlers.ts                handleHealth/handleConfig/handleStats/handleEvents (pure, injectable deps)
  netlify/functions/{health,config,stats,events}.ts   thin v2 wrappers with config.path
  tests/*.test.ts
frontend/
  package.json  tsconfig.json  vite.config.ts  vitest.config.ts  playwright.config.ts
  index.html                     static SEO content + #app mount
  public/                        robots.txt sitemap.xml llms.txt site.webmanifest theme-init.js og-image.png icons
  scripts/og-image.mjs           renders og-image.png with Playwright
  src/main.tsx
  src/config/site.ts             site constants
  src/types.ts                   Photo, Settings, Format, Quality, Landing
  src/render/easing.ts           easeInOutCubic
  src/render/timeline.ts         durations, frameAt, photoSettledAtMs
  src/render/geometry.ts         EXPORT_PRESETS, coverRect, insetRect, landingFromPointer, defaultLanding
  src/render/renderer.ts         renderFrame
  src/photos/validate.ts         validateFiles
  src/photos/load.ts             loadPreview, FullResCache
  src/photos/samples.ts          createSamplePhotos
  src/editor/reducer.ts          editorReducer, initialState
  src/editor/useEditor.ts        hook wiring reducer + bitmap cleanup
  src/playback/usePlayback.ts
  src/export/fingerprint.ts      videoFingerprint
  src/export/exportVideo.ts      WebCodecs path + MediaRecorder fallback
  src/export/download.ts         triggerDownload, filename
  src/api/client.ts              trackEvent, getStats, getConfig
  src/gate/useFollowGate.ts
  src/gate/FollowGateModal.tsx
  src/theme/useTheme.ts
  src/components/*.tsx + *.module.css   TopBar, Sidebar, ThumbStrip, PhotoControls, DurationControl, Stage, PreviewCanvas, PlaybackBar, FormatPicker, TextInputs, ExportProgress, DropOverlay, StatusRegion, StatsBadge, Button
  src/styles/tokens.css glass.css global.css content.css
  src/App.tsx
  tests/**/*.test.ts(x)
  e2e/fixtures.ts e2e/mp4.ts e2e/*.spec.ts
```

---

### Task 1: Monorepo scaffold and progress log

**Files:**
- Create: `package.json`, `netlify.toml`, `PROGRESS.md`, `README.md`, `.gitignore`, `.nvmrc` (`22`)
- Create: `backend/package.json`, `backend/tsconfig.json`, `backend/vitest.config.ts`, `backend/src/config.ts`, `backend/tests/config.test.ts`
- Create: `frontend/` via Vite React-TS template, then `frontend/src/config/site.ts`, `frontend/vitest.config.ts`, `frontend/tests/site.test.ts`

**Interfaces:**
- Produces (frontend `src/config/site.ts`, backend `src/config.ts`, same values):
  `SITE_URL`, `SITE_NAME = 'Instagram Photo Pile Up Trend'`, `SHORT_NAME = 'Photo Pile Up'`, `CREATOR_NAME = 'James'`, `INSTAGRAM_HANDLE = 'james.oo.7'`, `INSTAGRAM_URL = 'https://www.instagram.com/james.oo.7/'`, `MIN_PHOTOS = 2`, `MAX_PHOTOS = 50`.
- Root scripts: `dev` (netlify dev), `build` (`npm run build -w frontend`), `test` (`npm test --workspaces`), `test:e2e` (`npm run test:e2e -w frontend`), `typecheck`.

- [ ] **Step 1:** Root `package.json` with `"private": true`, `"workspaces": ["frontend", "backend"]`, scripts above. `npm create vite@latest frontend -- --template react-ts`, delete template demo assets and CSS. Backend package: deps `zod`, `@netlify/blobs`, `@netlify/functions`; dev `typescript`, `vitest`. Frontend deps: `motion`, `lucide-react`, `mediabunny`, `@fontsource/instrument-serif`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`; dev `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `@playwright/test`. Root dev: `netlify-cli`.
- [ ] **Step 2:** `netlify.toml`:
  ```toml
  [build]
    command = "npm run build"
    publish = "frontend/dist"
  [functions]
    directory = "backend/netlify/functions"
    node_bundler = "esbuild"
  [dev]
    framework = "vite"
    targetPort = 5173
  ```
  Security headers come in Task 12.
- [ ] **Step 3: Write failing tests** `backend/tests/config.test.ts` and `frontend/tests/site.test.ts`: assert `INSTAGRAM_URL === 'https://www.instagram.com/james.oo.7/'`, `MAX_PHOTOS === 50`, `MIN_PHOTOS === 2`, `SITE_NAME === 'Instagram Photo Pile Up Trend'`, `SITE_URL` starts with `https://` and has no trailing slash.
- [ ] **Step 4:** Run `npm test` — expect FAIL (modules missing). Create both config files. Run `npm test` — PASS. Run `npm run build` — PASS.
- [ ] **Step 5:** `PROGRESS.md`: sections "How to run" (install, dev, test, e2e, deploy commands), "Tasks" (checkbox list of Tasks 1-14 by title), "Next", "Decisions" (link to spec). Tick Task 1.
- [ ] **Step 6: Commit** `chore: scaffold monorepo with frontend and backend workspaces`.

---

### Task 2: Backend core — validation, rate limit, counter store, http helpers

**Files:**
- Create: `backend/src/validation.ts`, `backend/src/rateLimit.ts`, `backend/src/store.ts`, `backend/src/http.ts`
- Test: `backend/tests/validation.test.ts`, `backend/tests/rateLimit.test.ts`, `backend/tests/store.test.ts`, `backend/tests/http.test.ts`

**Interfaces:**
- `type EventType = 'video_created' | 'follow_click' | 'upload'`
- `type TrackEvent = { type: EventType; photos?: number; format?: 'horizontal' | 'vertical' }`
- `parseEvent(body: unknown): { ok: true; event: TrackEvent } | { ok: false; error: string }` — Zod `.strict()`; `photos` integer 1..50.
- `type Stats = { videosCreated: number; followClicks: number; uploads: number }`
- `interface CounterStore { get(): Promise<Stats>; increment(type: EventType): Promise<Stats> }`
- `createMemoryStore(initial?: Partial<Stats>): CounterStore`
- `createBlobStore(): CounterStore` — `getStore('counters')`, key `stats`, read with `getWithMetadata(..., { type: 'json' })`, write `setJSON(key, next, { onlyIfMatch: etag })` (or `onlyIfNew` when absent), retry up to 3 times on conflict, then return last known value without throwing.
- `createRateLimiter(opts: { limit: number; windowMs: number; now?: () => number }): { check(key: string): boolean }` — defaults used by handlers: `limit 30`, `windowMs 60_000`.
- `isAllowedOrigin(origin: string | null): boolean` — allows `SITE_URL`, `https://deploy-preview-<digits>--instagram-photo-pile-up-trend.netlify.app`, `http://localhost:5173`, `http://localhost:8888`; null origin allowed (same-origin GET).
- `json(status: number, body: unknown, origin: string | null): Response` — sets `content-type`, `cache-control: no-store`, and CORS headers only for allowed origins.
- `readJsonBody(req: Request, maxBytes = 2048): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413 }>`

- [ ] **Step 1: Write failing tests.** Key cases:
  - `parseEvent({type:'video_created', photos: 12, format:'vertical'})` ok; `parseEvent({type:'hack'})`, `parseEvent({type:'upload', photos: 51})`, `parseEvent({type:'upload', extra: 1})`, `parseEvent('x')`, `parseEvent(null)` all `ok:false`.
  - Limiter with fake `now`: 30 `check('a')` true, 31st false, `check('b')` true, after `windowMs` advance `check('a')` true.
  - Memory store: `increment('follow_click')` twice gives `followClicks: 2`, others 0; mapping `video_created→videosCreated`, `upload→uploads`.
  - `isAllowedOrigin('https://evil.com')` false; `isAllowedOrigin('https://deploy-preview-12--instagram-photo-pile-up-trend.netlify.app')` true; `json(200,{},'https://evil.com')` has no `access-control-allow-origin`.
  - `readJsonBody` with 3000-byte body returns `{ok:false,status:413}`; invalid JSON returns 400.
- [ ] **Step 2:** `npm test -w backend` — FAIL.
- [ ] **Step 3:** Implement the four modules to the signatures above. `createBlobStore` is not unit-tested against real Blobs; keep its logic thin over a tested `incrementStats(prev: Stats, type: EventType): Stats` exported from `store.ts`.
- [ ] **Step 4:** `npm test -w backend` — PASS.
- [ ] **Step 5: Commit** `feat(backend): validation, rate limit, counter store and http helpers` (+ PROGRESS.md).

---

### Task 3: Backend functions

**Files:**
- Create: `backend/src/handlers.ts`, `backend/netlify/functions/health.ts`, `config.ts`, `stats.ts`, `events.ts`
- Test: `backend/tests/handlers.test.ts`

**Interfaces:**
- Consumes: Task 2 exports.
- `type Deps = { store: CounterStore; limiter: { check(key: string): boolean }; version: string }`
- `handleHealth(req: Request, deps: Deps): Promise<Response>` → `200 {status:'ok', version}`
- `handleConfig(req, deps)` → `200 {instagramHandle, instagramUrl, minPhotos, maxPhotos, features: {stats: true}}` with `cache-control: public, max-age=300`
- `handleStats(req, deps)` → `200 Stats`, `cache-control: public, max-age=30`
- `handleEvents(req, deps)` → `OPTIONS` 204 preflight; non-POST 405; disallowed origin 403; limiter false 429; body errors 400/413; invalid event 400 `{error}`; success 202 `{ok:true}`. Rate-limit key: `x-nf-client-connection-ip` header or `'unknown'`. IP is never stored.
- Each function file: `export default (req: Request) => handleX(req, deps)` and `export const config: Config = { path: '/api/<name>' }`. Deps built once per instance with `createBlobStore()`, `createRateLimiter({limit:30, windowMs:60_000})`, `version` from `process.env.COMMIT_REF ?? 'dev'`.

- [ ] **Step 1: Write failing tests** with `createMemoryStore()` and real Request objects: POST valid event from allowed origin → 202 and store incremented; same from `https://evil.com` → 403 and store unchanged; 31st request → 429; GET `/api/events` → 405; `handleStats` returns current counts; `handleConfig` returns `maxPhotos: 50` and the Instagram URL.
- [ ] **Step 2:** `npm test -w backend` — FAIL. **Step 3:** implement. **Step 4:** PASS. Also run `npx tsc -p backend --noEmit` — no errors.
- [ ] **Step 5:** Smoke: `npx netlify dev` then `curl http://localhost:8888/api/health` → `{"status":"ok",...}`. Record the command in PROGRESS.md.
- [ ] **Step 6: Commit** `feat(backend): health, config, stats and events functions`.

---

### Task 4: Timeline, easing and geometry (pure render math)

**Files:**
- Create: `frontend/src/types.ts`, `frontend/src/render/easing.ts`, `frontend/src/render/timeline.ts`, `frontend/src/render/geometry.ts`
- Test: `frontend/tests/render/timeline.test.ts`, `frontend/tests/render/geometry.test.ts`

**Interfaces (produced, used by Tasks 5-11):**
```ts
// types.ts
export type Format = 'horizontal' | 'vertical';   // 4:3 and 3:4, same as the reference sample
export type Quality = 'hd' | '4k';
export type Landing = { x: number; y: number };          // 0..100, where this photo lands inside the NEXT photo
export type Photo = {
  id: string; name: string; file: File | null;            // null for samples
  preview: ImageBitmap; width: number; height: number;    // natural (oriented) size of original
  landing: Landing; sample: boolean;
};
export type Settings = { format: Format; quality: Quality; durationScale: number; textLeft: string; textRight: string };
export type FrameState = { index: number; progress: number }; // progress: eased 0..1 of the zoom INTO photo `index`; 1 = settled
```
- `easeInOutCubic(x: number): number`
- Timeline constants: `HOLD_FIRST_MS = 900`, `TRANSITION_MS = 500`, `HOLD_MS = 450`, `HOLD_LAST_MS = 1200`. Every segment multiplied by `durationScale` (clamped 0.5..2).
- `totalDurationMs(n: number, scale: number): number` = `(HOLD_FIRST + (n-1)*TRANSITION + max(0,n-2)*HOLD + HOLD_LAST) * scale` for n ≥ 2; n=1 → `(HOLD_FIRST + HOLD_LAST)*scale`; n=0 → 0.
- `frameAt(tMs: number, n: number, scale: number): FrameState` — t clamped to [0,total]. During photo 0's hold: `{index:0, progress:1}`. During transition into photo i: `{index:i, progress: easeInOutCubic(local)}`. During hold of i: `{index:i, progress:1}`.
- `photoSettledAtMs(i: number, n: number, scale: number): number` — the time photo i's zoom-in ends (0 for i=0).
- `INSET_SCALE = 0.14`
- `EXPORT_PRESETS: Record<Quality, Record<Format, { width: number; height: number }>>` and `BITRATE: Record<Quality, number>`:
  - hd: `horizontal 1600x1200`, `vertical 1200x1600` (identical to the reference sample); bitrate `12_000_000`
  - 4k: `horizontal 2880x2160`, `vertical 2160x2880`; bitrate `35_000_000`
- `coverRect(srcW, srcH, dstW, dstH): { sx: number; sy: number; sw: number; sh: number }` — centered crop of the source matching dst aspect.
- `zoomFocus(landing: Landing, W: number, H: number): { fx: number; fy: number }` = `{ fx: W*landing.x/100, fy: H*landing.y/100 }`. (Zooming by `INSET_SCALE` about this point maps the full frame onto the inset rect.)
- `insetRect(landing, W, H): { x; y; w; h }` = `w = W*INSET_SCALE`, `x = W*(1-INSET_SCALE)*landing.x/100`, same for y/H.
- `landingFromPointer(px, py, W, H): Landing` — inverse of `insetRect` with the pointer at the inset's center, clamped 0..100.
- `defaultLanding(index: number): Landing` — cycles `[{x:86,y:82},{x:14,y:80},{x:84,y:18},{x:16,y:20}]`.

- [ ] **Step 1: Write failing tests:**
  - `totalDurationMs(10,1) === 10200`; `totalDurationMs(50,1) === 48200`; `totalDurationMs(10,2) === 20400`; `totalDurationMs(10,5) === 20400` (clamped); `totalDurationMs(2,1) === 2600`.
  - `frameAt(0,10,1)` → `{index:0,progress:1}`; `frameAt(900+250,10,1)` → index 1, progress `0.5` (±1e-9); `frameAt(900+500,10,1)` → `{index:1,progress:1}`; `frameAt(1e9,10,1)` → `{index:9,progress:1}`; `frameAt(-5,10,1)` → index 0.
  - `photoSettledAtMs(1,10,1) === 1400`; `photoSettledAtMs(2,10,1) === 2350`.
  - `easeInOutCubic(0)===0`, `(1)===1`, `(0.5)===0.5`, monotonic over 100 samples.
  - `coverRect(4000,1000,1600,1200)` → `sh===1000`, `sw≈1333.33`, `sx≈1333.33`, `sy===0`; `coverRect(1000,10000,1200,1600)` keeps `sw===1000` and centers vertically.
  - `insetRect({x:0,y:0},1600,1200)` → `{x:0,y:0,w:224,h:168}`; `{x:100,y:100}` puts the rect flush bottom-right; `landingFromPointer` of an inset's center round-trips to its landing; pointer outside frame clamps to 0/100.
  - Every `EXPORT_PRESETS` entry has even width and height and matches 4:3 (horizontal) or 3:4 (vertical) within 0.5%.
- [ ] **Step 2:** `npm test -w frontend` — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(render): timeline, easing and geometry`.

---

### Task 5: Frame renderer

**Files:**
- Create: `frontend/src/render/renderer.ts`
- Test: `frontend/tests/render/renderer.test.ts`, `frontend/tests/helpers/recordingContext.ts`

**Interfaces:**
- Consumes: Task 4.
- `type ImageSourceFn = (index: number, onScreenScale: number) => CanvasImageSource & { width: number; height: number }` — `onScreenScale` is the layer's size relative to the frame (1 = full frame). Export uses it to pick full-res vs preview (Task 8).
- `type RenderOptions = { textLeft: string; textRight: string; fontFamily: string; highlightIndex?: number }`
- `renderFrame(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, photos: Pick<Photo,'landing'>[], getImage: ImageSourceFn, state: FrameState, opts: RenderOptions): void`

**Algorithm (not determined by signature):**
1. Clear and fill black.
2. Camera: if `state.index > 0` and `progress < 1`, let `k = (1/INSET_SCALE) ** (1 - progress)` and `{fx,fy} = zoomFocus(photos[index-1].landing, W, H)`; apply `translate(fx,fy) scale(k) translate(-fx,-fy)`. (At progress 0 the inset of the previous photo exactly fills the frame; at 1 identity. Log-space zoom keeps apparent speed constant.)
3. `drawLayer(i, scale)`: draw `getImage(i, scale)` cover-cropped (via `coverRect`) to `0,0,W,H`; if `i > 0` and `W*scale*INSET_SCALE >= 1.5`: save, translate to `insetRect(photos[i-1].landing).x/y`, scale `INSET_SCALE`, draw a white print border (`lineWidth = W*0.012`) with drop shadow (`shadowBlur = W*0.02`, `rgba(0,0,0,.35)`), recurse `drawLayer(i-1, scale*INSET_SCALE)`, restore. Start with `drawLayer(state.index, cameraScale)` where cameraScale = k (or 1).
4. If `highlightIndex` is set and is `index-1`, stroke a 2px accent outline around that inset (preview only; export never passes it).
5. Reset transform; draw `textLeft` bottom-left and `textRight` bottom-right in `opts.fontFamily` at `H*0.06` px, white with soft shadow, padding `W*0.04`. Skip empty strings.
6. `imageSmoothingQuality = 'high'` throughout.

- [ ] **Step 1:** `recordingContext.ts`: a fake 2D context class that records `drawImage`, `translate`, `scale`, `save`, `restore`, `fillText`, `strokeRect` calls with arguments, and tracks the current transform scale. Fake images are `{width, height}` objects.
- [ ] **Step 2: Write failing tests:**
  - 3 photos, `{index:2, progress:1}`: drawImage called for indices 2, 1, 0 in that order (outer first); the second draw happens at accumulated scale 0.14, the third at 0.0196.
  - 50 photos settled at index 49: recursion stops once layer width < 1.5 px (for W=1600, depth ≤ 4); no stack overflow.
  - `{index:1, progress:0}`: effective transform maps the previous photo's inset rect onto `0,0,W,H` (check accumulated scale for photo 0 equals 1 within 1e-6).
  - getImage receives `onScreenScale` 1 for the outer layer when settled and `>0.9` for layer 0 at progress 0.
  - A 10:1 panorama source passes a `coverRect` crop (no distortion: `sw/sh === W/H`).
  - Text drawn only when non-empty; `fillText` uses font string containing `opts.fontFamily`.
  - No `highlightIndex` → no `strokeRect` with the accent color.
- [ ] **Step 3:** FAIL → implement → PASS.
- [ ] **Step 4: Commit** `feat(render): recursive pile-up frame renderer`.

---

### Task 6: Photo import — validation, previews, full-res cache, samples

**Files:**
- Create: `frontend/src/photos/validate.ts`, `frontend/src/photos/load.ts`, `frontend/src/photos/samples.ts`
- Test: `frontend/tests/photos/validate.test.ts`, `frontend/tests/photos/load.test.ts`

**Interfaces:**
- `type Rejection = { name: string; reason: 'type' | 'limit' | 'decode' }`
- `validateFiles(files: File[], existingCount: number, max = MAX_PHOTOS): { accepted: File[]; rejected: Rejection[] }` — accepted types: `image/jpeg`, `image/png`, `image/webp`, `image/heic`, `image/heif`, `image/avif`, plus empty type with extensions `.jpg .jpeg .png .webp .heic .heif .avif`. Order preserved. Over-limit files get `'limit'`.
- `rejectionMessage(rejected: Rejection[]): string | null` — e.g. `"5 photos were not added. The maximum is 50."`, `"notes.txt is not a supported image."`, `"IMG_1.heic could not be opened in this browser. Try JPEG or PNG."`; combined with a space when several reasons apply.
- `PREVIEW_MAX_EDGE = 1280`
- `loadPreview(file: File): Promise<{ preview: ImageBitmap; width: number; height: number }>` — first `createImageBitmap(file, { imageOrientation: 'from-image' })` to learn oriented size, then a resized bitmap (`resizeWidth/resizeHeight` keeping aspect, longest edge ≤ 1280, `resizeQuality: 'high'`), close the full one. Throws `DecodeError` on failure.
- `loadPhotos(files: File[], startIndex: number): Promise<{ photos: Photo[]; rejected: Rejection[] }>` — loads sequentially (bounded memory), decode failures become `'decode'` rejections, ids via `crypto.randomUUID()`, `landing = defaultLanding(startIndex + i)`.
- `class FullResCache { constructor(capacity = 3); get(photo: Photo, targetW: number, targetH: number): Promise<ImageBitmap>; clear(): void }` — decodes `photo.file` resized so it covers `targetW x targetH` at native-or-lower resolution (never upscales beyond original), LRU eviction closes bitmaps. Samples return `photo.preview`.
- `createSamplePhotos(): Promise<Photo[]>` — 6 generated 1600x1200 artworks on an OffscreenCanvas (layered gradients + soft shapes, distinct palettes), `sample: true`, `file: null`, names `Sample 1..6`.

- [ ] **Step 1: Write failing tests** (jsdom; stub `createImageBitmap` with `vi.stubGlobal`):
  - 45 existing + 10 jpegs → 5 accepted, 5 `'limit'`; message `"5 photos were not added. The maximum is 50."`. 50 existing + 1 → message `"1 photo was not added. The maximum is 50."` (singular).
  - `notes.txt` (`text/plain`) → `'type'`; `photo.HEIC` with empty type → accepted.
  - `loadPhotos` with one file whose stubbed decode rejects → that file in `rejected` as `'decode'`, others loaded, order preserved.
  - `loadPreview` of an 8000x6000 stub calls resize with longest edge 1280 and closes the first bitmap; a 6000x600 panorama → `resizeWidth 1280, resizeHeight 128`.
  - `FullResCache` capacity 3: 4th distinct photo evicts and `close()`s the least recently used; repeated `get` of the same photo/size decodes once.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3: Commit** `feat(photos): validation, preview loading, full-res cache and samples`.

---

### Task 7: Editor state

**Files:**
- Create: `frontend/src/editor/reducer.ts`, `frontend/src/editor/useEditor.ts`
- Test: `frontend/tests/editor/reducer.test.ts`

**Interfaces:**
```ts
export type EditorState = { photos: Photo[]; selectedId: string | null; settings: Settings; exporting: boolean };
export const DEFAULT_SETTINGS: Settings = { format: 'horizontal', quality: 'hd', durationScale: 1, textLeft: '', textRight: '' };
export type EditorAction =
  | { type: 'add'; photos: Photo[] }                 // replaces the list if it currently holds only samples; truncates at MAX_PHOTOS
  | { type: 'remove'; id: string }
  | { type: 'replace'; id: string; photo: Photo }    // keeps old landing and position
  | { type: 'move'; id: string; delta: -1 | 1 }
  | { type: 'reorder'; from: number; to: number }
  | { type: 'select'; id: string | null }
  | { type: 'setLanding'; id: string; landing: Landing } // clamped 0..100
  | { type: 'resetSamples'; photos: Photo[] }
  | { type: 'setSettings'; patch: Partial<Settings> } // durationScale clamped 0.5..2, text trimmed to 40 chars
  | { type: 'setExporting'; value: boolean };
export function editorReducer(s: EditorState, a: EditorAction): EditorState;
export function initialState(samples: Photo[]): EditorState;
```
- While `exporting` is true, every action except `setExporting` returns state unchanged.
- `useEditor(samples)` returns `[state, dispatch]` and closes `preview` bitmaps of photos that leave the list (remove, replace, add-over-samples is excluded for samples — samples are kept for reset).
- Removing the selected photo clears `selectedId`; removing down to fewer than 2 photos is allowed (download button disables, Task 11).

- [ ] **Step 1: Write failing tests:** add over samples replaces; add to user photos appends; add 60 → 50; move first with delta -1 is a no-op; reorder 0→2; replace keeps landing; setLanding clamps `{x:-5,y:140}` → `{x:0,y:100}`; durationScale 3 → 2; text of 60 chars → 40; actions ignored while exporting; remove selected clears selection.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3: Commit** `feat(editor): editor reducer and hook`.

---

### Task 8: Video export

**Files:**
- Create: `frontend/src/export/fingerprint.ts`, `frontend/src/export/exportVideo.ts`, `frontend/src/export/download.ts`
- Test: `frontend/tests/export/fingerprint.test.ts`, `frontend/tests/export/exportVideo.test.ts`, `frontend/tests/export/download.test.ts`

**Interfaces:**
- Consumes: Tasks 4, 5, 6 (`renderFrame`, `frameAt`, `totalDurationMs`, `EXPORT_PRESETS`, `BITRATE`, `FullResCache`).
- `videoFingerprint(photos: Photo[], settings: Settings): string` — stable string from ids, landings, order and all settings.
- `type ExportResult = { blob: Blob; mime: string; ext: 'mp4' | 'webm'; usedFallback: boolean }`
- `type ExportOptions = { photos: Photo[]; settings: Settings; fontFamily: string; onProgress: (p: number) => void; signal: AbortSignal }`
- `canExportQuality(q: Quality, f: Format): Promise<boolean>` — mediabunny `canEncodeVideo('avc', { width, height, bitrate })`.
- `exportVideo(o: ExportOptions): Promise<ExportResult>`
  - Primary: if `canExportQuality` true — `OffscreenCanvas` (or hidden canvas) at preset size; mediabunny `Output` with `Mp4OutputFormat({ fastStart: 'in-memory' })`, `BufferTarget`, `CanvasSource(canvas, { codec: 'avc', bitrate: BITRATE[q] })`; for frame `f` in `0..ceil(total/1000*30)`: compute `frameAt(f*1000/30, ...)`, pre-fetch needed full-res bitmaps via `FullResCache` (layers with `onScreenScale > 0.25` use full-res, others preview), `renderFrame`, `await source.add(f/30, 1/30)`, `onProgress(f/frames)`, check `signal.aborted` → throw `AbortError` after `output.cancel()`. Finalize, return `{ mime:'video/mp4', ext:'mp4', usedFallback:false }`. Clear cache in `finally`.
  - Fallback (no WebCodecs avc; if only 4k is unsupported, drop to hd first): `canvas.captureStream(30)` + `MediaRecorder` trying `video/mp4;codecs=avc1`, `video/mp4`, `video/webm;codecs=vp9`, `video/webm` with `videoBitsPerSecond: 12_000_000`; draw in real time with rAF; derive `ext` from the recorder's actual `mimeType`; `usedFallback: true`.
  - Before rendering: `await document.fonts.load('48px "Instrument Serif"')`.
- `exportFilename(settings: Settings, ext: string): string` → `photo-pile-up-<format>-<quality>.<ext>`, e.g. `photo-pile-up-vertical-4k.mp4`.
- `triggerDownload(blob: Blob, filename: string): void` — object URL + temporary `<a download>`, revoke after 60 s.

- [ ] **Step 1: Write failing tests:**
  - Fingerprint changes when order, a landing, format, quality, durationScale or text changes; identical inputs → identical string.
  - `exportVideo` with mediabunny mocked (`vi.mock('mediabunny')`) and a fake canvas: 2 photos at scale 1 adds `ceil(2600/1000*30) = 78` frames; progress reaches 1; aborting mid-way rejects with `AbortError` and calls `output.cancel()` and `FullResCache.clear()`.
  - When `canEncodeVideo` is false for 4k but true for hd, export uses the hd preset.
  - Fallback picks `webm` ext when recorder mimeType is `video/webm;codecs=vp9`.
  - `exportFilename({...DEFAULT_SETTINGS, format:'vertical', quality:'4k'}, 'mp4') === 'photo-pile-up-vertical-4k.mp4'`.
- [ ] **Step 2:** FAIL → implement → PASS. Real encoding is verified end-to-end in Task 13.
- [ ] **Step 3: Commit** `feat(export): WebCodecs MP4 export with MediaRecorder fallback`.

---

### Task 9: Design system, theme and app shell

**Files:**
- Create: `frontend/src/styles/tokens.css`, `glass.css`, `global.css`, `frontend/src/theme/useTheme.ts`, `frontend/public/theme-init.js`, `frontend/src/components/Button.tsx` + `.module.css`, `frontend/src/components/TopBar.tsx` + `.module.css`
- Modify: `frontend/src/main.tsx`, `frontend/index.html` (head: font preload, `theme-init.js` blocking script)
- Test: `frontend/tests/theme/useTheme.test.tsx`, `frontend/tests/components/TopBar.test.tsx`

**Interfaces:**
- `type ThemeChoice = 'light' | 'dark' | 'system'`; `useTheme(): { choice: ThemeChoice; resolved: 'light' | 'dark'; setChoice(c: ThemeChoice): void }` — storage key `ppu:theme`, sets `document.documentElement.dataset.theme = resolved`, follows `matchMedia('(prefers-color-scheme: dark)')` when `system`.
- `theme-init.js` sets `data-theme` before first paint from the same key (no flash).
- `Button` props: `variant: 'primary' | 'glass' | 'ghost' | 'icon'`, `size?: 'sm' | 'md' | 'lg'`, plus native button props; `icon` variant requires `aria-label`. Press feedback via Motion `whileTap={{ scale: 0.97 }}` (disabled under reduced motion).
- `TopBar` props: `{ onDownload(): void; downloadDisabled: boolean; downloadLabel: string }` — wordmark `Photo Pile Up`, theme toggle (icon button cycling light → dark → system, Lucide `Sun`/`Moon`/`Monitor`), primary pill `Download video`.

**Design tokens (decided):**
- Dark: `--bg #07080b`, `--surface rgba(22,24,32,.55)`, `--surface-strong rgba(28,30,40,.78)`, `--ink #f5f6fa`, `--muted #9ba1b3`, `--line rgba(255,255,255,.09)`, `--highlight rgba(255,255,255,.14)` (glass top edge), ambient blobs `#5b4bff` / `#ff4f8b` / `#14b8a6` at 18% opacity, blurred 120px.
- Light: `--bg #f4f2ee`, `--surface rgba(255,255,255,.55)`, `--surface-strong rgba(255,255,255,.8)`, `--ink #121318`, `--muted #5d6170`, `--line rgba(18,19,24,.08)`, `--highlight rgba(255,255,255,.9)`, same blobs at 22%.
- Accent gradient `linear-gradient(120deg, #6d5cff, #e2498a)`; radii `--r-sm 12px --r-md 20px --r-lg 28px`; font stacks `--font-display "Instrument Serif"`, `--font-ui "Geist Variable"`, `--font-mono "Geist Mono Variable"`.
- `.glass`: surface + `backdrop-filter: blur(24px) saturate(180%)`, 1px `--line` border, `inset 0 1px 0 var(--highlight)`, `0 20px 60px rgba(0,0,0,.25)` shadow; solid fallback.

- [ ] **Step 1: Write failing tests:** `setChoice('dark')` writes `ppu:theme=dark` and sets `data-theme="dark"`; `system` follows a mocked `matchMedia`; TopBar renders `Photo Pile Up`, Download button disabled when `downloadDisabled`, theme button has an accessible name containing "theme".
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** `npm run dev -w frontend`, check both themes in the browser, no flash on reload with `ppu:theme=light`.
- [ ] **Step 4: Commit** `feat(ui): design tokens, glass system, theme and top bar`.

---

### Task 10: API client and follow gate

**Files:**
- Create: `frontend/src/api/client.ts`, `frontend/src/gate/useFollowGate.ts`, `frontend/src/gate/FollowGateModal.tsx` + `.module.css`, `frontend/src/components/StatsBadge.tsx`
- Test: `frontend/tests/api/client.test.ts`, `frontend/tests/gate/FollowGateModal.test.tsx`

**Interfaces:**
- `trackEvent(type: 'video_created' | 'follow_click' | 'upload', data?: { photos?: number; format?: Format }): void` — `fetch('/api/events', { method:'POST', keepalive:true, ... })`, never throws, never awaited by callers.
- `getStats(): Promise<{ videosCreated: number; followClicks: number; uploads: number } | null>` — 3 s timeout via `AbortSignal.timeout`, `null` on any failure.
- `useFollowGate(): { unlocked: boolean; markFollowed(): void }` — key `ppu:followed` = `'1'`.
- `FollowGateModal` props: `{ open: boolean; onClose(): void; onDownload(): void }`. Content: title `One last step`, text `Follow @james.oo.7 on Instagram to unlock your download. It takes a second and supports the person who built this tool.`, link button `Follow @james.oo.7 on Instagram` (href `INSTAGRAM_URL`, Lucide `Instagram` icon) which calls `markFollowed()` and `trackEvent('follow_click')`; after click its label becomes `Following - thank you` and green state; primary `Download video` disabled until unlocked; hint `Tap follow to unlock your download.` hidden once unlocked. Focus trapped, Escape and backdrop close, Motion spring scale-in (opacity only under reduced motion). If already unlocked when opened, the parent skips the modal (Task 11).
- `StatsBadge`: shows `"<n> piles made"` with `Intl.NumberFormat` when `getStats()` returns data and `videosCreated >= 100`; renders nothing otherwise.

- [ ] **Step 1: Write failing tests:**
  - `getStats` resolves `null` when fetch rejects, when status is 500, and when it times out; `trackEvent` does not throw when fetch rejects.
  - Modal: Download disabled initially; clicking the follow link (href exactly `https://www.instagram.com/james.oo.7/`, `target="_blank"`, `rel` contains `noopener`) enables Download and sets `localStorage['ppu:followed']==='1'`; Escape calls `onClose`; text contains no emoji (regex `/\p{Extended_Pictographic}/u` finds nothing).
  - StatsBadge renders nothing when `getStats` returns null.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3: Commit** `feat(gate): follow gate modal, api client and stats badge`.

---

### Task 11: Editor UI — upload, thumbnails, stage, playback, settings, export flow

**Files:**
- Create: `frontend/src/playback/usePlayback.ts`, `frontend/src/components/Sidebar.tsx`, `ThumbStrip.tsx`, `PhotoControls.tsx`, `DurationControl.tsx`, `Stage.tsx`, `PreviewCanvas.tsx`, `PlaybackBar.tsx`, `FormatPicker.tsx`, `TextInputs.tsx`, `ExportProgress.tsx`, `DropOverlay.tsx`, `StatusRegion.tsx` (each with `.module.css`), `frontend/src/App.tsx`
- Test: `frontend/tests/playback/usePlayback.test.ts`, `frontend/tests/components/App.test.tsx`

**Interfaces:**
- Consumes: everything above.
- `usePlayback(totalMs: number): { playing: boolean; timeMs: number; play(): void; pause(): void; toggle(): void; seek(ms: number): void }` — rAF-driven, loops when playing from the end, clamps seek, autoplays samples on load (not under reduced motion).
- `PreviewCanvas` props: `{ photos: Photo[]; settings: Settings; state: FrameState; highlightIndex?: number; onLandingDrag?(landing: Landing): void }` — canvas sized to container with `devicePixelRatio` (max 2), aspect from `settings.format`, draws with `renderFrame` using previews; pointer drag on the highlighted inset calls `onLandingDrag(landingFromPointer(...))`; drop files on it forwards to App.
- App behavior (decided):
  - Startup: `createSamplePhotos()` → `initialState`.
  - Upload: hidden `<input type="file" multiple accept="image/*,.heic,.heif">` behind `Upload photos`; page-wide drag-and-drop shows `DropOverlay` (`Drop photos to add them`). Flow: `validateFiles` → `loadPhotos` → dispatch `add` → `StatusRegion` announces `rejectionMessage` or `"<n> photos added"`; `trackEvent('upload', {photos})`.
  - Copy limits line: `Add 2 to 50 photos`. Counter `<n> / 50`.
  - Selecting a thumbnail (photo i, not last): seek to `photoSettledAtMs(i+1, ...)`, pause, highlight inset of i inside i+1, enable landing drag; hint `Drag the highlighted photo to choose where it lands in the next one.` Last photo: hint `This is the final photo.`
  - ThumbStrip: Motion `Reorder` for drag reorder, keyboard: arrow keys move selection, `PhotoControls` buttons `Move earlier`, `Move later`, `Replace`, `Remove` (Lucide icons + labels), `Back to sample photos` link-button when user photos exist.
  - Stage meta line (Geist Mono): `<4:3|3:4> · <W> × <H> · <s.s> s`. `FormatPicker`: segmented control `Horizontal` / `Vertical` (same as the reference sample); quality segmented `HD` / `4K`, 4K disabled with tooltip `Not supported on this device` when `canExportQuality` is false.
  - `DurationControl`: range 50..200 (= scale ×100), labels `Faster` / `Slower`, value `s.s s`, `Default` resets (disabled at 1).
  - `TextInputs`: `Left text (optional)`, `Right text (optional)`, maxLength 40.
  - Download: disabled when fewer than 2 photos or exporting. Click → if `unlocked` start export else open `FollowGateModal`; modal `onDownload` → close and start export. Export: dispatch `setExporting(true)`, `ExportProgress` glass card with progress ring, percent, `Cancel`; on success `triggerDownload`, `trackEvent('video_created', {photos, format})`, cache `{fingerprint, blob}` so the same fingerprint downloads instantly; on `usedFallback` show `For the best MP4, open this page in Chrome or Safari.`; on error show `Something went wrong while making your video. Please try again.`; always `setExporting(false)`.
  - All editing controls `disabled={state.exporting}`.
  - Load-in animation: sidebar sections and stage stagger in (Motion, 60 ms stagger, 400 ms, ease `[0.22,1,0.36,1]`).
  - Layout: CSS grid `minmax(320px, 380px) 1fr` above 960px; stacked below, controls in a sticky bottom glass sheet on phones.

- [ ] **Step 1: Write failing tests** (`App.test.tsx`, jsdom, mocks for `createSamplePhotos`, `loadPhotos`, `exportVideo`, `canExportQuality`):
  - Renders sample state with Download enabled; uploading 3 files replaces samples and announces `3 photos added`.
  - Removing photos until 1 remains disables Download.
  - Download without `ppu:followed` opens the modal; with it set, calls `exportVideo` directly.
  - During a pending export, `Upload photos`, `Remove`, format buttons and duration slider are disabled; clicking `Cancel` aborts the signal and re-enables them.
  - Second download with unchanged fingerprint calls `triggerDownload` without calling `exportVideo` again.
  - `usePlayback`: `seek(-10)` → 0, `seek(total+1)` → total.
- [ ] **Step 2:** FAIL → implement → PASS.
- [ ] **Step 3:** Manual check in `npm run dev`: upload real phone photos, drag an inset, play, switch formats and themes, export HD and 4K, open the MP4 in the system player.
- [ ] **Step 4: Commit** `feat(ui): editor, stage, playback and export flow`.

---

### Task 12: SEO, GEO, content sections and security headers

**Files:**
- Modify: `frontend/index.html`, `netlify.toml`
- Create: `frontend/src/styles/content.css`, `frontend/public/robots.txt`, `sitemap.xml`, `llms.txt`, `site.webmanifest`, icons (`favicon.svg`, `apple-touch-icon.png` 180, `icon-192.png`, `icon-512.png`), `frontend/scripts/og-image.mjs`, `frontend/public/og-image.png`
- Test: `frontend/tests/seo/indexHtml.test.ts`

**Decisions:**
- `<title>`: `Instagram Photo Pile Up Trend - Free Photo Pile Up Video Maker`
- Meta description: `Make the viral Instagram photo pile up trend video in seconds. Add 2 to 50 photos, each one shrinks into the next, then download a sharp MP4 for Instagram. Free, private, no sign up.`
- Canonical, `og:*` (type website, image 1200x630 absolute URL), `twitter:card summary_large_image`, `theme-color` for both schemes, `lang="en"`.
- Body: `<header>` placeholder for React, `<main>` with `<div id="app">` (React mounts editor here) and an `<h1>Instagram Photo Pile Up Trend</h1>` + intro paragraph rendered statically inside the sidebar slot that React hydrates over (React renders the same H1 text), then static `<section>`s below the editor, each with an H2 phrased as the question and a direct 40-60 word answer first: `What is the Instagram photo pile up trend?`, `How do you make a photo pile up video?` (ordered list of 4 steps), `How to post your photo pile up on Instagram Reels`, `Photo pile up ideas` (year recap, travel dump, glow up, friendship, pet, baby first year), `FAQ` (`Is it free?`, `Are my photos uploaded?` - no, they never leave your device, `How many photos can I use?` - 2 to 50, `What quality is the video?` - 1600x1200 HD or 4K MP4, horizontal or vertical, visually lossless, `Does it work on iPhone?`, `Why do I need to follow on Instagram?`), `Made by James` (role Full-stack developer, follow button), `<footer>` with credit and `Your photos never leave your device.`
- JSON-LD (one `@graph`): `WebSite`, `WebApplication` (applicationCategory `MultimediaApplication`, `offers` price 0, `operatingSystem` Any, `creator` → Person), `HowTo` (the 4 steps), `FAQPage` (same Q/A text as the page), `Person` (`name` James, `url` and `sameAs` Instagram URL, `jobTitle` Full-stack developer).
- `robots.txt` allows all, including `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`; `Sitemap:` line. `sitemap.xml` single URL with `lastmod 2026-12-15`. `llms.txt`: title, one-paragraph summary, key facts (free, 2-50 photos, MP4 up to 4K, private, made by James @james.oo.7 with URL), how-to steps, FAQ.
- OG image: `og-image.mjs` launches Playwright Chromium, renders an HTML card (dark glass, nested photo stack illustration, title in Instrument Serif, `Made by James`), screenshots 1200x630 to `public/og-image.png`. Run once and commit the PNG.
- `netlify.toml` headers for `/*`: `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. `/assets/*`: `Cache-Control: public, max-age=31536000, immutable`.

- [ ] **Step 1: Write failing test** `indexHtml.test.ts` (reads `frontend/index.html` as text, parses with jsdom): exactly one `h1` with `Instagram Photo Pile Up Trend`; title and description as above; canonical equals `SITE_URL + '/'`; `og:image` absolute; JSON-LD parses and its `@graph` contains types `WebApplication`, `FAQPage`, `HowTo`, `Person`; FAQPage questions equal the page's FAQ `h3` texts; Person `sameAs` includes `INSTAGRAM_URL`; no inline `<script>` without a `type="application/ld+json"` (CSP); no emoji in the file.
- [ ] **Step 2:** FAIL → implement → PASS. Also a test that `public/robots.txt` contains `Sitemap: ` + SITE_URL and `public/llms.txt` contains `james.oo.7`.
- [ ] **Step 3:** `npm run build && npx vite preview` then run Lighthouse (`npx lighthouse http://localhost:4173 --only-categories=performance,accessibility,best-practices,seo --quiet --chrome-flags="--headless"`); all four ≥ 95. Fix and rerun until met; record scores in PROGRESS.md.
- [ ] **Step 4: Commit** `feat(seo): crawlable content, structured data, llms.txt, og image and headers`.

---

### Task 13: End-to-end tests

**Files:**
- Create: `frontend/playwright.config.ts`, `frontend/e2e/fixtures.ts`, `frontend/e2e/mp4.ts`, `frontend/e2e/editor.spec.ts`, `frontend/e2e/export.spec.ts`, `frontend/tests/e2e-helpers/mp4.test.ts`

**Interfaces:**
- `makePng(width: number, height: number, rgb: [number, number, number]): Buffer` — minimal PNG encoder with `node:zlib` (solid color plus a diagonal stripe so frames differ).
- `inspectMp4(buf: Buffer): { hasFtyp: boolean; hasMoov: boolean; moovBeforeMdat: boolean; width: number; height: number; durationSec: number }` — walks top-level boxes, reads `mvhd` timescale/duration and video `tkhd` width/height (16.16 fixed).
- Playwright projects: `chromium` and `webkit` for `editor.spec.ts`; `chrome` (channel `chrome`) for `export.spec.ts`. `webServer`: `npm run build && npx vite preview --port 4173`. `/api/*` is absent in preview, which exercises Review Focus 5.

- [ ] **Step 1:** Unit test `inspectMp4` against a hand-built box sequence (ftyp, moov with mvhd timescale 1000 duration 2600 and tkhd 1600x1200, mdat) → values match, `moovBeforeMdat` true.
- [ ] **Step 2:** `editor.spec.ts`:
  - Upload 2 PNGs via `setInputFiles` buffers → counter `2 / 50`, samples gone.
  - Upload 50, then 1 more → counter stays `50 / 50`, status `1 photo was not added. The maximum is 50.`.
  - Upload a `.txt` alongside → named rejection message, others added.
  - Reorder with `Move later`; select a thumbnail and drag its inset on the canvas → stage meta unchanged, no console errors.
  - Theme toggle persists after reload with no flash (`data-theme` correct on `DOMContentLoaded`).
  - Download opens the modal; the follow link has the exact Instagram href; clicking it (intercept popup and close) enables Download.
  - No `console.error` during the run, even though `/api/*` returns 404.
- [ ] **Step 3:** `export.spec.ts` (chrome channel): set `ppu:followed`, upload 3 PNGs, choose `Vertical`, `HD`, click Download, wait for the `download` event (timeout 120 s), read the file, `inspectMp4` → `hasFtyp`, `hasMoov`, `moovBeforeMdat`, `1200x1600`, duration `3.5 ± 0.1` s (`totalDurationMs(3,1) = 3500`). Second test: start export, click Cancel, controls re-enabled, a new export then succeeds.
- [ ] **Step 4:** `npx playwright install chromium webkit` then `npm run test:e2e` — all pass. If the `chrome` channel is not installed locally, `npx playwright install chrome`.
- [ ] **Step 5: Commit** `test(e2e): editor flows and real MP4 export`.

---

### Task 14: Deploy to Netlify and hand-off

**Files:**
- Modify: `PROGRESS.md`, `README.md`, site URL constants if the subdomain differs

- [ ] **Step 1:** Full verification: `npm run typecheck && npm test && npm run build && npm run test:e2e` — all green; paste summary into PROGRESS.md.
- [ ] **Step 2:** Owner runs `! npx netlify login` (interactive, needs their account). Then `npx netlify sites:create --name instagram-photo-pile-up-trend` (if taken, try `instagram-photo-pile-up-trend-james`, and update both `SITE_URL` constants, `isAllowedOrigin` preview pattern, `index.html`, `robots.txt`, `sitemap.xml`, `llms.txt`; rerun tests).
- [ ] **Step 3:** `npx netlify deploy --build` (draft) → open the draft URL: upload, export, follow link, `/api/health` returns ok, `/api/events` POST from page returns 202.
- [ ] **Step 4:** With owner confirmation, `npx netlify deploy --build --prod`. Verify production: page loads, `/api/stats` returns JSON, response headers include CSP and HSTS, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/og-image.png` all 200.
- [ ] **Step 5:** README: what it is, features, stack, architecture diagram (text), commands, deploy steps, credit to James with Instagram link. PROGRESS.md: all tasks ticked, live URL, "Next ideas" (custom domain, Google Search Console submission, music track).
- [ ] **Step 6: Commit** `docs: deployment, readme and progress hand-off`.
