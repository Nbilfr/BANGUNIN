import * as cheerio from "cheerio";
import { isUpstreamHost, normalizeUpstreamUrl, toUpstreamPath } from "../client";
import type { StaticPage } from "../types";
import { cleanText } from "./text";

const LINK_MAP: ReadonlyArray<readonly [string, string]> = [
  ["/dmca/", "/dmca"],
  [
    "/tutorial-download-internet-download-manager/",
    "/tools/tutorial-download-internet-download-manager",
  ],
  ["/mengatasi-pemblokiran-internet-sehat/", "/tools/mengatasi-pemblokiran-internet-sehat"],
];

/** Sanitize static content (DMCA / tools pages) into safe HTML. */
export function parseStaticPage(html: string, base: string): StaticPage | null {
  const $ = cheerio.load(html);
  const title = cleanText($("h1").first().text()) || cleanText($("title").text());
  const content = $(".infopage .content").first().length
    ? $(".infopage .content").first()
    : $(".infopage").first();
  if (!content.length) return null;

  content.find("script, style, iframe, noscript, form, input, button, object, embed").remove();
  content.find("*").each((_, el) => {
    const attribs = "attribs" in el && el.attribs ? el.attribs : undefined;
    if (attribs) {
      for (const name of Object.keys(attribs)) {
        if (/^on/i.test(name) || name === "style" || /^data-/i.test(name)) $(el).removeAttr(name);
      }
    }
    if (el.tagName === "a") {
      const href = $(el).attr("href") ?? "";
      const normalized = href ? normalizeUpstreamUrl(href, base) : "";
      let upstreamHost = false;
      try {
        upstreamHost = Boolean(normalized) && isUpstreamHost(new URL(normalized, base).hostname);
      } catch {
        upstreamHost = false;
      }
      if (/^javascript:/i.test(href) || /^data:/i.test(href)) $(el).removeAttr("href");
      else if (upstreamHost) {
        const path = toUpstreamPath(normalized, base);
        const hit = LINK_MAP.find(([upstream]) => path === upstream);
        if (hit) $(el).attr("href", hit[1]).removeAttr("target");
        else $(el).removeAttr("href").removeAttr("target");
      }
    }
    if (el.tagName === "img") {
      const src = $(el).attr("src") ?? $(el).attr("data-src") ?? "";
      const normalized = src ? normalizeUpstreamUrl(src, base) : "";
      if (
        /^https?:\/\//i.test(normalized) &&
        /(?:airkelapaasli\.site|rebahinxxi3\.website|rebahinxxi3\.casa|image\.tmdb\.org)/i.test(
          normalized,
        )
      ) {
        $(el).attr("src", `/api/img?u=${encodeURIComponent(normalized)}`);
        $(el).removeAttr("width").removeAttr("height");
      } else {
        $(el).remove();
      }
    }
  });
  return { title, html: content.html() ?? "" };
}
