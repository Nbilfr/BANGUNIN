import * as cheerio from "cheerio";
import { cached, TTL } from "../cache";
import { fetchUpstreamHtml, getBaseUrl } from "../client";
import { parseCards, parseHomePage, parsePaginated } from "../parse";
import type { HeroSlide, HomeData, MediaCard, RailData, TitleDetail } from "../types";
import { TAB_IDS, FALLBACK_TAB_LABELS } from "./constants";
import { getTitleDetail } from "./detail";

async function fetchTabCards(tabId: string, base: string): Promise<MediaCard[]> {
  const res = await fetchUpstreamHtml(`/wp-content/themes/indoxxi/ajax-top-${tabId}.php`);
  const $ = cheerio.load(res.html);
  return parseCards($, base);
}

function uniqueCards(cards: MediaCard[]): MediaCard[] {
  const seen = new Set<string>();
  return cards.filter((card) => {
    const key = `${card.type}:${card.slug}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildHeroSlides(
  cards: MediaCard[],
  details: Array<TitleDetail | null>,
): HeroSlide[] {
  const slides: HeroSlide[] = [];
  cards.forEach((card, index) => {
    const detail = details[index];
    if (!detail) return;
    const year =
      detail.releaseDate && /^\d{4}/.test(detail.releaseDate)
        ? detail.releaseDate.slice(0, 4)
        : card.title.match(/\((\d{4})\)/)?.[1];
    slides.push({
      type: card.type,
      slug: card.slug,
      title: detail.title || card.title,
      synopsis: detail.synopsis,
      backdrop: detail.backdrop || card.image,
      genres: detail.genres.map((g) => g.name).slice(0, 3),
      year,
      duration: detail.duration || card.duration,
      rating: detail.rating || card.rating,
      quality: detail.quality || card.quality,
    });
  });
  return slides;
}

export async function getHomeData(): Promise<HomeData> {
  return cached("home:v2", TTL.home, async () => {
    const base = await getBaseUrl();
    const homeRes = await fetchUpstreamHtml("/");
    const homePage = parseHomePage(homeRes.html, base);

    const [tabResults, populerResult] = await Promise.all([
      Promise.allSettled(
        TAB_IDS.map(async (tabId) => ({ tabId, cards: await fetchTabCards(tabId, base) })),
      ),
      fetchUpstreamHtml("/genre/populer/").then(
        (res) => parsePaginated(res.html, base, 1).items,
        () => [] as MediaCard[],
      ),
    ]);

    const cardsByTab = new Map<string, MediaCard[]>();
    for (const result of tabResults) {
      if (result.status === "fulfilled") {
        cardsByTab.set(result.value.tabId, result.value.cards);
      }
    }

    const rails: RailData[] = [];

    // Rebahin's default home section is "Baru Upload" (newest 2026 uploads).
    const baruUpload = uniqueCards(homePage.initialCards);
    if (baruUpload.length) {
      rails.push({ id: "baru-upload", title: "Baru Upload", items: baruUpload });
    }

    // Real "Populer" ordering comes from the source's /genre/populer/ listing.
    const populer = uniqueCards(populerResult);
    if (populer.length >= 5) {
      rails.push({
        id: "populer",
        title: "Sedang Populer",
        items: populer.slice(0, 10),
        ranked: true,
      });
    }

    // xtab1 is "Featured" on the source; keep the remaining tabs in order too.
    for (const tabId of TAB_IDS) {
      const items = uniqueCards(cardsByTab.get(tabId) ?? []);
      if (items.length < 4) continue;
      const title = homePage.tabs[tabId] || FALLBACK_TAB_LABELS[tabId] || tabId;
      rails.push({ id: tabId, title, items });
    }

    const featured = uniqueCards(cardsByTab.get("xtab1") ?? []);
    const heroSource = featured.length ? featured : populer.length ? populer : baruUpload;
    const heroCards = heroSource.slice(0, 5);
    const detailResults = await Promise.allSettled(
      heroCards.map((card) => getTitleDetail(card.type, card.slug)),
    );
    const hero = buildHeroSlides(
      heroCards,
      detailResults.map((r) => (r.status === "fulfilled" ? r.value : null)),
    );

    return { hero, rails };
  });
}
