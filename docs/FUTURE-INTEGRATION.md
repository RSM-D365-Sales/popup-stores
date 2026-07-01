# Integration Roadmap

This demo runs on mock data and parses spreadsheets **in the browser**. This
document is the runbook for taking each piece to production. It is split into
tracks that can be done independently:

- **Track A — Spreadsheet ingest** (client-side parse → validated backend intake)
- **Track B — Live D365** (mock data → real OData reads + transfer-order writes)
- **Track C — Chat assistant** (heuristic/BYO-key → Function proxy)
- **Track D — Fulfillment, tracking & sales**

The whole app talks to one seam — the `PopupService` interface
(`src/services/popupService.ts`). `MockPopupService` powers the demo;
`LivePopupService` is the scaffold to complete. Flip between them in
**Setup → Data source**.

---

## Track A — Spreadsheet ingest (the one net-new capability)

The allocation grid can be filled from a **template**, a **previous event**, or a
**drag-and-drop Excel/CSV upload**. Parsing is done entirely client-side
(`src/lib/excel.ts`) — the file never leaves the browser, consistent with the
static GitHub Pages hosting model.

### A1. In-browser parse (today)

- **Where:** `NewPopup` → the "From Excel / CSV" drop zone → `parseSpreadsheet()`.
- `.xlsx`/`.xls` via **SheetJS (`xlsx`)**, loaded lazily; `.csv` via a tiny
  built-in parser. Headers are matched case-insensitively and order-independently
  (`Item Number`, `Style`, `Category`, `Season`, `Variant`, `Unit Cost`,
  `Retail Price`, `Units`).
- **Download template** emits a known-good `.xlsx` (or `.csv`) with one example
  row (`downloadTemplate()`).
- Parsed rows are reconciled against the DC catalog: unknown SKUs are flagged
  (keep/drop), over-allocations vs `dcOnHand` are flagged, non-numeric units are
  skipped.

### A2. Backend intake (roadmap)

For governed, auditable uploads, move parsing server-side:

1. Upload the file to the Function proxy (`POST /api/allocations/parse`).
2. Parse + validate against **live** DC on-hand (not the bundled catalog).
3. Return typed `AllocationLine[]` with per-row validation, then let the user
   confirm in the same grid.

The client grid and `AllocationLine` shape are unchanged — only the parse source
moves. Keep the client parser as an offline fallback.

---

## Track B — Live D365 Finance & Supply Chain

### The hosting constraint

GitHub Pages is **static** — it can't hold a client secret and the D365
environment won't allow arbitrary browser origins through CORS. Pick one:

| Option | Auth flow | Pros | Cons |
| --- | --- | --- | --- |
| **B1. Auth proxy / Azure Function** (recommended) | OAuth **client-credentials** server-side; browser calls the proxy | Secret stays server-side; sidesteps CORS; central place for throttling/retry | Requires hosting a small function |
| **B2. MSAL SPA + D365 CORS** | **Authorization-code + PKCE** in the browser | No backend to host | Must configure D365 to allow the Pages origin; user signs in; per-user permissions |

Either way, `LivePopupService` gets an access token and calls OData.

### Provisioning the popup warehouse

Each popup is a **time-boxed InventLocation**. On event creation, either:

- **Auto-create** the `InventLocation` (POST `/data/InventLocations`) flagged as a
  popup site, mapped to a site and (optionally) a physical address, or
- **Pre-create** it in D365 and just reference `virtualWarehouseId` here.

The demo auto-creates a mock warehouse id (`POP-…`); document your chosen
convention before go-live.

### Reads — DC catalog + popup on-hand

```http
GET {baseUrl}/data/InventGetOnHandV2?$filter=InventLocationId eq '{DC}'      # DC catalog
GET {baseUrl}/data/InventGetOnHandV2?$filter=InventLocationId eq '{popup}'   # popup on-hand
GET {baseUrl}/data/ReleasedProductsV2?$filter=ItemNumber eq '{item}'         # style/category enrich
```

Map results into `DcCatalogItem` / `PopupInventoryLine` (shapes in
`models/types.ts`). Scope to the legal entity with the `cross-company` option +
`dataAreaId` filter, or the `Company` query option depending on the entity.

> **Cost vs. retail:** `unitCost`/`retailPrice` come from the costing / price
> entities (e.g. `InventItemPrice`, trade agreements). The mock carries both.

### Writes — the two transfer orders

`reserveAndStock()` (allocation → stocking, **DC → popup**):

```http
# 1) reserve the planned units at the DC (InventTrans / reservation API), then:
POST {baseUrl}/data/TransferOrderHeaders
{ "InventLocationIdFrom": "{DC}", "InventLocationIdTo": "{popup}", "dataAreaId": "{company}" }

# per line:
POST {baseUrl}/data/TransferOrderLines
{ "TransferOrderNumber": "{header#}", "ItemNumber": "{item}", "TransferQuantity": {plannedUnits}, ...dims... }
```

`returnRemaining()` (teardown → return, **popup → DC**) is the same header/lines
call with **From = popup, To = DC**, one line per remaining on-hand line.

