export type DiffLine = {type: 'same' | 'add' | 'del'; text: string}

const MAX_CELLS = 4_000_000

/** Line diff via LCS. Falls back to "delete all / add all" for very large inputs. */
export function lineDiff(before: string, after: string): DiffLine[] {
  const a = before.split('\n')
  const b = after.split('\n')
  if (a.length * b.length > MAX_CELLS) {
    return [...a.map((text) => ({type: 'del' as const, text})), ...b.map((text) => ({type: 'add' as const, text}))]
  }
  const n = a.length
  const m = b.length
  const dp: Uint32Array[] = Array.from({length: n + 1}, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
    }
  }
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({type: 'same', text: a[i]})
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({type: 'del', text: a[i++]})
    else out.push({type: 'add', text: b[j++]})
  }
  while (i < n) out.push({type: 'del', text: a[i++]})
  while (j < m) out.push({type: 'add', text: b[j++]})
  return out
}

export function diffStats(lines: DiffLine[]): {added: number; removed: number} {
  let added = 0
  let removed = 0
  for (const l of lines) {
    if (l.type === 'add') added++
    else if (l.type === 'del') removed++
  }
  return {added, removed}
}
