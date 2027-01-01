import https from "node:https";
import { cached, TTL } from "./cache";
import { ANDROID_WEBVIEW_UA, fetchUpstreamHtml, getBaseUrl, UPSTREAM_PRIORITY } from "./client";
import { allowedStreamHost, extractPlayerConfig, type JuicyConfig } from "./decode";
import {
  abyssEmbedUrl,
  decryptAbyssMedia,
  isAbyssHost,
  parseAbyssDatas,
  pickAbyssStream,
} from "./abyss";
import { probeHlsPlayable } from "./hlsProbe";
import type { PlayServerRef } from "./parse";
import { parseEmbedFrameUrl, parseEpisodes, parsePlayServers } from "./parse";
import type { MediaType, StreamConfig, StreamServer, StreamTrack } from "./types";

export function playPagePath(type: MediaType, slug: string): string {
  return type === "series" ? `/series/${slug}/watch/` : `/${slug}/play/`;
}

function playerPageHeaders(base: string): Record<string, string> {
  return {
    "User-Agent": ANDROID_WEBVIEW_UA,
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": "en-US,en;q=0.9",
    Referer: `${base}/`,
    "X-Requested-With": "com.example.rebahin",
    "Sec-Fetch-Site": "cross-site",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "iframe",
    "Upgrade-Insecure-Requests": "1",
  };
}

/** Headers required by datura.groovy.monster for playlist and segments. */
export function streamRequestHeaders(): Record<string, string> {
  return {
    "User-Agent": ANDROID_WEBVIEW_UA,
    Accept: "*/*",
    "Accept-Language": "en-US,en;q=0.9",
    Origin: "https://199.87.210.226",
    Referer: "https://199.87.210.226/",
    "X-Requested-With": "com.example.rebahin",
    "Sec-Fetch-Site": "cross-site",
    "Sec-Fetch-Mode": "cors",
    "Sec-Fetch-Dest": "empty",
  };
}

export function isAllowedStreamUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && allowedStreamHost(url.hostname);
  } catch {
    return false;
  }
}

