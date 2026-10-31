import type { Clock } from "../run.ts";

export type HttpRequest = {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string | FormData | Uint8Array<ArrayBuffer>;
  // Deadline for this one request; DEFAULT_HTTP_TIMEOUT_MS when absent.
  readonly timeoutMs?: number;
};
export type HttpResponse = { readonly status: number; readonly headers: Readonly<Record<string, string>>; readonly body: string };
export type Http = (req: HttpRequest) => Promise<HttpResponse>;

// Without a deadline, a request that is accepted and never answered (a half-open socket after the machine
// sleeps, a hung proxy) stays pending for the life of the process. That silently stops Discord catch-up,
// whose guard waits on the pending promise, and leaves a url Done signal hanging instead of failing.
export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;

export const fetchHttp: Http = async (req) => {
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(req.timeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS) });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => {
    headers[k.toLowerCase()] = v;
  });
  return { status: res.status, headers, body: await res.text() };
};

export class MessengerError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export class UnsafeMessageError extends Error {}

// A proxy or outage page answers in HTML. Reading it as an empty object lets the caller report the HTTP
// status as a MessengerError instead of losing it to a SyntaxError.
export const jsonBody = <T extends object>(body: string): Partial<T> => {
  try {
    const v: unknown = JSON.parse(body || "{}");
    return v !== null && typeof v === "object" ? (v as Partial<T>) : {};
  } catch {
    return {};
  }
};

export const guardText = (text: string): string => {
  if (text.includes("$(")) throw new UnsafeMessageError("message text contains $( ; build messages as data, never through a shell string");
  return text;
};

export type RetryPolicy = { readonly attempts: number; readonly baseMs: number; readonly maxMs: number };
export const DEFAULT_RETRY: RetryPolicy = { attempts: 5, baseMs: 1_000, maxMs: 60_000 };

// A 5xx on a write can arrive after the server already applied it (a gateway 502 or 504), and Slack and
// Telegram offer no idempotency key, so each retry may post the message again. A write gets one retry on a
// 5xx: a single flaky answer is covered, a sustained outage fails loudly instead of posting five copies.
// A 429 was rejected, not applied, so it keeps the full backoff, and so does a read.
export const WRITE_5XX_ATTEMPTS = 2;

export const withBackoff = async (http: Http, clock: Clock, req: HttpRequest, policy: RetryPolicy = DEFAULT_RETRY, retryAfterFromBody?: (body: string) => number | undefined): Promise<HttpResponse> => {
  let last: HttpResponse | undefined;
  let serverErrors = 0;
  for (let attempt = 0; attempt < policy.attempts; attempt++) {
    last = await http(req);
    if (last.status !== 429 && last.status < 500) return last;
    if (last.status >= 500 && req.method !== "GET" && ++serverErrors >= WRITE_5XX_ATTEMPTS) return last;
    const header = Number(last.headers["retry-after"]);
    const fromBody = retryAfterFromBody?.(last.body);
    const waitS = Number.isFinite(header) && header > 0 ? header : fromBody;
    const waitMs = waitS !== undefined ? waitS * 1000 : Math.min(policy.maxMs, policy.baseMs * 2 ** attempt);
    if (attempt < policy.attempts - 1) await clock.sleep(Math.min(policy.maxMs, waitMs));
  }
  return last as HttpResponse;
};
