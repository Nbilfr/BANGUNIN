import { cached, TTL } from "../cache";
import { fetchUpstreamHtml, getBaseUrl, UPSTREAM_PRIORITY } from "../client";
import { parsePaginated } from "../parse";
import type { SearchData } from "../types";

export async function getSearchData(query: string, page = 1): Promise<SearchData> {
  const trimmed = query.trim();
  if (!trimmed) return { query: "", items: [], page: 1, totalPages: 1, hasNext: false };
  const safePage = Number.isFinite(page) && page > 1 ? Math.floor(page) : 1;
  const key = `search:${trimmed}:${safePage}`;
  return cached(key, TTL.search, async () => {
    const base = await getBaseUrl();
    const params = new URLSearchParams({ s: trimmed });
    const path =
      safePage > 1 ? `/page/${safePage}/?${params.toString()}` : `/?${params.toString()}`;
    const res = await fetchUpstreamHtml(path, { priority: UPSTREAM_PRIORITY.interactive });
    const parsed = parsePaginated(res.html, base, safePage);
    return { query: trimmed, ...parsed };
  });
}
