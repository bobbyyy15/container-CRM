/**
 * Counts attempts per key in a sliding window, in memory. Good enough to slow down
 * password guessing against one instance; each serverless instance keeps its own
 * counts, so it is a speed bump, not a guarantee.
 */
export class AttemptLimiter {
  private hits = new Map<string, number[]>();

  constructor(private readonly max: number, private readonly windowMs: number) {}

  private recent(key: string, now: number) {
    const list = (this.hits.get(key) ?? []).filter(t => now - t < this.windowMs);
    if (list.length) this.hits.set(key, list);
    else this.hits.delete(key);
    return list;
  }

  /** True when the key has used up its attempts for now. */
  blocked(key: string, now = Date.now()) {
    return this.recent(key, now).length >= this.max;
  }

  record(key: string, now = Date.now()) {
    const list = this.recent(key, now);
    list.push(now);
    this.hits.set(key, list);
    // Keep memory bounded if something hammers many keys.
    if (this.hits.size > 10_000) {
      const oldest = this.hits.keys().next().value;
      if (oldest !== undefined) this.hits.delete(oldest);
    }
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}
