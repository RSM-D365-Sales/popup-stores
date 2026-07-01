import type { AppConfig } from '../models/config'
import type { PopupService } from './popupService'
import { MockPopupService } from './mockPopupService'
import { LivePopupService } from './livePopupService'

export type { PopupService, StockInput, ReturnInput } from './popupService'

/**
 * Factory that returns the right connector for the current config.
 * The UI calls this and depends only on the PopupService interface.
 */
export function createPopupService(config: AppConfig): PopupService {
  return config.mode === 'live'
    ? new LivePopupService(config)
    : new MockPopupService(config)
}
