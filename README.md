# dashboards

**Cómo voy** (sample 7 of 8): an interactive sales dashboard that runs entirely in the browser. The user drops a sales
file (and, if they have them, a goals file) and gets KPIs, trends and breakdowns that work on a phone, with filters, click-to-filter
charts, several pages and progress against the goals. It is a **sample** of what can be built on the `web-kit`, shown on the site
with invented data; each real project is built for its own case.

## What it does

| Piece | Behaviour |
|---|---|
| Opening view | "Este mes": the month of the last day in the file, up to that day. Quick buttons: Este mes, Mes pasado, Últimos 3 meses, Todo (any stretch can also be set with the date slicer or by clicking a month bar). |
| Resumen | Sales with a comparison against the equally long period before, progress against the goal with a traffic light and a projection for the month in progress, orders, average ticket, sales by day against the previous period, by category, by month against the goal, by branch. |
| Productos, Sucursales, Vendedores | Charts and ranking tables. A click on a row, bar or slice filters every other chart; chips and "Limpiar todo" undo it. Branches show their own progress against their goal. |
| Detalle | Searchable, sortable table of the sales lines, downloadable as CSV or Excel. |
| Guardar | Saves the dashboard as **one HTML file** (data, charts and code inside, about 2 MB) that opens by double click, works offline, cannot make requests, and opens on the same page and filters it was saved from. Anyone who gets the file can see its data. |
| Share view | The page and filters are kept in the address (`#v1…`). |
| Files | Excel or CSV, columns recognised by name (Spanish and English), or matched by hand on a screen. Only date and amount are required; every other column is optional and the pages adapt to what the file has. Repeated rows are flagged and can be removed. Goals file: branch, month, goal (month written as `2026-11`, `nov 2026`, a date…). |
| Privacy | Files are processed in the browser and never uploaded; the page's CSP only allows its own origin and a test proves it. |

## Rules about goals (so the numbers are never invented)

- A goal belongs to a branch and a month. A month counts in full when it is fully inside the period shown, and in proportion to the
  days passed when it is the month in progress (so "goal to date" is what an even pace would have reached).
- With a filter on category, product or seller the goal says nothing about that slice, so the progress card turns itself off and says why.
- A period with no goal in the file shows "—", never zero.

## Commands

```bash
npm test                # 15 logic tests (builds the saved-copy script first)
npm run browser-test    # 17 real-browser checks (Edge from WSL): numbers against an independent computation, clicks, goals,
                        # the saved single file, a 100,000-row file, the privacy guarantee
npm run serve           # http://127.0.0.1:4191/index.html  (add ?sample to skip the first screen)
npm run shots           # phone and desktop screenshots into demo/screenshots/
npm run make-sample     # rebuild data/ventas-ejemplo.csv and data/metas-ejemplo.csv from ../common
npm run build-viewer    # rebuild app/viewer.bundle.js (needs esbuild, a dev dependency); `npm test` does it for you
```

## Layout

| Path | What |
|---|---|
| `src/` | Headless logic, no DOM: column recognition (`columns.js`), clean rows and goals (`prepare.js`), goals, periods, comparison, projection (`goals.js`). |
| `app/` | Screens: `main.js` (flow), `build.js` (the dashboard, shared with the saved copy), `widgets.js` (period buttons, goal card, charts with a goal line, ranking tables), `view.js`, `save.js`, `viewer.js` (entry of the saved copy), `selftest.*`. |
| `kit/` | A copy of the shared `web-kit` (`node ../web-kit/tools/sync-kit.mjs .`). Never edited here. |
| `data/` | The two sample files, with invented data and the headers a business would have. |
| `tools/` | Sample builder, screenshots, saved-copy bundler. |
| `tests/` | Node tests; the expected numbers were computed independently in Python from the two CSV files. |

## Known limits

- Roughly 100,000 rows is comfortable (tested: opens in about 5 s, a filter answers in under half a second); the kit refuses more than
  300,000, and the saved copy refuses more than 150,000 rows. Beyond that the data belongs on a server.
- Goals are per branch and month. Goals per seller or per product, a live connection to a database, and an always-current hosted link
  with access protection are separate work. A public link must never carry real client data without protection.
- Phone checks use a Chromium window of phone width; real iPhone Safari is not tested from here.
- The week of the saved copy and the sample are fixed snapshots (the sample's "today" is 15 Nov 2026, the last day of its data).
