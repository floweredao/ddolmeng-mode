import type { Clock } from "../run.ts";
import { guardText, type Http, MessengerError, withBackoff } from "./http.ts";

const retryAfter = (body: string): number | undefined => {
  try {
    const n = (JSON.parse(body) as { retry_after?: number }).retry_after;
    return typeof n === "number" ? n : undefined;
  } catch {
    return undefined;
  }
};

export class Discord {
  constructor(
    private readonly http: Http,
    private readonly clock: Clock,
    private readonly botToken: string,
    private readonly base = "https://discord.com/api/v10",
  ) {}

  async call<T = unknown>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: Record<string, unknown>): Promise<T> {
    const res = await withBackoff(this.http, this.clock, { method, url: `${this.base}${path}`, headers: { Authorization: `Bot ${this.botToken}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }, undefined, retryAfter);
    if (res.status >= 300) throw new MessengerError(`discord ${method} ${path}: ${res.status} ${res.body.slice(0, 160)}`, res.status);
    return (res.body ? JSON.parse(res.body) : {}) as T;
  }

  /**
   * With replyTo the message shows as a reply (no ping), so Discord does not merge consecutive bot messages into one block.
   * The nonce with enforce_nonce makes Discord return the first message instead of creating a second one when a retry
   * repeats a send it already took.
   */
  async send(channelId: string, content: string, replyTo?: string): Promise<string> {
    return (await this.call<{ id: string }>("POST", `/channels/${channelId}/messages`, {
      content: guardText(content),
      nonce: crypto.randomUUID().replace(/-/g, "").slice(0, 25),
      enforce_nonce: true,
      allowed_mentions: { parse: [], replied_user: false },
      ...(replyTo ? { message_reference: { message_id: replyTo, fail_if_not_exists: false } } : {}),
    })).id;
  }

  /** Newest first. `before` asks for the page older than that message id. */
  async recent(channelId: string, limit = 50, before?: string): Promise<DiscordMessage[]> {
    const query = new URLSearchParams({ limit: String(limit), ...(before ? { before } : {}) });
    return this.call<DiscordMessage[]>("GET", `/channels/${channelId}/messages?${query}`);
  }

  /** Id of the newest message by userId among the channel's last 50, if any. */
  async latestFrom(channelId: string, userId: string): Promise<string | undefined> {
    return (await this.recent(channelId)).find((m) => m.author?.id === userId)?.id;
  }

  async react(channelId: string, messageId: string, emoji = EYES): Promise<void> {
    await this.call("PUT", `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`);
  }

  async unreact(channelId: string, messageId: string, emoji = EYES): Promise<void> {
    await this.call("DELETE", `/channels/${channelId}/messages/${messageId}/reactions/${encodeURIComponent(emoji)}/@me`);
  }

  /** A public thread straight in a channel (no starter message), archived after 7 days idle; members are added so it shows in their list. */
  async createThread(channelId: string, name: string, members: readonly string[] = []): Promise<string> {
    const id = (await this.call<{ id: string }>("POST", `/channels/${channelId}/threads`, { name: guardText(name).slice(0, 100), type: 11, auto_archive_duration: 10080 })).id;
    for (const user of members) await this.call("PUT", `/channels/${id}/thread-members/${user}`);
    return id;
  }

  async edit(channelId: string, messageId: string, content: string): Promise<void> {
    await this.call("PATCH", `/channels/${channelId}/messages/${messageId}`, { content: guardText(content) });
  }

  async typing(channelId: string): Promise<void> {
    await this.call("POST", `/channels/${channelId}/typing`);
  }

  async startThread(channelId: string, messageId: string, name: string): Promise<string> {
    return (await this.call<{ id: string }>("POST", `/channels/${channelId}/messages/${messageId}/threads`, { name: guardText(name).slice(0, 100) })).id;
  }

  async setThread(threadId: string, patch: { readonly name?: string; readonly archived?: boolean }): Promise<void> {
    await this.call("PATCH", `/channels/${threadId}`, { ...(patch.name ? { name: guardText(patch.name).slice(0, 100) } : {}), ...(patch.archived !== undefined ? { archived: patch.archived } : {}) });
  }
}

export const EYES = "\u{1F440}";

export type DiscordMessage = {
  readonly id: string;
  readonly channel_id?: string;
  readonly content?: string;
  readonly author?: { readonly id: string };
  readonly attachments?: readonly { readonly url: string; readonly filename?: string; readonly content_type?: string }[];
  readonly referenced_message?: { readonly id: string; readonly content?: string } | null;
};

/** "discord:123" or "123" -> "123". Thread refs in the registry carry the platform prefix. */
export const discordId = (ref: string): string => ref.replace(/^discord:/, "");

export type GatewaySocket = { send(data: string): void; close(): void; onMessage(cb: (data: string) => void): void };

export const DISCORD_INTENTS_GUILD_MESSAGES = 1 << 9;

export const discordPresence = (open: () => GatewaySocket, token: string, clock: { setInterval: (cb: () => void, ms: number) => unknown; clearInterval: (h: unknown) => void }) => {
  const ws = open();
  let seq: number | null = null;
  let beat: unknown;
  ws.onMessage((raw) => {
    const m = JSON.parse(raw) as { op: number; s?: number | null; d?: { heartbeat_interval?: number } };
    if (typeof m.s === "number") seq = m.s;
    if (m.op === 10 && m.d?.heartbeat_interval) {
      beat = clock.setInterval(() => ws.send(JSON.stringify({ op: 1, d: seq })), m.d.heartbeat_interval);
      ws.send(JSON.stringify({ op: 2, d: { token, intents: DISCORD_INTENTS_GUILD_MESSAGES, properties: { os: process.platform, browser: "ddolmeng", device: "ddolmeng" }, presence: { status: "online", since: null, activities: [], afk: false } } }));
    }
  });
  return {
    close() {
      if (beat !== undefined) clock.clearInterval(beat);
      ws.close();
    },
  };
};
