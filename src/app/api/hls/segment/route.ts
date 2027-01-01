import { cookieHeaderFor } from "@/lib/rebahin/cookies";
import { isAllowedStreamUrl, streamRequestHeaders } from "@/lib/rebahin/stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("u");
  if (!raw) return new Response("Missing url", { status: 400 });
  if (!isAllowedStreamUrl(raw)) return new Response("Host not allowed", { status: 403 });

  const headers = streamRequestHeaders();
  const cookie = cookieHeaderFor(searchParams.get("sid"));
  if (cookie) headers.Cookie = cookie;
  const range = request.headers.get("range");
  if (range) headers.Range = range;

  try {
    const upstream = await fetch(raw, {
      headers,
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(90_000),
    });
    if (!upstream.ok && upstream.status !== 206) {
      return new Response(`Upstream segment error ${upstream.status}`, { status: 502 });
    }

    const responseHeaders = new Headers();
    responseHeaders.set(
      "Content-Type",
      upstream.headers.get("content-type") ?? "video/mp2t",
    );
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) responseHeaders.set("Content-Length", contentLength);
    const contentRange = upstream.headers.get("content-range");
    if (contentRange) responseHeaders.set("Content-Range", contentRange);
    responseHeaders.set("Accept-Ranges", upstream.headers.get("accept-ranges") ?? "bytes");
    responseHeaders.set("Cache-Control", "no-store");

    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return new Response("Upstream segment unavailable", { status: 502 });
  }
}
