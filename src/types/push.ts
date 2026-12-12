export interface PushConfig {
  available: boolean
  publicKey: string | null
}

export interface PushSubscriptionSummary {
  id: string
  createdAt: string
  lastDeliveryAt: string | null
}

export interface PushSubscriptionStatus {
  available: boolean
  enabled: boolean
  endpointHashes: string[]
  keyMismatchEndpointHashes: string[]
  subscriptions: PushSubscriptionSummary[]
}

export interface CreatePushSubscriptionPayload {
  endpoint: string
  keys: { p256dh: string; auth: string }
  origin: string
}

export interface DisablePushSubscriptionPayload {
  endpoint?: string
  endpointHash?: string
}
