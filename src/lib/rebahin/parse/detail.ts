import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";
import { imgProxy, toUpstreamPath } from "../client";
import type { TitleDetail, TitleRef } from "../types";
import { parseCards } from "./cards";
import { cleanText, extractRating } from "./text";

function parseRefs($: CheerioAPI, selector: string, pathPrefix: string): TitleRef[] {
  const refs: TitleRef[] = [];
  const seen = new Set<string>();
  $(selector).each((_, el) => {
    const $el = $(el);
    const href = $el.attr("href") ?? "";
    const m = href.match(new RegExp(`${pathPrefix}/(.+?)/?$`));
    const slug = decodeURIComponent(m?.[1] ?? "").replace(/\/+$/, "");
    const name = cleanText($el.text());
    if (!slug || !name || seen.has(slug)) return;
    seen.add(slug);
    refs.push({ name, slug });
  });
  return refs;
}

/** Parse a film/series detail page. */
export function parseDetail(
  html: string,
  base: string,
  type: "movie" | "series",
  slug: string,
): TitleDetail {
  const $ = cheerio.load(html);

  const canonical = $('link[rel="canonical"]').attr("href");
  const canonicalPath = canonical ? toUpstreamPath(canonical, base) : undefined;
  const href =
    canonicalPath && canonicalPath !== "/"
      ? canonicalPath
      : type === "series"
        ? `/series/${slug}/`
        : `/${slug}/`;

  const title =
    cleanText($('h3[itemprop="name"]').first().attr("content")) ||
    cleanText($('h3[itemprop="name"]').first().text()).split(/\s{2,}|\d\.\d/)[0] ||
    cleanText($("title").text()).replace(/\s*\|\s*REBAHIN.*$/i, "") ||
    slug;

  const rating =
    extractRating(cleanText($('[itemprop="ratingValue"]').first().attr("content"))) ||
    extractRating(cleanText($('[itemprop="ratingValue"]').first().text()));

  const posterRaw = $('meta[property="og:image"]').attr("content") ?? "";
  const backdropStyle = $("a.mvi-cover").first().attr("style") ?? "";
  const backdropMatch = backdropStyle.match(/url\((['"]?)(.*?)\1\)/);
  const backdropRaw = backdropMatch?.[2] ?? "";
  const poster = posterRaw ? imgProxy(posterRaw, base) : undefined;
  const backdrop = backdropRaw ? imgProxy(backdropRaw, base) : poster;

  // Synopsis: story paragraphs inside reviewBody, drop promo / metadata lines.
  const synopsisParts: string[] = [];
  const $review = $('span[itemprop="reviewBody"]');
  const source = $review.length ? $review : $('div[itemprop="description"]');
  source.find("h3, script, style, .sinop-id-flag").remove();
  source.find("p").each((_, el) => {
    let text = cleanText($(el).text());
    if (!text) return;
    if (/^Nonton\b/i.test(text)) {
      const dash = text.search(/\s[–—-]\s/);
      if (dash >= 0) text = cleanText(text.slice(dash + 3));
      else return;
    }
    if (!text) return;
    if (/^(Jangan lupa|Download|Streaming\b)/i.test(text)) return;
    if (/^(Genre|Actors|Directors|Duration|Quality|Release Date|Countries)\s*:/i.test(text)) return;
    synopsisParts.push(text);
  });
  const synopsis = synopsisParts.length
    ? synopsisParts.join("\n\n")
    : cleanText($('div[itemprop="description"]').text()) || undefined;

  // Trailer
  let trailerId: string | undefined;
  $("iframe").each((_, el) => {
    if (trailerId) return;
    const src = $(el).attr("src") ?? "";
    const m = src.match(/(?:youtube\.com\/embed\/|youtu\.be\/)([\w-]{6,})/i);
    if (m) trailerId = m[1];
  });

  const genres = parseRefs($, "#mv-info a[href*='/genre/']", "/genre");
  const countries = parseRefs($, "#mv-info a[href*='/country/']", "/country");

  const actors: string[] = [];
  $("a[href*='/stars/']").each((_, el) => {
    const name = cleanText($(el).text());
    if (name && !actors.includes(name)) actors.push(name);
  });
  const directors: string[] = [];
  $("a[href*='/director/']").each((_, el) => {
    const name = cleanText($(el).text());
    if (name && !directors.includes(name)) directors.push(name);
  });

  // Metadata labels (Duration, Quality, Release Date, Countries).
  let duration: string | undefined;
  let quality: string | undefined;
  let releaseDate: string | undefined;
  const infoTexts: string[] = [];
  $(".mvic-info p, .mvici-right p, .mvici-left p").each((_, el) => {
    const text = cleanText($(el).text());
    if (text) infoTexts.push(text);
  });
  for (const text of infoTexts) {
    if (!duration) {
      const m = text.match(/^Duration\s*:\s*(\d+)/i);
      if (m) duration = `${m[1]} min`;
    }
    if (!quality) {
      const m = text.match(/^Quality\s*:\s*(.+)$/i);
      if (m) quality = cleanText(m[1]).toUpperCase();
    }
    if (!releaseDate) {
      const m = text.match(/^Release Date\s*:\s*(.+)$/i);
      if (m) releaseDate = cleanText(m[1]);
    }
  }
  if (!quality) {
    const qLink = cleanText($('#mv-info a[href*="/quality/"]').first().text());
    if (qLink) quality = qLink.toUpperCase();
  }
  if (!releaseDate) {
    const metaDate = $('[itemprop="datePublished"]').first().attr("content");
    if (metaDate) releaseDate = metaDate;
  }

  // Play / watch path
  let playPath: string | undefined;
  $("a[href]").each((_, el) => {
    if (playPath) return;
    const raw = $(el).attr("href") ?? "";
    const path = toUpstreamPath(raw, base);
    if (type === "series" && /\/watch\/?$/.test(path)) playPath = path;
    if (type === "movie" && /\/play\/?$/.test(path)) playPath = path;
  });

  const related = parseCards($, base);

  return {
    id: `${type}:${slug}`,
    type,
    slug,
    href,
    title,
    rating,
    synopsis,
    poster,
    backdrop,
    trailerId,
    genres,
    countries,
    actors,
    directors,
    duration: duration || undefined,
    quality: quality || undefined,
    releaseDate,
    playPath,
    related,
  };
}
