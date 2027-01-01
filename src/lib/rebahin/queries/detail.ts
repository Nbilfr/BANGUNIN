import { cached, TTL } from "../cache";
import { fetchUpstreamHtml, getBaseUrl, UPSTREAM_PRIORITY } from "../client";
import { parseDetail, parseEpisodes } from "../parse";
import type { EpisodeRef, MediaCard, MediaType, TitleDetail } from "../types";
import { getCategoryPage } from "./lists";
import { detailPath } from "./paths";

export async function getTitleDetail(type: MediaType, slug: string): Promise<TitleDetail> {
  return cached(`detail:${type}:${slug}`, TTL.detail, async () => {
    const base = await getBaseUrl();
    const res = await fetchUpstreamHtml(detailPath(type, slug), {
      priority: UPSTREAM_PRIORITY.user,
    });
    return parseDetail(res.html, base, type, slug);
  });
}

/** Episode list for a series, parsed from its `/series/<slug>/watch/` page. */
export async function getSeriesEpisodes(slug: string): Promise<EpisodeRef[]> {
  return cached(`episodes:${slug}`, TTL.detail, async () => {
    const res = await fetchUpstreamHtml(`/series/${slug}/watch/`, {
      priority: UPSTREAM_PRIORITY.user,
    });
    const episodes = parseEpisodes(res.html);
    // Do not cache an empty parse (e.g. a transient upstream error page).
    if (!episodes.length) throw new Error("Daftar episode tidak ditemukan");
    return episodes;
  });
}

export async function getRelatedForDetail(detail: TitleDetail): Promise<MediaCard[]> {
  const genre = detail.genres[0];
  if (!genre) return [];
  try {
    const list = await getCategoryPage("genre", genre.slug, 1);
    return list.items
      .filter((c) => !(c.slug === detail.slug && c.type === detail.type))
      .slice(0, 14);
  } catch {
    return [];
  }
}
