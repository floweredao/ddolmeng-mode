import { mkdirSync, renameSync } from "node:fs";
import { dirname } from "node:path";

export const tsAfter = (a: string, b: string): boolean => Number(a) > Number(b);

export type LedgerThread = { readonly channel: string; readonly rootTs: string; readonly seenTs: string };

export class ThreadLedger {
  private threads = new Map<string, LedgerThread>();
  private loaded = false;

  constructor(private readonly file: string) {}

  private key(channel: string, rootTs: string): string {
    return `${channel}:${rootTs}`;
  }

  async load(): Promise<void> {
    if (this.loaded) return;
    const f = Bun.file(this.file);
    if (await f.exists()) for (const t of (await f.json()) as LedgerThread[]) this.threads.set(this.key(t.channel, t.rootTs), t);
    this.loaded = true;
  }

  private async save(): Promise<void> {
    mkdirSync(dirname(this.file), { recursive: true });
    // Another process may have recorded a thread since this instance loaded: every `ddolmeng send slack`
    // records the thread it posted in, next to the long-running inbound loop. Merge what is on disk
    // instead of replacing it, or that thread drops out of the watch list and its replies are never
    // polled. seenTs only ever moves forward, so the newer one wins.
    const current = Bun.file(this.file);
    if (await current.exists()) {
      for (const t of (await current.json()) as LedgerThread[]) {
        const k = this.key(t.channel, t.rootTs);
        const mine = this.threads.get(k);
        if (!mine) this.threads.set(k, t);
        else if (tsAfter(t.seenTs, mine.seenTs)) this.threads.set(k, { ...mine, seenTs: t.seenTs });
      }
    }
    const tmp = `${this.file}.${process.pid}.tmp`;
    await Bun.write(tmp, JSON.stringify([...this.threads.values()], null, 1));
    renameSync(tmp, this.file);
  }

  async record(channel: string, rootTs: string, postedTs: string): Promise<void> {
    await this.load();
    const k = this.key(channel, rootTs);
    const prev = this.threads.get(k);
    const seenTs = prev && tsAfter(prev.seenTs, postedTs) ? prev.seenTs : postedTs;
    this.threads.set(k, { channel, rootTs, seenTs });
    await this.save();
  }

  async markSeen(channel: string, rootTs: string, ts: string): Promise<void> {
    await this.load();
    const prev = this.threads.get(this.key(channel, rootTs));
    if (!prev || !tsAfter(ts, prev.seenTs)) return;
    this.threads.set(this.key(channel, rootTs), { ...prev, seenTs: ts });
    await this.save();
  }

  async list(): Promise<LedgerThread[]> {
    await this.load();
    return [...this.threads.values()];
  }
}
