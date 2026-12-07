// Entitlement boundary. The background worker asks a provider whether a run
// may start (`authorize`) and reports how it ended (`settle`). Only a run that
// settles as `success` may be charged. Providers:
//
//   free         — default. Unmetered local mode. No credits, no codes.
//   dev-credits  — development-only local counter with HMAC top-up codes.
//                  NOT secure: the signing secret ships in the bundle.
//   remote       — server-owned entitlement (authorize/settle over HTTPS).
//
// UI code never mutates entitlement state directly; it sends messages to the
// background, which owns the provider and serializes every mutation.

export type EntitlementKind = 'free' | 'dev-credits' | 'remote'

export type EntitlementStatus = {
  kind: EntitlementKind
  /** Short label for the UI, e.g. "Free local mode". */
  label: string
  /** Whether runs are counted at all. */
  metered: boolean
  /** Remaining successful runs, or null when unknown / unmetered. */
  balance: number | null
  /** Runs currently reserved by in-flight executions. */
  reserved: number
  /** Explanation shown next to the status (e.g. "Development only — not secure"). */
  notice: string | null
  canRedeem: boolean
}

export type AuthorizeResult = {ok: true; grantId: string} | {ok: false; code: 'NO_ENTITLEMENT' | 'ENTITLEMENT_UNAVAILABLE'; error: string}

export type SettleOutcome = 'success' | 'failure'

export type SettleResult = {charged: boolean; status: EntitlementStatus}

export type RedeemResult = {ok: true; amount: number; status: EntitlementStatus} | {ok: false; error: string}

export interface EntitlementProvider {
  readonly kind: EntitlementKind
  getStatus(): Promise<EntitlementStatus>
  /** Reserve capacity for one run. Must be paired with exactly one `settle`. */
  authorize(runId: string): Promise<AuthorizeResult>
  /** Release the reservation; charge only when `outcome === 'success'`. */
  settle(grantId: string, outcome: SettleOutcome): Promise<SettleResult>
  redeem(code: string): Promise<RedeemResult>
}
