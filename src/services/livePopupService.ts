import type {
  DcCatalogItem,
  Host,
  PopupEvent,
  PopupInventoryLine,
  Sale,
  TransferOrderResult,
} from '../models/types'
import type { AppConfig } from '../models/config'
import type { PopupService, ReturnInput, StockInput } from './popupService'

/**
 * Live D365 Finance & Supply Chain connector (scaffold).
 *
 * ── Status ──────────────────────────────────────────────────────────────────
 * This is a documented stub. The method bodies show exactly which D365 OData
 * entities and which auth flow the production integration will use, but they
 * intentionally throw until the backend auth path is in place. A static
 * GitHub Pages site cannot safely hold a client secret or satisfy the D365
 * CORS policy on its own, so going live requires ONE of:
 *
 *   1. A thin auth proxy / Azure Function (recommended) that performs the
 *      OAuth client-credentials flow server-side and forwards OData calls.
 *   2. An Azure AD SPA app registration + MSAL.js with the D365 environment
 *      configured to allow the Pages origin via CORS (auth-code + PKCE).
 *
 * See docs/FUTURE-INTEGRATION.md for the full runbook.
 *
 * ── Key endpoints (relative to connection.baseUrl) ──────────────────────────
 *   GET  /data/InventGetOnHandV2?$filter=InventLocationId eq '{dc}'   (DC catalog)
 *   GET  /data/InventGetOnHandV2?$filter=InventLocationId eq '{popup}'(popup on-hand)
 *   POST /data/InventLocations                    (provision the popup warehouse)
 *   POST /data/TransferOrderHeaders               (stocking + return TO headers)
 *   POST /data/TransferOrderLines                 (TO lines)
 *   POST /data/InventReservations or RetailTransactionSalesTrans (sales)
 * All requests carry: Authorization: Bearer {token}, scoped to the company via
 * the `cross-company` + `dataAreaId` convention or the `Company` query option.
 */
export class LivePopupService implements PopupService {
  readonly live = true

  constructor(private readonly config: AppConfig) {}

  private notReady(method: string): never {
    const target = this.config.connection.baseUrl || '(no environment URL set)'
    throw new Error(
      `Live D365 connector not configured (${method} → ${target}). ` +
        `Set up the auth proxy or MSAL SPA registration described in ` +
        `docs/FUTURE-INTEGRATION.md, then implement this method. ` +
        `Until then, switch the app back to Mock mode in Setup.`,
    )
  }

  // --- Example of the intended shape (left commented for the future build) ---
  //
  // private async odataGet<T>(path: string): Promise<T> {
  //   const token = await this.getAccessToken()
  //   const res = await fetch(`${this.config.connection.baseUrl}${path}`, {
  //     headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  //   })
  //   if (!res.ok) throw new Error(`D365 OData ${res.status}: ${path}`)
  //   return (await res.json()).value as T
  // }

  async getEvents(): Promise<PopupEvent[]> {
    // Read popup warehouses (InventLocations flagged as popup sites) + their
    // dates/status from a supporting entity or Dataverse table.
    return this.notReady('getEvents')
  }

  async getHosts(): Promise<Host[]> {
    // Department-store hosts are configured in this app; the live connector
    // would validate them against CustomersV3 / a venue master.
    return this.notReady('getHosts')
  }

  async getDcInventory(): Promise<DcCatalogItem[]> {
    // Query InventGetOnHandV2 filtered to the source DC, enrich with
    // ReleasedProductsV2 for style/category, and price via the costing entities.
    return this.notReady('getDcInventory')
  }

  async getPopupInventory(_eventId: string): Promise<PopupInventoryLine[]> {
    // Query InventGetOnHandV2 filtered to the popup's InventLocationId.
    return this.notReady('getPopupInventory')
  }

  async getSales(_eventId: string): Promise<Sale[]> {
    // Read retail transactions / inventory issues posted against the popup.
    return this.notReady('getSales')
  }

  async reserveAndStock(_input: StockInput): Promise<TransferOrderResult> {
    // Reserve the planned units at the DC (InventTrans/reservation), then POST a
    // TransferOrderHeaders (From = DC, To = popup) + one TransferOrderLines per
    // line, and return the assigned TO number.
    return this.notReady('reserveAndStock')
  }

  async recordSale(_eventId: string, _sale: Sale): Promise<void> {
    // Post an inventory issue / retail sale transaction against the popup.
    return this.notReady('recordSale')
  }

  async returnRemaining(_input: ReturnInput): Promise<TransferOrderResult> {
    // POST a TransferOrderHeaders (From = popup, To = DC) + lines for the
    // remaining on-hand, and return the assigned TO number.
    return this.notReady('returnRemaining')
  }
}
