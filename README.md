# Vince · Popup Store Agent

A demo web application that lets Vince retail/wholesale operations **stand up a
popup store in minutes** — at a fashion event or inside a department store — by
allocating inventory to a **temporary virtual D365 warehouse**, reserving it
against real DC stock, selling out of it, and transferring the leftovers back.

It reuses the platform proven in the **Consignment Inventory Agent**: same
quiet-luxury design system, same `Service` data seam, same tool-calling
assistant. The core metaphor is shared — *a location is a virtual D365 warehouse
and the agent drafts a transfer order* — with the **arrow reversed** (stock flows
out to the popup first) and a **clock added** (the event has dates and a
lifecycle).

> **Status:** demo build. Runs entirely on bundled **mock data** out of the box,
> with a documented seam to a **live D365** connection (see
> [`docs/FUTURE-INTEGRATION.md`](docs/FUTURE-INTEGRATION.md)).

---

## What it does

| Screen | Purpose |
| --- | --- |
| **Popup Events** (landing) | A ranked queue of every popup (Upcoming · Live · Closed) with KPIs — revenue, sold, sell-through, margin. One toggle flips the whole board between **Dollars** and **Units**; filter by status. |
| **Event detail** | A tabbed view of one popup. **Dashboard** — a Day-X-of-Y run progress bar, hero KPIs (total sales vs target, units sold, foot traffic, conversion, net-new customers, AOV), sales-by-hour peaks, new-vs-returning customer mix, top sellers, and a daily revenue + email-capture trend. **Inventory** — category mix + the on-hand line list with sell-through + pick list. **Sales log** — every transaction tagged new/returning shopper and email-captured. Actions: **Record sale**, **Draft return**. |
| **New Popup / Allocate** | The signature workflow. Create the event, build the allocation four ways — **template**, **previous event**, **Excel/CSV upload**, **manual** — validate vs DC on-hand, then **Confirm · reserve & create the outbound transfer** (DC → popup). |
| **Transfers** | Track stocking (DC → popup) and return (popup → DC) transfer orders through their lifecycle (Created → Picking → In transit → Received). Receiving an outbound transfer opens the popup; receiving a return closes it. Reprint pick lists / labels. |
| **Setup** | Set the D365 connection + source DC, manage department-store hosts and allocation templates, switch **Demo (mock) ⇄ Live (D365)**, and configure the chat **Assistant**. |
| **Assistant** (right-side chat) | Ask natural-language questions ("how is the Saks popup tracking?", "compare popups by sell-through") and drive actions ("build an allocation for Miami from last year's sellers", "return everything left at Saks"). A **tool-calling agent** — answers are grounded in the same data, never hallucinated. |

## The core allocation flow

1. Create a popup event (name, venue/host, dates, source DC, optional target).
2. Build the allocation in an editable grid — seed it from a **saved template**,
   a **previous event's top sellers**, or a **dragged-in spreadsheet**, then edit
   planned units inline. Every line is validated against DC on-hand (shortfalls
   and unknown SKUs are flagged).
3. **Confirm · reserve & create transfer** reserves the units at the DC and
   creates the outbound transfer order **DC → popup**; a **pick list** is
   generated (printable to PDF).
4. Open the popup, **record sales** (live metrics update), and at teardown
   **draft the return** — a transfer order **popup → DC** for the remainder.

## Spreadsheet upload (the one new piece)

The allocation grid accepts a **drag-and-drop `.xlsx`/`.csv`**, parsed **entirely
in the browser** (`src/lib/excel.ts`, SheetJS for `.xlsx` + a built-in CSV
parser). A **Download template** button emits a known-good file with the expected
columns and one example row. Parsed rows are reconciled against the DC catalog:
unknown SKUs and over-allocations are flagged inline. The file never leaves the
browser.

## The chat assistant

The **Popup Assistant** is a **tool-calling agent**, not RAG — the model calls
typed tools ([agentTools.ts](src/lib/agentTools.ts)) that run the same
aggregation logic the app uses, so every number is grounded.

- **Heuristic mode** (default): an offline rule-based router — no key, always
  works. Ideal for demos.
- **Azure OpenAI mode**: natural-language chat via your Azure AI Foundry
  deployment, with function calling and **true SSE token streaming**. Enable it
  in **Setup → Assistant** (BYO-key, demo only).
- **Actions stay human-in-the-loop:** draft allocation, record sale, and return
  remaining each propose a card; an explicit click executes.

Production should route chat through an Azure Function proxy (key stays
server-side) — see [docs/FUTURE-INTEGRATION.md](docs/FUTURE-INTEGRATION.md), Track C.

## Tech

- **React 18 + TypeScript + Vite**
- **HashRouter** so deep links work on GitHub Pages with no server rewrites
- No backend — a `PopupService` interface is the single seam between the UI and
  data. `MockPopupService` powers the demo; `LivePopupService` is the documented
  scaffold for the real OData integration.
- Tool-calling chat agent with a heuristic (offline) and Azure OpenAI (SSE
  streaming) transport behind a shared tool layer.
- **`xlsx` (SheetJS)** for spreadsheet upload/template — the sole new dependency.
- Vince-inspired design system (custom CSS tokens; Cormorant Garamond + Jost).

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
```

Other scripts:

```bash
npm run build    # type-check + production build to dist/
npm run preview  # serve the production build locally
```

## Deploy to GitHub Pages

A workflow at [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)
builds and publishes `dist/` on every push to `main`.

1. Create a GitHub repo and push this project.
2. In **Settings → Pages**, set **Source = GitHub Actions**.
3. Push to `main`. The site publishes to your Pages URL.

The Vite `base` is `./` (relative) and routing uses `HashRouter`, so the build
works at any Pages path without a rebuild.

## Switching to live D365

Open **Setup → Data source → Live · D365 F&SC**. The live connector is a
documented scaffold — it intentionally throws until the OAuth + OData path is
implemented. The full runbook (auth options, OData entities, CORS, transfer
order POST shape, warehouse provisioning) is in
[`docs/FUTURE-INTEGRATION.md`](docs/FUTURE-INTEGRATION.md).

## Project layout

```
src/
  models/        types.ts (popup domain) · config.ts (settings + hosts) · operations.ts (transfers, 2 directions) · chat.ts
  data/          mockData.ts (events, DC catalog, past sales, templates)
  services/      popupService.ts (interface) · mock / live impls · factory
  context/       ConfigContext · PopupInventoryContext · TransfersContext · ChatContext
  lib/           aggregations · format · excel (parse + template) · shipping (pick lists)
                 agentTools (shared tools) · heuristicAgent · azureAgent
  components/    layout · charts · event queue card · allocation grid · sale dialog
                 chat/ (ChatPanel · ActionCardView)
  pages/         PopupEvents · EventDetail · NewPopup · Transfers · Setup
  styles/        theme.css (tokens) · app.css (layout + components)
docs/            FUTURE-INTEGRATION.md
```

## Notes & disclaimers

- Sample data is fictional and generated deterministically for a stable demo.
- "Vince", "Nordstrom", "Saks Fifth Avenue", etc. are used illustratively for a
  presales demonstration. Host logos are fetched at runtime by domain
  (Clearbit → favicon → monogram); none are bundled.
- Uploaded spreadsheets are parsed **in the browser** and never transmitted.
```
