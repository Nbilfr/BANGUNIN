import {
  ABYSS_HEAD_BYTES,
  abyssChunkSize,
  abyssChunkUrl,
  abyssHeadDecryptor,
  isAllowedAbyssHost,
  isAllowedAbyssMediaUrl,
} from "@/lib/rebahin/abyss";
import { ANDROID_WEBVIEW_UA } from "@/lib/rebahin/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UPSTREAM_HEADERS: Record<string, string> = {
  "User-Agent": ANDROID_WEBVIEW_UA,
  Accept: "*/*",
  "Accept-Language": "en-US,en;q=0.9",
  Origin: "https://player.abyssplayer.com",
  Referer: "https://player.abyssplayer.com/",
  "Sec-Fetch-Site": "cross-site",
  "Sec-Fetch-Mode": "cors",
  "Sec-Fetch-Dest": "empty",
};

interface ByteRange {
  start: number;
  end?: number;
}

function parseRange(header: string | null): ByteRange {
  if (!header) return { start: 0 };
  const match = header.match(/bytes=(\d+)-(\d*)/);
  if (!match) return { start: 0 };
  const start = Number.parseInt(match[1], 10) || 0;
  const end = match[2] ? Number.parseInt(match[2], 10) : undefined;
  return { start, end: end !== undefined && end >= start ? end : undefined };
}

interface ChunkSpec {
  md5: number;
  res: number;
  size: number;
  host: string;
}

function parseChunkSpec(raw: string): ChunkSpec | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<ChunkSpec>;
    const md5 = Number(parsed.md5);
    const res = Number(parsed.res);
    const size = Number(parsed.size);
    const host = typeof parsed.host === "string" ? parsed.host.toLowerCase() : "";
    if (!Number.isFinite(md5) || !Number.isInteger(md5) || md5 <= 0) return null;
    if (!Number.isFinite(res) || !Number.isInteger(res) || res <= 0) return null;
    if (!Number.isFinite(size) || !Number.isInteger(size) || size <= ABYSS_HEAD_BYTES) return null;
    if (!isAllowedAbyssHost(host)) return null;
    return { md5, res, size, host };
  } catch {
    return null;
  }
}

/** Stream a byte range of a chunked Abyss MP4, one signed 2 MiB part at a time. */
function chunkStream(spec: ChunkSpec, start: number, end: number): ReadableStream<Uint8Array> {
  const partSize = abyssChunkSize(spec.size);
  let partIndex = Math.floor(start / partSize);
  let remaining = end - start + 1;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (remaining <= 0) {
        controller.close();
        return;
      }
      const partStart = partIndex * partSize;
      if (partStart >= spec.size) {
        controller.close();
        return;
      }
      const url = abyssChunkUrl(spec.host, spec.md5, spec.res, spec.size, partIndex);
      const from = Math.max(start, partStart) - partStart;
      const to = Math.min(end, partStart + partSize - 1) - partStart;
      // The CDN honours Range over a single part, so only the bytes the player
      // asked for cross the wire.
      const upstream = await fetch(url, {
        headers: { ...UPSTREAM_HEADERS, Range: `bytes=${from}-${to}` },
        cache: "no-store",
      });
      if (!upstream.ok && upstream.status !== 206) {
        throw new Error(`Abyss part ${partIndex} error ${upstream.status}`);
      }
      const data = new Uint8Array(await upstream.arrayBuffer());
      const slice = upstream.status === 206 ? data : data.subarray(from, to + 1);
      if (!slice.length) {
        controller.close();
        return;
      }
      remaining -= slice.length;
      partIndex += 1;
      controller.enqueue(slice);
    },
  });
}

/** XOR the encrypted first 64 KiB while passing the rest through untouched. */
function decryptHead(
  source: ReadableStream<Uint8Array>,
  upstreamUrl: string,
  start: number,
): ReadableStream<Uint8Array> {
  const state = abyssHeadDecryptor(upstreamUrl, start);
  if (!state) return source;
  const reader = source.getReader();
  let position = start;

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { value, done } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      if (position < ABYSS_HEAD_BYTES) {
        const headLength = Math.min(value.length, ABYSS_HEAD_BYTES - position);
        const out = Buffer.from(value);
        state.decipher.update(out.subarray(0, headLength)).copy(out, 0);
        position += value.length;
        controller.enqueue(new Uint8Array(out.buffer, out.byteOffset, out.byteLength));
        return;
      }
      position += value.length;
      controller.enqueue(value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

async function serveChunked(
  spec: ChunkSpec,
  range: ByteRange,
  hasRange: boolean,
): Promise<Response> {
  const start = Math.min(Math.max(0, range.start), spec.size - 1);
  const end = Math.min(range.end ?? spec.size - 1, spec.size - 1);
  const headers = new Headers();
  headers.set("Content-Type", "video/mp4");
  headers.set("Content-Length", String(end - start + 1));
  if (hasRange) headers.set("Content-Range", `bytes ${start}-${end}/${spec.size}`);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "no-store");
  return new Response(chunkStream(spec, start, end), {
    status: hasRange ? 206 : 200,
    headers,
  });
}

async function serveSingle(raw: string, rangeHeader: string | null): Promise<Response> {
  const upstreamHeaders: Record<string, string> = { ...UPSTREAM_HEADERS };
  if (rangeHeader) upstreamHeaders.Range = rangeHeader;

  const upstream = await fetch(raw, {
    headers: upstreamHeaders,
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
  });
  if (!upstream.ok && upstream.status !== 206) {
    return new Response(`Upstream video error ${upstream.status}`, { status: 502 });
  }

  const contentRange = upstream.headers.get("content-range");
  const rangeStart = contentRange?.match(/bytes\s+(\d+)-/)?.[1];
  const start = rangeStart ? Number.parseInt(rangeStart, 10) || 0 : parseRange(rangeHeader).start;
  const body = upstream.body ? decryptHead(upstream.body, raw, start) : null;

  const headers = new Headers();
  headers.set("Content-Type", upstream.headers.get("content-type") ?? "video/mp4");
  const contentLength = upstream.headers.get("content-length");
  if (contentLength) headers.set("Content-Length", contentLength);
  if (contentRange) headers.set("Content-Range", contentRange);
  headers.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes");
  headers.set("Cache-Control", "no-store");

  return new Response(body as unknown as BodyInit | null, {
    status: upstream.status,
    headers,
  });
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const chunkRaw = searchParams.get("c");
  const singleRaw = searchParams.get("u");
  const rangeHeader = request.headers.get("range");

  try {
    if (chunkRaw) {
      const spec = parseChunkSpec(chunkRaw);
      if (!spec) return new Response("Invalid chunk spec", { status: 400 });
      return await serveChunked(spec, parseRange(rangeHeader), Boolean(rangeHeader));
    }
    if (!singleRaw) return new Response("Missing url", { status: 400 });
    if (!isAllowedAbyssMediaUrl(singleRaw)) return new Response("Host not allowed", { status: 403 });
    return await serveSingle(singleRaw, rangeHeader);
  } catch {
    return new Response("Upstream video unavailable", { status: 502 });
  }
}
