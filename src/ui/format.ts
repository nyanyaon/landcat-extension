export function formatDuration(ms: number | null | undefined): string {
  if (ms == null) return '—'
  if (ms < 1000) return `${ms} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`
  const m = Math.floor(ms / 60_000)
  const s = Math.round((ms % 60_000) / 1000)
  return `${m} min ${s} s`
}

export function formatAgo(at: number, now = Date.now()): string {
  const d = Math.max(0, now - at)
  if (d < 45_000) return 'just now'
  if (d < 3_600_000) return `${Math.round(d / 60_000)} min ago`
  if (d < 86_400_000) return `${Math.round(d / 3_600_000)} h ago`
  return new Date(at).toLocaleDateString(undefined, {day: 'numeric', month: 'short'})
}

export function formatDateTime(at: number): string {
  return new Date(at).toLocaleString(undefined, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit'})
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(n < 10_240 ? 1 : 0)} KB`
}

export function formatResult(result: unknown): string {
  if (result === null || result === undefined) return 'null'
  if (typeof result === 'string') return result
  try {
    return JSON.stringify(result, null, 2)
  } catch {
    return String(result)
  }
}

export function describePattern(pattern: string): string {
  return pattern.trim() ? pattern : 'Any page (no URL pattern)'
}