/** The player host ships an incomplete certificate chain; fetch its public page via https.request. */
async function fetchPlayerPage(url: string, headers: Record<string, string>): Promise<string> {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const attempt = (target: string, redirects: number) => {
    const req = https.request(
      target,
      { method: "GET", headers, rejectUnauthorized: false, timeout: 20_000 },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location && redirects < 3) {
          res.resume();
          attempt(new URL(res.headers.location, target).toString(), redirects + 1);
          return;
        }
        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Halaman player menolak (${status})`));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("utf-8")));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("Request player timeout"));
    });
    req.on("error", reject);
    req.end();
  };
  attempt(url, 0);
  return promise;
}

/** Player hosts we know decode to an HLS config, in preference order. */
const PREFERRED_PLAYER_HOSTS = ["199.87.210.226", "178.211.139.171", "95.214.52.215"];
/**
 * Some JuicyCodes encodes arrive without SPS/PPS, so the picture never
 * decodes. Probe the first segment once per player page and skip those
 * candidates so playback falls through to a server that works.
 */
const PROBE_TTL = 10 * 60_000;

function hlsCandidatePlayable(playerUrl: string, streamUrl: string): Promise<boolean | null> {
  return cached(`hlsprobe:${playerUrl}`, PROBE_TTL, () =>
    probeHlsPlayable(streamUrl, streamRequestHeaders()),
  );
}

const SERVER_LABELS: Record<string, string> = {
  "199.87.210.226": "Server 1",
  "178.211.139.171": "Server 2",
  "95.214.52.215": "Server 3",
};

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function orderServers(servers: PlayServerRef[]): PlayServerRef[] {
  const rank = (server: PlayServerRef) => {
    const host = hostOf(server.url);
    const index = PREFERRED_PLAYER_HOSTS.indexOf(host);
    if (index >= 0) return index;
    return isAbyssHost(host) ? PREFERRED_PLAYER_HOSTS.length : PREFERRED_PLAYER_HOSTS.length + 1;
  };
  return [...servers].sort((a, b) => rank(a) - rank(b));
}

/** All candidate player servers for a title (or one episode of a series). */
async function playerCandidates(
  type: MediaType,
  slug: string,
  episodeNumber: number | undefined,
): Promise<PlayServerRef[]> {
  const res = await fetchUpstreamHtml(playPagePath(type, slug), {
    priority: UPSTREAM_PRIORITY.interactive,
  });
  const pageServers = parsePlayServers(res.html);

  let servers: PlayServerRef[] = [];
  if (type === "series") {
    const episodes = parseEpisodes(res.html);
    const target = episodes.find((entry) => entry.number === episodeNumber) ?? episodes[0];
    const badgeByUrl = new Map(pageServers.map((server) => [server.url, server.badge]));
    servers = (target?.urls ?? []).map((url) => ({ url, badge: badgeByUrl.get(url) }));
  }
  if (!servers.length) servers = pageServers;

  const httpsServers = servers.filter((server) => /^https:\/\//i.test(server.url));
  // Trailer embeds are not players; leaving them in only hides why a title
  // cannot be played.
  const players = httpsServers.filter((server) => !hostOf(server.url).endsWith("youtube.com"));
  // JuicyCodes hosts first, Abyss embeds last; anything else stays as a last resort.
  const playable = players.filter(
    (server) => PREFERRED_PLAYER_HOSTS.includes(hostOf(server.url)) || isAbyssHost(hostOf(server.url)),
  );
  return orderServers(playable.length ? playable : players);
}

interface ResolvedPlayer {
  playerUrl: string;
  streamUrl: string;
  mode?: "hls" | "file";
  image?: string;
  tracks: StreamTrack[];
  labels?: Record<string, string>;
}

async function resolvePlayer(url: string, base: string): Promise<ResolvedPlayer> {
  return cached(`player:${url}`, TTL.stream, async () => {
    const headers = playerPageHeaders(base);
    if (isAbyssHost(hostOf(url))) {
      const embedUrl = abyssEmbedUrl(url);
      const page = await fetchPlayerPage(embedUrl, headers);
      const datas = parseAbyssDatas(page);
      const rendition = pickAbyssStream(decryptAbyssMedia(datas), datas.md5_id);
      const streamUrl =
        rendition.kind === "single"
          ? `/api/abyss/stream?u=${encodeURIComponent(rendition.upstream)}`
          : `/api/abyss/stream?c=${encodeURIComponent(
              Buffer.from(
                JSON.stringify({
                  md5: rendition.md5Id,
                  res: rendition.resId,
                  size: rendition.size,
                  host: rendition.host,
                }),
              ).toString("base64url"),
            )}`;
      return {
        playerUrl: url,
        streamUrl,
        mode: "file" as const,
        tracks: [],
      };
    }
    let playerUrl = url;
    let html = await fetchPlayerPage(playerUrl, headers);
    let config: JuicyConfig;
    try {
      config = extractPlayerConfig(html);
    } catch (error) {
      if (/Video is not ready/i.test(html)) {
        throw new Error("Server ini belum menyiapkan video untuk judul ini");
      }
      // Some mirrors (`/stream/<code>`) are only a wrapper around the real
      // `/player|embed/<code>` frame; follow that frame once.
      const frame = parseEmbedFrameUrl(html, playerUrl);
      if (!frame || frame === playerUrl) throw error;
      playerUrl = frame;
      html = await fetchPlayerPage(playerUrl, headers);
      if (/Video is not ready/i.test(html)) {
        throw new Error("Server ini belum menyiapkan video untuk judul ini");
      }
      config = extractPlayerConfig(html);
    }
    const streamUrl = config.sources?.file;
    if (!streamUrl || !isAllowedStreamUrl(streamUrl)) {
      throw new Error("URL stream tidak ditemukan di konfigurasi player");
    }

    const tracks = Array.isArray(config.tracks)
      ? config.tracks
          .map((t) => ({
            kind: t.kind,
            file: t.file ?? "",
            label: t.label,
            srclang: t.srclang,
            default: t.default,
          }))
          .filter((t) => t.file.startsWith("https://"))
      : [];

    return {
      playerUrl,
      streamUrl,
      image: config.image,
      tracks,
      labels: config.sources?.labels,
    };
  });
}

/**
 * Resolve a playable stream for a title/episode. The source exposes several
 * player servers per title (Odading, NonOnline, …); `serverIndex` picks one,
 * and failing servers fall back to the next so playback still works.
 */
export async function resolveStream(
  type: MediaType,
  slug: string,
  episode?: number,
  serverIndex = 0,
): Promise<StreamConfig> {
  const episodeNumber =
    type === "series" && episode && Number.isFinite(episode) && episode > 0
      ? Math.floor(episode)
      : undefined;

  const base = await getBaseUrl();
  const candidates = await cached(
    `playpage:${type}:${slug}:${episodeNumber ?? 0}`,
    TTL.stream,
    () => playerCandidates(type, slug, episodeNumber),
  );
  if (!candidates.length) {
    throw new Error("Sumber ini tidak menyediakan server video untuk judul ini (mungkin hanya trailer)");
  }

  const servers: StreamServer[] = candidates.map((candidate, index) => {
    const host = hostOf(candidate.url);
    const baseLabel = SERVER_LABELS[host] ?? `Server ${index + 1}`;
    return { index, label: candidate.badge ? `${baseLabel} · ${candidate.badge}` : baseLabel, host };
  });

  const start =
    Number.isFinite(serverIndex) && serverIndex >= 0 && serverIndex < candidates.length
      ? Math.floor(serverIndex)
      : 0;
  const attempts = candidates.map((_, offset) => (start + offset) % candidates.length);

  let lastError: unknown;
  let allBroken = true;
  for (const index of attempts) {
    try {
      const resolved = await resolvePlayer(candidates[index].url, base);
      if ((resolved.mode ?? "hls") === "hls") {
        const playable = await hlsCandidatePlayable(resolved.playerUrl, resolved.streamUrl);
        if (playable === false) {
          lastError = new Error("Server video ini rusak di sumbernya (hanya suara, tanpa gambar)");
          continue;
        }
      }
      allBroken = false;
      return { ...resolved, servers, serverIndex: index };
    } catch (error) {
      allBroken = false;
      lastError = error;
    }
  }
  if (allBroken) {
    throw new Error(
      "Server video judul ini sedang rusak di sumbernya (gambar tidak bisa diputar). Coba lagi beberapa saat lagi.",
    );
  }
  throw lastError instanceof Error ? lastError : new Error("Stream tidak tersedia");
}
