/** Metadata and owner discovery have separate keys/TTLs; no holdings balance is cached here. */
export class HoldingsMetadataCache {
  private entries = new Map<string, { until: number; value: unknown }>();
  private pending = new Map<string, Promise<unknown>>();

  async get<T>(
    key: string,
    load: () => Promise<T>,
    ttl: (value: T) => number,
  ): Promise<T> {
    const entry = this.entries.get(key);
    if (entry && entry.until > Date.now()) return entry.value as T;
    const inflight = this.pending.get(key);
    if (inflight) return inflight as Promise<T>;
    const request = load()
      .then((value) => {
        this.entries.delete(key);
        if (this.entries.size >= 2000)
          this.entries.delete(this.entries.keys().next().value!);
        this.entries.set(key, { until: Date.now() + ttl(value), value });
        return value;
      })
      .finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }
}
