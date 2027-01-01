import { cached, TTL } from "./cache";
import type { MediaType } from "./types";

export const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export const ANDROID_WEBVIEW_UA =
  "Mozilla/5.0 (Linux; Android 15; SM-A5560 Build/V417IR; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.5481.154 Safari/537.36";

export const FALLBACK_BASE = "https://airkelapaasli.site";
const LINK_ALAMAT_URL = "https://testapk.xyz/get_link_alamat.php";

const UPSTREAM_HOSTS: Record<string, true> = {
  "airkelapaasli.site": true,
  "rebahinxxi3.website": true,
  "rebahinxxi3.casa": true,
};

export class UpstreamError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "UpstreamError";
    this.status = status;
  }
}

/** Resolve the currently active Rebahin domain (cached). */
export async function getBaseUrl(): Promise<string> {
  const envBase = process.env.REBAHIN_BASE_URL?.trim().replace(/\/+$/, "");
  if (envBase) return envBase;

  return cached("rebahin:baseUrl", TTL.domain, async () => {
    try {
      const res = await fetch(LINK_ALAMAT_URL, {
        headers: { "User-Agent": DESKTOP_UA, Accept: "application/json,text/plain,*/*" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return FALLBACK_BASE;
      const data = (await res.json()) as Array<{ alamat_url?: string }>;
      const raw = Array.isArray(data) ? data[0]?.alamat_url : undefined;
      if (!raw) return FALLBACK_BASE;
      const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
      return url.origin;
    } catch {
      return FALLBACK_BASE;
    }
  });
}

export function isUpstreamHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, "");
  return host.toLowerCase() in UPSTREAM_HOSTS || h in UPSTREAM_HOSTS;
}

/** Rewrite any known upstream link to the active base origin; leave other URLs. */
export function normalizeUpstreamUrl(raw: string, base: string): string {
  let value = raw.trim();
  if (!value) return value;
  if (value.startsWith("//")) value = `https:${value}`;
  try {
    const u = new URL(value, base + "/");
    if (isUpstreamHost(u.hostname)) {
      const b = new URL(base);
      return b.origin + u.pathname + u.search + u.hash;
    }
    return u.toString();
  } catch {
    return value;
  }
}

/** Extract the pathname for in-site links (all upstream domains collapse to one). */
export function toUpstreamPath(href: string, base: string): string {
  try {
    const u = new URL(href, base + "/");
    if (isUpstreamHost(u.hostname)) return u.pathname;
    return u.pathname;
  } catch {
    return href.startsWith("/") ? href : `/${href}`;
  }
}

export function slugFromPath(path: string): string {
  const parts = path.split("/").filter(Boolean);
  return decodeURIComponent(parts[parts.length - 1] ?? "");
}

export function mediaTypeFromPath(path: string): MediaType {
  return /(^|\/)series(\/|$)/.test(path) ? "series" : "movie";
}

/**
 * Some upstream detail pages emit a truncated image URL such as
 * `https://image.tmdb.org/t/p/w780` (size segment, no filename). Proxying it
 * would return 404 on every load, so treat those as missing.
 */
function isTruncatedImageUrl(url: string): boolean {
  try {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    if (!path) return true;
    const last = path.split("/").pop() ?? "";
    return /^w\d+$/.test(last) || /^original$/.test(last);
  } catch {
    return true;
  }
}

/** /api/img proxy URL for an upstream image URL. */
export function imgProxy(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  const normalized = normalizeUpstreamUrl(raw, base);
  if (!/^https?:\/\//i.test(normalized)) return undefined;
  if (isTruncatedImageUrl(normalized)) return undefined;
  return `/api/img?u=${encodeURIComponent(normalized)}`;
}

export function titleHref(type: MediaType, slug: string): string {
  return `/title/${type}/${slug}`;
}

export function watchHref(type: MediaType, slug: string): string {
  return `/watch/${type}/${slug}`;
}

export interface FetchResult {
  html: string;
  url: string;
}

/**
 * The upstream origin (Cloudflare-fronted WordPress) starts answering 520/522
 * when hit with too many parallel requests (e.g. the ~17 home tabs at once).
 * Keep a small global in-flight window so requests queue instead of piling up.
 */
const MAX_CONCURRENT = 4;
let activeRequests = 0;
interface QueueEntry {
  priority: number;
  resolve: () => void;
}
const queue: QueueEntry[] = [];

/** Interactive requests (search, title, watch) jump ahead of bulk page fetches. */
export const UPSTREAM_PRIORITY = {
  bulk: 0,
  user: 1,
  interactive: 2,
} as const;

async function withUpstreamSlot<T>(task: () => Promise<T>, priority = 0): Promise<T> {
  if (activeRequests >= MAX_CONCURRENT) {
    const { promise, resolve } = Promise.withResolvers<void>();
    queue.push({ priority, resolve });
    queue.sort((a, b) => b.priority - a.priority);
    await promise;
  }
  activeRequests += 1;
  try {
    return await task();
  } finally {
    activeRequests -= 1;
    const next = queue.shift();
    if (next) next.resolve();
  }
}

const MAX_ATTEMPTS = 5;
const RETRY_DELAYS = [0, 400, 900, 1600, 2500];

export async function fetchUpstreamHtml(
  pathOrUrl: string,
  options: { priority?: number } = {},
): Promise<FetchResult> {
  const priority = options.priority ?? 0;
  const base = await getBaseUrl();
  const url = pathOrUrl.startsWith("http")
    ? normalizeUpstreamUrl(pathOrUrl, base)
    : `${base}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;

  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    if (attempt > 0) {
      // Jittered backoff: transient 520s usually clear within a few seconds.
      const delay = RETRY_DELAYS[attempt] + Math.floor(Math.random() * 250);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    try {
      const res = await withUpstreamSlot(
        () =>
          fetch(url, {
            headers: {
              "User-Agent": DESKTOP_UA,
              Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language": "id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7",
              Referer: `${base}/`,
            },
            cache: "no-store",
            redirect: "follow",
            signal: AbortSignal.timeout(20_000),
          }),
        priority,
      );
      if (res.ok) return { html: await res.text(), url: res.url || url };
      lastError = new UpstreamError(`Upstream ${res.status} for ${url}`, res.status);
      if (res.status === 404 || res.status === 410) break;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`Failed to fetch ${url}`);
}

export function absoluteFromPath(path: string, base: string): string {
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}
