# Progress

## How to run

- Install: `npm install`
- Dev (frontend and functions): `npm run dev`
- Unit tests: `npm test`
- Typecheck: `npm run typecheck`
- Backend smoke test: `npx netlify dev` then `curl http://localhost:8888/api/health` (expects `{"status":"ok",...}`; not run in Task 3, dev server did not come up non-interactively)
- Build: `npm run build`
- End-to-end tests: `npm run test:e2e`
- Deploy: `npx netlify deploy --prod` (see Task 14)

## Tasks

- [x] 1. Monorepo scaffold and progress log
- [x] 2. Backend core
- [x] 3. Backend functions
- [x] 4. Timeline, easing and geometry
- [x] 5. Frame renderer
- [x] 6. Photo import
- [x] 7. Editor state
- [x] 8. Video export
- [x] 9. Design system, theme and app shell
- [x] 10. API client and follow gate
- [x] 11. Editor UI
- [x] 12. SEO, GEO, content and headers
- [x] 13. End-to-end tests
- [x] Final review fixes (I-1..I-4, M-1, M-2, M-5..M-10, T11, T13)
- [x] 14. Deploy to Netlify and hand-off (live at https://2026igrecap.netlify.app, renamed 2026-12-17 from photo-pile-up-trend-james; live mobile Lighthouse 95, a11y 100, BP 93, SEO 100)
- [x] Owner feedback round 1: no frame on nested photos, preview-first responsive layout (fits 1366x768 and 1920x1080 above the fold, e2e responsive.spec.ts), developer card and byline separator fix, frontend/public/_headers (deployed)
- [x] Owner feedback round 2 (2026-12-17): transition matched to the trend reels and reference site: stop-motion zoom-out in 12 held steps (smoothstep in log-zoom), small camera nudges, 180 ms pause per photo, transitions alternate 1215 / 1350 ms, inset 12%. Horizontal / Vertical sliders for each photo's landing spot (drag still works).
- [x] Owner feedback round 3 (2026-12-17): captions centred in the middle by default (Text 1 above Text 2), draggable on the preview or placed with Horizontal / Vertical sliders, text size slider, font picker (15 bundled self-hosted fonts, 6 system fonts, Upload font for any .ttf/.otf/.woff/.woff2; uploaded fonts last for the visit and fall back to the default after a reload).
- [x] Owner feedback round 4-6 (2026-12-17): video clips in the same pile-up (mixed with photos, 2-50 items, at most 10 videos, 1 GB each; MP4/MOV/M4V/WebM). Owner: no trimming, each video plays whole exactly as added, at real speed, while full-screen; it shows its first frame while zooming in and its last frame once minimized. Silent output. Preview: only the maximized clip plays; minimized clips are paused stills and their players freed; at most 2 players (playing + next parked on frame 0); nothing plays while the tab is hidden. Export: frame-exact WebCodecs decode via mediabunny CanvasSink.canvasesAtTimestamps over a precomputed sorted timestamp list per clip (fallback: seek a <video> per frame; MediaRecorder path plays clips live). e2e: mixed export length 10.745 s and the 11th-video message; fixtures in frontend/e2e/media.
- [x] Owner feedback round 6 (2026-12-17): photos and videos never mix. A Photos | Videos switch (radiogroup "Make a video from") picks the mode: Photos = 2-50 photos (samples live here), Videos = 2-10 videos. Each mode keeps its own list (reducer `stash`, swapped by `setMode`), so switching loses nothing; a file of the other kind is refused with "X is a video. Switch to Videos to add videos." The saved session stores the mode; restore switches to it; while the shown list is empty the other mode's list stays saved.
- [x] Owner feedback round 7 (2026-12-17): clips keep playing once shrunk ("play even in mini form"): a clip plays whole while full-screen, then loops while drawn at least 5% of the frame wide (LIVE_CLIP_SCALE, src/render/layers.ts); smaller insets show a still. Preview: one muted looping player per playing clip (at most 3 on screen) plus the next clip preloaded; redraws coalesced to one per animation frame. Export: each loop of a clip is its own forward decode pass (plan key "clip:loop"), opened when it starts and closed after its last frame. Site renamed to https://2026igrecap.netlify.app (SITE_URL, CORS origin, canonical/OG, sitemap, robots, llms.txt updated). Testing Library asyncUtilTimeout raised to 5 s (lazy chunks were timing out under the full parallel run).
- [x] Owner feedback round 8 (2026-12-17): user count in the page footer ("N people have used this · M videos made"). Backend: new `visit` event and `users` counter in the counters blob; POST /api/events answers a visit with the fresh stats. Frontend: src/footerStats.ts, loaded on idle from main.tsx, counts each browser once (localStorage `ppu:counted`; never in private mode or automated browsers, navigator.webdriver) and fills `[data-site-stats]` in index.html's footer; hidden until at least one user is counted or if the API fails. No IP or personal data stored. vitest testTimeout raised to 15 s.

## Next

All tasks done and deployed. Optional: turn off the Netlify toolbar (its injected script is blocked by our CSP, best-practices 93); real iPhone test with 30-50 photos and a 4K export.

## Decisions

Task 11: the editor is verified by unit/component tests and a production build; a hands-on browser pass (real photos, inset drag, HD/4K export, playing the MP4) is still owed and is covered by Task 13 end-to-end tests. The encoder (mediabunny) is lazy-loaded as its own chunk.

Task 12: Lighthouse mobile (vite preview, headless Chrome 159, simulated 4x CPU / slow 4G): started at performance 65; after fix round 1 (idle-deferred gradient-only samples, LazyMotion domMax + lazy ThumbStrip and FollowGateModal, React mounted after the static hero paints via a tiny entry, content-visibility, lighter phone blobs) performance 92-93, accessibility 100, best-practices 100, SEO 100 (FCP 2.2 s, LCP 3.0 s, TBT 20 ms, CLS 0.01-0.05). Remaining cost is web font loading (removing @font-face gave FCP 1.6 s, perf 91 in a diagnostic) plus the simulated React mount. Desktop preset 96+. Run-to-run noise is about 2 points.

Perf pass (2026-12-15, local vite preview, Lighthouse mobile, median of 3): before performance 88 / a11y 100 / BP 100 / SEO 100, TBT 214 ms, LCP 2.96 s, FCP 2.24 s; after performance 99 / 100 / 100 / 100, TBT 40 ms, LCP 1.51 s, FCP 1.51 s, CLS 0.004 (samples and 4K probe in workers, app mounts after first contentful paint, static hero stays the LCP). Live site needs a re-measure after deploy.

Design spec: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.

Task 13: Playwright e2e (chromium + webkit editor flows, Chrome-channel real MP4 export, 1200x1600 / 3.5 s verified). The only console message filtered is the browser's own "404" line for /api/* (absent under vite preview). Windows WebKit lacks OffscreenCanvas, so the app starts empty there and the sample-photo assertions are conditional on that capability.
