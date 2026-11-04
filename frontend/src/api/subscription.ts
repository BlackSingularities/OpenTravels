import client from './client'

export type FeatureKey = 'ai_editor' | 'planner' | 'bulk_editor' | 'gpx_editor' | 'ai_summary' | 'recorder_ai' | 'statistics'

export interface SubscriptionStatus {
  tier: string
  planName: string
  pricePln: number | null
  isPremium: boolean
  isAdmin: boolean
  isDemo: boolean
  ai: {
    limitUsd: number | null
    usedUsd: number
    remainingUsd: number | null
    renewsAt: string
    unlimited: boolean
  }
  features: Record<FeatureKey, boolean>
}

export interface SubscriptionPlan {
  id: string
  name: string
  pricePln: number
  aiLimitUsd: number
}

export const subscriptionApi = {
  me: (): Promise<SubscriptionStatus> => client.get('/subscription/me').then(r => r.data),
  plans: (): Promise<SubscriptionPlan[]> => client.get('/subscription/plans').then(r => r.data),
  checkout: (tier: string) => client.post('/subscription/checkout', { tier }).then(r => r.data),
  adminUsers: () => client.get('/subscription/admin/users').then(r => r.data),
  updateUser: (userId: number, tier: string, aiLimitOverrideUsd: number | null) =>
    client.put(`/subscription/admin/users/${userId}`, { tier, ai_limit_override_usd: aiLimitOverrideUsd }).then(r => r.data),
}
