import * as cheerio from "cheerio";
import type { EpisodeRef } from "../types";
import { cleanText } from "./text";

function cleanEpisodeUrl(decoded: string): string | undefined {
  // Some upstream entries are malformed ("https:/https://host/player/x/other"),
  // so match host + /player|/embed/<code> anywhere in the decoded string.
  const match = decoded.match(/(?:https?:\/\/)?([\w.-]+)\/(player|embed)\/([A-Za-z0-9_-]+)/);
  if (!match) return undefined;
  return `https://${match[1]}/${match[2]}/${match[3]}`;
}

/**
 * Parse the series episode buttons (`#list-eps a.btn-eps`) on `/series/<slug>/watch/`.
 * Each episode usually has two sources (embed + player); they are grouped by
 * episode number, with the playing host preferred first.
 */
export function parseEpisodes(html: string): EpisodeRef[] {
  const $ = cheerio.load(html);
  const byNumber = new Map<number, EpisodeRef>();
  let lastNumber = 0;

  $("a.btn-eps[data-iframe]").each((_, el) => {
    const $el = $(el);
    const label = cleanText($el.text()) || `Ep ${lastNumber + 1}`;
    const fromLabel = label.match(/(\d+)/);
    const number = fromLabel ? Number(fromLabel[1]) : lastNumber + 1;
    lastNumber = Math.max(lastNumber, number);

    const raw = ($el.attr("data-iframe") ?? "").trim();
    if (!raw) return;
    let decoded = "";
    try {
      decoded = Buffer.from(raw, "base64").toString("utf-8").trim();
    } catch {
      return;
    }
    const url = cleanEpisodeUrl(decoded);
    if (!url) return;

    const existing = byNumber.get(number);
    if (existing) {
      if (!existing.urls.includes(url)) existing.urls.push(url);
    } else {
      byNumber.set(number, { number, label, urls: [url] });
    }
  });

  const episodes = [...byNumber.values()].sort((a, b) => a.number - b.number);
  for (const episode of episodes) {
    episode.urls.sort(
      (a, b) =>
        Number(b.includes("199.87.210.226/player/")) -
        Number(a.includes("199.87.210.226/player/")),
    );
  }
  return episodes;
}

/**
 * Some host pages (e.g. `/<host>/stream/<code>`) only wrap the real player in
 * an iframe (`/<host>/embed/<code>` or `/<host>/player/<code>`). Return that
 * nested frame URL when present so the caller can follow it one hop.
 */
export function parseEmbedFrameUrl(html: string, pageUrl: string): string | undefined {
  const $ = cheerio.load(html);
  const src = $("iframe[src]").first().attr("src")?.trim();
  if (!src) return undefined;
  try {
    const resolved = new URL(src, pageUrl);
    return resolved.protocol === "https:" ? resolved.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface PlayServerRef {
  url: string;
  /** Upstream quality badge (e.g. "720P") when present. */
  badge?: string;
}

/** Decode `data-iframe` base64 player URLs plus their quality badge. */
export function parsePlayServers(html: string): PlayServerRef[] {
  const $ = cheerio.load(html);
  const servers: PlayServerRef[] = [];
  const seen = new Set<string>();
  $("[data-iframe]").each((_, el) => {
    const raw = ($(el).attr("data-iframe") ?? "").trim();
    if (!raw) return;
    try {
      const decoded = Buffer.from(raw, "base64").toString("utf-8").trim();
      if (!/^https?:\/\//i.test(decoded) || seen.has(decoded)) return;
      seen.add(decoded);
      const badge = cleanText($(el).find("small").text()) || undefined;
      servers.push({ url: decoded, badge });
    } catch {
      /* ignore invalid base64 */
    }
  });
  return servers;
}
