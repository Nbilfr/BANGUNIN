/** H.264 profile_idc values that mark a real Sequence Parameter Set NAL. */
const H264_PROFILES = new Set([44, 66, 77, 83, 86, 88, 100, 110, 118, 122, 128, 134, 135, 138, 139, 244]);

/** Only the start of the first segment is needed to find the in-band SPS. */
const PROBE_WINDOW = 64 * 1024;
const TIMEOUT_MS = 12_000;

/** True when the bytes carry an Annex-B H.264 SPS (`00 00 01 67 <profile>`). */
export function hasAnnexBSps(buf: Uint8Array): boolean {
  for (let i = 0; i + 4 < buf.length; i++) {
    if (buf[i] !== 0 || buf[i + 1] !== 0) continue;
    let nal = -1;
    if (buf[i + 2] === 1) nal = i + 3;
    else if (buf[i + 2] === 0 && buf[i + 3] === 1) nal = i + 4;
    if (nal > 0 && nal + 1 < buf.length && buf[nal] === 0x67 && H264_PROFILES.has(buf[nal + 1])) {
      return true;
    }
  }
  return false;
}

function hasCodecBox(buf: Uint8Array): boolean {
  const text = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength).toString("latin1");
  return text.includes("avcC") || text.includes("hvcC");
}

interface MediaSegment {
  url: string;
  length: number;
  offset: number;
}

/** Follow master playlists to the first media playlist. */
async function loadMediaPlaylist(
  url: string,
  headers: Record<string, string>,
  depth = 0,
): Promise<{ text: string; url: string }> {
  const res = await fetch(url, {
    headers,
    cache: "no-store",
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Playlist probe ${res.status}`);
  const text = await res.text();
  const base = res.url || url;
  if (depth < 2 && text.includes("#EXT-X-STREAM-INF")) {
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    const idx = lines.findIndex((line) => line.startsWith("#EXT-X-STREAM-INF"));
    const next = lines.slice(idx + 1).find((line) => line && !line.startsWith("#"));
    if (next) return loadMediaPlaylist(new URL(next, base).toString(), headers, depth + 1);
  }
  return { text, url: base };
}

function firstSegment(playlist: string, baseUrl: string): MediaSegment | null {
  let length = 0;
  let offset = 0;
  let lastEnd = 0;
  for (const raw of playlist.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#EXT-X-BYTERANGE:")) {
      const [lenText, offText] = line.slice("#EXT-X-BYTERANGE:".length).split("@");
      length = Number.parseInt(lenText, 10) || 0;
      offset = offText !== undefined ? Number.parseInt(offText, 10) || 0 : lastEnd;
      continue;
    }
    if (line.startsWith("#")) continue;
    const url = new URL(line, baseUrl).toString();
    lastEnd = offset + length;
    return { url, length, offset };
  }
  return null;
}

/**
 * Check whether a JuicyCodes HLS stream really carries a decodable video track.
 *
 * Some upstream encodes are broken: the TS segments contain slice NALs without
 * any SPS/PPS parameter sets, so browser decoders play audio only and never
 * paint a frame. Fetching only the first segment header area tells us this
 * before we hand the stream to hls.js.
 */
export async function probeHlsPlayable(
  streamUrl: string,
  headers: Record<string, string>,
): Promise<boolean | null> {
  try {
    const { text, url } = await loadMediaPlaylist(streamUrl, headers);
    const mapMatch = text.match(/#EXT-X-MAP:URI="([^"]+)"/);
    if (mapMatch) {
      const res = await fetch(new URL(mapMatch[1], url).toString(), {
        headers,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const init = new Uint8Array(await res.arrayBuffer());
      return hasCodecBox(init);
    }
    const seg = firstSegment(text, url);
    if (!seg) return null;
    const end = seg.offset + Math.min(seg.length || PROBE_WINDOW, PROBE_WINDOW) - 1;
    const res = await fetch(seg.url, {
      headers: { ...headers, Range: `bytes=${seg.offset}-${end}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok && res.status !== 206) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return hasAnnexBSps(buf);
  } catch {
    // Network trouble is not proof the stream is broken; let the player try.
    return null;
  }
}
