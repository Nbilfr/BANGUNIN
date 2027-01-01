import { createSid, storeResponseCookies } from "@/lib/rebahin/cookies";
import { isAllowedStreamUrl, streamRequestHeaders } from "@/lib/rebahin/stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isPlaylistUrl(url: string): boolean {
  return /\.m3u8(?:$|\?)/i.test(url);
}

function proxyUrl(raw: string, baseUrl: string, sid: string, forcePlaylist = false): string {
  try {
    const absolute = new URL(raw, baseUrl).toString();
    // Variant/audio playlists must come back through the playlist rewriter;
    // plain segments and keys go straight to the byte proxy.
    const playlist = forcePlaylist || isPlaylistUrl(absolute);
    const endpoint = playlist ? "/api/hls/playlist" : "/api/hls/segment";
    return `${endpoint}?u=${encodeURIComponent(absolute)}&sid=${sid}`;
  } catch {
    return raw;
  }
}

function rewritePlaylist(playlist: string, baseUrl: string, sid: string): string {
  let variantNext = false;
  return playlist
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("#")) {
        if (trimmed.startsWith("#EXT-X-STREAM-INF")) variantNext = true;
        return line.replace(
          /URI="([^"]+)"/g,
          (_all, uri: string) => `URI="${proxyUrl(uri, baseUrl, sid, isPlaylistUrl(uri))}"`,
        );
      }
      const rewritten = proxyUrl(trimmed, baseUrl, sid, variantNext);
      variantNext = false;
      return rewritten;
    })
    .join("\n");
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("u");
  if (!raw) return new Response("Missing url", { status: 400 });
  if (!isAllowedStreamUrl(raw)) return new Response("Host not allowed", { status: 403 });

  try {
    const upstream = await fetch(raw, {
      headers: streamRequestHeaders(),
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    if (!upstream.ok) {
      return new Response(`Upstream playlist error ${upstream.status}`, { status: 502 });
    }
    const playlist = await upstream.text();
    const sid = createSid();
    storeResponseCookies(sid, upstream.headers);
    const rewritten = rewritePlaylist(playlist, upstream.url || raw, sid);

    return new Response(rewritten, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new Response("Upstream playlist unavailable", { status: 502 });
  }
}
