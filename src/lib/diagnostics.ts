// Privacy-preserving diagnostics. Events carry codes, counts, hostnames and
// durations only — never script code, page content, full URLs, query strings
// or results. Kept in a small local ring buffer (chrome.storage.local) so a
// user can copy them into a bug report; nothing is transmitted.

export const DIAGNOSTICS_KEY = 'landcat_diagnostics'
const MAX_EVENTS = 50
const ALLOWED_KEYS = new Set(['trigger', 'status', 'errorCode', 'host', 'durationMs', 'charged', 'count', 'kind', 'reason'])

export type DiagnosticEvent = {at: number; event: string; data: Record<string, string | number | boolean | null>}

export function sanitize(data: Record<string, unknown>): DiagnosticEvent['data'] {
  const out: DiagnosticEvent['data'] = {}
  for (const [k, v] of Object.entries(data)) {
    if (!ALLOWED_KEYS.has(k)) continue
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v
    else if (typeof v === 'string') out[k] = v.slice(0, 120)
  }
  return out
}

let buffer: DiagnosticEvent[] | null = null

export async function recordDiagnostic(event: string, data: Record<string, unknown>): Promise<void> {
  try {
    if (!buffer) {
      const r = await chrome.storage.local.get(DIAGNOSTICS_KEY)
      buffer = Array.isArray(r[DIAGNOSTICS_KEY]) ? (r[DIAGNOSTICS_KEY] as DiagnosticEvent[]) : []
    }
    buffer.push({at: Date.now(), event, data: sanitize(data)})
    buffer = buffer.slice(-MAX_EVENTS)
    await chrome.storage.local.set({[DIAGNOSTICS_KEY]: buffer})
  } catch {
    // Diagnostics must never break the caller.
  }
}
