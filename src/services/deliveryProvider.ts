import type { DeliveryStatus } from '../types/finance';

export interface TrackingSyncResult {
  supported: boolean;
  providerName: string;
  message: string;
  status?: DeliveryStatus;
  actualDeliveryDate?: string;
}

/**
 * Provider interface designed so an automated Shopee or courier API integration
 * can be plugged in cleanly without modifying UI components.
 */
export interface DeliveryTrackingProvider {
  readonly id: string;
  readonly name: string;
  readonly supportsLiveSync: boolean;
  fetchStatus(trackingNumber: string): Promise<TrackingSyncResult>;
}

export class ManualShopeeProvider implements DeliveryTrackingProvider {
  readonly id = 'manual';
  readonly name = 'Manual Shopee Tracker';
  readonly supportsLiveSync = false;

  async fetchStatus(_trackingNumber: string): Promise<TrackingSyncResult> {
    return {
      supported: false,
      providerName: this.name,
      message:
        'Manual mode active. Update order status directly as parcels move in your Shopee app.',
    };
  }
}

export const defaultDeliveryProvider: DeliveryTrackingProvider = new ManualShopeeProvider();
