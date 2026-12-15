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
- [ ] 9. Design system, theme and app shell
- [ ] 10. API client and follow gate
- [ ] 11. Editor UI
- [ ] 12. SEO, GEO, content and headers
- [ ] 13. End-to-end tests
- [ ] 14. Deploy to Netlify and hand-off

## Next

Task 9: Design system, theme and app shell

## Decisions

Design spec: `docs/superpowers/specs/`. Plan: `docs/superpowers/plans/`.
