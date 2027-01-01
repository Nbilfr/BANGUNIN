import { DESKTOP_UA, getBaseUrl, isUpstreamHost } from "@/lib/rebahin/client";

export const runtime = "nodejs";

const ALLOWED_IMAGE_HOSTS: Record<string, true> = {
  "image.tmdb.org": true,
  "airkelapaasli.site": true,
  "rebahinxxi3.website": true,
  "rebahinxxi3.casa": true,
  "www.airkelapaasli.site": true,
};

interface CachedImage {
  body: ArrayBuffer;
  contentType: string;
  expires: number;
}

const IMAGE_TTL = 24 * 60 * 60_000;
const CACHE_LIMIT = 160;
const cache = new Map<string, CachedImage>();
const inflight = new Map<string, Promise<CachedImage>>();

/**
 * A single home page references hundreds of posters hosted on the same upstream
 * origin that serves the pages. Keep a small fetch window so image traffic does
 * not push the origin into Cloudflare 520s while pages are being fetched.
 */
const IMG_MAX_CONCURRENT = 3;
let imgActive = 0;
const imgQueue: Array<() => void> = [];

async function withImageSlot<T>(task: () => Promise<T>): Promise<T> {
  if (imgActive >= IMG_MAX_CONCURRENT) {
    await new Promise<void>((resolve) => imgQueue.push(resolve));
  }
  imgActive += 1;
  try {
    return await task();
  } finally {
    imgActive -= 1;
    const next = imgQueue.shift();
    if (next) next();
  }
}

function remember(key: string, entry: CachedImage): void {
  if (cache.size >= CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, entry);
}

async function loadImage(url: URL, referer: string): Promise<CachedImage> {
  const hit = cache.get(url.href);
  if (hit && hit.expires > Date.now()) return hit;

  const pending = inflight.get(url.href);
  if (pending) return pending;

  const task = (async () => {
    const upstream = await withImageSlot(() =>
      fetch(url, {
        headers: {
          "User-Agent": DESKTOP_UA,
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
          Referer: `${referer}/`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }),
    );
    if (!upstream.ok) throw new Error(`Image upstream ${upstream.status}`);
    const contentType = upstream.headers.get("content-type") ?? "application/octet-stream";
    if (!contentType.toLowerCase().startsWith("image/")) {
      throw new Error("Not an image");
    }
    const body = await upstream.arrayBuffer();
    const entry: CachedImage = {
      body,
      contentType,
      expires: Date.now() + IMAGE_TTL,
    };
    remember(url.href, entry);
    return entry;
  })();

  inflight.set(url.href, task);
  try {
    return await task;
  } finally {
    inflight.delete(url.href);
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("u");
  if (!raw) return new Response("Missing url", { status: 400 });

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response("Invalid url", { status: 400 });
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return new Response("Invalid protocol", { status: 400 });
  }

  const host = target.hostname.toLowerCase();
  const hostNoWww = host.replace(/^www\./, "");
  const base = await getBaseUrl();
  const baseHost = new URL(base).hostname.toLowerCase().replace(/^www\./, "");
  const allowed =
    host in ALLOWED_IMAGE_HOSTS ||
    hostNoWww in ALLOWED_IMAGE_HOSTS ||
    hostNoWww === baseHost ||
    isUpstreamHost(host);
  if (!allowed) {
    return new Response("Host not allowed", { status: 403 });
  }

  if (isUpstreamHost(target.hostname) || hostNoWww === baseHost) {
    target = new URL(target.pathname + target.search, base);
  }

  try {
    const { body, contentType } = await loadImage(target, base);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(body.byteLength),
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return new Response("Image unavailable", { status: 404 });
  }
}
