import { cached, TTL } from "../cache";
import { fetchUpstreamHtml, getBaseUrl } from "../client";
import { parsePaginated } from "../parse";
import type { PaginatedCards } from "../types";
import { listPathWithPage } from "./paths";

export async function getPaginatedList(
  basePath: string,
  page: number,
): Promise<PaginatedCards> {
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const path = listPathWithPage(basePath, safePage);
  return cached(`list:${path}`, TTL.list, async () => {
    const base = await getBaseUrl();
    const res = await fetchUpstreamHtml(path);
    return parsePaginated(res.html, base, safePage);
  });
}

export async function getCategoryPage(
  kind: "genre" | "country" | "year" | "quality",
  slug: string,
  page: number,
): Promise<PaginatedCards> {
  if (kind === "year") {
    if (!/^\d{4}$/.test(slug)) return { items: [], page: 1, totalPages: 1, hasNext: false };
    return getPaginatedList(`/release-year/${slug}/`, page);
  }
  const safeSlug = slug.split("/").map(encodeURIComponent).join("/");
  return getPaginatedList(`/${kind}/${safeSlug}/`, page);
}
