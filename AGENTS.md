This is a Next.js web app: a static export that installs to the home screen (PWA) and works offline. Prioritize mobile-first layouts, offline behaviour and small bundles.

## Architecture

- **Static export (`output: 'export'`).** There is no server at runtime: no server actions, no route handlers that need a request, no dynamic route segments. Pages that need an ID read it from the query string (`/loan/?id=…`) with `useParam` from `src/hooks/useNav.ts`; build every in-app URL with `to.*` from `src/config/routes.ts`.
- **Routes** live in `src/app/` and are client components (`'use client'`). The five bottom-tab pages sit in the `(tabs)` route group. The root layout renders `src/components/layout/App.tsx`, which mounts only in the browser. Keep components, hooks and utils outside `src/app/`.
- **Folders** follow the README's project layout: business logic per feature in `src/features/<feature>/{components,hooks,services,schemas,utils}`, shared UI in `src/components/{ui,layout}`, non-UI building blocks in `src/lib` (engine, db, google, pwa), app-wide hooks in `src/hooks`, types in `src/types`, helpers in `src/utils`. Tests live in `tests/{unit,integration,fixtures}`.
- **Imports** across folders use the `@/` alias (`@/lib/engine`); files inside one feature import each other relatively.
- **Data** is SQLite via sql.js, saved to IndexedDB (`src/lib/db/client.ts`). Every write goes through a feature service (called via `mutate` from `src/hooks/useAppStore.ts`); pages never run SQL. Schema changes go in `src/lib/db/migrations.ts`.
- **Sync** is a JSON file in the user's Google Drive app folder (`src/features/sync`, Google APIs in `src/lib/google`). Only the tables in `SYNC_TABLES` sync. The file records the schema version, and an older app refuses to sync with newer data.
- **Offline**: `public/sw.js` precaches the whole build; `scripts/postbuild.mjs` fills in its file list and version after `next build`. `sw.js` must stay at the root of `public/`.
- **Base path**: `PAYOFF_BASE_PATH` (e.g. `/Payoff` on GitHub Pages) prefixes every URL. Use `next/link`, `to.*` or `process.env.NEXT_PUBLIC_BASE_PATH`; never hard-code root-relative URLs to files in `public/`.
- **Styling** is plain CSS with custom properties for light/dark (`src/app/globals.css`) and the component kit in `src/components/ui`. The look is "passbook navy": Anek Latin at two widths (expanded for titles and amounts), navy ink and a navy hero on cool paper, trust blue for every action and progress mark, gold for the brand mark only. Inputs and unpaid-EMI rings use `--control`, a 3:1 boundary colour. Status colours (paid, partial, overdue) are reserved for EMI status and always come with an icon or label. Chart series use `--chart-1..8` in that fixed order, assigned by the order loans were added (never by size). Write labels in sentence case and avoid "A · B" meta strings.
- **Money** is integer paise, rates are basis points, dates are `YYYY-MM-DD` strings. The calculation rules are in the README.

## Commands

```bash
npm run dev       # dev server at http://localhost:3000 (no service worker)
npm run check     # typecheck + lint + tests
npm run build     # static site in out/
npm run preview   # serve out/ like a static host
```

Run `npm run check` before declaring any task done, and `npm run build` as well when touching routing, config, the service worker or `scripts/`.

## Rules

- Prefer web platform APIs to new dependencies.
- Anything that only exists in the browser (`window`, `localStorage`, IndexedDB) must stay inside client code that runs after mount.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
