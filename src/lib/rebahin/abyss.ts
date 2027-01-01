import crypto from "node:crypto";

/** The Abyss player encrypts only the first 64 KiB of every MP4 file. */
export const ABYSS_HEAD_BYTES = 65536;

export interface AbyssDatas {
  slug: string;
  md5_id: number | string;
  user_id: number | string;
  media: string;
}

export interface AbyssSource {
  label?: string;
  res_id?: number;
  size?: number;
  codec?: string;
  path?: string;
  url?: string;
  sub?: string;
}

interface AbyssMedia {
  mp4?: {
    sources?: AbyssSource[];
    domains?: string[];
    fristDatas?: Array<{ res_id?: number; size?: number; codec?: string; url?: string }>;
  };
}

/** Part granularity of the Abyss chunked player. */
const ABYSS_PART_SIZE = 2 << 20;

/** Short-link hosts that redirect to an Abyss embed (`player.abyssplayer.com/<slug>`). */
const ABYSS_SHORT_HOSTS = ["short.icu", "short.ink"];

/** Player hosts that serve the Abyss (video.js) player instead of JuicyCodes. */
export function isAbyssHost(host: string): boolean {
  const name = host.toLowerCase();
  return (
    name.endsWith("abyssplayer.com") ||
    name.endsWith("abysscdn.com") ||
    name.endsWith("playembedapi.site") ||
    name.includes("abyss") ||
    ABYSS_SHORT_HOSTS.includes(name)
  );
}

/**
 * Some Abyss links point at a dead shortener; the embed slug is all we need
 * to reach `player.abyssplayer.com/<slug>` directly.
 */
export function abyssEmbedUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (!ABYSS_SHORT_HOSTS.includes(parsed.hostname.toLowerCase())) return url;
    const slug = parsed.pathname.split("/").filter(Boolean).pop();
    return slug ? `https://player.abyssplayer.com/${slug}` : url;
  } catch {
    return url;
  }
}

/** Derive the player's AES-256-CTR key: MD5 of `seed` as 32 ASCII bytes. */
export function abyssKey(seed: string): { key: Buffer; iv: Buffer } {
  const key = Buffer.from(crypto.createHash("md5").update(seed).digest("hex"), "utf8");
  return { key, iv: key.subarray(0, 16) };
}

function addCounter(iv: Buffer, blocks: number): Buffer {
  const base = BigInt(`0x${iv.toString("hex")}`);
  const sum = (base + BigInt(blocks)) % (1n << 128n);
  return Buffer.from(sum.toString(16).padStart(32, "0"), "hex");
}

/**
 * Apply the AES-CTR keystream at an absolute byte offset. CTR is seekable:
 * the counter for `offset` is the initial block plus offset/16, and offset%16
 * keystream bytes are skipped.
 */