`recordSale()` posts an inventory issue / retail sale transaction against the
popup warehouse so live on-hand drops. Return the assigned `TransferOrderNumber`
as `TransferOrderResult.transferOrderNumber` with `live: true`.

> **Inventory dimensions:** transfer + sale lines need the full dimension set
> (size/color/config, plus warehouse/site/location). Confirm the popup
> warehouse's storage-dimension setup so line posts validate.

### Implementation checklist

- [ ] Choose B1 (proxy) or B2 (MSAL) and stand up auth.
- [ ] Implement `getAccessToken()` + `odataGet`/`odataPost` in `LivePopupService`.
- [ ] Implement `getDcInventory()` / `getPopupInventory()` / `getSales()`.
- [ ] Implement `reserveAndStock()` and `returnRemaining()` (header + lines).
- [ ] Implement `recordSale()` (inventory issue / retail transaction).
- [ ] Decide popup warehouse provisioning (auto-create vs pre-create).
- [ ] Set real values in **Setup** (environment URL, tenant, client id, company,
      source DC).
- [ ] Switch **Setup → Data source → Live** and smoke-test against a sandbox.

---

## Track C — Chat assistant

The right-side **Popup Assistant** answers natural-language questions and can
draft allocations, record sales, and draft returns. It is a **tool-calling
agent**: the model never sees raw tables — it calls typed tools that run the
*same* aggregation logic the app uses, so every figure is grounded.

### Pieces

- **Tools** (`src/lib/agentTools.ts`) — `get_events_summary`, `compare_events`,
  `get_event_details`, `query_inventory`, `draft_allocation`, `record_sale`,
  `return_remaining`, `list_transfers`. Pure functions over the current data
  (mock or live). `TOOL_DEFS` doubles as the OpenAI/Azure function schema.
- **Heuristic agent** (`src/lib/heuristicAgent.ts`) — offline rule-based router.
  Default; no key, always works.
- **Azure OpenAI agent** (`src/lib/azureAgent.ts`) — function-calling loop with
  **true SSE token streaming**. Switch to it in **Setup → Assistant**.
- **Actions stay human-in-the-loop:** `draft_allocation` / `record_sale` /
  `return_remaining` only *propose* a card; the user clicks to execute, which
  calls the same `PopupService` methods.

### Demo path (today): Azure OpenAI BYO-key

Setup → Assistant → **Azure OpenAI**, then enter endpoint, deployment, API
version, and a **throwaway** key. The browser calls:

```http
POST {endpoint}/openai/deployments/{deployment}/chat/completions?api-version={ver}
api-key: {key}
{ "messages": [...], "tools": [...], "tool_choice": "auto", "stream": true }
```

> **Why BYO-key is demo-only:** the key sits in browser localStorage. Use a
> spending-capped throwaway key. If your Azure OpenAI resource blocks the Pages
> origin (**CORS**), move to the proxy below.

### Production path: Function proxy (recommended)

Reuse the **same** Azure Function from Track B. Add a `/api/chat` route that
holds the key server-side, runs the tool-calling loop (executing tools against
**live** D365), and streams tokens back via SSE. Then point **Setup → Assistant
→ endpoint** at the Function. The client already streams SSE, so the browser
side is unchanged — only the URL, and no key is needed.

### Model choice

GPT‑4.1 or GPT‑4o for the strongest tool-calling; o4‑mini as a cheaper option.
Set the deployment name in Setup.

---

## Track D — Fulfillment, tracking & sales

The demo simulates the operational lifecycle around the popup.

### D1. Pick lists / labels (sample → real carrier)

- **Today:** `lib/shipping.ts` generates clearly-marked **SAMPLE** labels — one
  page per carton (~48 units/carton), demo tracking numbers, faux barcode,
  printable to PDF. Used as the stocking **pick list** (DC → popup) and the
  return labels (popup → DC).
- **Production:** call a carrier / WMS API from the proxy to produce real pick
  lists and labels (PDF/ZPL). The carton-splitting logic
  (`cartonCount`/`buildLabels`) stays; only the source changes.

### D2. Transfer lifecycle + receiving

- **Today:** `TransfersContext` persists both transfer directions with a status
  flow (Created → Picking → In transit → Received). Receiving an **outbound**
  transfer flips the event to `live`; receiving a **return** flips it to
  `closed`.
- **Production:** drive status from D365 transfer-order ship/receive postings
  (read `TransferOrderHeaders`/`Lines` status, or subscribe to business events).

### D3. Selling out of the popup

- **Today:** the `SaleDialog` and the chat `record_sale` tool append a `Sale` and
  overlay the popup on-hand (lower on-hand, raise sold), updating live metrics
  (revenue, margin, sell-through).
- **Production:** integrate **D365 Commerce / Store Commerce** so real POS
  transactions post against the popup warehouse and this app just reads them; or
  post inventory issues via OData for a lightweight setup.

---

### Alignment to the Consignment Inventory Agent

This app reuses that platform's core metaphor — *a location is a virtual D365
warehouse and the agent drafts a transfer order* — with the arrow reversed
(stock flows **out** to the popup first) and a clock added (the event has a
start/end and a lifecycle). The `PopupService` contract, the tool-calling agent
layer, and the design system are shared, so graduating this into the platform
means reusing the same seams.
