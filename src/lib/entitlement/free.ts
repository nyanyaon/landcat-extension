import type {EntitlementProvider, EntitlementStatus} from './types'

const STATUS: EntitlementStatus = {
  kind: 'free',
  label: 'Free local mode',
  metered: false,
  balance: null,
  reserved: 0,
  notice: 'Runs are not metered. No entitlement service is configured for this build.',
  canRedeem: false
}

export function createFreeProvider(): EntitlementProvider {
  return {
    kind: 'free',
    async getStatus() {
      return STATUS
    },
    async authorize(runId) {
      return {ok: true, grantId: runId}
    },
    async settle() {
      return {charged: false, status: STATUS}
    },
    async redeem() {
      return {ok: false, error: 'Top-up codes are not used in free local mode.'}
    }
  }
}
