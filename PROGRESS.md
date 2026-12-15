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
- [ ] 13. End-to-end tests
- [ ] 14. Deploy to Netlify and hand-off

## Next

Task 13: End-to-end tests

## Decisions

Task 11: the editor is verified by unit/component tests and a production build; a hands-on browser pass (real photos, inset drag, HD/4K export, playing the MP4) is still owed and is covered by Task 13 end-to-end tests. The encoder (mediabunny) is lazy-loaded as its own chunk.

Task 12: Lighthouse (vite preview, headless Chrome 159): mobile default preset accessibility 100, best-practices 100, SEO 100, performance 65 (FCP 2.6 s, LCP 3.7 s, TBT 800 ms under 4x CPU throttle; bundle is react-dom + motion); desktop preset performance 96. Mobile performance below 95 is owed (candidates: LazyMotion, smaller main chunk). 4K capability probe now deferred 2.5 s after mount. App root element changed from main to div so the static content section owns the single main landmark.

Design spec: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.