export function abyssXor(key: Buffer, iv: Buffer, offset: number, data: Buffer): Buffer {
  const counter = addCounter(iv, Math.floor(offset / 16));
  const decipher = crypto.createDecipheriv("aes-256-ctr", key, counter);
  const skip = offset % 16;
  if (skip) decipher.update(Buffer.alloc(skip));
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

/** Extract `datas` (base64 JSON) from an Abyss player embed page. */
export function parseAbyssDatas(html: string): AbyssDatas {
  const match = html.match(/datas\s*=\s*"([A-Za-z0-9+/=]+)"/);
  if (!match) throw new Error("Data player Abyss tidak ditemukan");
  const decoded = Buffer.from(match[1], "base64").toString("latin1");
  let parsed: AbyssDatas;
  try {
    parsed = JSON.parse(decoded) as AbyssDatas;
  } catch {
    throw new Error("Data player Abyss rusak");
  }
  if (!parsed.slug || !parsed.media) throw new Error("Data player Abyss tidak lengkap");
  return parsed;
}

/** Decrypt the rendition list (`media`) embedded in `datas`. */
export function decryptAbyssMedia(datas: AbyssDatas): AbyssMedia {
  const seed = `${datas.user_id}:${datas.slug}:${datas.md5_id}`;
  const { key, iv } = abyssKey(seed);
  const cipherText = Buffer.from(datas.media, "latin1");
  const plain = abyssXor(key, iv, 0, cipherText).toString("utf8");
  return JSON.parse(plain) as AbyssMedia;
}

function betterRendition(a: AbyssSource, b: AbyssSource): boolean {
  const resA = a.res_id ?? 0;
  const resB = b.res_id ?? 0;
  if (resA !== resB) return resA > resB;
  const av1A = (a.codec ?? "").toLowerCase() === "av1";
  const av1B = (b.codec ?? "").toLowerCase() === "av1";
  return !av1A && av1B;
}

/** Absolute https:// MP4 URL of a single-file rendition. */
function renditionUrl(source: AbyssSource): string | undefined {
  if (!source.url || !source.path) return undefined;
  return `${source.url.replace(/\/+$/, "")}/${source.path.replace(/^\/+/, "")}`;
}

export type AbyssStream =
  | {
      /** Direct MP4 URL (first 64 KiB encrypted, the rest plain). */
      kind: "single";
      upstream: string;
      label?: string;
      size?: number;
    }
  | {
      /** Part-served MP4: each 2 MiB part needs a signed /sora/ token. */
      kind: "chunk";
      md5Id: number | string;
      resId: number;
      size: number;
      host: string;
      label?: string;
    };

function sortRenditions(files: AbyssSource[]): AbyssSource[] {
  return [...files].sort((a, b) => {
    if (betterRendition(a, b)) return -1;
    if (betterRendition(b, a)) return 1;
    return 0;
  });
}

/** Pick the best playable rendition from a decrypted media payload. */
export function pickAbyssStream(media: AbyssMedia, md5Id: number | string): AbyssStream {
  const sources = media.mp4?.sources ?? [];

  const files = sortRenditions(
    sources.filter((source) => {
      const url = renditionUrl(source);
      return Boolean(url) && isAllowedAbyssMediaUrl(url as string);
    }),
  );
  if (files.length) {
    const best = files[0];
    return {
      kind: "single",
      upstream: renditionUrl(best) as string,
      label: best.label,
      size: best.size,
    };
  }

  const domains = (media.mp4?.domains ?? []).filter(
    (domain) => isAllowedAbyssMediaUrl(`https://${domain}/`),
  );
  const chunked = sortRenditions(
    sources.filter((source) => {
      if (!source.res_id || !source.size || source.size <= ABYSS_HEAD_BYTES) return false;
      const host = chunkHost(domains, source);
      return Boolean(host);
    }),
  );
  if (!chunked.length) throw new Error("Rendisi video Abyss tidak ditemukan");
  const best = chunked[0];
  const host = chunkHost(domains, best) as string;
  return {
    kind: "chunk",
    md5Id,
    resId: best.res_id as number,
    size: best.size as number,
    host,
    label: best.label,
  };
}

function chunkHost(domains: string[], source: AbyssSource): string | undefined {
  const sub = source.sub ?? "";
  const matched = domains.find((domain) => sub && domain.includes(sub));
  if (matched) return matched;
  if (!domains.length || !source.size) return undefined;
  return domains[source.size % domains.length];
}

/** Key the player uses for /sora/ chunk tokens: MD5 over digit values of `size`. */
export function abyssChunkKey(size: number): { key: Buffer; iv: Buffer } {
  const digits = Buffer.from(
    String(Math.trunc(size))
      .split("")
      .map((digit) => Number.parseInt(digit, 10) & 0xff),
  );
  const key = Buffer.from(crypto.createHash("md5").update(digits).digest("hex"), "utf8");
  return { key, iv: key.subarray(0, 16) };
}

export function abyssChunkSize(size: number): number {
  return Math.min(size, ABYSS_PART_SIZE);
}

/** Signed URL for one part of a chunked Abyss rendition. */
export function abyssChunkUrl(
  host: string,
  md5Id: number | string,
  resId: number,
  size: number,
  index: number,
): string {
  const partSize = abyssChunkSize(size);
  const path = `/mp4/${md5Id}/${resId}/${size}/${partSize}/${index}`;
  const { key, iv } = abyssChunkKey(size);
  const cipher = crypto.createCipheriv("aes-256-ctr", key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(path, "utf8")), cipher.final()]);
  const inner = encrypted.toString("base64").replace(/=+$/, "");
  const token = Buffer.from(inner, "utf8").toString("base64").replace(/=+$/, "");
  return `https://${host}/sora/${size}/${token}`;
}

/** Decrypt the encrypted head of an Abyss MP4 given its direct URL. */
export function abyssHeadDecryptor(
  upstream: string,
  offset: number,
): { decipher: crypto.Decipheriv } | null {
  if (offset >= ABYSS_HEAD_BYTES) return null;
  let filename = "";
  try {
    filename = new URL(upstream).pathname.split("/").pop() ?? "";
  } catch {
    return null;
  }
  if (!filename) return null;
  const { key, iv } = abyssKey(filename);
  const counter = addCounter(iv, Math.floor(offset / 16));
  const decipher = crypto.createDecipheriv("aes-256-ctr", key, counter);
  const skip = offset % 16;
  if (skip) decipher.update(Buffer.alloc(skip));
  return { decipher };
}

// Abyss media is served from rotating bare host names on these CDNs.
const ABYSS_MEDIA_SUFFIXES = [".sssrr.org", ".abysscdn.com"];

export function isAllowedAbyssMediaUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    const host = url.hostname.toLowerCase();
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return false;
    return ABYSS_MEDIA_SUFFIXES.some((suffix) => host.endsWith(suffix));
  } catch {
    return false;
  }
}

export function isAllowedAbyssHost(host: string): boolean {
  return isAllowedAbyssMediaUrl(`https://${host}/`);
}
