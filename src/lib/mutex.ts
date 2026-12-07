// Minimal promise-chain mutex. Every read-modify-write of a storage key goes
// through one of these so concurrent callers in the same JS context cannot
// interleave and lose updates. Cross-context safety comes from routing all
// writes of a given key through a single context (the background worker for
// tokens and history).

export class Mutex {
  private tail: Promise<unknown> = Promise.resolve()

  run<T>(fn: () => Promise<T> | T): Promise<T> {
    const next = this.tail.then(() => fn())
    // Keep the chain alive even if fn rejects.
    this.tail = next.catch(() => undefined)
    return next
  }
}
