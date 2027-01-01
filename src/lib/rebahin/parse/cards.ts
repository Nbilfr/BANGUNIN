import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import {
  imgProxy,
  mediaTypeFromPath,
  normalizeUpstreamUrl,
  slugFromPath,
  toUpstreamPath,
} from "../client";
import type { MediaCard, PaginatedCards } from "../types";
import { cleanText, extractRating } from "./text";

/** Parse all Rebahin movie/series cards inside an optional scope selector. */
export function parseCards($: CheerioAPI, base: string, scope?: string): MediaCard[] {
  const nodes = scope ? $(`${scope} div.ml-item`) : $("div.ml-item");
  const cards: MediaCard[] = [];
  const seen = new Set<string>();

  nodes.each((_, el) => {
    const $el = $(el);
    const $anchor = $el.find("a.ml-mask").first().length
      ? $el.find("a.ml-mask").first()
      : $el.find("a").first();
    const hrefRaw = $anchor.attr("href") ?? "";
    const path = toUpstreamPath(hrefRaw, base);
    const slug = slugFromPath(path);
    const type = mediaTypeFromPath(path);
    if (!slug) return;

    const id = $el.attr("data-movie-id") || `${type}:${slug}`;
    const title =
      cleanText($anchor.attr("title")) ||
      cleanText($el.find("h2").first().text()) ||
      cleanText($el.find("img").first().attr("alt")) ||
      slug;

    const quality = cleanText($el.find(".mli-quality").first().text()).toUpperCase() || undefined;
    const rating = extractRating(cleanText($el.find(".mli-rating").first().text()));
    const durationText = cleanText($el.find(".mli-durasi").first().text());
    const duration = durationText.replace(/[^\d]/g, "") || undefined;
    const episodes =
      cleanText($el.find(".mli-eps").first().text()).replace(/^Eps\s*/i, "") || undefined;

    const img = $el.find("img.mli-thumb").first().length
      ? $el.find("img.mli-thumb").first()
      : $el.find("img").first();
    const imageRaw = img.length
      ? img.attr("data-original") ||
        img.attr("data-src") ||
        img.attr("src") ||
        img.attr("data-lazy-src")
      : undefined;
    const image =
      imageRaw && !imageRaw.startsWith("data:")
        ? imgProxy(normalizeUpstreamUrl(imageRaw, base), base)
        : undefined;

    const card: MediaCard = {
      id,
      type,
      slug,
      href: path,
      title,
      quality,
      rating,
      duration,
      image,
      episodes: type === "series" ? episodes : undefined,
    };
    const dedupeKey = `${type}:${slug}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    cards.push(card);
  });

  return cards;
}

export interface HomePageData {
  tabs: Record<string, string>;
  initialCards: MediaCard[];
}

/** Parse tab identifiers (`getContent('xtab1')`) and the initially rendered list. */
export function parseHomePage(html: string, base: string): HomePageData {
  const $ = cheerio.load(html);
  const tabs: Record<string, string> = {};
  $("a[onclick]").each((_, el) => {
    const onclick = $(el).attr("onclick") ?? "";
    const m = onclick.match(/getContent\(['"]([^'"]+)['"]\)/);
    if (!m) return;
    const label = cleanText($(el).text());
    if (label) tabs[m[1]] = label;
  });
  const initialCards = parseCards($, base, "#featured");
  return { tabs, initialCards };
}

export function parsePaginated(html: string, base: string, fallbackPage = 1): PaginatedCards {
  const $ = cheerio.load(html);
  const items = parseCards($, base);

  let page = fallbackPage;
  let totalPages = 1;

  const active = cleanText($("ul.pagination li.active a").first().text());
  if (/^\d+$/.test(active)) page = Number(active);

  $("ul.pagination a").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const text = cleanText($(el).text());
    const fromHref = href.match(/\/page\/(\d+)(?:\/|\?|$)/i);
    if (fromHref) totalPages = Math.max(totalPages, Number(fromHref[1]));
    if (/^\d+$/.test(text)) totalPages = Math.max(totalPages, Number(text));
  });

  const hasNext = page < totalPages;
  return { items, page, totalPages, hasNext };
}
